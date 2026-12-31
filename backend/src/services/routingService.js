const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving'
const REQUEST_TIMEOUT_MS = 6500

const HCMC_FALLBACK_PLACES = [
  { keywords: ['nguyen huu canh', 'nguyễn hữu cảnh'], label: 'Đường Nguyễn Hữu Cảnh, Bình Thạnh, TP.HCM', coordinate: { lat: 10.790836, lng: 106.718254 } },
  { keywords: ['landmark 81', 'vinhomes central park'], label: 'Landmark 81, Bình Thạnh, TP.HCM', coordinate: { lat: 10.7945, lng: 106.7218 } },
  { keywords: ['van khoa', 'vạn khoa', 'dien bien phu', 'điện biên phủ'], label: 'Ngã tư Hàng Xanh / Điện Biên Phủ, Bình Thạnh, TP.HCM', coordinate: { lat: 10.8012, lng: 106.7114 } },
  { keywords: ['ung van khiem', 'ung văn khiêm'], label: 'Đường Ung Văn Khiêm, Bình Thạnh, TP.HCM', coordinate: { lat: 10.806293, lng: 106.716054 } },
  { keywords: ['ben xe mien dong', 'bến xe miền đông'], label: 'Bến xe Miền Đông cũ, Bình Thạnh, TP.HCM', coordinate: { lat: 10.8146, lng: 106.7081 } },
  { keywords: ['xo viet nghe tinh', 'xô viết nghệ tĩnh'], label: 'Đường Xô Viết Nghệ Tĩnh, Bình Thạnh, TP.HCM', coordinate: { lat: 10.798618, lng: 106.711091 } },
  { keywords: ['cho ba chieu', 'chợ bà chiểu', 'ba chieu'], label: 'Chợ Bà Chiểu, Bình Thạnh, TP.HCM', coordinate: { lat: 10.8152, lng: 106.6967 } },
  { keywords: ['ben thanh', 'bến thành', 'quan 1', 'quận 1'], label: 'Chợ Bến Thành, Quận 1, TP.HCM', coordinate: { lat: 10.7725, lng: 106.698 } },
  { keywords: ['thao dien', 'thảo điền'], label: 'Thảo Điền, TP. Thủ Đức, TP.HCM', coordinate: { lat: 10.8038, lng: 106.7364 } },
  { keywords: ['nguyen van linh', 'nguyễn văn linh', 'quan 7', 'quận 7'], label: 'Đại lộ Nguyễn Văn Linh, Quận 7, TP.HCM', coordinate: { lat: 10.7294, lng: 106.7072 } },
]

function normalizeText(text = '') {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim()
}

function lookupFallbackPlace(query) {
  const normalized = normalizeText(query)
  if (!normalized) return null

  return (
    HCMC_FALLBACK_PLACES.find((place) =>
      place.keywords.some((keyword) => {
        const cleanKeyword = normalizeText(keyword)
        return normalized.includes(cleanKeyword) || cleanKeyword.includes(normalized)
      }),
    ) || null
  )
}

function project(point, latitudeReference) {
  const longitudeScale = 111_320 * Math.cos((latitudeReference * Math.PI) / 180)
  return { x: point.lng * longitudeScale, y: point.lat * 110_540 }
}

function pointToSegmentDistance(point, start, end) {
  const refLat = (point.lat + start.lat + end.lat) / 3
  const p = project(point, refLat)
  const a = project(start, refLat)
  const b = project(end, refLat)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function orientation(a, b, c) {
  const refLat = (a.lat + b.lat + c.lat) / 3
  const pa = project(a, refLat)
  const pb = project(b, refLat)
  const pc = project(c, refLat)
  return (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x)
}

function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c)
  const o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a)
  const o4 = orientation(c, d, b)
  const eps = 1e-8
  const onSegment = (start, point, end) =>
    point.lng >= Math.min(start.lng, end.lng) - eps
    && point.lng <= Math.max(start.lng, end.lng) + eps
    && point.lat >= Math.min(start.lat, end.lat) - eps
    && point.lat <= Math.max(start.lat, end.lat) + eps

  if (Math.abs(o1) <= eps && onSegment(a, c, b)) return true
  if (Math.abs(o2) <= eps && onSegment(a, d, b)) return true
  if (Math.abs(o3) <= eps && onSegment(c, a, d)) return true
  if (Math.abs(o4) <= eps && onSegment(c, b, d)) return true
  return (o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0)
}

function segmentsDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0
  return Math.min(
    pointToSegmentDistance(a, c, d),
    pointToSegmentDistance(b, c, d),
    pointToSegmentDistance(c, a, b),
    pointToSegmentDistance(d, a, b),
  )
}

export function distanceToAlertPath(routePath, alert) {
  const alertPath =
    Array.isArray(alert.path) && alert.path.length > 0
      ? alert.path
      : [{ lat: alert.lat, lng: alert.lng }]

  if (!Array.isArray(routePath) || routePath.length === 0) {
    return Number.POSITIVE_INFINITY
  }

  if (routePath.length === 1 || alertPath.length === 1) {
    const point = routePath.length === 1 ? routePath[0] : alertPath[0]
    const line = routePath.length === 1 ? alertPath : routePath
    if (line.length === 1) return pointToSegmentDistance(point, line[0], line[0])
    let min = Number.POSITIVE_INFINITY
    for (let i = 1; i < line.length; i += 1) {
      min = Math.min(min, pointToSegmentDistance(point, line[i - 1], line[i]))
    }
    return min
  }

  let minimum = Number.POSITIVE_INFINITY
  for (let i = 0; i < routePath.length - 1; i += 1) {
    for (let j = 0; j < alertPath.length - 1; j += 1) {
      minimum = Math.min(
        minimum,
        segmentsDistance(routePath[i], routePath[i + 1], alertPath[j], alertPath[j + 1]),
      )
    }
  }
  return minimum
}

export function assessRouteAgainstAlerts(route, activeAlerts = []) {
  const critical = []
  const warnings = []
  const watch = []
  let addedMinutes = 0

  for (const alert of activeAlerts) {
    const distance = distanceToAlertPath(route.path, alert)
    if (alert.severity === 'critical' && distance <= 95) {
      critical.push(alert)
      addedMinutes += 20
    } else if (alert.severity === 'warning' && distance <= 80) {
      warnings.push(alert)
      addedMinutes += 9
    } else if (alert.severity === 'watch' && distance <= 60) {
      watch.push(alert)
      addedMinutes += 4
    }
  }

  const riskLevel =
    critical.length > 0 ? 'blocked' : warnings.length + watch.length > 0 ? 'caution' : 'clear'

  return {
    assessment: { critical, warnings, watch, addedMinutes },
    riskLevel,
  }
}

function chooseRecommendedRouteId(evaluatedRoutes) {
  if (!evaluatedRoutes.length) return null
  const scoreRoute = (route) =>
    route.assessment.critical.length * 100_000
    + route.assessment.critical.reduce((sum, a) => sum + a.depthCm, 0) * 200
    + route.assessment.warnings.length * 12_000
    + route.assessment.warnings.reduce((sum, a) => sum + a.depthCm, 0) * 50
    + route.assessment.watch.length * 1_200
    + route.assessment.addedMinutes
    + route.durationMinutes

  const sorted = [...evaluatedRoutes].sort((a, b) => scoreRoute(a) - scoreRoute(b))
  return sorted[0].id
}

