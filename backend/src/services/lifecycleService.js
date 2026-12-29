import mongoose from 'mongoose'
import ClearanceReport from '../models/ClearanceReport.js'
import FloodAlert from '../models/FloodAlert.js'
import { deleteImage } from './storageService.js'

let intervalHandle = null
let sweepInProgress = false

export async function expireDueAlertsLazy(now = new Date()) {
  if (mongoose.connection.readyState !== 1) return 0

  const result = await FloodAlert.updateMany(
    {
      status: 'active',
      expiresAt: { $ne: null, $lte: now },
    },
    {
      $set: { status: 'expired' },
    },
  )

  return result.modifiedCount || 0
}

export async function cleanupMediaRetention(now = new Date()) {
  if (mongoose.connection.readyState !== 1) return { alertsCleaned: 0, clearancesCleaned: 0 }

  const retentionHours = Math.max(1, Number(process.env.IMAGE_RETENTION_HOURS) || 24)
  const retentionCutoff = new Date(now.getTime() - retentionHours * 3_600_000)

  const staleAlerts = await FloodAlert.find({
    photoPublicId: { $nin: [null, ''] },
    $or: [
      { status: 'rejected' },
      {
        status: 'resolved',
        $or: [
          { resolvedAt: { $lte: retentionCutoff } },
          { resolvedAt: null, createdAt: { $lte: retentionCutoff } },
        ],
      },
      {
        status: 'expired',
        $or: [
          { expiresAt: { $lte: retentionCutoff } },
          { expiresAt: null, createdAt: { $lte: retentionCutoff } },
        ],
      },
    ],
  }).select('_id photoPublicId')

  let alertsCleaned = 0
  for (const alert of staleAlerts) {
    await deleteImage(alert.photoPublicId)
    await FloodAlert.updateOne(
      { _id: alert._id },
      { $set: { photoUrl: null, photoPublicId: null } },
    )
    alertsCleaned += 1
  }

  const staleClearances = await ClearanceReport.find({
    photoPublicId: { $nin: [null, ''] },
    $or: [
      { status: 'rejected' },
      { status: 'approved', createdAt: { $lte: retentionCutoff } },
    ],
  }).select('_id photoPublicId')

  let clearancesCleaned = 0
  for (const clearance of staleClearances) {
    await deleteImage(clearance.photoPublicId)
    await ClearanceReport.updateOne(
      { _id: clearance._id },
      { $set: { photoUrl: null, photoPublicId: null } },
    )
    clearancesCleaned += 1
  }

  return { alertsCleaned, clearancesCleaned }
}

export async function runLifecycleSweep() {
  if (sweepInProgress || mongoose.connection.readyState !== 1) return
  sweepInProgress = true

  try {
    const now = new Date()
    const expiredCount = await expireDueAlertsLazy(now)
    const { alertsCleaned, clearancesCleaned } = await cleanupMediaRetention(now)

    if (expiredCount > 0 || alertsCleaned > 0 || clearancesCleaned > 0) {
      console.log(
        `[Lifecycle] Chuyển expired: ${expiredCount} điểm | Dọn ảnh: ${alertsCleaned} cảnh báo, ${clearancesCleaned} báo rút nước`,
      )
    }
  } catch (error) {
    console.error('[Lifecycle] Lỗi khi quét vòng đời tự động:', error.message)
  } finally {
    sweepInProgress = false
  }
}

export function startLifecycleWorker(intervalMs = 60_000) {
  if (intervalHandle) return intervalHandle

  runLifecycleSweep()
  intervalHandle = setInterval(runLifecycleSweep, intervalMs)
  if (typeof intervalHandle.unref === 'function') {
    intervalHandle.unref()
  }
  return intervalHandle
}

export function stopLifecycleWorker() {
  if (intervalHandle) {
    clearInterval(intervalHandle)
    intervalHandle = null
  }
}
