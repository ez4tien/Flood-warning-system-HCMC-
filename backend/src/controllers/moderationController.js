import mongoose from 'mongoose'
import ClearanceReport from '../models/ClearanceReport.js'
import FloodAlert, {
  computeSeverity,
  DEFAULT_TTL_BY_ROAD_TYPE,
} from '../models/FloodAlert.js'
import { expireDueAlertsLazy } from '../services/lifecycleService.js'
import { deleteImage } from '../services/storageService.js'

const VALID_ROAD_TYPES = new Set(['major', 'standard', 'alley'])

export async function getModerationQueue(_req, res, next) {
  try {
    await expireDueAlertsLazy()

    // Sắp xếp nghiêm ngặt First Come First Serve (createdAt: 1)
    const [pendingAlerts, pendingClearances] = await Promise.all([
      FloodAlert.find({ status: 'pending' })
        .populate('userId', 'displayName email contributorStatus')
        .sort({ createdAt: 1 }),
      ClearanceReport.find({ status: 'pending' })
        .populate('userId', 'displayName email contributorStatus')
        .populate('alertId')
        .sort({ createdAt: 1 }),
    ])

    const queue = [
      ...pendingAlerts.map((alert) => ({
        queueType: 'alert',
        createdAt: alert.createdAt,
        item: alert,
      })),
      ...pendingClearances.map((clearance) => ({
        queueType: 'clearance',
        createdAt: clearance.createdAt,
        item: clearance,
      })),
    ].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

    return res.status(200).json({
      queue,
      alerts: pendingAlerts,
      clearances: pendingClearances,
      counts: {
        total: queue.length,
        alerts: pendingAlerts.length,
        clearances: pendingClearances.length,
      },
    })
  } catch (error) {
    return next(error)
  }
}

export async function moderateAlert(req, res, next) {
  try {
    const { id } = req.params
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Mã báo cáo ngập không hợp lệ.' })
    }

    const action = String(req.body?.action ?? '').trim().toLowerCase()
    if (action !== 'approve' && action !== 'reject') {
      return res.status(400).json({
        error: 'Hành động duyệt (action) không hợp lệ. Chỉ chấp nhận approve hoặc reject.',
      })
    }

    const alert = await FloodAlert.findById(id)
    if (!alert) {
      return res.status(404).json({ error: 'Không tìm thấy báo cáo ngập.' })
    }

    if (alert.status !== 'pending') {
      return res.status(400).json({
        error: `Báo cáo này đã ở trạng thái "${alert.status}", không thể duyệt lại.`,
      })
    }

    const moderationNote = req.body?.moderationNote ? String(req.body.moderationNote).trim() : ''

    if (action === 'approve') {
      if (req.body?.roadType !== undefined) {
        const nextRoadType = String(req.body.roadType).trim()
        if (!VALID_ROAD_TYPES.has(nextRoadType)) {
          return res.status(400).json({
            error: 'Cấp đường (roadType) không hợp lệ (major, standard, alley).',
          })
        }
        alert.roadType = nextRoadType
      }

      if (req.body?.depthCm !== undefined) {
        const nextDepth = Number(req.body.depthCm)
        if (Number.isNaN(nextDepth) || nextDepth < 5 || nextDepth > 100) {
          return res.status(400).json({ error: 'Mực nước (depthCm) phải từ 5cm đến 100cm.' })
        }
        alert.depthCm = nextDepth
        alert.severity = computeSeverity(nextDepth)
      }

      let ttlMinutes = alert.ttlMinutes
      if (req.body?.ttlMinutes !== undefined) {
        const parsedTtl = Number(req.body.ttlMinutes)
        if (Number.isNaN(parsedTtl) || parsedTtl < 5 || parsedTtl > 1440) {
          return res.status(400).json({
            error: 'Thời hạn hiệu lực (ttlMinutes) phải từ 5 đến 1440 phút.',
          })
        }
        ttlMinutes = Math.round(parsedTtl)
      } else if (req.body?.roadType !== undefined) {
        ttlMinutes = DEFAULT_TTL_BY_ROAD_TYPE[alert.roadType]
      } else if (!ttlMinutes) {
        ttlMinutes = DEFAULT_TTL_BY_ROAD_TYPE[alert.roadType] || 75
      }

      if (req.body?.title) {
        alert.title = String(req.body.title).trim()
      }
      if (req.body?.address) {
        alert.address = String(req.body.address).trim()
      }

      const now = new Date()
      alert.ttlMinutes = ttlMinutes
      alert.status = 'active'
      alert.approvedAt = now
      alert.expiresAt = new Date(now.getTime() + ttlMinutes * 60_000)
      alert.moderatedBy = req.user._id
      alert.moderationNote = moderationNote
      await alert.save()

      return res.status(200).json({
        alert,
        message: `Đã duyệt điểm ngập (hiệu lực ${ttlMinutes} phút).`,
      })
    }

    // action === 'reject': xóa ảnh Cloudinary ngay lập tức
    if (alert.photoPublicId) {
      await deleteImage(alert.photoPublicId)
      alert.photoUrl = null
      alert.photoPublicId = null
    }

    alert.status = 'rejected'
    alert.moderatedBy = req.user._id
    alert.moderationNote = moderationNote
    await alert.save()

    return res.status(200).json({
      alert,
      message: 'Đã từ chối báo cáo ngập và dọn xóa ảnh đính kèm.',
    })
  } catch (error) {
    return next(error)
  }
}

