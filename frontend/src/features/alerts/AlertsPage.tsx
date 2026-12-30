import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from '../../components/Icon'
import { alertsApi } from '../../services/api'
import AlertCard from './AlertCard'
import { matchesFollowedDistricts, severityMeta } from './alert-data'
import type { FloodAlert, Severity } from './alert-data'

type AlertsPageProps = {
  activeAlerts: FloodAlert[]
  followedDistricts?: string[]
  onSelectAlert: (alert: FloodAlert) => void
  onRefreshActive: () => Promise<void>
}

export default function AlertsPage({
  activeAlerts,
  followedDistricts = [],
  onSelectAlert,
  onRefreshActive,
}: AlertsPageProps) {
  const [subTab, setSubTab] = useState<'active' | 'history'>('active')
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all')
  const [onlyFollowed, setOnlyFollowed] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [historyAlerts, setHistoryAlerts] = useState<FloodAlert[]>([])
  const [remoteResults, setRemoteResults] = useState<FloodAlert[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (followedDistricts.length === 0) {
      setOnlyFollowed(false)
    }
  }, [followedDistricts.length])

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 260)
    return () => window.clearTimeout(handle)
  }, [searchInput])

  const loadHistoryBaseline = useCallback(async () => {
    try {
      const res = await alertsApi.list({ status: 'history' })
      setHistoryAlerts(res.alerts)
    } catch {
      // Handled in main query effect when history tab is active
    }
  }, [])

  useEffect(() => {
    void loadHistoryBaseline()
  }, [loadHistoryBaseline, activeAlerts.length])

  useEffect(() => {
    let cancelled = false

    const hasRemoteQuery = Boolean(debouncedSearch) || severityFilter !== 'all' || subTab === 'history'
    if (!hasRemoteQuery && subTab === 'active') {
      setRemoteResults(null)
      setError('')
      return
    }

    const fetchFiltered = async () => {
      setLoading(true)
      setError('')
      try {
        const res = await alertsApi.list({
          status: subTab,
          severity: severityFilter,
          search: debouncedSearch,
        })
        if (cancelled) return
        setRemoteResults(res.alerts)
        if (subTab === 'history' && !debouncedSearch && severityFilter === 'all') {
          setHistoryAlerts(res.alerts)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Không thể tải danh sách cảnh báo.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void fetchFiltered()
    return () => {
      cancelled = true
    }
  }, [subTab, severityFilter, debouncedSearch])

  const displayedAlerts = useMemo(() => {
    const base = remoteResults !== null
      ? remoteResults
      : subTab === 'active'
        ? activeAlerts
        : historyAlerts

    const filtered = onlyFollowed && followedDistricts.length > 0
      ? base.filter((item) => matchesFollowedDistricts(item, followedDistricts))
      : base

    if (followedDistricts.length === 0 || subTab !== 'active') return filtered

    return [...filtered].sort((a, b) => {
      const aMatch = matchesFollowedDistricts(a, followedDistricts) ? 1 : 0
      const bMatch = matchesFollowedDistricts(b, followedDistricts) ? 1 : 0
      return bMatch - aMatch
    })
  }, [activeAlerts, followedDistricts, historyAlerts, onlyFollowed, remoteResults, subTab])

  const criticalActiveCount = useMemo(
    () => activeAlerts.filter((item) => item.severity === 'critical').length,
    [activeAlerts],
  )

  const followedActiveCount = useMemo(
    () =>
      followedDistricts.length > 0
        ? activeAlerts.filter((item) => matchesFollowedDistricts(item, followedDistricts)).length
        : 0,
    [activeAlerts, followedDistricts],
  )

  const handleManualRefresh = async () => {
    setLoading(true)
    setError('')
    try {
      await Promise.all([onRefreshActive(), loadHistoryBaseline()])
      if (remoteResults !== null) {
        const res = await alertsApi.list({
          status: subTab,
          severity: severityFilter,
          search: debouncedSearch,
        })
        setRemoteResults(res.alerts)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể làm mới dữ liệu.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="app-page">
      <div className="page-container">
        <header className="page-header">
          <div>
            <p>Cập nhật trực tiếp toàn thành phố</p>
            <h1>Tuyến đường ngập</h1>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => void handleManualRefresh()}
            aria-label="Làm mới danh sách"
            title="Làm mới dữ liệu"
          >
            <Icon name="refresh" size={19} />
          </button>
        </header>

        <div className="summary-strip summary-strip-3">
          <div>
            <span>Đang ngập</span>
            <strong>{activeAlerts.length} tuyến</strong>
          </div>
          <div>
            <span>Ngập nguy hiểm</span>
            <strong className="danger">{criticalActiveCount} điểm</strong>
          </div>
          <div>
            <span>Lịch sử đã gỡ</span>
            <strong>{historyAlerts.length} bản ghi</strong>
          </div>
        </div>

        <div className="subtab-bar" role="tablist" aria-label="Chế độ xem cảnh báo">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'active'}
            className={subTab === 'active' ? 'active' : ''}
            onClick={() => setSubTab('active')}
          >
            Đang ngập <span>{activeAlerts.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'history'}
            className={subTab === 'history' ? 'active' : ''}
            onClick={() => setSubTab('history')}
          >
            Lịch sử ngập <span>{historyAlerts.length}</span>
          </button>
        </div>

        <label className="search-box">
          <Icon name="search" size={19} />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Tìm tên đường, giao lộ, quận hoặc ghi chú..."
            aria-label="Tìm kiếm tuyến đường ngập"
          />
          {searchInput && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setSearchInput('')}
              aria-label="Xóa từ khóa tìm kiếm"
            >
              <Icon name="close" size={16} />
            </button>
          )}
        </label>

        <div className="filter-row page-filter-row" role="group" aria-label="Lọc theo mức độ ngập">
          {([
            ['all', 'Tất cả'],
            ['critical', 'Nguy hiểm'],
            ['warning', 'Cảnh báo'],
            ['watch', 'Theo dõi'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={severityFilter === value}
              className={severityFilter === value ? 'active' : ''}
              onClick={() => setSeverityFilter(value)}
            >
              {value !== 'all' && (
                <span style={{ background: severityMeta[value].color }} />
              )}
              {label}
            </button>
          ))}

          {followedDistricts.length > 0 && (
            <button
              type="button"
              aria-pressed={onlyFollowed}
              className={`followed-filter-pill ${onlyFollowed ? 'active' : ''}`}
              onClick={() => setOnlyFollowed((prev) => !prev)}
            >
              Khu vực theo dõi ({followedActiveCount})
            </button>
          )}
        </div>

        <div className="section-title">
          <h2>{subTab === 'active' ? 'Các tuyến đang ngập' : 'Lịch sử đã rút nước & hết hạn'}</h2>
          <span>{loading ? 'Đang tải...' : `${displayedAlerts.length} kết quả`}</span>
        </div>

        {error && <p className="route-routing-error" role="alert">{error}</p>}

        {displayedAlerts.length > 0 ? (
          <div className="page-alert-list">
            {displayedAlerts.map((alert) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                inFollowedDistrict={matchesFollowedDistricts(alert, followedDistricts)}
                onClick={() => onSelectAlert(alert)}
              />
            ))}
          </div>
        ) : (
          <div className="empty-state-box">
            <strong>
              {loading
                ? 'Đang tải dữ liệu cảnh báo...'
                : onlyFollowed
                  ? 'Không có điểm ngập nào trong các quận bạn đang theo dõi'
                  : debouncedSearch
                    ? `Không tìm thấy kết quả cho "${debouncedSearch}"`
                    : subTab === 'active'
                      ? 'Hiện chưa có tuyến đường nào đang ngập'
                      : 'Chưa có bản ghi lịch sử ngập'}
            </strong>
            <p>
              {subTab === 'active'
                ? 'Khi Kiểm duyệt viên xác nhận báo cáo mới từ cộng đồng, điểm ngập sẽ hiển thị trực tiếp tại đây.'
                : 'Các điểm ngập sau khi hết thời hạn TTL hoặc được xác nhận đã rút nước sẽ lưu tại mục này.'}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
