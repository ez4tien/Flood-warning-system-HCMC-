import type { AccountProfile } from '../features/account/account-data'
import type {
  ClearanceReport,
  Coordinate,
  FloodAlert,
  RoadType,
  Severity,
} from '../features/alerts/alert-data'

const TOKEN_STORAGE_KEY = 'floodwarning_jwt_token'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}

function normalizeAlert(raw: FloodAlert): FloodAlert {
  const legacyTitle = ['Nước đang dâng nhanh', 'Ngập sâu, không thể lưu thông', 'Ngập nhẹ, di chuyển chậm'].includes(raw.title)
  return {
    ...raw,
    title: legacyTitle ? `Mực nước ghi nhận: ${raw.depthCm} cm` : raw.title,
    id: raw.id || String(raw._id || ''),
    path: Array.isArray(raw.path) && raw.path.length > 0 ? raw.path : [{ lat: raw.lat, lng: raw.lng }],
  }
}

function normalizeClearance(raw: ClearanceReport): ClearanceReport {
  return {
    ...raw,
    id: raw.id || String(raw._id || ''),
    alertId:
      raw.alertId && typeof raw.alertId === 'object'
        ? normalizeAlert(raw.alertId as FloodAlert)
        : raw.alertId,
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken()
  const headers = new Headers(init.headers)

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData
  if (!isFormData && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers,
    })
  } catch {
    throw new ApiError('Không thể kết nối tới máy chủ. Vui lòng kiểm tra Backend cổng 4000.', 0)
  }

  const contentType = response.headers.get('content-type') || ''
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null

  if (!response.ok) {
    if (response.status === 401 && path === '/api/auth/me') {
      clearAuthToken()
    }
    const errorMessage =
      (data && typeof data.error === 'string' && data.error)
      || `Yêu cầu thất bại (HTTP ${response.status}).`
    throw new ApiError(errorMessage, response.status)
  }

  return data as T
}

export type AuthResponse = {
  token: string
  user: AccountProfile
}

