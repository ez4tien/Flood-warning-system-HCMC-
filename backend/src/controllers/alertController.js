import mongoose from 'mongoose'
import ClearanceReport from '../models/ClearanceReport.js'
import FloodAlert, {
  computeSeverity,
  DEFAULT_TTL_BY_ROAD_TYPE,
  defaultTitleBySeverity,
} from '../models/FloodAlert.js'
import { evaluateClearanceReport, evaluateNewFloodAlert } from '../services/aiCheckService.js'
import { expireDueAlertsLazy } from '../services/lifecycleService.js'
import { deleteImage, uploadImage } from '../services/storageService.js'

const VALID_ROAD_TYPES = new Set(['major', 'standard', 'alley'])
const VALID_SEVERITIES = new Set(['watch', 'warning', 'critical'])

function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function parseJsonField(raw, fallback = null) {
  if (raw === undefined || raw === null || raw === '') return fallback
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(String(raw))
  } catch {
    return null
  }
}

function normalizePath(rawPath) {
  const parsed = parseJsonField(rawPath, [])
  if (!Array.isArray(parsed)) return null

  const cleaned = []
  for (const point of parsed) {
    const lat = Number(point?.lat)
    const lng = Number(point?.lng)
    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return null
    }
    cleaned.push({ lat, lng })
  }
  return cleaned
}

function normalizeGpsLocation(rawGps) {
  const parsed = parseJsonField(rawGps, null)
  if (!parsed || typeof parsed !== 'object') return null

  const lat = parsed.lat !== undefined && parsed.lat !== '' ? Number(parsed.lat) : undefined
  const lng = parsed.lng !== undefined && parsed.lng !== '' ? Number(parsed.lng) : undefined
  const label = parsed.label ? String(parsed.label).trim() : ''

  if (lat !== undefined && (Number.isNaN(lat) || lat < -90 || lat > 90)) return null
  if (lng !== undefined && (Number.isNaN(lng) || lng < -180 || lng > 180)) return null
  if (lat === undefined && lng === undefined && !label) return null

  return {
    ...(lat !== undefined ? { lat } : {}),
    ...(lng !== undefined ? { lng } : {}),
    label,
  }
}

export async function listAlerts(req, res, next) {
  try {
    await expireDueAlertsLazy()

    const statusParam = String(req.query.status || 'active').toLowerCase()
    const severityParam = req.query.severity ? String(req.query.severity).toLowerCase() : ''
    const searchParam = req.query.search ? String(req.query.search).trim() : ''

    const filter = {}
    if (statusParam === 'history') {
      filter.status = { $in: ['resolved', 'expired'] }
    } else if (statusParam === 'resolved' || statusParam === 'expired' || statusParam === 'active') {
      filter.status = statusParam
    } else {
      return res.status(400).json({
        error: 'Tham số status không hợp lệ. Chỉ chấp nhận active hoặc history.',
      })
    }

    if (severityParam) {
      if (!VALID_SEVERITIES.has(severityParam)) {
        return res.status(400).json({
          error: 'Tham số severity không hợp lệ (watch, warning, critical).',
        })
      }
      filter.severity = severityParam
    }

    if (searchParam) {
      const regex = new RegExp(escapeRegex(searchParam), 'i')
      filter.$or = [
        { title: regex },
        { address: regex },
        { startLocation: regex },
        { endLocation: regex },
        { note: regex },
      ]
    }

    const sortOrder =
      statusParam === 'history' || statusParam === 'resolved' || statusParam === 'expired'
        ? { resolvedAt: -1, expiresAt: -1, createdAt: -1 }
        : { approvedAt: -1, createdAt: -1 }

    const alerts = await FloodAlert.find(filter)
      .populate('userId', 'displayName contributorStatus')
      .sort(sortOrder)

    return res.status(200).json({
      alerts,
      total: alerts.length,
    })
  } catch (error) {
    return next(error)
  }
}

