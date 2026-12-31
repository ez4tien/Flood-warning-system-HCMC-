import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Icon from './components/Icon'
import AccountPage from './features/account/AccountPage'
import type { AccountProfile } from './features/account/account-data'
import AlertCard from './features/alerts/AlertCard'
import AlertDetailDrawer from './features/alerts/AlertDetailDrawer'
import AlertsPage from './features/alerts/AlertsPage'
import ReportModal from './features/alerts/ReportModal'
import type { GpsSnapshot } from './features/alerts/ReportModal'
import { matchesFollowedDistricts, prioritizeFloods, severityMeta } from './features/alerts/alert-data'
import type { Coordinate, FloodAlert, Severity } from './features/alerts/alert-data'
import FloodMap from './features/map/FloodMap'
import { MAP_LAYER_CONFIGS } from './features/map/OpenStreetMapView'
import type { MapFocus, MapLayerStyle } from './features/map/OpenStreetMapView'
import ModerationPage from './features/moderation/ModerationPage'
import RoutePage from './features/routes/RoutePage'
import {
  alertsApi,
  authApi,
  clearAuthToken,
  getAuthToken,
  moderationApi,
} from './services/api'

type Tab = 'map' | 'alerts' | 'route' | 'moderation' | 'profile'
type PendingAuthIntent = { kind: 'report' } | { kind: 'clearance'; alertId: string } | null

