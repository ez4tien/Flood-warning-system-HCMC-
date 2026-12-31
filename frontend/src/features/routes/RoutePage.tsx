import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Circle, CircleMarker, Polyline, Tooltip } from 'react-leaflet'
import Icon from '../../components/Icon'
import { severityMeta } from '../alerts/alert-data'
import type { Coordinate, FloodAlert } from '../alerts/alert-data'
import OpenStreetMapView from '../map/OpenStreetMapView'
import { planBackendRoutes } from './route-api'
import {
  assessRoute,
  chooseRecommendedRoute,
  getNearbyAlerts,
  QUICK_ROUTE_PRESETS,
} from './route-planner'
import type { QuickRoutePreset, RouteOption } from './route-planner'

type RoutePageProps = {
  avoidTarget: FloodAlert | null
  onClearTarget: () => void
  syncLabel: string
  unavailable: boolean
  onRetry: () => Promise<void>
  activeAlerts: FloodAlert[]
  userLocation?: Coordinate | null
  gpsLoading?: boolean
  visible?: boolean
  onRequestGps: () => void
  onSelectAlert?: (alert: FloodAlert) => void
}

function RouteMap({
  options,
  selectedRoute,
  activeAlerts,
  nearbyAlerts,
  visible = true,
  onSelectAlert,
}: {
  options: RouteOption[]
  selectedRoute: RouteOption
  activeAlerts: FloodAlert[]
  nearbyAlerts: FloodAlert[]
  visible?: boolean
  onSelectAlert?: (alert: FloodAlert) => void
}) {
  const fitPoints = useMemo(
    () => [
      ...options.flatMap((option) =>
        option.path.map(({ lat, lng }) => [lat, lng] as [number, number]),
      ),
      ...nearbyAlerts.flatMap((alert) =>
        alert.path.map(({ lat, lng }) => [lat, lng] as [number, number]),
      ),
    ],
    [nearbyAlerts, options],
  )

  const start = selectedRoute.path[0] ?? options[0].path[0]
  const end =
    selectedRoute.path[selectedRoute.path.length - 1]
    ?? options[0].path[options[0].path.length - 1]
  const selectedAssessment = assessRoute(selectedRoute, activeAlerts)

  return (
    <div className="route-map" aria-label="Bản đồ đối chiếu lộ trình và các điểm ngập đang hoạt động">
      <OpenStreetMapView
        className="route-map-leaflet"
        center={[start.lat, start.lng]}
        zoom={14}
        fitPoints={fitPoints}
        visible={visible}
      >
        {nearbyAlerts.map((alert) => (
          <Polyline
            key={`hazard-${alert.id}`}
            positions={alert.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
            pathOptions={{
              color: severityMeta[alert.severity].color,
              opacity: 0.92,
              weight: 9,
            }}
            eventHandlers={onSelectAlert ? { click: () => onSelectAlert(alert) } : undefined}
          >
            <Tooltip direction="top" className="flood-depth-tooltip">
              {alert.address} ({alert.depthCm}cm)
            </Tooltip>
          </Polyline>
        ))}
        {options
          .filter((option) => option.id !== selectedRoute.id)
          .map((option) => (
            <Polyline
              key={`alternative-${option.id}`}
              positions={option.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
              pathOptions={{ color: '#64756d', dashArray: '6 8', opacity: 0.85, weight: 4 }}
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
            color: selectedAssessment.critical.length > 0 ? '#d93025' : '#147b59',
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
              fillOpacity: 0.14,
              opacity: 0.35,
              weight: 1,
            }}
            interactive={false}
          />
        ))}
        <CircleMarker
          center={[start.lat, start.lng]}
          radius={7}
          pathOptions={{ color: '#fff', fillColor: '#147b59', fillOpacity: 1, weight: 3 }}
        />
        <CircleMarker
          center={[end.lat, end.lng]}
          radius={7}
          pathOptions={{ color: '#fff', fillColor: '#12211b', fillOpacity: 1, weight: 3 }}
        />
      </OpenStreetMapView>
      <div className="route-map-caption">
        Đối chiếu {activeAlerts.length} điểm ngập đang hoạt động
      </div>
    </div>
  )
}

