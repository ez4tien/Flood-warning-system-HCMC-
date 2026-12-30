import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'

export type MapLayerStyle = 'standard' | 'light' | 'satellite'

export const MAP_LAYER_CONFIGS: Record<
  MapLayerStyle,
  { label: string; url: string; attribution: string }
> = {
  standard: {
    label: 'Bản đồ chuẩn OSM',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  },
  light: {
    label: 'Nền sáng tương phản',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  },
  satellite: {
    label: 'Ảnh vệ tinh thực địa',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
  },
}

export type MapFocus = {
  id: string | number
  position: [number, number]
  zoom: number
}

type OpenStreetMapViewProps = {
  children?: ReactNode
  className: string
  center: LatLngExpression
  zoom: number
  focus?: MapFocus
  fitPoints?: [number, number][]
  layerStyle?: MapLayerStyle
  scrollWheelZoom?: boolean
}

function MapViewport({ focus, fitPoints }: Pick<OpenStreetMapViewProps, 'focus' | 'fitPoints'>) {
  const map = useMap()
  const [focusLat, focusLng] = focus?.position ?? [0, 0]

  useEffect(() => {
    if (fitPoints && fitPoints.length > 1) {
      map.fitBounds(fitPoints, { padding: [28, 28], maxZoom: 16 })
    }
  }, [fitPoints, map])

  useEffect(() => {
    if (focus) {
      map.flyTo([focusLat, focusLng], focus.zoom, { duration: 0.6 })
    }
  }, [focus?.id, focus?.zoom, focusLat, focusLng, map])

  return null
}

export default function OpenStreetMapView({
  children,
  className,
  center,
  zoom,
  focus,
  fitPoints,
  layerStyle = 'standard',
  scrollWheelZoom = true,
}: OpenStreetMapViewProps) {
  const tile = MAP_LAYER_CONFIGS[layerStyle] ?? MAP_LAYER_CONFIGS.standard

  return (
    <MapContainer
      className={className}
      center={center}
      zoom={zoom}
      zoomControl={false}
      scrollWheelZoom={scrollWheelZoom}
      attributionControl
    >
      <TileLayer
        key={layerStyle}
        url={tile.url}
        attribution={tile.attribution}
      />
      <MapViewport focus={focus} fitPoints={fitPoints} />
      {children}
    </MapContainer>
  )
}