export default function App() {
  const navRef = useRef<HTMLElement | null>(null)
  const mainRef = useRef<HTMLElement | null>(null)
  const layerWrapperRef = useRef<HTMLDivElement | null>(null)
  const layerTriggerRef = useRef<HTMLButtonElement | null>(null)

  const [tab, setTab] = useState<Tab>('map')
  const [accountSession, setAccountSession] = useState<AccountProfile | null>(null)
  const [perspective, setPerspective] = useState('admin')
  const isAdmin = accountSession?.role === 'admin'
  const isModerator = accountSession?.role === 'moderator' || (isAdmin && perspective !== 'user')
  const [authReady, setAuthReady] = useState(false)
  const [pendingAuthIntent, setPendingAuthIntent] = useState<PendingAuthIntent>(null)

  const [activeAlerts, setActiveAlerts] = useState<FloodAlert[]>([])
  const [alertsLoading, setAlertsLoading] = useState(true)
  const [alertsError, setAlertsError] = useState('')
  const [activeFilter, setActiveFilter] = useState<'all' | Severity>('all')
  const [onlyFollowedOnMap, setOnlyFollowedOnMap] = useState(false)

  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null)
  const [detailAlert, setDetailAlert] = useState<FloodAlert | null>(null)
  const [avoidTarget, setAvoidTarget] = useState<FloodAlert | null>(null)
  const [routeSession, setRouteSession] = useState(0)
  const [panelOpen, setPanelOpen] = useState(true)
  const [overviewRequest, setOverviewRequest] = useState(0)
  const [reportOpen, setReportOpen] = useState(false)

  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>('standard')
  const [layerMenuOpen, setLayerMenuOpen] = useState(false)
  const [userCoordinates, setUserCoordinates] = useState<Coordinate | null>(null)
  const [mapFocus, setMapFocus] = useState<MapFocus | undefined>(undefined)
  const [gpsSnapshot, setGpsSnapshot] = useState<GpsSnapshot>({
    label: 'Chưa lấy vị trí GPS',
    loading: false,
  })

  const [pendingQueueCount, setPendingQueueCount] = useState(0)
  const [myReportsRefreshKey, setMyReportsRefreshKey] = useState(0)
  const [requestedAlertsSubTab, setRequestedAlertsSubTab] = useState<{
    tab: 'active' | 'history'
    nonce: number
  } | null>(null)
  const [toast, setToast] = useState<{
    title: string
    detail?: string
    tone?: 'success' | 'error'
    actionLabel?: string
    onAction?: () => void
  } | null>(null)

  const showToast = useCallback(
    (
      title: string,
      detail?: string,
      action?: { label: string; onClick: () => void },
      tone: 'success' | 'error' = 'success',
    ) => {
      setToast({
        title,
        detail,
        tone,
        actionLabel: action?.label,
        onAction: action?.onClick,
      })
    },
    [],
  )

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 5000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const [updatedAt, setUpdatedAt] = useState('')
  const requestId = useRef(0)
  const syncLabel = alertsLoading ? 'Đang tải cảnh báo…' : alertsError
    ? 'Chưa cập nhật được' + (updatedAt ? ' · Lần cuối ' + updatedAt : '')
    : 'Cập nhật lúc ' + updatedAt
  const fetchActiveAlerts = useCallback(async () => {
    const id = ++requestId.current
    try {
      const res = await alertsApi.list({ status: 'active' })
      if (id !== requestId.current) return
      setUpdatedAt(new Date().toLocaleTimeString('vi-VN'))
      setActiveAlerts(res.alerts)
      setAlertsError('')
      setDetailAlert((current) => {
        if (!current) return null
        if (current.status !== 'active') return current
        // Keep the open detail readable when a refresh removes this item.
        return res.alerts.find((item) => item.id === current.id) ?? current
      })
    } catch (err) {
      if (id !== requestId.current) return
      setAlertsError(
        err instanceof Error ? err.message : 'Không thể kết nối máy chủ cảnh báo.',
      )
    } finally {
      if (id === requestId.current) setAlertsLoading(false)
    }
  }, [])

  // Khôi phục phiên đăng nhập khi F5 qua /api/auth/me
  useEffect(() => {
    const restoreSession = async () => {
      const token = getAuthToken()
      if (!token) {
        setAuthReady(true)
        return
      }
      try {
        const res = await authApi.me()
        setAccountSession(res.user)
      } catch {
        clearAuthToken()
        setAccountSession(null)
      } finally {
        setAuthReady(true)
      }
    }
    void restoreSession()
  }, [])

  // Đồng bộ số lượng hàng đợi kiểm duyệt nếu tài khoản là Moderator
  const refreshModerationCount = useCallback(async () => {
    if (!isModerator) {
      setPendingQueueCount(0)
      return
    }
    try {
      const data = await moderationApi.getQueue()
      setPendingQueueCount(data.counts.total)
    } catch {
      // Ignore silent badge refresh error
    }
  }, [isModerator])

  // Tải danh sách điểm ngập & số hàng đợi kiểm duyệt định kỳ mỗi 45 giây + khi quay lại tab
  useEffect(() => {
    void fetchActiveAlerts()
    void refreshModerationCount()

    const timer = window.setInterval(() => {
      void fetchActiveAlerts()
      void refreshModerationCount()
    }, 45_000)

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchActiveAlerts()
        void refreshModerationCount()
      }
    }

    window.addEventListener('focus', handleVisibilityOrFocus)
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
    }
  }, [fetchActiveAlerts, refreshModerationCount])

  const followedDistricts = accountSession?.alertDistricts ?? []

  useEffect(() => {
    if (followedDistricts.length === 0) {
      setOnlyFollowedOnMap(false)
    }
  }, [followedDistricts.length])

  const followedActiveCount = useMemo(
    () =>
      followedDistricts.length > 0
        ? activeAlerts.filter((item) => matchesFollowedDistricts(item, followedDistricts)).length
        : 0,
    [activeAlerts, followedDistricts],
  )

  const visibleAlerts = useMemo(() => {
    const bySeverity = activeAlerts.filter(
      (alert) => activeFilter === 'all' || alert.severity === activeFilter,
    )
    const filtered =
      onlyFollowedOnMap && followedDistricts.length > 0
        ? bySeverity.filter((alert) => matchesFollowedDistricts(alert, followedDistricts))
        : bySeverity

    return prioritizeFloods(filtered, followedDistricts)
  }, [activeAlerts, activeFilter, followedDistricts, onlyFollowedOnMap])
  const mapFilter = [
    activeFilter === 'all' ? '' : severityMeta[activeFilter].label,
    onlyFollowedOnMap ? 'Đang theo dõi' : '',
  ].filter(Boolean).join(' · ')
  const mapSummary = mapFilter
    ? `${mapFilter} · ${visibleAlerts.length}/${activeAlerts.length} điểm`
    : `${activeAlerts.length} điểm ngập`
  const clearMapFilters = () => {
    setActiveFilter('all')
    setOnlyFollowedOnMap(false)
    setSelectedAlertId(null)
    setMapFocus(undefined)
    setOverviewRequest(value => value + 1)
  }

  const acquireGps = useCallback(
    (flyMapToUser: boolean, notifyOnError = flyMapToUser) => {
      if (!navigator.geolocation) {
        setGpsSnapshot({
          label: 'Trình duyệt không hỗ trợ định vị GPS',
          loading: false,
        })
        if (notifyOnError) {
          showToast(
            'Thiết bị không hỗ trợ GPS',
            'Vui lòng kiểm tra quyền truy cập vị trí trên trình duyệt.',
          )
        }
        return
      }

      setGpsSnapshot((prev) => ({ ...prev, loading: true }))
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const nextCoord = { lat: coords.latitude, lng: coords.longitude }
          setUserCoordinates(nextCoord)
          setGpsSnapshot({
            lat: coords.latitude,
            lng: coords.longitude,
            label: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)} · TP.HCM`,
            loading: false,
          })
          if (flyMapToUser) {
            setMapFocus({
              id: `gps-${Date.now()}`,
              position: [coords.latitude, coords.longitude],
              zoom: 16,
            })
          }
        },
        () => {
          setGpsSnapshot({
            label: 'Chưa cấp quyền vị trí GPS trên trình duyệt',
            loading: false,
          })
          if (notifyOnError) {
            showToast(
              'Không lấy được vị trí GPS',
              'Hãy cho phép quyền truy cập Vị trí (Location) trong cài đặt trình duyệt.',
            )
          }
        },
        { enableHighAccuracy: true, timeout: 8000 },
      )
    },
    [showToast],
  )

  const handleOpenAlertOnMap = useCallback((alert: FloodAlert) => {
    setActiveFilter('all')
    setOnlyFollowedOnMap(false)
    setSelectedAlertId(alert.id)
    setMapFocus({
      id: `focus-${alert.id}-${Date.now()}`,
      position: [alert.lat, alert.lng],
      zoom: 16,
    })
    setTab('map')
    setPanelOpen(true)
  }, [])

  const handleSelectAlertFromMap = useCallback((alert: FloodAlert) => {
    setSelectedAlertId(alert.id)
    setMapFocus({
      id: `select-${alert.id}-${Date.now()}`,
      position: [alert.lat, alert.lng],
      zoom: 16,
    })
    setDetailAlert(alert)
  }, [])

  const handleAuthenticated = useCallback(
    (account: AccountProfile) => {
      setAccountSession(account)
      showToast(`Xin chào, ${account.displayName}`)

      if (pendingAuthIntent?.kind === 'report') {
        setPendingAuthIntent(null)
        setTab('map')
        setReportOpen(true)
        acquireGps(false)
      } else if (pendingAuthIntent?.kind === 'clearance') {
        const target = activeAlerts.find((item) => item.id === pendingAuthIntent.alertId) ?? null
        setPendingAuthIntent(null)
        setTab('map')
        if (target) setDetailAlert(target)
      }
    },
    [acquireGps, activeAlerts, pendingAuthIntent, showToast],
  )

  const handleLogout = () => {
    setPerspective('admin')
    clearAuthToken()
    setAccountSession(null)
    setPendingAuthIntent(null)
    if (tab === 'moderation') {
      setTab('map')
    }
    showToast('Đã đăng xuất tài khoản')
  }

  const perspectiveControl = isAdmin && (
    <label className="admin-perspective">
      Góc nhìn Admin
      <select value={perspective} onChange={(event) => {
        const next = event.target.value
        setPerspective(next)
        if (next === 'moderator') setTab('moderation')
        if (next === 'user' && tab === 'moderation') setTab('map')
      }}>
        <option value="admin">Admin (Đầy đủ)</option>
        <option value="user">Xem như User</option>
        <option value="moderator">Xem như Moderator</option>
      </select>
    </label>
  )
  const showBellDot = isModerator ? pendingQueueCount > 0 : followedActiveCount > 0
  const isModalOpen = reportOpen || Boolean(detailAlert)

  useEffect(() => {
    const navEl = navRef.current as (HTMLElement & { inert?: boolean }) | null
    const mainEl = mainRef.current as (HTMLElement & { inert?: boolean }) | null
    if (navEl) navEl.inert = isModalOpen
    if (mainEl) mainEl.inert = isModalOpen
  }, [isModalOpen])

  useEffect(() => {
    if (!layerMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (layerWrapperRef.current && !layerWrapperRef.current.contains(event.target as Node)) {
        setLayerMenuOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setLayerMenuOpen(false)
        layerTriggerRef.current?.focus()
        return
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const items = Array.from(
          layerWrapperRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
        )
        if (items.length === 0) return
        event.preventDefault()
        const currentIdx = items.findIndex((el) => el === document.activeElement)
        const nextIdx =
          event.key === 'ArrowDown'
            ? (currentIdx + 1 + items.length) % items.length
            : (currentIdx - 1 + items.length) % items.length
        items[nextIdx]?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [layerMenuOpen])

  return (
    <div className="app-shell">
      <nav
        ref={navRef}
        className="app-nav"
        aria-label="Điều hướng chính"
        aria-hidden={isModalOpen || undefined}
      >
        <div className="nav-brand">
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <div>
            <strong>FloodWarning</strong>
            <small>TP. Hồ Chí Minh</small>
          </div>
        </div>
        {perspectiveControl}

        <button
          type="button"
          aria-current={tab === 'map' ? 'page' : undefined}
          className={`nav-item ${tab === 'map' ? 'active' : ''}`}
          onClick={() => setTab('map')}
        >
          <Icon name="home" size={22} />
          <span>Bản đồ</span>
        </button>

        <button
          type="button"
          aria-current={tab === 'alerts' ? 'page' : undefined}
          className={`nav-item ${tab === 'alerts' ? 'active' : ''}`}
          onClick={() => setTab('alerts')}
        >
          <Icon name="alert" size={22} />
          <span>Cảnh báo</span>
        </button>

        <button
          type="button"
          className="report-button"
          onClick={() => {
            setReportOpen(true)
            acquireGps(false)
          }}
        >
          <span className="report-fab">
            <Icon name="camera" size={22} />
          </span>
          <span className="report-label">Báo ngập</span>
        </button>

        <button
          type="button"
          aria-current={tab === 'route' ? 'page' : undefined}
          className={`nav-item ${tab === 'route' ? 'active' : ''}`}
          onClick={() => setTab('route')}
        >
          <Icon name="route" size={22} />
          <span>Lộ trình</span>
        </button>

        {isModerator && (
          <button
            type="button"
            aria-current={tab === 'moderation' ? 'page' : undefined}
            className={`nav-item nav-item-mod ${tab === 'moderation' ? 'active' : ''}`}
            onClick={() => setTab('moderation')}
          >
            <Icon name="shield" size={22} />
            <span>Duyệt</span>
            {pendingQueueCount > 0 && (
              <em className="nav-count-badge">{pendingQueueCount}</em>
            )}
          </button>
        )}

        <button
          type="button"
          aria-current={tab === 'profile' ? 'page' : undefined}
          className={`nav-item ${tab === 'profile' ? 'active' : ''}`}
          onClick={() => setTab('profile')}
        >
          <Icon name="user" size={22} />
          <span>Cá nhân</span>
        </button>
      </nav>

      <main
        ref={mainRef}
        className={`app-main ${tab === 'map' ? 'is-map-view' : ''}`}
        aria-hidden={isModalOpen || undefined}
      >
        {tab === 'map' && (
          <div className={`map-layout ${panelOpen ? 'panel-open' : 'panel-collapsed'}`}>
            <section
              className={`bottom-panel ${panelOpen ? '' : 'collapsed'}`}
              aria-label="Danh sách cảnh báo ngập"
            >
              <button
                type="button"
                className="panel-handle"
                onClick={() => setPanelOpen((value) => !value)}
                aria-expanded={panelOpen}
                aria-label={panelOpen ? 'Thu gọn bảng cảnh báo' : 'Mở rộng bảng cảnh báo'}
              >
                {panelOpen ? <span className="panel-handle-bar" /> : <Icon name="chevron" size={18} />}
                {!panelOpen && (
                  <strong className="panel-collapsed-summary">
                    {alertsError || alertsLoading ? syncLabel : mapSummary}
                    {!alertsError && !alertsLoading && <small>{syncLabel}</small>}
                  </strong>
                )}
              </button>
              <div className="panel-heading">
                <div>
                  <p className="map-sync">{syncLabel}</p>
                  <h1>
                    {alertsLoading ? 'Đang tải…' : alertsError ? 'Thiếu dữ liệu mới' : mapSummary}
                  </h1>
                </div>
                {followedDistricts.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={onlyFollowedOnMap}
                    className="panel-follow"
                    aria-label={`Khu vực theo dõi (${followedActiveCount})`}
                    title="Chỉ hiện khu vực theo dõi"
                    onClick={() => {
                      setMapFocus(undefined)
                      setSelectedAlertId(null)
                      setOnlyFollowedOnMap((prev) => !prev)
                    }}
                  >
                    <Icon name="bell" size={17} />
                    <span>Theo dõi</span>
                    {followedActiveCount}
                  </button>
                )}
                <button
                  type="button"
                  className="panel-close-mobile"
                  onClick={() => setPanelOpen((value) => !value)}
                  aria-label="Thu gọn"
                  aria-expanded={panelOpen}
                >
                  <Icon name="chevron" size={20} />
                </button>
              </div>

              <div className="filter-row" role="group" aria-label="Lọc mức độ ngập">
                {([
                  ['all', 'Tất cả'],
                  ['critical', 'Nguy hiểm'],
                  ['warning', 'Cảnh báo'],
                  ['watch', 'Theo dõi'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={activeFilter === value}
                    className={activeFilter === value ? 'active' : ''}
                    onClick={() => {
                      setMapFocus(undefined)
                      setSelectedAlertId(null)
                      setActiveFilter(value)
                    }}
                  >
                    {value !== 'all' && (
                      <span style={{ background: severityMeta[value].color }} />
                    )}
                    {label}
                  </button>
                ))}

              </div>

              <div className="alert-list">
                {alertsError ? (
                  <div className="panel-empty-msg">
                    <p>{alertsError}</p>
                    <button type="button" onClick={() => void fetchActiveAlerts()}>
                      Thử kết nối lại
                    </button>
                  </div>
                ) : alertsLoading && visibleAlerts.length === 0 ? (
                  <div className="skeleton-list" aria-busy="true" aria-label="Đang tải danh sách điểm ngập">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="skeleton-card">
                        <span className="skeleton-line short" />
                        <span className="skeleton-line wide" />
                        <span className="skeleton-line medium" />
                      </div>
                    ))}
                  </div>
                ) : visibleAlerts.length > 0 ? (
                  visibleAlerts.map((alert) => (
                    <AlertCard
                      key={alert.id}
                      alert={alert}
                      selected={selectedAlertId === alert.id}
                      inFollowedDistrict={matchesFollowedDistricts(alert, followedDistricts)}
                      onClick={() => handleSelectAlertFromMap(alert)}
                    />
                  ))
                ) : activeAlerts.length === 0 ? (
                  <div className="safe-empty-state">
                    <div className="safe-empty-head">
                      <Icon name="check" size={18} />
                      <strong>Chưa có báo cáo ngập được xác minh</strong>
                    </div>
                    <p>
                      Bạn có thể xem lịch sử hoặc gửi báo cáo nếu gặp điểm ngập mới.
                    </p>
                    <div className="safe-empty-actions">
                      <button
                        type="button"
                        className="safe-action-secondary"
                        onClick={() => {
                          setRequestedAlertsSubTab({ tab: 'history', nonce: Date.now() })
                          setTab('alerts')
                        }}
                      >
                        Xem lịch sử ngập
                      </button>
                      <button
                        type="button"
                        className="safe-action-primary"
                        onClick={() => {
                          setReportOpen(true)
                          acquireGps(false)
                        }}
                      >
                        Báo ngập mới
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="panel-empty-msg">
                    <p>
                      {onlyFollowedOnMap
                        ? 'Chưa có điểm ngập nào trong các quận bạn đang theo dõi.'
                        : 'Không có tuyến đường nào đang ngập ở bộ lọc này.'}
                    </p>
                    <button
                      type="button"
                      onClick={clearMapFilters}
                    >
                      Đặt lại bộ lọc
                    </button>
                  </div>
                )}
              </div>
            </section>

            <div className="map-stage">
              <FloodMap
                overviewRequest={overviewRequest}
                alerts={alertsError ? [] : visibleAlerts}
                selectedAlertId={selectedAlertId}
                userLocation={userCoordinates}
                focusTarget={mapFocus}
                layerStyle={layerStyle}
                visible={tab === 'map'}
                onSelectAlert={handleSelectAlertFromMap}
              />
              <div className="map-shade" />
              {alertsError && (
                <button type="button" className="map-overview map-offline" onClick={() => void fetchActiveAlerts()}>
                  Chưa tải được cảnh báo · Thử lại
                </button>
              )}
              {mapFilter && !alertsError && (
                <button type="button" className="map-overview map-clear" onClick={clearMapFilters}>
                  Bỏ lọc
                </button>
              )}
              {!alertsError && visibleAlerts.length > 0 && (
                <button className="map-overview" type="button" onClick={() => {
                  setMapFocus(undefined)
                  setSelectedAlertId(null)
                  setOverviewRequest(n => n + 1)
                }}>
                  <Icon name="layers" size={16} />
                  {mapFilter ? `Xem đủ ${visibleAlerts.length}/${activeAlerts.length} điểm` : `Xem đủ ${visibleAlerts.length} điểm`}
                </button>
              )}

              <header className="top-bar">
                <div className="brand mobile-brand">
                  <span className="brand-mark" aria-hidden="true">
                    <span />
                  </span>
                  <div>
                    <strong>FloodWarning</strong>
                    <small>TP. Hồ Chí Minh</small>
                  </div>
                </div>

                <div className="live-status">
                  <span aria-hidden="true" />
                  <span>{syncLabel}</span>
                  {!alertsError && !alertsLoading && <b>{mapSummary}</b>}
                </div>

                <div className="top-bar-actions">
                  {isModerator && (
                    <button
                      type="button"
                      className="mobile-mod-pill"
                      onClick={() => setTab('moderation')}
                      aria-label={`Mở hàng đợi kiểm duyệt (${pendingQueueCount} mục)`}
                    >
                      <Icon name="shield" size={16} />
                      <span>Duyệt</span>
                      {pendingQueueCount > 0 && <b>{pendingQueueCount}</b>}
                    </button>
                  )}

                  <button
                    type="button"
                    className={`icon-button ${showBellDot ? 'has-badge' : ''}`}
                    onClick={() => setTab(isModerator && pendingQueueCount > 0 ? 'moderation' : 'alerts')}
                    aria-label={
                      isModerator && pendingQueueCount > 0
                        ? `Mở hàng đợi kiểm duyệt (${pendingQueueCount} mục chờ duyệt)`
                        : 'Xem danh sách cảnh báo'
                    }
                    title={
                      isModerator && pendingQueueCount > 0
                        ? `${pendingQueueCount} mục chờ kiểm duyệt`
                        : followedActiveCount > 0
                          ? `${followedActiveCount} điểm ngập trong khu vực bạn theo dõi`
                          : 'Danh sách cảnh báo toàn thành phố'
                    }
                  >
                    <Icon name="bell" />
                    {showBellDot && <i />}
                  </button>
                </div>
              </header>

              <div className="map-tools">
                <button
                  type="button"
                  aria-label="Về vị trí GPS của tôi"
                  title="Định vị GPS của tôi"
                  onClick={() => acquireGps(true, true)}
                >
                  <Icon name="location" />
                </button>
                <div className="map-layer-wrapper" ref={layerWrapperRef}>
                  <button
                    ref={layerTriggerRef}
                    type="button"
                    aria-label="Đổi lớp nền bản đồ"
                    title="Đổi lớp nền bản đồ"
                    aria-expanded={layerMenuOpen}
                    aria-haspopup="menu"
                    className={layerMenuOpen ? 'active' : ''}
                    onClick={() => setLayerMenuOpen((open) => !open)}
                  >
                    <Icon name="layers" />
                  </button>

                  {layerMenuOpen && (
                    <div className="layer-popover" role="menu" aria-label="Chọn lớp bản đồ">
                      {(Object.keys(MAP_LAYER_CONFIGS) as MapLayerStyle[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          role="menuitemradio"
                          aria-checked={layerStyle === key}
                          className={layerStyle === key ? 'active' : ''}
                          onClick={() => {
                            setLayerStyle(key)
                            setLayerMenuOpen(false)
                            layerTriggerRef.current?.focus()
                          }}
                        >
                          {MAP_LAYER_CONFIGS[key].label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="tab-pane" hidden={tab !== 'alerts'}>
          <AlertsPage
            activeAlerts={activeAlerts}
            initialLoading={alertsLoading}
            syncLabel={syncLabel}
            syncFailed={!!alertsError}
            followedDistricts={followedDistricts}
            requestedSubTab={requestedAlertsSubTab}
            onSelectAlert={(alert) => setDetailAlert(alert)}
            onRefreshActive={fetchActiveAlerts}
            onOpenReport={() => {
              setReportOpen(true)
              acquireGps(false)
            }}
          />
        </div>

        <div className="tab-pane" hidden={tab !== 'route'}>
          <RoutePage
            key={routeSession}
            avoidTarget={avoidTarget}
            onClearTarget={() => setAvoidTarget(null)}
            syncLabel={syncLabel}
            unavailable={alertsLoading || !!alertsError}
            onRetry={fetchActiveAlerts}
            activeAlerts={activeAlerts}
            userLocation={userCoordinates}
            gpsLoading={gpsSnapshot.loading}
            visible={tab === 'route'}
            onRequestGps={() => acquireGps(false, true)}
            onSelectAlert={(alert) => setDetailAlert(alert)}
          />
        </div>

        {tab === 'moderation' && isModerator && (
          <ModerationPage
            onQueueCountChange={(count) => setPendingQueueCount(count)}
            onModerated={async (message) => {
              showToast('Đã cập nhật kiểm duyệt', message)
              await fetchActiveAlerts()
            }}
          />
        )}

        {tab === 'profile' && (
          <AccountPage
            perspectiveControl={perspectiveControl}
            account={accountSession}
            refreshKey={myReportsRefreshKey}
            onAuthenticate={handleAuthenticated}
            onAccountUpdated={(account) => setAccountSession(account)}
            onNotify={(title, detail, tone) => showToast(title, detail, undefined, tone)}
            onLogout={handleLogout}
            onOpenModeration={isModerator ? () => setTab('moderation') : undefined}
          />
        )}
      </main>

      <ReportModal
        open={reportOpen}
        account={accountSession}
        gps={gpsSnapshot}
        onRefreshGps={() => acquireGps(false)}
        onClose={() => setReportOpen(false)}
        onRequireAuth={() => {
          setPendingAuthIntent({ kind: 'report' })
          setTab('profile')
        }}
        onSubmitted={async (message) => {
          setMyReportsRefreshKey((k) => k + 1)
          void refreshModerationCount()
          showToast('Đã gửi báo cáo ngập', message, {
            label: 'Xem trạng thái duyệt',
            onClick: () => {
              setToast(null)
              setTab('profile')
            },
          })
        }}
      />

      <AlertDetailDrawer
        alert={detailAlert}
        stale={!!alertsError || alertsLoading}
        missing={!!detailAlert && !alertsLoading && !alertsError && !activeAlerts.some(item => item.id === detailAlert.id)}
        onAvoid={(alert) => {
          setAvoidTarget(alert)
          setRouteSession(n => n + 1)
          setDetailAlert(null)
          setTab('route')
        }}
        account={accountSession}
        onClose={() => setDetailAlert(null)}
        onFocusOnMap={handleOpenAlertOnMap}
        onRequireAuth={() => {
          if (detailAlert) {
            setPendingAuthIntent({ kind: 'clearance', alertId: detailAlert.id })
          }
          setDetailAlert(null)
          setTab('profile')
        }}
        onAlertUpdated={async (message) => {
          showToast('Đã cập nhật tình trạng ngập', message)
          setMyReportsRefreshKey((k) => k + 1)
          await Promise.all([fetchActiveAlerts(), refreshModerationCount()])
        }}
      />

      {toast && (
        <div
          className={`toast ${toast.tone === 'error' ? 'tone-error' : ''}`}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <div className="toast-copy">
            <b>{toast.title}</b>
            {toast.detail && <span>{toast.detail}</span>}
          </div>
          <div className="toast-actions">
            {toast.actionLabel && toast.onAction && (
              <button type="button" className="toast-action-btn" onClick={toast.onAction}>
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="toast-close-btn"
              onClick={() => setToast(null)}
              aria-label="Đóng thông báo"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
