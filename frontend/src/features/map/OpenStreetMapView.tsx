import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'

export type MapLayerStyle = 'standard' | 'light' | 'satellite'

const OSM_FALLBACK_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'

export const MAP_LAYER_CONFIGS: Record<
  MapLayerStyle,
  { label: string; url: string; attribution: string; subdomains?: string; tileClassName?: string }
> = {
  standard: {
    label: 'Bản đồ chuẩn (Voyager)',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    subdomains: 'abcd',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  },
  light: {
    label: 'Nền sáng tương phản',
    url: OSM_FALLBACK_URL,
    attribution: OSM_ATTRIBUTION,
    tileClassName: 'osm-tile-high-contrast-light',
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
  visible?: boolean
}

function MapViewport({
  focus,
  fitPoints,
  visible = true,
}: Pick<OpenStreetMapViewProps, 'focus' | 'fitPoints' | 'visible'>) {
  const map = useMap()
  const [focusLat, focusLng] = focus?.position ?? [0, 0]

  useEffect(() => {
    const syncSize = () => {
      map.invalidateSize({ animate: false })
    }

    const rafId = window.requestAnimationFrame(syncSize)
    const timerId = window.setTimeout(syncSize, 160)

    const container = map.getContainer()
    let observer: ResizeObserver | null = null
    if (container && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncSize)
      observer.observe(container)
    }

    return () => {
      window.cancelAnimationFrame(rafId)
      window.clearTimeout(timerId)
      observer?.disconnect()
    }
  }, [map])

  useEffect(() => {
    if (!visible) return
    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false })
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [map, visible])

  useEffect(() => {
    if (fitPoints && fitPoints.length > 1) {
      map.invalidateSize({ animate: false })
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
  visible = true,
}: OpenStreetMapViewProps) {
  const [useOsmFallback, setUseOsmFallback] = useState(false)

  useEffect(() => {
    setUseOsmFallback(false)
  }, [layerStyle])

  const tile = MAP_LAYER_CONFIGS[layerStyle] ?? MAP_LAYER_CONFIGS.standard
  const activeUrl = useOsmFallback ? OSM_FALLBACK_URL : tile.url
  const activeAttribution = useOsmFallback ? OSM_ATTRIBUTION : tile.attribution

  return (
    <MapContainer
      className={className}
      style={{ width: '100%', height: '100%' }}
      center={center}
      zoom={zoom}
      zoomControl={false}
      scrollWheelZoom={scrollWheelZoom}
      attributionControl
    >
      <TileLayer
        key={`${layerStyle}-${useOsmFallback ? 'osm' : 'primary'}`}
        url={activeUrl}
        subdomains={useOsmFallback ? 'abc' : tile.subdomains ?? 'abc'}
        attribution={activeAttribution}
        className={useOsmFallback ? undefined : tile.tileClassName}
        eventHandlers={{
          tileerror: () => {
            if (!useOsmFallback && tile.url !== OSM_FALLBACK_URL) {
              setUseOsmFallback(true)
            }
          },
        }}
      />
      <MapViewport focus={focus} fitPoints={fitPoints} visible={visible} />
      {children}
    </MapContainer>
  )
}