function buildFallbackRoutes(origin, destination) {
  const refLat = (origin.lat + destination.lat) / 2
  const po = project(origin, refLat)
  const pd = project(destination, refLat)
  const straightMeters = Math.max(300, Math.hypot(pd.x - po.x, pd.y - po.y))

  const midLat = (origin.lat + destination.lat) / 2
  const midLng = (origin.lng + destination.lng) / 2
  const dLat = destination.lat - origin.lat
  const dLng = destination.lng - origin.lng

  // Vector vuông góc để tạo nhánh đường vòng dự phòng
  const perpLat = -dLng
  const perpLng = dLat
  const norm = Math.hypot(perpLat, perpLng) || 1
  const offsetDeg = Math.min(0.009, Math.max(0.0035, norm * 0.35))
  const unitLat = (perpLat / norm) * offsetDeg
  const unitLng = (perpLng / norm) * offsetDeg

  const directDistanceKm = Number(((straightMeters * 1.28) / 1000).toFixed(1))
  const detourDistanceKm = Number(((straightMeters * 1.62) / 1000).toFixed(1))

  return [
    {
      id: 'fallback-1',
      name: 'Tuyến trực tiếp (dự phòng)',
      distanceKm: Math.max(0.4, directDistanceKm),
      durationMinutes: Math.max(3, Math.round((directDistanceKm / 22) * 60)),
      path: [
        origin,
        { lat: origin.lat + dLat * 0.33, lng: origin.lng + dLng * 0.33 },
        { lat: midLat, lng: midLng },
        { lat: origin.lat + dLat * 0.67, lng: origin.lng + dLng * 0.67 },
        destination,
      ],
    },
    {
      id: 'fallback-2',
      name: 'Tuyến vòng tránh ngập (dự phòng)',
      distanceKm: Math.max(0.6, detourDistanceKm),
      durationMinutes: Math.max(5, Math.round((detourDistanceKm / 21) * 60)),
      path: [
        origin,
        { lat: origin.lat + dLat * 0.25 + unitLat * 0.85, lng: origin.lng + dLng * 0.25 + unitLng * 0.85 },
        { lat: midLat + unitLat, lng: midLng + unitLng },
        { lat: origin.lat + dLat * 0.75 + unitLat * 0.85, lng: origin.lng + dLng * 0.75 + unitLng * 0.85 },
        destination,
      ],
    },
  ]
}

export async function geocodeQuery(rawQuery) {
  const query = String(rawQuery || '').trim()
  // GPS values filled by the report form are already resolved.
  const pair = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(query)
  if (pair) {
    const coordinate = { lat: Number(pair[1]), lng: Number(pair[2]) }
    if (Math.abs(coordinate.lat) > 90 || Math.abs(coordinate.lng) > 180) {
      throw Object.assign(new Error('Tọa độ không hợp lệ.'), { statusCode: 400 })
    }
    const place = { label: query, coordinate }
    return { ...place, results: [place], fallback: false }
  }
  if (!query) {
    const err = new Error('Vui lòng nhập từ khóa địa điểm cần tìm (q).')
    err.statusCode = 400
    throw err
  }

  const normalized = normalizeText(query)
  const fullQuery =
    normalized.includes('ho chi minh') || normalized.includes('tp.hcm') || normalized.includes('tphcm')
      ? query
      : `${query}, Ho Chi Minh City, Vietnam`

  const params = new URLSearchParams({
    q: fullQuery,
    format: 'jsonv2',
    limit: '5',
    addressdetails: '1',
    countrycodes: 'vn',
  })

  try {
    const response = await fetch(`${NOMINATIM_URL}?${params}`, {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'vi',
        'User-Agent': 'FloodWarning-HCMC/1.0 (community-flood-warning)',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })

    if (!response.ok) {
      throw new Error(`Nominatim HTTP ${response.status}`)
    }

    const items = await response.json()
    if (!Array.isArray(items) || items.length === 0) {
      const localMatch = lookupFallbackPlace(query)
      if (localMatch) {
        return {
          label: localMatch.label,
          coordinate: localMatch.coordinate,
          results: [{ label: localMatch.label, coordinate: localMatch.coordinate }],
          fallback: true,
        }
      }
      const notFoundErr = new Error(`Không tìm thấy địa điểm: ${query}`)
      notFoundErr.statusCode = 404
      throw notFoundErr
    }

    const results = items.map((item) => ({
      label: item.display_name,
      coordinate: {
        lat: Number(item.lat),
        lng: Number(item.lon),
      },
    }))

    return {
      label: results[0].label,
      coordinate: results[0].coordinate,
      results,
      fallback: false,
    }
  } catch (error) {
    if (error.statusCode === 400 || error.statusCode === 404) {
      throw error
    }

    const localMatch = lookupFallbackPlace(query)
    if (localMatch) {
      return {
        label: localMatch.label,
        coordinate: localMatch.coordinate,
        results: [{ label: localMatch.label, coordinate: localMatch.coordinate }],
        fallback: true,
        fallbackReason: 'Dịch vụ bản đồ Nominatim phản hồi chậm, đã dùng tọa độ địa danh TP.HCM dự phòng.',
      }
    }

    const upstreamErr = new Error(
      `Không thể phân giải địa điểm "${query}" lúc này (${error.name === 'TimeoutError' ? 'quá thời gian chờ' : error.message}).`,
    )
    upstreamErr.statusCode = 502
    throw upstreamErr
  }
}

