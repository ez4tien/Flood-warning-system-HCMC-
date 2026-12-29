import { useCallback, useMemo, useState } from 'react'
import { CircleMarker, Polyline } from 'react-leaflet'
import { alerts, severityMeta } from './features/alerts/alert-data'
import type { AccountProfile } from './features/account/account-data'
import type { FloodAlert, Severity } from './features/alerts/alert-data'
import AccountPage from './features/account/AccountPage'
import FloodMap from './features/map/FloodMap'
import OpenStreetMapView from './features/map/OpenStreetMapView'
import RoutePage from './features/routes/RoutePage'
import { fetchOsrmRoutes, geocodePlace } from './features/routes/route-api'

function Icon({
  name,
  size = 22,
}: {
  name: 'menu' | 'bell' | 'location' | 'layers' | 'route' | 'home' | 'alert' | 'user' | 'chevron' | 'close' | 'camera' | 'search' | 'back' | 'check' | 'settings' | 'shield' | 'edit'
  size?: number
}) {
  const paths = {
    menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    location: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="8" /></>,
    layers: <><path d="m12 3-9 5 9 5 9-5-9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
    route: <><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M6 17v-5a3 3 0 0 1 3-3h6a3 3 0 0 0 3-3" /></>,
    home: <><path d="m3 11 9-8 9 8" /><path d="M5 10v11h14V10M9 21v-7h6v7" /></>,
    alert: <><path d="M10.3 3.5 2.4 18a2 2 0 0 0 1.8 3h15.6a2 2 0 0 0 1.8-3L13.7 3.5a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    chevron: <><path d="m9 18 6-6-6-6" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    camera: <><path d="M14.5 4 16 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l1.5-3h5Z" /><circle cx="12" cy="13" r="3.5" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    back: <><path d="m15 18-6-6 6-6" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
    shield: <><path d="M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>,
    edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

type Tab = 'map' | 'alerts' | 'route' | 'profile'

function AlertCard({ alert, selected, onClick }: { alert: FloodAlert; selected?: boolean; onClick?: () => void }) {
  return (
    <button className={`alert-card ${selected ? 'selected' : ''}`} onClick={onClick}>
      <span className="severity-line" style={{ background: severityMeta[alert.severity].color }} />
      <div className="depth" style={{ color: severityMeta[alert.severity].color }}><b>{alert.depth}</b><small>cm</small></div>
      <div className="alert-copy">
        <span className="severity-label" style={{ color: severityMeta[alert.severity].color }}>{severityMeta[alert.severity].label} · {alert.updated}</span>
        <strong>{alert.title}</strong><p>{alert.address}</p>
      </div>
      <Icon name="chevron" size={19} />
    </button>
  )
}

function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="page-header">
      <div><p>{subtitle}</p><h1>{title}</h1></div>
      <button className="icon-button has-badge" aria-label="Thông báo"><Icon name="bell" /><i /></button>
    </header>
  )
}

