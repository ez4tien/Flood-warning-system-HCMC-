import bcrypt from 'bcryptjs'
import { signAuthToken } from '../middleware/auth.js'
import User from '../models/User.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function register(req, res, next) {
  try {
    const displayName = String(req.body?.displayName ?? '').trim()
    const email = String(req.body?.email ?? '').trim().toLowerCase()
    const password = String(req.body?.password ?? '')
    const alertDistricts = Array.isArray(req.body?.alertDistricts)
      ? req.body.alertDistricts.map((item) => String(item).trim()).filter(Boolean)
      : undefined

    if (displayName.length < 2 || displayName.length > 80) {
      return res.status(400).json({ error: 'Tên hiển thị phải từ 2 đến 80 ký tự.' })
    }

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Địa chỉ email không hợp lệ.' })
    }

    if (password.length < 8) {
      return res.status(400).json({ error: 'Mật khẩu cần có ít nhất 8 ký tự.' })
    }

    const existing = await User.findOne({ email }).select('_id').lean()
    if (existing) {
      return res.status(400).json({ error: 'Email này đã được đăng ký tài khoản.' })
    }

    const passwordHash = await bcrypt.hash(password, 10)
    const user = await User.create({
      displayName,
      email,
      passwordHash,
      role: 'user',
      contributorStatus: 'unverified',
      ...(alertDistricts ? { alertDistricts } : {}),
    })

    const token = signAuthToken(user)
    return res.status(201).json({
      token,
      user: user.toJSON(),
    })
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ error: 'Email này đã được đăng ký tài khoản.' })
    }
    return next(error)
  }
}

export async function login(req, res, next) {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase()
    const password = String(req.body?.password ?? '')

    if (!email || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' })
    }

    const user = await User.findOne({ email }).select('+passwordHash')
    if (!user) {
      return res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' })
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash)
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' })
    }

    const token = signAuthToken(user)
    return res.status(200).json({
      token,
      user: user.toJSON(),
    })
  } catch (error) {
    return next(error)
  }
}

export async function getMe(req, res) {
  return res.status(200).json({
    user: req.user.toJSON(),
  })
}

export async function updateSettings(req, res, next) {
  try {
    const updates = {}

    if (req.body?.displayName !== undefined) {
      const displayName = String(req.body.displayName).trim()
      if (displayName.length < 2 || displayName.length > 80) {
        return res.status(400).json({ error: 'Tên hiển thị phải từ 2 đến 80 ký tự.' })
      }
      updates.displayName = displayName
    }

    if (req.body?.alertDistricts !== undefined) {
      if (!Array.isArray(req.body.alertDistricts)) {
        return res.status(400).json({ error: 'Danh sách khu vực nhận cảnh báo (alertDistricts) phải là mảng.' })
      }
      updates.alertDistricts = req.body.alertDistricts
        .map((district) => String(district).trim())
        .filter(Boolean)
        .slice(0, 25)
    }

    if (req.body?.newPassword) {
      const currentPassword = String(req.body?.currentPassword ?? '')
      const newPassword = String(req.body.newPassword)

      if (!currentPassword) {
        return res.status(400).json({ error: 'Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu mới.' })
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'Mật khẩu mới cần có ít nhất 8 ký tự.' })
      }

      const userWithHash = await User.findById(req.user._id).select('+passwordHash')
      const matches = await bcrypt.compare(currentPassword, userWithHash.passwordHash)
      if (!matches) {
        return res.status(401).json({ error: 'Mật khẩu hiện tại không đúng.' })
      }

      updates.passwordHash = await bcrypt.hash(newPassword, 10)
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true },
    )

    return res.status(200).json({
      user: updatedUser.toJSON(),
    })
  } catch (error) {
    return next(error)
  }
}
