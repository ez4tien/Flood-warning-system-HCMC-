export type Severity = 'critical' | 'warning' | 'watch'

export type RoadType = 'major' | 'standard' | 'alley'

export type AlertStatus = 'pending' | 'active' | 'resolved' | 'expired' | 'rejected'

export type ClearanceStatus = 'pending' | 'approved' | 'rejected'

export type Coordinate = {
  lat: number
  lng: number
}

export type GpsLocation = {
  lat?: number
  lng?: number
  label: string
}

export type AlertAiCheck = {
  score: number
  flags: string[]
  summary: string
  checkedAt: string | null
}

export type AlertAuthor = {
  _id?: string
  id?: string
  displayName: string
  email?: string
  contributorStatus?: 'verified' | 'unverified' | 'under-review'
}

export type FloodAlert = {
  id: string
  _id?: string
  userId: string | AlertAuthor
  title: string
  startLocation: string
  endLocation: string
  address: string
  roadType: RoadType
  depthCm: number
  severity: Severity
  note: string
  photoUrl: string | null
  photoPublicId?: string | null
  gpsLocation: GpsLocation | null
  reportedAtLocal: string
  lat: number
  lng: number
  path: Coordinate[]
  status: AlertStatus
  aiCheck: AlertAiCheck
  ttlMinutes: number
  approvedAt: string | null
  expiresAt: string | null
  resolvedAt: string | null
  moderatedBy: string | null
  moderationNote: string
  createdAt: string
}

export type ClearanceAiCheck = {
  score: number
  suspicious: boolean
  reason: string
}

export type ClearanceReport = {
  id: string
  _id?: string
  alertId: string | FloodAlert
  userId: string | AlertAuthor
  note: string
  photoUrl: string | null
  photoPublicId?: string | null
  reportedAtLocal: string
  status: ClearanceStatus
  aiCheck: ClearanceAiCheck
  moderatedBy: string | null
  moderationNote: string
  createdAt: string
}

export const severityMeta: Record<Severity, { label: string; color: string; bg: string }> = {
  critical: { label: 'Nguy hiểm', color: '#d93025', bg: '#fdeceb' },
  warning: { label: 'Cảnh báo', color: '#e07a16', bg: '#fef3d6' },
  watch: { label: 'Theo dõi', color: '#c49000', bg: '#fef8e1' },
}

export const roadTypeMeta: Record<
  RoadType,
  { label: string; shortLabel: string; defaultTtlMinutes: number; description: string }
> = {
  major: {
    label: 'Trục đường chính / Quốc lộ',
    shortLabel: 'Trục chính',
    defaultTtlMinutes: 45,
    description: 'Cống lớn thoát nước nhanh · hiệu lực mặc định ~45 phút',
  },
  standard: {
    label: 'Đường phố tiêu chuẩn',
    shortLabel: 'Đường phố',
    defaultTtlMinutes: 75,
    description: 'Thoát nước trung bình · hiệu lực mặc định ~75 phút',
  },
  alley: {
    label: 'Hẻm / Khu dân cư trũng',
    shortLabel: 'Hẻm dân cư',
    defaultTtlMinutes: 120,
    description: 'Thoát nước chậm khi triều cường · hiệu lực mặc định ~120 phút',
  },
}

export const alertStatusMeta: Record<
  AlertStatus,
  { label: string; tone: 'pending' | 'active' | 'history' | 'rejected' }
> = {
  pending: { label: 'Chờ duyệt', tone: 'pending' },
  active: { label: 'Đang ngập', tone: 'active' },
  resolved: { label: 'Đã hết ngập', tone: 'history' },
  expired: { label: 'Hết hiệu lực', tone: 'history' },
  rejected: { label: 'Từ chối', tone: 'rejected' },
}

export function computeSeverityFromDepth(depthCm: number): Severity {
  if (depthCm >= 40) return 'critical'
  if (depthCm >= 20) return 'warning'
  return 'watch'
}

export function getDepthImpactLabel(depthCm: number): string {
  if (depthCm < 15) {
    return 'Ngập mắt cá chân · Xe máy qua lại chậm'
  }
  if (depthCm < 20) {
    return 'Ngập bàn chân / mép vành xe · Cần giữ đều ga'
  }
  if (depthCm <= 35) {
    return 'Ngập nửa bánh / ống pô · Xe tay ga dễ hụt hơi'
  }
  if (depthCm < 40) {
    return 'Ngập sát lốc máy · Hạn chế tối đa đi vào'
  }
  return 'Ngập yên / lốc máy · Nguy cơ chết máy rất cao'
}

export function formatRelativeTime(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Vừa cập nhật'
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return 'Vừa cập nhật'

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diffSeconds < 60) return 'Vừa xong'
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes} phút trước`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} giờ trước`
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatDateTimeVi(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return isoDate
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

export function formatRemainingCountdown(expiresAt: string | null | undefined, nowMs = Date.now()): {
  expired: boolean
  text: string
} {
  if (!expiresAt) return { expired: false, text: 'Chưa đặt thời hạn' }
  const targetMs = new Date(expiresAt).getTime()
  if (Number.isNaN(targetMs)) return { expired: false, text: 'Không xác định' }

  const remainingSeconds = Math.floor((targetMs - nowMs) / 1000)
  if (remainingSeconds <= 0) {
    return { expired: true, text: 'Đã hết thời hạn hiệu lực' }
  }

  const hours = Math.floor(remainingSeconds / 3600)
  const minutes = Math.floor((remainingSeconds % 3600) / 60)
  const seconds = remainingSeconds % 60

  if (hours > 0) {
    return { expired: false, text: `Còn ${hours} giờ ${minutes} phút` }
  }
  if (minutes > 0) {
    return { expired: false, text: `Còn ${minutes} phút ${seconds.toString().padStart(2, '0')} giây` }
  }
  return { expired: false, text: `Còn ${seconds} giây` }
}
