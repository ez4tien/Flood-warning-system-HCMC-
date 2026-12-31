import { Fragment, useMemo } from 'react'
import { latLngBounds } from 'leaflet'
import { Circle, CircleMarker, Polyline, Tooltip } from 'react-leaflet'
import { severityMeta } from '../alerts/alert-data'
import type { Coordinate, FloodAlert } from '../alerts/alert-data'
import OpenStreetMapView from './OpenStreetMapView'
import type { MapFocus, MapLayerStyle } from './OpenStreetMapView'

type FloodMapProps = {
  overviewRequest: number
  alerts: FloodAlert[]
  selectedAlertId: string | null
  userLocation?: Coordinate | null
  focusTarget?: MapFocus
  layerStyle: MapLayerStyle
  visible?: boolean
  onSelectAlert: (alert: FloodAlert) => void
}

export default function FloodMap({
  overviewRequest,
  alerts,
  selectedAlertId,
  userLocation,
  focusTarget,
  layerStyle,
  visible = true,
  onSelectAlert,
}: FloodMapProps) {
  const selectedAlert = alerts.find((alert) => alert.id === selectedAlertId)
  const bounds = latLngBounds([])
  for (const alert of alerts) {
    bounds.extend([alert.lat, alert.lng])
    for (const point of alert.path) bounds.extend([point.lat, point.lng])
  }
  // Identical polling results should not undo a manual pan or zoom.
  const sw = bounds.getSouthWest()
  const ne = bounds.getNorthEast()
  const overview = useMemo<[number, number][] | undefined>(() =>
    sw && ne ? [[sw.lat, sw.lng], [ne.lat, ne.lng]] : undefined,
    [sw?.lat, sw?.lng, ne?.lat, ne?.lng, overviewRequest])
  const resolvedFocus: MapFocus | undefined =
    focusTarget
    ?? (selectedAlert
      ? {
          id: `alert-${selectedAlert.id}`,
          position: [selectedAlert.lat, selectedAlert.lng],
          zoom: 16,
        }
      : undefined)

  return (
    <OpenStreetMapView
      className="osm-map"
      center={[10.797, 106.714]}
      zoom={14}
      focus={resolvedFocus}
      fitPoints={resolvedFocus ? undefined : overview}
      layerStyle={layerStyle}
      visible={visible}
    >
      {userLocation && (
        <>
          <Circle
            center={[userLocation.lat, userLocation.lng]}
            radius={45}
            pathOptions={{
              color: '#1a73e8',
              fillColor: '#1a73e8',
              fillOpacity: 0.14,
              opacity: 0.35,
              weight: 1,
            }}
            interactive={false}
          />
          <CircleMarker
            center={[userLocation.lat, userLocation.lng]}
            radius={8}
            pathOptions={{
              color: '#ffffff',
              fillColor: '#1a73e8',
              fillOpacity: 1,
              weight: 3,
            }}
          >
            <Tooltip direction="top" offset={[0, -8]} className="flood-depth-tooltip">
              Vị trí của bạn
            </Tooltip>
          </CircleMarker>
        </>
      )}

      {alerts.map((alert) => {
        const color = severityMeta[alert.severity].color
        const selected = alert.id === selectedAlertId
        const path = alert.path.map(({ lat, lng }) => [lat, lng] as [number, number])
        const center: [number, number] = [alert.lat, alert.lng]

        return (
          <Fragment key={alert.id}>
            <Polyline
              positions={path}
              pathOptions={{ color: '#ffffff', opacity: 0.95, weight: selected ? 15 : 13 }}
              interactive={false}
            />
            <Polyline
              positions={path}
              pathOptions={{
                color,
                opacity: 1,
                weight: selected ? 10 : 8,
              }}
              eventHandlers={{ click: () => onSelectAlert(alert) }}
            />
            <Polyline
              positions={path}
              pathOptions={{
                className: 'flood-route-flow',
                color: 'rgba(255,255,255,.82)',
                dashArray: '2 20',
                opacity: 1,
                weight: 2,
              }}
              interactive={false}
            />
            <Circle
              center={center}
              radius={alert.severity === 'critical' ? 95 : alert.severity === 'warning' ? 55 : 45}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: 0.1,
                opacity: 0.3,
                weight: 1,
              }}
              interactive={false}
            />
            <CircleMarker
              center={center}
              radius={selected ? 10 : 8}
              pathOptions={{ color: '#ffffff', fillColor: color, fillOpacity: 1, weight: 3 }}
              eventHandlers={{ click: () => onSelectAlert(alert) }}
            >
              <Tooltip permanent direction="right" offset={[9, 0]} className="flood-depth-tooltip">
                {alert.depthCm}cm
              </Tooltip>
            </CircleMarker>
          </Fragment>
        )
      })}
    </OpenStreetMapView>
  )
}
