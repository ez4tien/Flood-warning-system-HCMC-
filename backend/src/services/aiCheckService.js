import FloodAlert from '../models/FloodAlert.js'

export const HCMC_BOUNDS = {
  minLat: 10.34,
  maxLat: 11.18,
  minLng: 106.34,
  maxLng: 107.05,
}

const FLAG_LABELS = {
  OUTSIDE_HCMC_BOUNDS: 'Tọa độ nằm ngoài phạm vi TP.HCM',
  MISSING_PHOTO: 'Chưa có ảnh hiện trường',
  GPS_DISTANCE_MISMATCH: 'Vị trí GPS lệch xa điểm báo cáo (>3km)',
  INVALID_LOCAL_TIME: 'Thời gian thiết bị không hợp lệ hoặc bị thiếu',
  FUTURE_LOCAL_TIMESTAMP: 'Thời gian thiết bị vượt trước giờ máy chủ',
  LOCAL_TIME_SKEW_HIGH: 'Thời gian thiết bị lệch >60 phút so với máy chủ',
  LOCAL_TIME_SKEW_MODERATE: 'Thời gian thiết bị lệch >20 phút so với máy chủ',
  DUPLICATE_USER_SPAM_150M: 'Cùng tài khoản gửi trùng trong bán kính 150m (10 phút qua)',
  SPAM_BURST_150M: 'Nhiều báo cáo dồn dập trong bán kính 150m (10 phút qua)',
  NEARBY_RECENT_REPORT_150M: 'Đã có báo cáo gần đây trong bán kính 150m',
  EXTREME_DEPTH_ANOMALY: 'Mực nước rất cao (>=75cm), cần đối chiếu kỹ ảnh hiện trường',
  HIGH_DEPTH_WITHOUT_PHOTO: 'Báo ngập sâu (>=45cm) nhưng không có ảnh minh chứng',
  DEPTH_CONFLICT_NEARBY: 'Độ sâu chênh lệch lớn (>=35cm) so với báo cáo lân cận',
}

export function haversineMeters(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const earthRadius = 6_371_000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function isWithinHcmcBounds(lat, lng) {
  return (
    typeof lat === 'number'
    && typeof lng === 'number'
    && !Number.isNaN(lat)
    && !Number.isNaN(lng)
    && lat >= HCMC_BOUNDS.minLat
    && lat <= HCMC_BOUNDS.maxLat
    && lng >= HCMC_BOUNDS.minLng
    && lng <= HCMC_BOUNDS.maxLng
  )
}

export async function evaluateNewFloodAlert({
  lat,
  lng,
  depthCm,
  hasPhoto,
  reportedAtLocal,
  gpsLocation,
  userId,
  now = new Date(),
}) {
  let score = 100
  const flags = []
  const addFlag = (flag, penalty) => {
    if (!flags.includes(flag)) {
      flags.push(flag)
      score -= penalty
    }
  }

  // 1. Kiểm tra tọa độ trong bounding box TP.HCM
  if (!isWithinHcmcBounds(lat, lng)) {
    addFlag('OUTSIDE_HCMC_BOUNDS', 45)
  }

  // 2. Kiểm tra ảnh hiện trường
  if (!hasPhoto) {
    addFlag('MISSING_PHOTO', 25)
  }

  // 3. Đối chiếu GPS thực tế (nếu có gửi kèm)
  if (
    gpsLocation
    && typeof gpsLocation.lat === 'number'
    && typeof gpsLocation.lng === 'number'
    && !Number.isNaN(gpsLocation.lat)
    && !Number.isNaN(gpsLocation.lng)
  ) {
    const gpsDiffMeters = haversineMeters({ lat, lng }, gpsLocation)
    if (gpsDiffMeters > 3000) {
      addFlag('GPS_DISTANCE_MISMATCH', 15)
    }
  }

  // 4. Kiểm tra độ lệch thời gian local với giờ server
  if (!reportedAtLocal) {
    addFlag('INVALID_LOCAL_TIME', 10)
  } else {
    const parsedLocal = new Date(reportedAtLocal)
    if (Number.isNaN(parsedLocal.getTime())) {
      addFlag('INVALID_LOCAL_TIME', 10)
    } else {
      const diffMinutes = (parsedLocal.getTime() - now.getTime()) / 60_000
      const absDiffMinutes = Math.abs(diffMinutes)
      if (diffMinutes > 5) {
        addFlag('FUTURE_LOCAL_TIMESTAMP', 25)
      } else if (absDiffMinutes > 60) {
        addFlag('LOCAL_TIME_SKEW_HIGH', 20)
      } else if (absDiffMinutes > 20) {
        addFlag('LOCAL_TIME_SKEW_MODERATE', 10)
      }
    }
  }

  // 5. Kiểm tra trùng lặp / spam trong bán kính 150m trong 10 phút gần nhất
  const tenMinutesAgo = new Date(now.getTime() - 10 * 60_000)
  const recentAlerts = await FloodAlert.find({
    createdAt: { $gte: tenMinutesAgo },
    status: { $in: ['pending', 'active'] },
  })
    .select('userId lat lng depthCm')
    .lean()

  const nearbyRecent = recentAlerts.filter(
    (item) => haversineMeters({ lat, lng }, { lat: item.lat, lng: item.lng }) <= 150,
  )

  if (nearbyRecent.length > 0) {
    const sameUserSubmitted =
      userId && nearbyRecent.some((item) => String(item.userId) === String(userId))

    if (sameUserSubmitted) {
      addFlag('DUPLICATE_USER_SPAM_150M', 35)
    } else if (nearbyRecent.length >= 3) {
      addFlag('SPAM_BURST_150M', 30)
    } else {
      addFlag('NEARBY_RECENT_REPORT_150M', 15)
    }

    const hasDepthConflict = nearbyRecent.some(
      (item) => Math.abs(Number(item.depthCm) - Number(depthCm)) >= 35,
    )
    if (hasDepthConflict) {
      addFlag('DEPTH_CONFLICT_NEARBY', 15)
    }
  }

  // 6. Kiểm tra độ sâu bất thường
  if (depthCm >= 75) {
    addFlag('EXTREME_DEPTH_ANOMALY', 20)
  } else if (depthCm >= 45 && !hasPhoto) {
    addFlag('HIGH_DEPTH_WITHOUT_PHOTO', 15)
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)))
  const summary =
    flags.length === 0
      ? `Độ tin cậy cao (${finalScore}/100): Tọa độ hợp lệ tại TP.HCM, có ảnh hiện trường, thời gian đồng bộ.`
      : `Điểm tin cậy ${finalScore}/100 · Lưu ý: ${flags.map((flag) => FLAG_LABELS[flag] || flag).join('; ')}.`

  return {
    score: finalScore,
    flags,
    summary,
    checkedAt: now,
  }
}