export async function moderateClearance(req, res, next) {
  try {
    const { id } = req.params
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Mã báo cáo hết ngập không hợp lệ.' })
    }

    const action = String(req.body?.action ?? '').trim().toLowerCase()
    if (action !== 'approve' && action !== 'reject') {
      return res.status(400).json({
        error: 'Hành động duyệt (action) không hợp lệ. Chỉ chấp nhận approve hoặc reject.',
      })
    }

    const clearance = await ClearanceReport.findById(id)
    if (!clearance) {
      return res.status(404).json({ error: 'Không tìm thấy báo cáo hết ngập.' })
    }

    if (clearance.status !== 'pending') {
      return res.status(400).json({
        error: `Báo cáo hết ngập này đã ở trạng thái "${clearance.status}".`,
      })
    }

    const moderationNote = req.body?.moderationNote ? String(req.body.moderationNote).trim() : ''
    const alert = await FloodAlert.findById(clearance.alertId)

    if (action === 'approve') {
      const now = new Date()
      clearance.status = 'approved'
      clearance.moderatedBy = req.user._id
      clearance.moderationNote = moderationNote
      await clearance.save()

      if (alert && alert.status === 'active') {
        alert.status = 'resolved'
        alert.resolvedAt = now
        alert.moderatedBy = req.user._id
        await alert.save()

        await ClearanceReport.updateMany(
          { alertId: alert._id, status: 'pending' },
          { $set: { status: 'approved', moderatedBy: req.user._id } },
        )
      }

      return res.status(200).json({
        clearanceReport: clearance,
        alert,
        message: 'Đã xác nhận rút nước và chuyển điểm ngập sang lịch sử.',
      })
    }

    // action === 'reject': xóa ảnh đính kèm ngay lập tức
    if (clearance.photoPublicId) {
      await deleteImage(clearance.photoPublicId)
      clearance.photoUrl = null
      clearance.photoPublicId = null
    }

    clearance.status = 'rejected'
    clearance.moderatedBy = req.user._id
    clearance.moderationNote = moderationNote
    await clearance.save()

    return res.status(200).json({
      clearanceReport: clearance,
      alert,
      message: 'Đã từ chối báo cáo hết ngập.',
    })
  } catch (error) {
    return next(error)
  }
}
