import type { Coordinate, FloodAlert } from '../alerts/alert-data'

export type { Coordinate }

export type RouteOption = {
  id: string
  name: string
  distanceKm: number
  durationMinutes: number
  path: Coordinate[]
}

export type QuickRoutePreset = {
  id: string
  shortLabel: string
  origin: string
  originCoord: Coordinate
  destination: string
  destinationCoord: Coordinate
}

export type RouteAssessment = {
  critical: FloodAlert[]
  warnings: FloodAlert[]
  watch: FloodAlert[]
  addedMinutes: number
}

export const QUICK_ROUTE_PRESETS: QuickRoutePreset[] = [
  {
    id: 'nhc-landmark',
    shortLabel: 'Nguyễn Hữu Cảnh → Landmark 81',
    origin: 'Đường Nguyễn Hữu Cảnh, Bình Thạnh',
    originCoord: { lat: 10.790169, lng: 106.718254 },
    destination: 'Landmark 81, Bình Thạnh',
    destinationCoord: { lat: 10.79495, lng: 106.72185 },
  },
  {
    id: 'uvk-miendong',
    shortLabel: 'Ung Văn Khiêm → BX Miền Đông cũ',
    origin: 'Đường Ung Văn Khiêm, Bình Thạnh',
    originCoord: { lat: 10.806005, lng: 106.716054 },
    destination: 'Bến xe Miền Đông cũ, Đinh Bộ Lĩnh',
    destinationCoord: { lat: 10.81462, lng: 106.71127 },
  },
  {
    id: 'xvnt-bachieu',
    shortLabel: 'Xô Viết Nghệ Tĩnh → Chợ Bà Chiểu',
    origin: 'Xô Viết Nghệ Tĩnh, Bình Thạnh',
    originCoord: { lat: 10.798618, lng: 106.711091 },
    destination: 'Chợ Bà Chiểu, Bình Thạnh',
    destinationCoord: { lat: 10.80172, lng: 106.69964 },
  },
]

function project(point: Coordinate, latitudeReference: number) {
  const longitudeScale = 111_320 * Math.cos((latitudeReference * Math.PI) / 180)
  return { x: point.lng * longitudeScale, y: point.lat * 110_540 }
}

function pointToPointMeters(a: Coordinate, b: Coordinate) {
  const refLat = (a.lat + b.lat) / 2
  const pa = project(a, refLat)
  const pb = project(b, refLat)
  return Math.hypot(pa.x - pb.x, pa.y - pb.y)
}

function pointToSegmentDistance(point: Coordinate, start: Coordinate, end: Coordinate) {
  const referenceLatitude = (point.lat + start.lat + end.lat) / 3
  const p = project(point, referenceLatitude)
  const a = project(start, referenceLatitude)
  const b = project(end, referenceLatitude)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const projection =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared))
  return Math.hypot(p.x - (a.x + projection * dx), p.y - (a.y + projection * dy))
}

function orientation(a: Coordinate, b: Coordinate, c: Coordinate) {
  const referenceLatitude = (a.lat + b.lat + c.lat) / 3
  const pa = project(a, referenceLatitude)
  const pb = project(b, referenceLatitude)
  const pc = project(c, referenceLatitude)
  return (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x)
}

function segmentsIntersect(a: Coordinate, b: Coordinate, c: Coordinate, d: Coordinate) {
  const o1 = orientation(a, b, c)
  const o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a)
  const o4 = orientation(c, d, b)
  const epsilon = 1e-8
  const onSegment = (start: Coordinate, point: Coordinate, end: Coordinate) =>
    point.lng >= Math.min(start.lng, end.lng) - epsilon
    && point.lng <= Math.max(start.lng, end.lng) + epsilon
    && point.lat >= Math.min(start.lat, end.lat) - epsilon
    && point.lat <= Math.max(start.lat, end.lat) + epsilon

  if (Math.abs(o1) <= epsilon && onSegment(a, c, b)) return true
  if (Math.abs(o2) <= epsilon && onSegment(a, d, b)) return true
  if (Math.abs(o3) <= epsilon && onSegment(c, a, d)) return true
  if (Math.abs(o4) <= epsilon && onSegment(c, b, d)) return true
  return (o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0)
}