export async function createAlert(req, res, next) {
  let uploadedMedia = null

  try {
    const depthCm = Number(req.body?.depthCm ?? req.body?.depth)
    if (Number.isNaN(depthCm) || depthCm < 5 || depthCm > 100) {
      return res.status(400).json({
        error: 'Mực nước ước tính (depthCm) phải nằm trong khoảng từ 5cm đến 100cm.',
      })
    }

    const roadType = req.body?.roadType ? String(req.body.roadType).trim() : 'standard'
    if (!VALID_ROAD_TYPES.has(roadType)) {
      return res.status(400).json({
        error: 'Phân cấp đường (roadType) không hợp lệ. Chỉ chấp nhận major, standard hoặc alley.',
      })
    }

    const path = normalizePath(req.body?.path)
    if (path === null) {
      return res.status(400).json({ error: 'Dữ liệu tọa độ đoạn đường (path) không hợp lệ.' })
    }

    const gpsLocation = normalizeGpsLocation(req.body?.gpsLocation)
    const midpoint = path.length > 0 ? path[Math.floor(path.length / 2)] : null

    const lat =
      req.body?.lat !== undefined && req.body?.lat !== ''
        ? Number(req.body.lat)
        : midpoint?.lat ?? gpsLocation?.lat
    const lng =
      req.body?.lng !== undefined && req.body?.lng !== ''
        ? Number(req.body.lng)
        : midpoint?.lng ?? gpsLocation?.lng

    if (
      typeof lat !== 'number'
      || typeof lng !== 'number'
      || Number.isNaN(lat)
      || Number.isNaN(lng)
      || lat < -90
      || lat > 90
      || lng < -180
      || lng > 180
    ) {
      return res.status(400).json({
        error: 'Thiếu tọa độ (lat, lng) hợp lệ của điểm ngập.',
      })
    }

    const startLocation = String(req.body?.startLocation ?? '').trim()
    const endLocation = String(req.body?.endLocation ?? '').trim()
    const address =
      String(req.body?.address ?? '').trim()
      || [startLocation, endLocation].filter(Boolean).join(' → ')
      || gpsLocation?.label
      || ''

    if (!address) {
      return res.status(400).json({
        error: 'Vui lòng cung cấp tên tuyến đường hoặc đoạn ngập (address / startLocation / endLocation).',
      })
    }

    const severity = computeSeverity(depthCm)
    const title = String(req.body?.title ?? '').trim() || defaultTitleBySeverity(severity)
    const note = String(req.body?.note ?? '').trim()
    const reportedAtLocal = req.body?.reportedAtLocal ? String(req.body.reportedAtLocal).trim() : ''

    if (req.file) {
      uploadedMedia = await uploadImage(req.file.buffer, {
        folder: 'floodwarning-hcmc/alerts',
        mimeType: req.file.mimetype,
      })
    }

    const aiCheck = await evaluateNewFloodAlert({
      lat,
      lng,
      depthCm,
      hasPhoto: Boolean(uploadedMedia?.photoUrl),
      reportedAtLocal,
      gpsLocation,
      userId: req.user._id,
    })

    const alert = await FloodAlert.create({
      userId: req.user._id,
      title,
      startLocation,
      endLocation,
      address,
      roadType,
      depthCm,
      severity,
      note,
      photoUrl: uploadedMedia?.photoUrl ?? null,
      photoPublicId: uploadedMedia?.photoPublicId ?? null,
      gpsLocation,
      reportedAtLocal,
      lat,
      lng,
      path: path.length > 0 ? path : [{ lat, lng }],
      status: 'pending',
      aiCheck,
      ttlMinutes: DEFAULT_TTL_BY_ROAD_TYPE[roadType],
      approvedAt: null,
      expiresAt: null,
    })

    await alert.populate('userId', 'displayName contributorStatus')

    return res.status(201).json({
      alert,
      message: 'Đã tiếp nhận báo cáo ngập. Báo cáo đang ở hàng đợi chờ Điều phối viên duyệt.',
    })
  } catch (error) {
    if (uploadedMedia?.photoPublicId) {
      await deleteImage(uploadedMedia.photoPublicId)
    }
    return next(error)
  }
}

export async function getMyAlerts(req, res, next) {
  try {
    await expireDueAlertsLazy()

    const [alerts, clearances] = await Promise.all([
      FloodAlert.find({ userId: req.user._id }).sort({ createdAt: -1 }),
      ClearanceReport.find({ userId: req.user._id })
        .populate('alertId', 'title address status depthCm severity')
        .sort({ createdAt: -1 }),
    ])

    return res.status(200).json({
      alerts,
      clearances,
      total: alerts.length,
    })
  } catch (error) {
    return next(error)
  }
}