export async function planSafeRoutes({ origin, destination, activeAlerts = [] }) {
  let rawRoutes = []
  let fallback = false
  let fallbackReason = null

  const params = new URLSearchParams({
    alternatives: 'true',
    geometries: 'geojson',
    overview: 'full',
    steps: 'false',
  })

  async function requestRoutes(points) {
    const coordinates = points.map(p => `${p.lng},${p.lat}`).join(';')
    const response = await fetch(
      `${OSRM_BASE_URL}/${coordinates}?${params}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    )

    if (!response.ok) {
      throw new Error(`OSRM HTTP ${response.status}`)
    }

    const data = await response.json()
    if (data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
      throw new Error('OSRM không trả về lộ trình hợp lệ.')
    }

    return data.routes.slice(0, 3).map((route, index) => ({
      id: `live-${index + 1}`,
      name: index === 0 ? 'Tuyến ngắn nhất' : `Tuyến thay thế ${index}`,
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMinutes: Math.max(1, Math.round(route.duration / 60)),
      path: route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    }))
  }

  try {
    rawRoutes = await requestRoutes([origin, destination])
  } catch (error) {
    fallback = true
    fallbackReason =
      error.name === 'TimeoutError'
        ? 'Máy chủ định tuyến OSRM phản hồi quá thời gian chờ, đang hiển thị lộ trình dự phòng.'
        : 'Dịch vụ định tuyến OSRM tạm thời gián đoạn, đang hiển thị lộ trình dự phòng.'
    rawRoutes = buildFallbackRoutes(origin, destination)
  }

  const evaluate = (route) => {
    const { assessment, riskLevel } = assessRouteAgainstAlerts(route, activeAlerts)
    return {
      ...route,
      assessment,
      riskLevel,
    }
  }
  const routes = rawRoutes.map(evaluate)
  const initialId = chooseRecommendedRouteId(routes)
  const best = routes.find(route => route.id === initialId)
  const obstacle = best?.assessment.critical[0] ?? best?.assessment.warnings[0]
  // Request a road-following detour only when no clear alternative was supplied.
  if (!fallback && obstacle && routes.every(route => route.riskLevel !== 'clear')) {
    const dx = (destination.lng - origin.lng) * Math.cos(origin.lat * Math.PI / 180)
    const dy = destination.lat - origin.lat
    const length = Math.hypot(dx, dy)
    const center = obstacle.path?.[Math.floor(obstacle.path.length / 2)] ?? obstacle
    if (length > 0.005 && Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
      for (const side of [1, -1]) {
        const offset = side * Math.min(0.008, length / 2)
        const via = { lat: center.lat + offset * dx / length, lng: center.lng - offset * dy / length }
        try {
          const [detour] = await requestRoutes([origin, via, destination])
          const candidate = evaluate({ ...detour, id: 'detour', name: 'Tuyến vòng tránh ngập' })
          if (candidate.distanceKm <= best.distanceKm * 2.5 &&
              chooseRecommendedRouteId([best, candidate]) === candidate.id) {
            routes.push(candidate)
            break
          }
        } catch {
          // Keep the original road geometry if the optional request fails.
          break
        }
      }
    }
  }

  const recommendedRouteId = chooseRecommendedRouteId(routes)
  const nearbyAlerts = activeAlerts.filter((alert) =>
    routes.some((route) => distanceToAlertPath(route.path, alert) <= 550),
  )

  return {
    routes,
    recommendedRouteId,
    nearbyAlerts,
    fallback,
    fallbackReason,
  }
}