function segmentDistance(a: Coordinate, b: Coordinate, c: Coordinate, d: Coordinate) {
  if (segmentsIntersect(a, b, c, d)) return 0
  return Math.min(
    pointToSegmentDistance(a, c, d),
    pointToSegmentDistance(b, c, d),
    pointToSegmentDistance(c, a, b),
    pointToSegmentDistance(d, a, b),
  )
}

export function distanceToAlert(routePath: Coordinate[], alertPath: Coordinate[]) {
  if (routePath.length === 0 || alertPath.length === 0) {
    return Number.POSITIVE_INFINITY
  }

  if (routePath.length === 1 && alertPath.length === 1) {
    return pointToPointMeters(routePath[0], alertPath[0])
  }

  if (alertPath.length === 1) {
    let min = Number.POSITIVE_INFINITY
    for (let i = 0; i < routePath.length - 1; i += 1) {
      min = Math.min(min, pointToSegmentDistance(alertPath[0], routePath[i], routePath[i + 1]))
    }
    return min
  }

  if (routePath.length === 1) {
    let min = Number.POSITIVE_INFINITY
    for (let j = 0; j < alertPath.length - 1; j += 1) {
      min = Math.min(min, pointToSegmentDistance(routePath[0], alertPath[j], alertPath[j + 1]))
    }
    return min
  }

  let minimum = Number.POSITIVE_INFINITY
  for (let routeIndex = 0; routeIndex < routePath.length - 1; routeIndex += 1) {
    for (let alertIndex = 0; alertIndex < alertPath.length - 1; alertIndex += 1) {
      minimum = Math.min(
        minimum,
        segmentDistance(
          routePath[routeIndex],
          routePath[routeIndex + 1],
          alertPath[alertIndex],
          alertPath[alertIndex + 1],
        ),
      )
    }
  }
  return minimum
}

export function assessRoute(route: RouteOption, activeAlerts: FloodAlert[]): RouteAssessment {
  const assessment: RouteAssessment = { critical: [], warnings: [], watch: [], addedMinutes: 0 }

  activeAlerts.forEach((alert) => {
    const alertGeometry =
      alert.path && alert.path.length > 0 ? alert.path : [{ lat: alert.lat, lng: alert.lng }]
    const distance = distanceToAlert(route.path, alertGeometry)

    if (alert.severity === 'critical' && distance <= 95) {
      assessment.critical.push(alert)
      assessment.addedMinutes += 20
    } else if (alert.severity === 'warning' && distance <= 80) {
      assessment.warnings.push(alert)
      assessment.addedMinutes += 9
    } else if (alert.severity === 'watch' && distance <= 60) {
      assessment.watch.push(alert)
      assessment.addedMinutes += 4
    }
  })

  return assessment
}

export function chooseRecommendedRoute(
  options: RouteOption[],
  activeAlerts: FloodAlert[],
): RouteOption {
  return [...options].sort((a, b) => {
    // Thuật toán né ngập cực đoan: phạt rất nặng tuyến cắt qua điểm ngập critical & warning
    const riskScore = (route: RouteOption) => {
      const assessment = assessRoute(route, activeAlerts)
      const criticalDepthSum = assessment.critical.reduce((sum, item) => sum + item.depthCm, 0)
      const warningDepthSum = assessment.warnings.reduce((sum, item) => sum + item.depthCm, 0)

      return (
        assessment.critical.length * 100_000
        + criticalDepthSum * 200
        + assessment.warnings.length * 12_000
        + warningDepthSum * 50
        + assessment.watch.length * 1_200
        + assessment.addedMinutes
        + route.durationMinutes
      )
    }
    return riskScore(a) - riskScore(b)
  })[0]
}

export function getNearbyAlerts(
  paths: Coordinate[][],
  activeAlerts: FloodAlert[],
  radiusMeters = 550,
): FloodAlert[] {
  return activeAlerts.filter((alert) => {
    const alertGeometry =
      alert.path && alert.path.length > 0 ? alert.path : [{ lat: alert.lat, lng: alert.lng }]
    return paths.some((path) => distanceToAlert(path, alertGeometry) <= radiusMeters)
  })
}
