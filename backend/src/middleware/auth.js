import jwt from 'jsonwebtoken'
import User from '../models/User.js'

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim()
  if (!secret) {
    const err = new Error('Máy chủ chưa cấu hình JWT_SECRET trong .env.')
    err.statusCode = 500
    throw err
  }
  return secret
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: '7d' },
  )
}

export async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || ''
    if (!header.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' })
    }

    const token = header.slice('Bearer '.length).trim()
    if (!token) {
      return res.status(401).json({ error: 'Token xác thực bị thiếu.' })
    }

    let payload
    try {
      payload = jwt.verify(token, getJwtSecret())
    } catch {
      return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' })
    }

    const user = await User.findById(payload.sub)
    if (!user) {
      return res.status(401).json({ error: 'Tài khoản không còn tồn tại.' })
    }

    req.user = user
    return next()
  } catch (error) {
    return next(error)
  }
}
