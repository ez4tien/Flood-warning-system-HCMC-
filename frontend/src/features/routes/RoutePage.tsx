import { useMemo, useState } from 'react'
import { Circle, CircleMarker, Polyline } from 'react-leaflet'
import { severityMeta } from '../alerts/alert-data'
import type { FloodAlert } from '../alerts/alert-data'
import OpenStreetMapView from '../map/OpenStreetMapView'
import {
  assessRoute,
  chooseRecommendedRoute,
  demoTrips,
  getNearbyAlerts,
} from './route-planner'
import type { DemoTrip, RouteOption } from './route-planner'
import { fetchOsrmRoutes, geocodePlace } from './route-api'

function RouteMap({
  trip,
  options,
  selectedRoute,
  nearbyAlerts,
}: {
  trip: DemoTrip
  options: RouteOption[]
  selectedRoute: RouteOption
  nearbyAlerts: FloodAlert[]
}) {
  const fitPoints = useMemo(
    () => [
      ...options.flatMap((option) => option.path.map(({ lat, lng }) => [lat, lng] as [number, number])),
      ...nearbyAlerts.flatMap((alert) => alert.path.map(({ lat, lng }) => [lat, lng] as [number, number])),
    ],
    [nearbyAlerts, options],
  )
  const start = options[0].path[0]
  const end = options[0].path[options[0].path.length - 1]

  return (
    <div className="route-map" aria-label="Bản đồ OpenStreetMap minh họa các tuyến đường và điểm ngập">
      <OpenStreetMapView
        className="route-map-leaflet"
        center={[start.lat, start.lng]}
        zoom={14}
        fitPoints={fitPoints}
      >
        {nearbyAlerts.map((alert) => (
          <Polyline
            key={`hazard-${alert.id}`}
            positions={alert.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
            pathOptions={{
              color: severityMeta[alert.severity].color,
              opacity: 0.9,
              weight: 8,
            }}
          />
        ))}
        {options.filter((option) => option.id !== selectedRoute.id).map((option) => (
          <Polyline
            key={`alternative-${option.id}`}
            positions={option.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
            pathOptions={{ color: '#66766e', dashArray: '6 8', opacity: 0.8, weight: 4 }}
          />
        ))}
        <Polyline
          positions={selectedRoute.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
          pathOptions={{ color: '#ffffff', opacity: 0.95, weight: 12 }}
          interactive={false}
        />
        <Polyline
          positions={selectedRoute.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
          pathOptions={{
            color: assessRoute(selectedRoute).critical.length ? '#e3382f' : '#147b59',
            opacity: 1,
            weight: 7,
          }}
        />
        {nearbyAlerts.map((alert) => (
          <Circle
            key={`radius-${alert.id}`}
            center={[alert.lat, alert.lng]}
            radius={alert.severity === 'critical' ? 95 : alert.severity === 'warning' ? 55 : 45}
            pathOptions={{
              color: severityMeta[alert.severity].color,
              fillColor: severityMeta[alert.severity].color,
              fillOpacity: 0.12,
              opacity: 0.35,
              weight: 1,
            }}
            interactive={false}
          />
        ))}
        <CircleMarker center={[start.lat, start.lng]} radius={7} pathOptions={{ color: '#fff', fillColor: '#147b59', fillOpacity: 1, weight: 3 }} />
        <CircleMarker center={[end.lat, end.lng]} radius={7} pathOptions={{ color: '#fff', fillColor: '#273d33', fillOpacity: 1, weight: 3 }} />
      </OpenStreetMapView>
      <div className="route-map-caption">© OpenStreetMap contributors</div>
    </div>
  )
}

function RouteFeedback({ route }: { route: RouteOption }) {
  const assessment = assessRoute(route)
  if (assessment.critical.length > 0) {
    return <span className="route-risk blocked">Giao với {assessment.critical.length} điểm ngập nguy hiểm</span>
  }
  if (assessment.warnings.length > 0 || assessment.watch.length > 0) {
    const count = assessment.warnings.length + assessment.watch.length
    return <span className="route-risk caution">Có {count} điểm cần thận trọng</span>
  }
  return <span className="route-risk clear">Không giao với điểm ngập</span>
}

function RouteOptionButton({
  route,
  recommended,
  selected,
  onSelect,
}: {
  route: RouteOption
  recommended: boolean
  selected: boolean
  onSelect: () => void
}) {
  const assessment = assessRoute(route)
  const hasFloodRisk = assessment.critical.length + assessment.warnings.length + assessment.watch.length > 0
  const riskClass = assessment.critical.length > 0 ? 'blocked' : hasFloodRisk ? 'has-risk' : ''

  return (
    <button
      type="button"
      className={`route-option ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <span className={`route-option-indicator ${selected ? 'checked' : ''}`} />
      <span className="route-option-copy">
        <strong>{route.name}{recommended && <small>Đề xuất</small>}</strong>
        <span>
          {route.distanceKm.toFixed(1)} km · {route.durationMinutes + assessment.addedMinutes} phút ước tính
        </span>
      </span>
      <span className={`route-option-risk ${riskClass}`}>
        {assessment.critical.length > 0 ? 'Ngập' : hasFloodRisk ? 'Chú ý' : 'Thoáng'}
      </span>
    </button>
  )
}

export default function RoutePage() {
  const [tripId, setTripId] = useState(demoTrips[0].id)
  const [routeRequested, setRouteRequested] = useState(false)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [liveRoutes, setLiveRoutes] = useState<RouteOption[] | null>(null)
  const [isRouting, setIsRouting] = useState(false)
  const [routingError, setRoutingError] = useState('')
  const [originLabel, setOriginLabel] = useState(demoTrips[0].origin.label)
  const [destinationLabel, setDestinationLabel] = useState(demoTrips[0].destination.label)

  const trip = demoTrips.find((item) => item.id === tripId) ?? demoTrips[0]
  const routeOptions = liveRoutes ?? trip.options
  const recommendedRoute = useMemo(() => chooseRecommendedRoute(routeOptions), [routeOptions])
  const selectedRoute = routeOptions.find((route) => route.id === selectedRouteId) ?? recommendedRoute
  const nearbyAlerts = useMemo(
    () => getNearbyAlerts(routeOptions.map((option) => option.path)),
    [routeOptions],
  )
  const assessment = assessRoute(selectedRoute)
  const hasClearRoute = routeOptions.some((option) => {
    const result = assessRoute(option)
    return result.critical.length === 0 && result.warnings.length === 0
  })

  const chooseTrip = (id: string) => {
    setTripId(id)
    const nextTrip = demoTrips.find((item) => item.id === id) ?? demoTrips[0]
    setOriginLabel(nextTrip.origin.label)
    setDestinationLabel(nextTrip.destination.label)
    setSelectedRouteId(null)
    setRouteRequested(false)
    setLiveRoutes(null)
    setRoutingError('')
  }

  const requestRoute = async () => {
    setIsRouting(true)
    setRoutingError('')
    setSelectedRouteId(null)

    try {
      const presetTrip = demoTrips.find((item) => item.id === tripId)
      const origin = originLabel === presetTrip?.origin.label
        ? { label: presetTrip.origin.label, coordinate: presetTrip.origin.coordinate }
        : await geocodePlace(originLabel)
      const destination = destinationLabel === presetTrip?.destination.label
        ? { label: presetTrip.destination.label, coordinate: presetTrip.destination.coordinate }
        : await geocodePlace(destinationLabel)
      const routes = await fetchOsrmRoutes(origin.coordinate, destination.coordinate)
      setLiveRoutes(routes)
      setRouteRequested(true)
    } catch (error) {
      setLiveRoutes(null)
      setRouteRequested(true)
      setRoutingError(error instanceof Error ? error.message : 'Không thể tính tuyến đường.')
    } finally {
      setIsRouting(false)
    }
  }

  return (
    <section className="app-page route-page">
      <div className="page-container route-container">
      <header className="page-header">
        <div><p>Tìm tuyến ít rủi ro hơn</p><h1>Tìm đường an toàn</h1></div>
      </header>

      <div className="route-grid">
        <div className="route-controls">
          <div className="route-inputs">
            <span className="route-dots"><i /><i /><i /></span>
            <label>
              <small>Điểm bắt đầu</small>
              <input
                value={originLabel}
                onChange={(event) => {
                  setOriginLabel(event.target.value)
                  setLiveRoutes(null)
                  setRouteRequested(false)
                }}
                aria-label="Điểm bắt đầu"
              />
            </label>
            <label>
              <small>Lộ trình gợi ý</small>
              <select value={trip.id} onChange={(event) => chooseTrip(event.target.value)} aria-label="Chọn lộ trình gợi ý">
                {demoTrips.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.origin.label} → {item.destination.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button className="primary-button" type="button" onClick={requestRoute} disabled={isRouting}>
            <span aria-hidden="true">⌁</span> {isRouting ? 'Đang tính tuyến...' : 'Tính tuyến và tránh điểm ngập'}
          </button>
          {routingError && <p className="route-routing-error" role="alert">{routingError}</p>}

          {routeRequested && (
            <div className="route-options-block">
              <div className="route-result-summary">
                <div>
                  <span className="route-summary-eyebrow">
                    {selectedRoute.id !== recommendedRoute.id
                      ? 'Tuyến bạn đang chọn'
                      : hasClearRoute
                        ? 'Tuyến ít rủi ro nhất'
                        : 'Chưa có tuyến tránh hoàn toàn'}
                  </span>
                  <strong>{selectedRoute.durationMinutes + assessment.addedMinutes} phút <small>· {selectedRoute.distanceKm.toFixed(1)} km</small></strong>
                </div>
                <RouteFeedback route={selectedRoute} />
              </div>

              <div className="route-options" aria-label="Các lựa chọn tuyến đường">
                {routeOptions.map((route) => (
                  <RouteOptionButton
                    key={route.id}
                    route={route}
                    recommended={route.id === recommendedRoute.id}
                    selected={route.id === selectedRoute.id}
                    onSelect={() => setSelectedRouteId(route.id)}
                  />
                ))}
              </div>

              <p className="route-safety-note">
                {assessment.critical.length > 0
                  ? 'Tuyến đang chọn giao với điểm ngập nguy hiểm. Nên cân nhắc đổi lộ trình.'
                  : 'Hãy kiểm tra thực tế tại hiện trường khi mưa lớn hoặc triều cường.'}
              </p>
            </div>
          )}
        </div>

        <div className="route-preview">
          {routeRequested ? (
            <RouteMap trip={trip} options={routeOptions} selectedRoute={selectedRoute} nearbyAlerts={nearbyAlerts} />
          ) : (
            <div className="route-empty">
              <span><svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M6 17v-5a3 3 0 0 1 3-3h6a3 3 0 0 0 3-3" /></svg></span>
              <h2>So sánh các lựa chọn đường đi</h2>
              <p>Chọn điểm bắt đầu và lộ trình để xem đánh giá mức độ ảnh hưởng ngập lụt.</p>
            </div>
          )}
        </div>
      </div>
      </div>
    </section>
  )
}