export const authApi = {
  async register(payload: {
    displayName: string
    email: string
    password: string
    alertDistricts?: string[]
  }): Promise<AuthResponse> {
    const data = await apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    setAuthToken(data.token)
    return data
  },

  async login(payload: { email: string; password: string }): Promise<AuthResponse> {
    const data = await apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    setAuthToken(data.token)
    return data
  },

  async me(): Promise<{ user: AccountProfile }> {
    return apiRequest<{ user: AccountProfile }>('/api/auth/me')
  },

  async updateSettings(payload: {
    displayName?: string
    alertDistricts?: string[]
    currentPassword?: string
    newPassword?: string
  }): Promise<{ user: AccountProfile }> {
    return apiRequest<{ user: AccountProfile }>('/api/auth/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },
}

export type CreateAlertInput = {
  photo?: File | null
  startLocation: string
  endLocation: string
  address: string
  roadType: RoadType
  depthCm: number
  note?: string
  reportedAtLocal: string
  lat: number
  lng: number
  path: Coordinate[]
  gpsLocation?: {
    lat?: number
    lng?: number
    label: string
  } | null
}

export const alertsApi = {
  async list(params: {
    status?: 'active' | 'history'
    severity?: Severity | 'all'
    search?: string
  } = {}): Promise<{ alerts: FloodAlert[]; total: number }> {
    const query = new URLSearchParams()
    query.set('status', params.status || 'active')
    if (params.severity && params.severity !== 'all') {
      query.set('severity', params.severity)
    }
    if (params.search?.trim()) {
      query.set('search', params.search.trim())
    }

    const data = await apiRequest<{ alerts: FloodAlert[]; total: number }>(
      `/api/alerts?${query.toString()}`,
    )
    return {
      alerts: data.alerts.map(normalizeAlert),
      total: data.total,
    }
  },

  async mine(): Promise<{
    alerts: FloodAlert[]
    clearances: ClearanceReport[]
    total: number
  }> {
    const data = await apiRequest<{
      alerts: FloodAlert[]
      clearances: ClearanceReport[]
      total: number
    }>('/api/alerts/mine')

    return {
      alerts: data.alerts.map(normalizeAlert),
      clearances: data.clearances.map(normalizeClearance),
      total: data.total,
    }
  },

  async create(input: CreateAlertInput): Promise<{ alert: FloodAlert; message: string }> {
    const formData = new FormData()
    if (input.photo) {
      formData.append('photo', input.photo)
    }
    formData.append('startLocation', input.startLocation)
    formData.append('endLocation', input.endLocation)
    formData.append('address', input.address)
    formData.append('roadType', input.roadType)
    formData.append('depthCm', String(input.depthCm))
    formData.append('reportedAtLocal', input.reportedAtLocal)
    formData.append('lat', String(input.lat))
    formData.append('lng', String(input.lng))
    formData.append('path', JSON.stringify(input.path))
    if (input.note?.trim()) {
      formData.append('note', input.note.trim())
    }
    if (input.gpsLocation) {
      formData.append('gpsLocation', JSON.stringify(input.gpsLocation))
    }

    const data = await apiRequest<{ alert: FloodAlert; message: string }>('/api/alerts', {
      method: 'POST',
      body: formData,
    })

    return {
      alert: normalizeAlert(data.alert),
      message: data.message,
    }
  },

  async submitClearance(
    alertId: string,
    input: { photo?: File | null; note?: string; reportedAtLocal: string },
  ): Promise<{
    clearanceReport: ClearanceReport
    alertResolved: boolean
    alert: FloodAlert
    message: string
  }> {
    const formData = new FormData()
    if (input.photo) {
      formData.append('photo', input.photo)
    }
    if (input.note?.trim()) {
      formData.append('note', input.note.trim())
    }
    formData.append('reportedAtLocal', input.reportedAtLocal)

    const data = await apiRequest<{
      clearanceReport: ClearanceReport
      alertResolved: boolean
      alert: FloodAlert
      message: string
    }>(`/api/alerts/${encodeURIComponent(alertId)}/clear-report`, {
      method: 'POST',
      body: formData,
    })

    return {
      ...data,
      clearanceReport: normalizeClearance(data.clearanceReport),
      alert: normalizeAlert(data.alert),
    }
  },
}

export type ModerationQueueItem =
  | { queueType: 'alert'; createdAt: string; item: FloodAlert }
  | { queueType: 'clearance'; createdAt: string; item: ClearanceReport }

export type ModerationQueueResponse = {
  queue: ModerationQueueItem[]
  alerts: FloodAlert[]
  clearances: ClearanceReport[]
  counts: {
    total: number
    alerts: number
    clearances: number
  }
}

export const moderationApi = {
  async getQueue(): Promise<ModerationQueueResponse> {
    const data = await apiRequest<ModerationQueueResponse>('/api/moderation/queue')
    return {
      ...data,
      alerts: data.alerts.map(normalizeAlert),
      clearances: data.clearances.map(normalizeClearance),
      queue: data.queue.map((entry) =>
        entry.queueType === 'alert'
          ? { ...entry, item: normalizeAlert(entry.item) }
          : { ...entry, item: normalizeClearance(entry.item) },
      ),
    }
  },

  async moderateAlert(
    alertId: string,
    payload: {
      action: 'approve' | 'reject'
      ttlMinutes?: number
      roadType?: RoadType
      depthCm?: number
      moderationNote?: string
    },
  ): Promise<{ alert: FloodAlert; message: string }> {
    const data = await apiRequest<{ alert: FloodAlert; message: string }>(
      `/api/moderation/alerts/${encodeURIComponent(alertId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    )
    return {
      alert: normalizeAlert(data.alert),
      message: data.message,
    }
  },

  async moderateClearance(
    clearanceId: string,
    payload: { action: 'approve' | 'reject'; moderationNote?: string },
  ): Promise<{
    clearanceReport: ClearanceReport
    alert: FloodAlert | null
    message: string
  }> {
    const data = await apiRequest<{
      clearanceReport: ClearanceReport
      alert: FloodAlert | null
      message: string
    }>(`/api/moderation/clearances/${encodeURIComponent(clearanceId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })

    return {
      clearanceReport: normalizeClearance(data.clearanceReport),
      alert: data.alert ? normalizeAlert(data.alert) : null,
      message: data.message,
    }
  },
}

export type GeocodeApiResponse = {
  label: string
  coordinate: Coordinate
  results: Array<{ label: string; coordinate: Coordinate }>
  fallback: boolean
  fallbackReason?: string
}

export type PlannedRouteItem = {
  id: string
  name: string
  distanceKm: number
  durationMinutes: number
  path: Coordinate[]
  riskLevel?: 'clear' | 'caution' | 'blocked'
}

export type PlanRouteApiResponse = {
  origin: { label: string; coordinate: Coordinate }
  destination: { label: string; coordinate: Coordinate }
  routes: PlannedRouteItem[]
  recommendedRouteId: string | null
  nearbyAlerts: FloodAlert[]
  fallback: boolean
  fallbackReason: string | null
}

export const routesApi = {
  async geocode(query: string): Promise<GeocodeApiResponse> {
    const params = new URLSearchParams({ q: query })
    return apiRequest<GeocodeApiResponse>(`/api/routes/geocode?${params.toString()}`)
  },

  async plan(payload: {
    origin?: string | { label?: string; coordinate: Coordinate }
    destination?: string | { label?: string; coordinate: Coordinate }
    originQuery?: string
    destinationQuery?: string
  }): Promise<PlanRouteApiResponse> {
    const data = await apiRequest<PlanRouteApiResponse>('/api/routes/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    return {
      ...data,
      nearbyAlerts: (data.nearbyAlerts || []).map(normalizeAlert),
    }
  },
}
