export type Severity = 'critical' | 'warning' | 'watch'

export type FloodAlert = {
  id: number
  title: string
  address: string
  severity: Severity
  depth: number
  updated: string
  lat: number
  lng: number
  path: { lat: number; lng: number }[]
}

export const alerts: FloodAlert[] = [
  {
    id: 1,
    title: 'Ngập sâu, không thể lưu thông',
    address: 'Đường Nguyễn Hữu Cảnh, Bình Thạnh',
    severity: 'critical',
    depth: 48,
    updated: '2 phút trước',
    lat: 10.790836,
    lng: 106.718254,
    path: [
      { lat: 10.788788, lng: 106.718103 },
      { lat: 10.78886, lng: 106.718404 },
      { lat: 10.789062, lng: 106.718286 },
      { lat: 10.789237, lng: 106.718184 },
      { lat: 10.789275, lng: 106.718162 },
      { lat: 10.789483, lng: 106.718041 },
      { lat: 10.789614, lng: 106.717963 },
      { lat: 10.789995, lng: 106.717738 },
      { lat: 10.790062, lng: 106.717804 },
      { lat: 10.790167, lng: 106.717896 },
      { lat: 10.790259, lng: 106.71796 },
      { lat: 10.790408, lng: 106.718059 },
      { lat: 10.790636, lng: 106.718179 },
      { lat: 10.790836, lng: 106.718254 },
      { lat: 10.791026, lng: 106.718306 },
      { lat: 10.7912, lng: 106.718325 },
      { lat: 10.791269, lng: 106.718328 },
      { lat: 10.791431, lng: 106.718343 },
      { lat: 10.791564, lng: 106.718346 },
      { lat: 10.791973, lng: 106.718356 },
      { lat: 10.792784, lng: 106.718379 },
    ],
  },
  {
    id: 2,
    title: 'Nước đang dâng nhanh',
    address: 'Ung Văn Khiêm, Bình Thạnh',
    severity: 'warning',
    depth: 31,
    updated: '5 phút trước',
    lat: 10.806293,
    lng: 106.716054,
    path: [
      { lat: 10.803295, lng: 106.71583 },
      { lat: 10.804326, lng: 106.715886 },
      { lat: 10.80539, lng: 106.715938 },
      { lat: 10.805849, lng: 106.715969 },
      { lat: 10.806293, lng: 106.716054 },
      { lat: 10.806807, lng: 106.716159 },
      { lat: 10.807628, lng: 106.716367 },
      { lat: 10.808246, lng: 106.71655 },
    ],
  },
  {
    id: 3,
    title: 'Ngập nhẹ, di chuyển chậm',
    address: 'Xô Viết Nghệ Tĩnh, Bình Thạnh',
    severity: 'watch',
    depth: 16,
    updated: '8 phút trước',
    lat: 10.798618,
    lng: 106.711091,
    path: [
      { lat: 10.796003, lng: 106.71024 },
      { lat: 10.796315, lng: 106.710368 },
      { lat: 10.796643, lng: 106.710495 },
      { lat: 10.796981, lng: 106.710628 },
      { lat: 10.797381, lng: 106.710784 },
      { lat: 10.797790, lng: 106.710899 },
      { lat: 10.798323, lng: 106.71104 },
      { lat: 10.798618, lng: 106.711091 },
      { lat: 10.798807, lng: 106.711109 },
      { lat: 10.799392, lng: 106.711163 },
      { lat: 10.799871, lng: 106.71122 },
      { lat: 10.800109, lng: 106.711241 },
      { lat: 10.800442, lng: 106.711285 },
      { lat: 10.80076, lng: 106.711316 },
      { lat: 10.80081, lng: 106.71132 },
    ],
  },
]

export const severityMeta: Record<Severity, { label: string; color: string }> = {
  critical: { label: 'Nguy hiểm', color: '#e3382f' },
  warning: { label: 'Cảnh báo', color: '#f18b2b' },
  watch: { label: 'Theo dõi', color: '#f3bd35' },
}