function RouteFeedback({
  route,
  activeAlerts,
}: {
  route: RouteOption
  activeAlerts: FloodAlert[]
}) {
  const assessment = assessRoute(route, activeAlerts)
  if (assessment.critical.length > 0) {
    return (
      <span className="route-risk blocked">
        Cắt qua {assessment.critical.length} điểm ngập sâu nguy hiểm
      </span>
    )
  }
  if (assessment.warnings.length > 0 || assessment.watch.length > 0) {
    const count = assessment.warnings.length + assessment.watch.length
    return <span className="route-risk caution">Gần {count} điểm ngập cần thận trọng</span>
  }
  return <span className="route-risk clear">Không gặp điểm ngập đã ghi nhận</span>
}

function RouteOptionButton({
  route,
  activeAlerts,
  recommended,
  selected,
  onSelect,
}: {
  route: RouteOption
  activeAlerts: FloodAlert[]
  recommended: boolean
  selected: boolean
  onSelect: () => void
}) {
  const assessment = assessRoute(route, activeAlerts)
  const hasFloodRisk =
    assessment.critical.length + assessment.warnings.length + assessment.watch.length > 0
  const riskClass =
    assessment.critical.length > 0 ? 'blocked' : hasFloodRisk ? 'has-risk' : ''
  const showRecommendedBadge = recommended && assessment.critical.length === 0

  return (
    <button
      type="button"
      className={`route-option ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <span className={`route-option-indicator ${selected ? 'checked' : ''}`} />
      <span className="route-option-copy">
        <strong>
          {route.name}
          {showRecommendedBadge && <small>Ưu tiên né ngập</small>}
        </strong>
        <span>
          {route.distanceKm.toFixed(1)} km ·{' '}
          {route.durationMinutes + assessment.addedMinutes} phút ước tính
        </span>
      </span>
      <span className={`route-option-risk ${riskClass}`}>
        {assessment.critical.length > 0
          ? 'Ngập sâu'
          : hasFloodRisk
            ? 'Thận trọng'
            : 'Chưa ghi nhận ngập'}
      </span>
    </button>
  )
}

export default function RoutePage({
  avoidTarget, onClearTarget,
  syncLabel, unavailable, onRetry,
  activeAlerts,
  userLocation,
  gpsLoading = false,
  visible = true,
  onRequestGps,
  onSelectAlert,
}: RoutePageProps) {
  const [originQuery, setOriginQuery] = useState(avoidTarget ? '' : QUICK_ROUTE_PRESETS[0].origin)
  const [destinationQuery, setDestinationQuery] = useState(avoidTarget ? '' : QUICK_ROUTE_PRESETS[0].destination)
  const [originCoord, setOriginCoord] = useState<Coordinate | null>(
    avoidTarget ? null : QUICK_ROUTE_PRESETS[0].originCoord,
  )
  const [destinationCoord, setDestinationCoord] = useState<Coordinate | null>(
    avoidTarget ? null : QUICK_ROUTE_PRESETS[0].destinationCoord,
  )
  const [useGpsOrigin, setUseGpsOrigin] = useState(false)
  const [waitingForGps, setWaitingForGps] = useState(false)
  const [mobileEditing, setMobileEditing] = useState(true)
  const [results, setRouteOptions] = useState<RouteOption[]>([])
  const routeOptions = unavailable ? [] : results
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [resolvedLabels, setResolvedLabels] = useState<{ origin: string; destination: string } | null>(
    null,
  )
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null)
  const [isRouting, setIsRouting] = useState(false)
  const [routingError, setRoutingError] = useState('')

  const prevGpsLoadingRef = useRef(gpsLoading)
  const revision = useRef(0)
  function invalidatePlan() {
    revision.current++
    setRouteOptions([])
    setSelectedRouteId(null)
    setResolvedLabels(null)
    setMobileEditing(true)
    setRoutingError('')
    setFallbackNotice(null)
    setIsRouting(false)
  }

  useEffect(() => {
    if (unavailable) invalidatePlan()
  }, [unavailable])

  useEffect(() => {
    if (waitingForGps && userLocation) {
      invalidatePlan()
      setUseGpsOrigin(true)
      setOriginCoord(userLocation)
      setOriginQuery(`Vị trí GPS (${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)})`)
      setWaitingForGps(false)
    } else if (waitingForGps && prevGpsLoadingRef.current && !gpsLoading && !userLocation) {
      setWaitingForGps(false)
      setRoutingError('Không thể lấy vị trí GPS. Hãy cấp quyền Vị trí trên trình duyệt hoặc nhập tên đường thủ công.')
    }
    prevGpsLoadingRef.current = gpsLoading
  }, [gpsLoading, userLocation, waitingForGps])

  const target = activeAlerts.find(item => item.id === avoidTarget?.id)
  const recommendedRoute = useMemo(() => {
    if (!routeOptions.length) return null
    const best = chooseRecommendedRoute(routeOptions, activeAlerts)
    if (!target) return best
    // Prefer a bypass only when it doesn't increase exposure to deeper alerts.
    const baseline = assessRoute(best, activeAlerts)
    const alternatives = routeOptions.filter(option => {
      const {critical, warnings, watch} = assessRoute(option, activeAlerts)
      return critical.length <= baseline.critical.length &&
        warnings.length <= baseline.warnings.length &&
        ![...critical, ...warnings, ...watch].some(item => item.id === target.id)
    })
    return alternatives.length ? chooseRecommendedRoute(alternatives, activeAlerts) : best
  }, [activeAlerts, routeOptions, target])

  const selectedRoute = useMemo(
    () =>
      routeOptions.find((route) => route.id === selectedRouteId)
      ?? recommendedRoute,
    [recommendedRoute, routeOptions, selectedRouteId],
  )

  const nearbyAlerts = useMemo(
    () =>
      routeOptions.length > 0
        ? getNearbyAlerts(
            routeOptions.map((option) => option.path),
            activeAlerts,
          )
        : [],
    [activeAlerts, routeOptions],
  )

  const executePlan = async (params: {
    originText: string
    destinationText: string
    originPoint?: Coordinate | null
    destinationPoint?: Coordinate | null
    gpsOrigin?: boolean
  }) => {
    invalidatePlan()
    if (unavailable) return
    const request = revision.current
    const cleanOrigin = params.originText.trim()
    const cleanDest = params.destinationText.trim()
    if ((!params.gpsOrigin && !cleanOrigin) || !cleanDest) {
      setRoutingError('Vui lòng nhập đầy đủ điểm xuất phát và điểm đến.')
      return
    }

    setIsRouting(true)

    try {
      const originPayload =
        params.gpsOrigin && userLocation
          ? { origin: { label: 'Vị trí GPS hiện tại', coordinate: userLocation } }
          : params.originPoint
            ? { origin: { label: cleanOrigin, coordinate: params.originPoint } }
            : { originQuery: cleanOrigin }

      const destinationPayload = params.destinationPoint
        ? { destination: { label: cleanDest, coordinate: params.destinationPoint } }
        : { destinationQuery: cleanDest }

      const response = await planBackendRoutes({
        ...originPayload,
        ...destinationPayload,
      })

      if (request !== revision.current) return
      const nextRoutes: RouteOption[] = response.routes.map((item) => ({
        id: item.id,
        name: item.name,
        distanceKm: item.distanceKm,
        durationMinutes: item.durationMinutes,
        path: item.path,
      }))

      setRouteOptions(nextRoutes)
      setMobileEditing(false)
      setResolvedLabels({
        origin: response.origin.label,
        destination: response.destination.label,
      })
      if (response.fallback && response.fallbackReason) {
        setFallbackNotice(response.fallbackReason)
      }
    } catch (err) {
      if (request === revision.current) setRoutingError(err instanceof Error ? err.message : 'Không thể tính toán lộ trình.')
    } finally {
      if (request === revision.current) setIsRouting(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void executePlan({
      originText: originQuery,
      destinationText: destinationQuery,
      originPoint: originCoord,
      destinationPoint: destinationCoord,
      gpsOrigin: useGpsOrigin,
    })
  }

  const handleSelectPreset = (preset: QuickRoutePreset) => {
    setWaitingForGps(false)
    setUseGpsOrigin(false)
    setOriginQuery(preset.origin)
    setDestinationQuery(preset.destination)
    setOriginCoord(preset.originCoord)
    setDestinationCoord(preset.destinationCoord)
    void executePlan({
      originText: preset.origin,
      destinationText: preset.destination,
      originPoint: preset.originCoord,
      destinationPoint: preset.destinationCoord,
      gpsOrigin: false,
    })
  }

  const handleUseGpsOrigin = () => {
    invalidatePlan()
    if (userLocation) {
      setUseGpsOrigin(true)
      setOriginCoord(userLocation)
      setOriginQuery(`Vị trí GPS (${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)})`)
      setRouteOptions([])
      return
    }
    setWaitingForGps(true)
    onRequestGps()
  }

  const handleSwapEndpoints = () => {
    invalidatePlan()
    setWaitingForGps(false)
    setUseGpsOrigin(false)
    setOriginQuery(destinationQuery)
    setDestinationQuery(originQuery)
    setOriginCoord(destinationCoord)
    setDestinationCoord(originCoord)
    setRouteOptions([])
    setSelectedRouteId(null)
    setMobileEditing(true)
  }

  const selectedAssessment = selectedRoute ? assessRoute(selectedRoute, activeAlerts) : null
  const touchesTarget = selectedAssessment && target && [
    ...selectedAssessment.critical, ...selectedAssessment.warnings, ...selectedAssessment.watch,
  ].some(item => item.id === target.id)
  const hasAnySafeRoute = routeOptions.some(
    (option) => assessRoute(option, activeAlerts).critical.length === 0,
  )
  const hasClearRoute = routeOptions.some((option) => {
    const result = assessRoute(option, activeAlerts)
    return result.critical.length === 0 && result.warnings.length === 0
  })

  return (
    <section className="app-page route-page">
      <div className="page-container route-container">
        <header className="page-header">
          <div>
            <p>{syncLabel}</p>
            <h1>Tìm lộ trình tránh ngập</h1>
          </div>
        </header>

        {avoidTarget && (
          <div className="avoid-context">
            <div role="status">
              <strong>Đoạn cần tránh · {avoidTarget.address}</strong>
              <p>{unavailable || fallbackNotice ? 'Chưa thể xác minh đường tránh.'
                : !target ? 'Đoạn này không còn trong danh sách đang ngập.'
                : !selectedRoute ? 'Chọn điểm đi và điểm đến để so sánh các tuyến.'
                : touchesTarget ? 'Tuyến đang xem vẫn gần điểm ngập này.'
                : 'Tuyến đang xem tránh được điểm ngập này.'}</p>
            </div>
            <button type="button" onClick={onClearTarget}>Bỏ chọn</button>
          </div>
        )}
        {unavailable && (
          <div role="alert" className="route-routing-error">
            Chưa xác định được rủi ro vì thiếu dữ liệu cảnh báo.{' '}
            <button type="button" className="underline" onClick={() => void onRetry()}>Thử lại</button>
          </div>
        )}
        {routeOptions.length > 0 && !mobileEditing && (
          <div className="route-mobile-summary">
            <div className="route-mobile-summary-copy">
              <strong>{originQuery}</strong>
              <span>→ {destinationQuery}</span>
            </div>
            <button
              type="button"
              className="route-mobile-edit-btn"
              onClick={() => setMobileEditing(true)}
            >
              Sửa lộ trình
            </button>
          </div>
        )}

        <div className={`route-grid ${routeOptions.length > 0 && !mobileEditing ? 'has-mobile-results' : ''}`}>
          <div className="route-controls">
            <form
              onSubmit={handleSubmit}
              className={routeOptions.length > 0 && !mobileEditing ? 'route-form-collapsed-mobile' : ''}
            >
              <div className="route-inputs">
                <span className="route-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <label>
                  <div className="route-input-label-row">
                    <small>Điểm xuất phát</small>
                    <button
                      type="button"
                      className="use-gps-chip"
                      onClick={handleUseGpsOrigin}
                      disabled={gpsLoading || waitingForGps}
                    >
                      {gpsLoading || waitingForGps ? 'Đang lấy GPS...' : 'Dùng GPS của tôi'}
                    </button>
                  </div>
                  <input
                    value={originQuery}
                    onChange={(event) => {
                      setUseGpsOrigin(false)
                      setOriginCoord(null)
                      invalidatePlan()
                      setWaitingForGps(false)
                      setOriginQuery(event.target.value)
                    }}
                    placeholder="Nhập địa chỉ, tên đường tại TP.HCM..."
                    aria-label="Điểm bắt đầu"
                    required
                  />
                </label>
                <label>
                  <small>Điểm đến</small>
                  <input
                    value={destinationQuery}
                    onChange={(event) => {
                      setDestinationCoord(null)
                      invalidatePlan()
                      setDestinationQuery(event.target.value)
                    }}
                    placeholder="Nhập điểm đến tại TP.HCM..."
                    aria-label="Điểm đến"
                    required
                  />
                </label>
                <button
                  type="button"
                  className="route-swap-btn"
                  onClick={handleSwapEndpoints}
                  aria-label="Đổi chiều điểm đi và điểm đến"
                  title="Đổi chiều"
                >
                  <Icon name="swap" size={17} />
                </button>
              </div>

              <div className="preset-chips-block">
                <span className="preset-chips-label">Gợi ý nhanh tuyến Bình Thạnh:</span>
                <div className="preset-chips-row">
                  {QUICK_ROUTE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      disabled={unavailable}
                      type="button"
                      className={`preset-chip ${
                        originQuery === preset.origin && destinationQuery === preset.destination
                          ? 'active'
                          : ''
                      }`}
                      onClick={() => handleSelectPreset(preset)}
                    >
                      {preset.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <button className="primary-button" type="submit" disabled={unavailable || isRouting}>
                {isRouting ? (
                  <span className="btn-spinner" aria-hidden="true" />
                ) : (
                  <Icon name="route" size={18} />
                )}
                {isRouting ? 'Đang phân tích tuyến né ngập...' : 'Tính tuyến và tránh điểm ngập'}
              </button>
            </form>

            {routingError && (
              <p className="route-routing-error" role="alert">
                {routingError}
              </p>
            )}
            {fallbackNotice && (
              <p className="route-routing-error" role="status">
                {fallbackNotice}
              </p>
            )}

            {selectedRoute && recommendedRoute && selectedAssessment && (
              <div className="route-options-block">
                <div className="route-result-summary">
                  <div>
                    <span
                      className={`route-summary-eyebrow ${!hasAnySafeRoute ? 'is-danger' : ''}`}
                    >
                      {!hasAnySafeRoute
                        ? 'Chưa có nhánh né ngập sâu'
                        : selectedRoute.id !== recommendedRoute.id
                          ? 'Tuyến bạn đang xem'
                          : hasClearRoute
                            ? 'Tuyến chưa ghi nhận ngập'
                            : 'Tuyến ít rủi ro nhất hiện có'}
                    </span>
                    <strong>
                      {selectedRoute.durationMinutes + selectedAssessment.addedMinutes} phút{' '}
                      <small>· {selectedRoute.distanceKm.toFixed(1)} km</small>
                    </strong>
                  </div>
                  <RouteFeedback route={selectedRoute} activeAlerts={activeAlerts} />
                </div>

                {resolvedLabels && (
                  <p className="route-resolved-endpoints">
                    <b>Lộ trình:</b> {resolvedLabels.origin.split(',')[0]} →{' '}
                    {resolvedLabels.destination.split(',')[0]}
                  </p>
                )}

                <div className="route-options" aria-label="Các phương án lộ trình">
                  {routeOptions.map((route) => (
                    <RouteOptionButton
                      key={route.id}
                      route={route}
                      activeAlerts={activeAlerts}
                      recommended={route.id === recommendedRoute.id}
                      selected={route.id === selectedRoute.id}
                      onSelect={() => setSelectedRouteId(route.id)}
                    />
                  ))}
                </div>

                {selectedAssessment.critical.length > 0 ? (
                  <p className="route-safety-note is-danger">
                    Cảnh báo: Tuyến này cắt qua{' '}
                    <b>{selectedAssessment.critical.map((a) => a.address).join(', ')}</b> đang ngập sâu. Nên chọn phương án thay thế hoặc lùi thời gian di chuyển.
                  </p>
                ) : (
                  <p className="route-safety-note">
                    Mức rủi ro được tính lại khi ứng dụng nhận dữ liệu cảnh báo mới.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="route-preview">
            {selectedRoute && routeOptions.length > 0 ? (
              <RouteMap
                options={routeOptions}
                selectedRoute={selectedRoute}
                activeAlerts={activeAlerts}
                nearbyAlerts={nearbyAlerts}
                visible={visible}
                onSelectAlert={onSelectAlert}
              />
            ) : (
              <div className="route-empty">
                <div className="empty-inline-head">
                  <Icon name="route" size={22} />
                  <h2>Đối chiếu lộ trình né ngập thời gian thực</h2>
                </div>
                <p>
                  Nhập điểm đi và điểm đến hoặc chọn gợi ý tại Bình Thạnh để so sánh tuyến theo các điểm ngập đã ghi nhận.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