export default function App() {
  const [tab, setTab] = useState<Tab>('map')
  const [accountSession, setAccountSession] = useState<AccountProfile | null>(null)
  const [activeFilter, setActiveFilter] = useState<'all' | Severity>('all')
  const [selectedAlert, setSelectedAlert] = useState<FloodAlert | null>(alerts[0])
  const [panelOpen, setPanelOpen] = useState(true)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportSent, setReportSent] = useState(false)
  const [photo, setPhoto] = useState<string | null>(null)
  const [location, setLocation] = useState('Đang xác định vị trí...')
  const [alertList, setAlertList] = useState<FloodAlert[]>(alerts)
  const [segmentStart, setSegmentStart] = useState('Nguyễn Hữu Cảnh')
  const [segmentEnd, setSegmentEnd] = useState('Vạn Khoa')
  const [segmentPath, setSegmentPath] = useState<{ lat: number; lng: number }[]>([])
  const [segmentLoading, setSegmentLoading] = useState(false)
  const [segmentError, setSegmentError] = useState('')
  const [depthIndex, setDepthIndex] = useState(1)
  const [reportNote, setReportNote] = useState('')

  const visibleAlerts = useMemo(
    () => alertList.filter((alert) => activeFilter === 'all' || alert.severity === activeFilter),
    [activeFilter, alertList],
  )
  const selectAlert = useCallback((alert: FloodAlert) => {
    setSelectedAlert(alert)
    setPanelOpen(true)
  }, [])

  const locate = () => {
    setLocation('Đang lấy GPS...')
    if (!navigator.geolocation) {
      setLocation('Nguyễn Hữu Cảnh, Bình Thạnh')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setLocation(`${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)} · gần Nguyễn Hữu Cảnh`),
      () => setLocation('Nguyễn Hữu Cảnh, Bình Thạnh'),
      { enableHighAccuracy: true, timeout: 7000 },
    )
  }

  const submitReport = () => {
    if (segmentPath.length < 2) {
      setSegmentError('Hãy xem trước đoạn ngập trước khi gửi báo cáo.')
      return
    }
    const depths = [15, 30, 48]
    const depth = depths[depthIndex]
    const severity: Severity = depth >= 40 ? 'critical' : depth >= 20 ? 'warning' : 'watch'
    const middle = segmentPath[Math.floor(segmentPath.length / 2)]
    const newAlert: FloodAlert = {
      id: Math.max(...alertList.map((alert) => alert.id), 0) + 1,
      title: severity === 'critical'
        ? 'Ngập sâu, không thể lưu thông'
        : severity === 'warning'
          ? 'Nước đang dâng nhanh'
          : 'Ngập nhẹ, di chuyển chậm',
      address: `${segmentStart} → ${segmentEnd}`,
      severity,
      depth,
      updated: 'Vừa gửi',
      lat: middle.lat,
      lng: middle.lng,
      path: segmentPath,
    }
    setAlertList((current) => [newAlert, ...current])
    setSelectedAlert(newAlert)
    setTab('map')
    setPanelOpen(true)
    setReportOpen(false)
    setReportSent(true)
    setSegmentPath([])
    setSegmentError('')
    setReportNote('')
    setTimeout(() => setReportSent(false), 2800)
  }

  const goToAlert = (alert: FloodAlert) => {
    setSelectedAlert(alert)
    setTab('map')
    setPanelOpen(true)
  }

  const previewSegment = async () => {
    if (!segmentStart.trim() || !segmentEnd.trim()) {
      setSegmentError('Nhập đủ điểm đầu và điểm cuối của đoạn ngập.')
      return
    }

    setSegmentLoading(true)
    setSegmentError('')
    setSegmentPath([])
    try {
      const [origin, destination] = await Promise.all([
        geocodePlace(segmentStart),
        geocodePlace(segmentEnd),
      ])
      const routes = await fetchOsrmRoutes(origin.coordinate, destination.coordinate)
      setSegmentPath(routes[0].path)
    } catch (error) {
      setSegmentError(error instanceof Error ? error.message : 'Không thể lấy đoạn đường.')
    } finally {
      setSegmentLoading(false)
    }
  }

  const criticalCount = useMemo(
    () => alertList.filter((alert) => alert.severity === 'critical').length,
    [alertList],
  )

  return (
    <div className="app-shell">
      <nav className="app-nav" aria-label="Điều hướng chính">
        <div className="nav-brand">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <div>
            <strong>FloodWarning</strong>
            <small>TP. Hồ Chí Minh</small>
          </div>
        </div>

        <button className={`nav-item ${tab === 'map' ? 'active' : ''}`} onClick={() => setTab('map')}>
          <Icon name="home" size={22} />
          <span>Bản đồ</span>
        </button>
        <button className={`nav-item ${tab === 'alerts' ? 'active' : ''}`} onClick={() => setTab('alerts')}>
          <Icon name="alert" size={22} />
          <span>Cảnh báo</span>
        </button>
        <button className="report-button" onClick={() => { setReportOpen(true); locate() }}>
          <span className="report-fab"><Icon name="camera" size={22} /></span>
          <span className="report-label">Báo ngập</span>
        </button>
        <button className={`nav-item ${tab === 'route' ? 'active' : ''}`} onClick={() => setTab('route')}>
          <Icon name="route" size={22} />
          <span>Lộ trình</span>
        </button>
        <button className={`nav-item ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
          <Icon name="user" size={22} />
          <span>Cá nhân</span>
        </button>
      </nav>

      <main className={`app-main ${tab === 'map' ? 'is-map-view' : ''}`}>
        {tab === 'map' && (
          <div className="map-layout">
            <section className={`bottom-panel ${panelOpen ? '' : 'collapsed'}`} aria-label="Danh sách cảnh báo ngập">
              <button
                className="panel-handle"
                onClick={() => setPanelOpen((value) => !value)}
                aria-label={panelOpen ? 'Thu gọn bảng cảnh báo' : 'Mở rộng bảng cảnh báo'}
              >
                <span />
              </button>
              <div className="panel-heading">
                <div>
                  <p>Tổng hợp theo tuyến đường</p>
                  <h1>{visibleAlerts.length} khu vực đang ngập</h1>
                </div>
                <button
                  className="panel-close-mobile"
                  onClick={() => setPanelOpen(false)}
                  aria-label="Thu gọn"
                >
                  <Icon name="close" size={20} />
                </button>
              </div>
              <div className="filter-row" role="group" aria-label="Lọc mức độ ngập">
                {[['all', 'Tất cả'], ['critical', 'Nguy hiểm'], ['warning', 'Cảnh báo'], ['watch', 'Theo dõi']].map(([value, label]) => (
                  <button
                    key={value}
                    className={activeFilter === value ? 'active' : ''}
                    onClick={() => setActiveFilter(value as 'all' | Severity)}
                  >
                    {value !== 'all' && <span style={{ background: severityMeta[value as Severity].color }} />}
                    {label}
                  </button>
                ))}
              </div>
              <div className="alert-list">
                {visibleAlerts.map((alert) => (
                  <AlertCard
                    key={alert.id}
                    alert={alert}
                    selected={selectedAlert?.id === alert.id}
                    onClick={() => setSelectedAlert(alert)}
                  />
                ))}
              </div>
            </section>

            <div className="map-stage">
              <FloodMap
                alerts={visibleAlerts}
                selectedAlertId={selectedAlert?.id ?? null}
                onSelectAlert={selectAlert}
              />
              <div className="map-shade" />

              <header className="top-bar">
                <button className="icon-button mobile-only" aria-label="Mở menu"><Icon name="menu" /></button>
                <div className="brand mobile-brand">
                  <span className="brand-mark" aria-hidden="true"><span /></span>
                  <div>
                    <strong>FloodWarning</strong>
                    <small>TP. Hồ Chí Minh</small>
                  </div>
                </div>
                <div className="live-status">
                  <span aria-hidden="true" />
                  <span>TRỰC TIẾP</span>
                  <b>{alertList.length} tuyến đang ngập</b>
                </div>
                <button className="icon-button has-badge" aria-label="Thông báo"><Icon name="bell" /><i /></button>
              </header>

              <a className="map-data-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                © OpenStreetMap contributors
              </a>

              <div className="map-tools">
                <button aria-label="Về vị trí của tôi" onClick={locate}><Icon name="location" /></button>
                <button aria-label="Chọn lớp bản đồ"><Icon name="layers" /></button>
              </div>
            </div>
          </div>
        )}

        {tab === 'alerts' && (
          <section className="app-page">
            <div className="page-container">
              <PageHeader title="Tuyến đường ngập" subtitle="Cập nhật trực tiếp toàn thành phố" />
              <div className="summary-strip">
                <div><span>Đang ảnh hưởng</span><strong>{alertList.length} tuyến đường</strong></div>
                <div><span>Mức nghiêm trọng</span><strong className="danger">{criticalCount} nguy hiểm</strong></div>
              </div>
              <label className="search-box">
                <Icon name="search" size={19} />
                <input placeholder="Tìm tên đường, quận..." />
              </label>
              <div className="section-title">
                <h2>Tất cả cảnh báo</h2>
                <span>Mới cập nhật</span>
              </div>
              <div className="page-alert-list">
                {alertList.map((alert) => (
                  <AlertCard key={alert.id} alert={alert} onClick={() => goToAlert(alert)} />
                ))}
              </div>
            </div>
          </section>
        )}

        {tab === 'route' && <RoutePage />}

        {tab === 'profile' && (
          <AccountPage
            account={accountSession}
            onAuthenticate={(account) => setAccountSession(account)}
            onLogout={() => setAccountSession(null)}
          />
        )}
      </main>

        {reportOpen && <div className="modal-backdrop">
          <section className="report-sheet">
            <header><button onClick={() => setReportOpen(false)} aria-label="Quay lại"><Icon name="back" /></button><div><small>Đóng góp cộng đồng</small><h2>Báo cáo điểm ngập</h2></div><span /></header>
            <label className={`photo-upload ${photo ? 'has-photo' : ''}`}>
              {photo ? <img src={photo} alt="Ảnh điểm ngập được chọn" /> : <><span><Icon name="camera" size={28} /></span><strong>Chụp ảnh hiện trường</strong><small>Ảnh giúp xác minh nhanh hơn</small></>}
              <input type="file" accept="image/*" capture="environment" onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) setPhoto(URL.createObjectURL(file))
              }} />
            </label>
            <div className="form-block"><label>Vị trí ghi nhận</label><button className="location-field" onClick={locate}><span><Icon name="location" size={20} /></span><div><strong>{location}</strong><small>Chạm để cập nhật vị trí chính xác</small></div><Icon name="chevron" size={18} /></button></div>
            <div className="form-block segment-form">
              <div className="segment-form-heading">
                <label>Đoạn đường bị ngập</label>
                <span>Nhập hai đầu đoạn</span>
              </div>
              <div className="segment-endpoints">
                <span className="segment-point start" aria-hidden="true" />
                <label>
                  <span>Điểm đầu</span>
                  <input
                    value={segmentStart}
                    onChange={(event) => {
                      setSegmentStart(event.target.value)
                      setSegmentPath([])
                      setSegmentError('')
                    }}
                    placeholder="VD: Ngã tư ... "
                  />
                </label>
                <i aria-hidden="true" />
                <span className="segment-point end" aria-hidden="true" />
                <label>
                  <span>Điểm cuối</span>
                  <input
                    value={segmentEnd}
                    onChange={(event) => {
                      setSegmentEnd(event.target.value)
                      setSegmentPath([])
                      setSegmentError('')
                    }}
                    placeholder="VD: Giao lộ ..."
                  />
                </label>
              </div>
              <button className="segment-preview-button" type="button" onClick={previewSegment} disabled={segmentLoading}>
                <Icon name="route" size={17} />
                {segmentLoading ? 'Đang lấy đường...' : segmentPath.length ? 'Xem lại đoạn đường' : 'Xem đoạn đường'}
              </button>
              {segmentPath.length > 0 && (
                <div className="segment-preview" aria-label="Xem trước đoạn ngập">
                  <OpenStreetMapView
                    className="segment-preview-map"
                    center={[segmentPath[Math.floor(segmentPath.length / 2)].lat, segmentPath[Math.floor(segmentPath.length / 2)].lng]}
                    zoom={15}
                    fitPoints={segmentPath.map(({ lat, lng }) => [lat, lng] as [number, number])}
                  >
                    <Polyline
                      positions={segmentPath.map(({ lat, lng }) => [lat, lng] as [number, number])}
                      pathOptions={{ color: '#ffffff', opacity: 0.95, weight: 12 }}
                      interactive={false}
                    />
                    <Polyline
                      positions={segmentPath.map(({ lat, lng }) => [lat, lng] as [number, number])}
                      pathOptions={{ color: '#e3382f', opacity: 1, weight: 8 }}
                      interactive={false}
                    />
                    <CircleMarker
                      center={[segmentPath[0].lat, segmentPath[0].lng]}
                      radius={6}
                      pathOptions={{ color: '#fff', fillColor: '#147b59', fillOpacity: 1, weight: 2 }}
                    />
                    <CircleMarker
                      center={[segmentPath[segmentPath.length - 1].lat, segmentPath[segmentPath.length - 1].lng]}
                      radius={6}
                      pathOptions={{ color: '#fff', fillColor: '#e3382f', fillOpacity: 1, weight: 2 }}
                    />
                  </OpenStreetMapView>
                  <span className="segment-preview-label">Đoạn đã gắn đường · {segmentPath.length} điểm</span>
                </div>
              )}
              {segmentError && <p className="segment-error" role="alert">{segmentError}</p>}
            </div>
            <div className="form-block"><label>Mức nước ước tính</label><div className="depth-options">{['Dưới 20cm', '20–40cm', 'Trên 40cm'].map((value, index) => <button key={value} type="button" className={depthIndex === index ? 'active' : ''} onClick={() => setDepthIndex(index)}>{value}</button>)}</div></div>
            <div className="form-block"><label>Ghi chú <span>Không bắt buộc</span></label><textarea value={reportNote} onChange={(event) => setReportNote(event.target.value)} placeholder="Ví dụ: xe máy không thể đi qua..." /></div>
            <button className="submit-report" onClick={submitReport}><Icon name="check" size={19} /> Gửi báo cáo</button>
            <p className="report-note"><Icon name="shield" size={15} /> Vị trí và ảnh chỉ được dùng để xác minh cảnh báo.</p>
          </section>
        </div>}

        {reportSent && <div className="toast"><b>Đã ghi nhận báo cáo</b><span>Đội ngũ sẽ xác minh và cập nhật lên bản đồ.</span></div>}
    </div>
  )
}