export function evaluateClearanceReport({
  alert,
  hasPhoto,
  reportedAtLocal,
  now = new Date(),
}) {
  const startedAt = new Date(alert.approvedAt || alert.createdAt || now)
  const elapsedMinutes = (now.getTime() - startedAt.getTime()) / 60_000

  let score = hasPhoto ? 92 : 78
  let suspicious = false
  const reasons = []

  if (elapsedMinutes < 15) {
    suspicious = true
    score -= 45
    reasons.push(
      `Điểm ngập mới ghi nhận ${Math.max(0, Math.round(elapsedMinutes))} phút (< 15 phút), cần Moderator kiểm tra chống báo giả.`,
    )
  }

  if (Number(alert.depthCm) > 35 && elapsedMinutes < 30) {
    suspicious = true
    score -= 40
    reasons.push(
      `Mực nước sâu (${alert.depthCm}cm > 35cm) nhưng báo rút sau ${Math.max(0, Math.round(elapsedMinutes))} phút (< 30 phút).`,
    )
  }

  if (reportedAtLocal) {
    const parsedLocal = new Date(reportedAtLocal)
    if (Number.isNaN(parsedLocal.getTime())) {
      score -= 10
      reasons.push('Thời gian trên thiết bị không hợp lệ.')
    } else {
      const diffMinutes = (parsedLocal.getTime() - now.getTime()) / 60_000
      if (diffMinutes > 5 || Math.abs(diffMinutes) > 60) {
        suspicious = true
        score -= 20
        reasons.push('Thời gian thiết bị lệch bất thường so với giờ máy chủ.')
      }
    }
  }

  if (!hasPhoto) {
    reasons.push('Báo cáo không kèm ảnh hiện trường sau khi nước rút.')
  }

  if (reasons.length === 0) {
    reasons.push(
      `Thời gian rút nước hợp lý (${Math.round(elapsedMinutes)} phút sau khi ghi nhận) và có ảnh đối chiếu.`,
    )
  }

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    suspicious,
    reason: reasons.join(' '),
  }
}
