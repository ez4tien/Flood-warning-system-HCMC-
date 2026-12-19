import type { Coordinate, RouteOption } from './route-planner'

type GeocodeResult = {
  lat: string
  lon: string
  display_name: string
}

type OsrmRoute = {
  distance: number
  duration: number
  geometry: {
    coordinates: [number, number][]
  }
}

type OsrmResponse = {
  code: string
  routes: OsrmRoute[]
}

export type GeocodedPlace = {
  label: string
  coordinate: Coordinate
}

export async function geocodePlace(query: string): Promise<GeocodedPlace> {
  const params = new URLSearchParams({
    q: `${query}, Ho Chi Minh City, Vietnam`,
    format: 'jsonv2',
    limit: '1',
    addressdetails: '1',
  })
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Không thể tìm địa điểm (HTTP ${response.status}).`)

  const results = await response.json() as GeocodeResult[]
  if (!results[0]) throw new Error(`Không tìm thấy địa điểm: ${query}`)

  return {
    label: results[0].display_name,
    coordinate: {
      lat: Number(results[0].lat),
      lng: Number(results[0].lon),
    },
  }
}

export async function fetchOsrmRoutes(origin: Coordinate, destination: Coordinate): Promise<RouteOption[]> {
  const params = new URLSearchParams({
    alternatives: 'true',
    geometries: 'geojson',
    overview: 'full',
    steps: 'false',
  })
  const response = await fetch(
    `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?${params}`,
  )
  if (!response.ok) throw new Error(`Không thể tính tuyến (HTTP ${response.status}).`)

  const data = await response.json() as OsrmResponse
  if (data.code !== 'Ok' || data.routes.length === 0) {
    throw new Error('OSRM không tìm thấy tuyến đường phù hợp.')
  }

  return data.routes.slice(0, 3).map((route, index) => ({
    id: `live-${index + 1}`,
    name: index === 0 ? 'Tuyến ngắn nhất' : `Tuyến thay thế ${index}`,
    distanceKm: route.distance / 1000,
    durationMinutes: Math.max(1, Math.round(route.duration / 60)),
    path: route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
  }))
}