export async function submitClearanceReport(req, res, next) {
  let uploadedMedia = null

  try {
    const { id } = req.params
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Mã điểm ngập không hợp lệ.' })
    }

    await expireDueAlertsLazy()

    const alert = await FloodAlert.findById(id)
    if (!alert) {
      return res.status(404).json({ error: 'Không tìm thấy điểm ngập.' })
    }

    if (alert.status !== 'active') {
      return res.status(400).json({
        error: 'Chỉ có thể gửi báo cáo hết ngập đối với điểm ngập đang hoạt động.',
      })
    }

    const existingReport = await ClearanceReport.findOne({
      alertId: alert._id,
      userId: req.user._id,
      status: { $ne: 'rejected' },
    })
      .select('_id')
      .lean()

    if (existingReport) {
      return res.status(400).json({
        error: 'Bạn đã gửi báo cáo hết ngập cho tuyến đường này trước đó.',
      })
    }

    if (req.file) {
      uploadedMedia = await uploadImage(req.file.buffer, {
        folder: 'floodwarning-hcmc/clearances',
        mimeType: req.file.mimetype,
      })
    }

    const now = new Date()
    const note = String(req.body?.note ?? '').trim()
    const reportedAtLocal = req.body?.reportedAtLocal ? String(req.body.reportedAtLocal).trim() : ''

    const aiCheck = evaluateClearanceReport({
      alert,
      hasPhoto: Boolean(uploadedMedia?.photoUrl),
      reportedAtLocal,
      now,
    })

    const isModerator = ['moderator', 'admin'].includes(req.user.role)
    const clearanceReport = await ClearanceReport.create({
      alertId: alert._id,
      userId: req.user._id,
      note,
      photoUrl: uploadedMedia?.photoUrl ?? null,
      photoPublicId: uploadedMedia?.photoPublicId ?? null,
      reportedAtLocal,
      status: isModerator ? 'approved' : 'pending',
      aiCheck,
      ...(isModerator ? { moderatedBy: req.user._id } : {}),
    })

    let alertResolved = false

    if (isModerator) {
      alert.status = 'resolved'
      alert.resolvedAt = now
      alert.moderatedBy = req.user._id
      await alert.save()
      await ClearanceReport.updateMany(
        { alertId: alert._id, status: 'pending' },
        { $set: { status: 'approved', moderatedBy: req.user._id } },
      )
      alertResolved = true
    } else if (!aiCheck.suspicious) {
      const validClearances = await ClearanceReport.find({
        alertId: alert._id,
        status: { $in: ['pending', 'approved'] },
        $or: [{ status: 'approved' }, { 'aiCheck.suspicious': false }],
      })
        .select('_id userId')
        .lean()

      const uniqueUserIds = new Set(validClearances.map((report) => String(report.userId)))
      if (uniqueUserIds.size >= 2) {
        const validIds = validClearances.map((report) => report._id)
        await ClearanceReport.updateMany(
          { _id: { $in: validIds } },
          { $set: { status: 'approved' } },
        )
        clearanceReport.status = 'approved'
        alert.status = 'resolved'
        alert.resolvedAt = now
        await alert.save()
        alertResolved = true
      }
    }

    const message = alertResolved
      ? 'Điểm ngập đã được xác nhận rút nước và chuyển sang lịch sử.'
      : aiCheck.suspicious
        ? 'Báo cáo hết ngập gửi sớm bất thường nên đã được chuyển vào hàng đợi để Điều phối viên kiểm tra.'
        : 'Đã ghi nhận báo cáo hết ngập. Hệ thống cần thêm 1 người dùng khác hoặc Điều phối viên xác nhận để gỡ cảnh báo.'

    return res.status(201).json({
      clearanceReport,
      alertResolved,
      alert,
      message,
    })
  } catch (error) {
    if (uploadedMedia?.photoPublicId) {
      await deleteImage(uploadedMedia.photoPublicId)
    }
    return next(error)
  }
}
