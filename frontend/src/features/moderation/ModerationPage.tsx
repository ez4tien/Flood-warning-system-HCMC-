import { useCallback, useEffect, useMemo, useState } from 'react'
import { CircleMarker, Polyline, Tooltip } from 'react-leaflet'
import { photoSourceLabel } from '../alerts/alert-data'
import Icon from '../../components/Icon'
import { moderationApi } from '../../services/api'
import type { ModerationQueueItem } from '../../services/api'
import {
  formatDateTimeVi,
  formatRelativeTime,
  haversineMeters,
  roadTypeMeta,
  severityMeta,
} from '../alerts/alert-data'
import type { ClearanceReport, FloodAlert } from '../alerts/alert-data'
import OpenStreetMapView from '../map/OpenStreetMapView'

const AI_FLAG_LABELS: Record<string, string> = {
  OUTSIDE_HCMC_BOUNDS: 'Ngoài phạm vi TP.HCM',
  MISSING_PHOTO: 'Thiếu ảnh hiện trường',
  GPS_DISTANCE_MISMATCH: 'GPS lệch >3km',
  INVALID_LOCAL_TIME: 'Thiếu/sai giờ thiết bị',
  FUTURE_LOCAL_TIMESTAMP: 'Giờ thiết bị vượt tương lai',
  LOCAL_TIME_SKEW_HIGH: 'Lệch giờ >60 phút',
  LOCAL_TIME_SKEW_MODERATE: 'Lệch giờ >20 phút',
  DUPLICATE_USER_SPAM_150M: 'Trùng tài khoản <150m',
  SPAM_BURST_150M: 'Báo dồn dập <150m',
  NEARBY_RECENT_REPORT_150M: 'Có báo cáo gần <150m',
  EXTREME_DEPTH_ANOMALY: 'Ngập cực sâu >=75cm',
  HIGH_DEPTH_WITHOUT_PHOTO: 'Ngập sâu không kèm ảnh',
  DEPTH_CONFLICT_NEARBY: 'Chênh độ sâu điểm lân cận',
}

type ModerationPageProps = {
  onModerated: (message: string) => Promise<void> | void
  onQueueCountChange?: (count: number) => void
}

function getScoreTone(score: number): 'high' | 'medium' | 'low' {
  if (score >= 75) return 'high'
  if (score >= 45) return 'medium'
  return 'low'
}

function formatDistanceMeters(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`
  return `${Math.round(meters)} m`
}

function QueueAlertCard({
  orderIndex,
  alert,
  busy,
  onAction,
}: {
  orderIndex: number
  alert: FloodAlert
  busy: boolean
  onAction: (
    alertId: string,
    payload: { action: 'approve' | 'reject'; ttlMinutes?: number; moderationNote?: string },
  ) => Promise<void>
}) {
  const defaultTtl = alert.ttlMinutes || roadTypeMeta[alert.roadType]?.defaultTtlMinutes || 75
  const [ttlInput, setTtlInput] = useState<string>(String(defaultTtl))
  const [note, setNote] = useState('')
  const [confirmingReject, setConfirmingReject] = useState(false)
  const [photoFailed, setPhotoFailed] = useState(false)

  const clampTtl = (raw: string): number => {
    const parsed = Number(raw)
    if (!raw.trim() || Number.isNaN(parsed)) return defaultTtl
    return Math.min(1440, Math.max(5, Math.round(parsed)))
  }

  const resolvedTtl = clampTtl(ttlInput)

  const sev = severityMeta[alert.severity]
  const road = roadTypeMeta[alert.roadType] ?? roadTypeMeta.standard
  const author =
    typeof alert.userId === 'object' && alert.userId
      ? `${alert.userId.displayName}${alert.userId.email ? ` (${alert.userId.email})` : ''}`
      : 'Người dùng'
  const scoreTone = getScoreTone(alert.aiCheck?.score ?? 0)

  const hasReporterGps =
    typeof alert.gpsLocation?.lat === 'number' && typeof alert.gpsLocation?.lng === 'number'
  const gpsOffsetMeters = hasReporterGps
    ? haversineMeters(
        { lat: alert.lat, lng: alert.lng },
        { lat: alert.gpsLocation!.lat!, lng: alert.gpsLocation!.lng! },
      )
    : null

  const mapFitPoints = useMemo(() => {
    const pts: [number, number][] =
      alert.path.length > 0
        ? alert.path.map(({ lat, lng }) => [lat, lng] as [number, number])
        : [[alert.lat, alert.lng]]
    if (hasReporterGps) {
      pts.push([alert.gpsLocation!.lat!, alert.gpsLocation!.lng!])
    }
    return pts
  }, [alert.gpsLocation, alert.lat, alert.lng, alert.path, hasReporterGps])

  return (
    <article className="mod-card">
      <div className="mod-card-head">
        <div className="mod-head-left">
          <span className="mod-fcfs-rank">#{orderIndex} · Theo thứ tự gửi</span>
          <span className="mod-type-badge type-alert">Báo ngập mới</span>
          <span
            className="detail-severity-pill"
            style={{ color: sev.textColor, background: sev.bg }}
          >
            {alert.depthCm}cm · {sev.label}
          </span>
        </div>
        <time className="mod-time" title={formatDateTimeVi(alert.createdAt)}>
          Gửi {formatRelativeTime(alert.createdAt)} ({formatDateTimeVi(alert.createdAt)})
        </time>
      </div>

      <div className="mod-card-body">
        <div className="mod-main-info">
          <h3>{alert.title}</h3>
          <p className="mod-address">{alert.address}</p>

          <dl className="mod-meta-list">
            <div>
              <dt>Người gửi</dt>
              <dd>{author}</dd>
            </div>
            <div>
              <dt>Hạ tầng đường</dt>
              <dd>{road.label}</dd>
            </div>
            <div>
              <dt>GPS thiết bị người gửi</dt>
              <dd>
                {hasReporterGps
                  ? `${alert.gpsLocation!.lat!.toFixed(5)}, ${alert.gpsLocation!.lng!.toFixed(5)} (lệch ${formatDistanceMeters(gpsOffsetMeters!)})`
                  : 'Không có tọa độ GPS thiết bị'}
              </dd>
            </div>
            <div>
              <dt>Giờ máy người gửi</dt>
              <dd>{alert.reportedAtLocal ? formatDateTimeVi(alert.reportedAtLocal) : 'Không có'}</dd>
            </div>
          </dl>

          <div className="mod-map-preview" aria-label="Bản đồ đối chiếu đoạn ngập và GPS người gửi">
            <OpenStreetMapView
              className="mod-map-leaflet"
              center={[alert.lat, alert.lng]}
              zoom={15}
              fitPoints={mapFitPoints.length > 1 ? mapFitPoints : undefined}
              scrollWheelZoom={false}
            >
              {alert.path.length > 1 && (
                <>
                  <Polyline
                    positions={alert.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
                    pathOptions={{ color: '#ffffff', opacity: 0.95, weight: 10 }}
                    interactive={false}
                  />
                  <Polyline
                    positions={alert.path.map(({ lat, lng }) => [lat, lng] as [number, number])}
                    pathOptions={{ color: sev.color, opacity: 1, weight: 6 }}
                    interactive={false}
                  />
                </>
              )}
              <CircleMarker
                center={[alert.lat, alert.lng]}
                radius={7}
                pathOptions={{ color: '#ffffff', fillColor: sev.color, fillOpacity: 1, weight: 2.5 }}
              >
                <Tooltip direction="top" className="flood-depth-tooltip">
                  Điểm ngập ({alert.depthCm}cm)
                </Tooltip>
              </CircleMarker>
              {hasReporterGps && (
                <CircleMarker
                  center={[alert.gpsLocation!.lat!, alert.gpsLocation!.lng!]}
                  radius={7}
                  pathOptions={{ color: '#ffffff', fillColor: '#1a73e8', fillOpacity: 1, weight: 2.5 }}
                >
                  <Tooltip direction="top" className="flood-depth-tooltip">
                    GPS người gửi (lệch {formatDistanceMeters(gpsOffsetMeters!)})
                  </Tooltip>
                </CircleMarker>
              )}
            </OpenStreetMapView>
            <span className="mod-map-legend">
              Đoạn ngập ({alert.path.length} điểm){hasReporterGps ? ' · Chấm xanh: GPS người gửi' : ''}
            </span>
          </div>

          {alert.note && (
            <p className="mod-user-note">
              <b>Ghi chú người dân:</b> {alert.note}
            </p>
          )}

          <div className={`mod-ai-box score-${scoreTone}`}>
            <div className="mod-ai-header">
              <strong>Điểm tin cậy AI: {alert.aiCheck?.score ?? 0}/100 điểm</strong>
              <span>
                {scoreTone === 'high'
                  ? 'Độ tin cậy tốt'
                  : scoreTone === 'medium'
                    ? 'Cần đối chiếu'
                    : 'Rủi ro cao'}
              </span>
            </div>
            <p>{alert.aiCheck?.summary || 'Chưa có nhận xét tự động.'}</p>
            {alert.aiCheck?.flags?.length > 0 && (
              <div className="mod-flag-list">
                {alert.aiCheck.flags.map((flag) => (
                  <span key={flag} className="mod-flag-chip">
                    {AI_FLAG_LABELS[flag] || flag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mod-media-col">
          {alert.photoUrl && !photoFailed ? (
            <a href={alert.photoUrl} target="_blank" rel="noreferrer" className="mod-photo-link">
              <img
                src={alert.photoUrl}
                alt={`${photoSourceLabel(alert.photoUrl)} · ${alert.address}`}
                loading="lazy"
                onError={() => setPhotoFailed(true)}
              />
              <span>{photoSourceLabel(alert.photoUrl)} · Mở ảnh</span>
            </a>
          ) : (
            <div className="mod-photo-empty">
              <Icon name="camera" size={24} />
              <span>{photoFailed ? 'Ảnh không khả dụng hoặc đã hết hạn lưu trữ' : 'Không đính kèm ảnh'}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mod-controls">
        <div className="mod-ttl-control">
          <label htmlFor={`ttl-${alert.id}`}>Thời hạn tự gỡ (5–1440 phút):</label>
          <div className="mod-ttl-inputs">
            <input
              id={`ttl-${alert.id}`}
              type="text"
              inputMode="numeric"
              value={ttlInput}
              onChange={(event) => {
                const digitsOnly = event.target.value.replace(/[^\d]/g, '').slice(0, 4)
                setTtlInput(digitsOnly)
              }}
              onBlur={() => setTtlInput(String(clampTtl(ttlInput)))}
            />
            {[30, 45, 75, 120].map((preset) => (
              <button
                key={preset}
                type="button"
                className={resolvedTtl === preset ? 'active' : ''}
                onClick={() => setTtlInput(String(preset))}
              >
                {preset}p
              </button>
            ))}
          </div>
        </div>

        <input
          aria-label="Ghi chú kiểm duyệt báo ngập"
          className="mod-note-input"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ghi chú kiểm duyệt (tùy chọn)..."
        />

        <div className="mod-action-buttons">
          {confirmingReject ? (
            <>
              <button
                type="button"
                className="mod-cancel-confirm-btn"
                disabled={busy}
                onClick={() => setConfirmingReject(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="mod-reject-btn is-confirming"
                disabled={busy}
                onClick={() => {
                  setConfirmingReject(false)
                  void onAction(alert.id, { action: 'reject', moderationNote: note })
                }}
              >
                <Icon name="close" size={17} />
                Xác nhận từ chối
              </button>
            </>
          ) : (
            <button
              type="button"
              className="mod-reject-btn"
              disabled={busy}
              onClick={() => setConfirmingReject(true)}
            >
              <Icon name="close" size={17} />
              Từ chối
            </button>
          )}
          {!confirmingReject && <button
            type="button"
            className="mod-approve-btn"
            disabled={busy}
            onClick={() => {
              const finalTtl = clampTtl(ttlInput)
              setTtlInput(String(finalTtl))
              setConfirmingReject(false)
              void onAction(alert.id, {
                action: 'approve',
                ttlMinutes: finalTtl,
                moderationNote: note,
              })
            }}
          >
            <Icon name="check" size={17} />
            Duyệt lên bản đồ ({resolvedTtl}p)
          </button>}
        </div>
      </div>
    </article>
  )
}

function QueueClearanceCard({
  orderIndex,
  clearance,
  busy,
  onAction,
}: {
  orderIndex: number
  clearance: ClearanceReport
  busy: boolean
  onAction: (
    clearanceId: string,
    payload: { action: 'approve' | 'reject'; moderationNote?: string },
  ) => Promise<void>
}) {
  const [note, setNote] = useState('')
  const [confirmAction, setConfirmAction] = useState<'approve' | 'reject' | null>(null)
  const [photoFailed, setPhotoFailed] = useState(false)
  const targetAlert =
    typeof clearance.alertId === 'object' && clearance.alertId ? clearance.alertId : null
  const author =
    typeof clearance.userId === 'object' && clearance.userId
      ? `${clearance.userId.displayName}${clearance.userId.email ? ` (${clearance.userId.email})` : ''}`
      : 'Người dùng'
  const suspicious = Boolean(clearance.aiCheck?.suspicious)

  return (
    <article className={`mod-card ${suspicious ? 'is-suspicious' : ''}`}>
      <div className="mod-card-head">
        <div className="mod-head-left">
          <span className="mod-fcfs-rank">#{orderIndex} · Theo thứ tự gửi</span>
          <span className={`mod-type-badge ${suspicious ? 'type-suspicious' : 'type-clearance'}`}>
            {suspicious ? 'Báo hết ngập nghi vấn' : 'Báo đã hết ngập'}
          </span>
        </div>
        <time className="mod-time">
          Gửi {formatRelativeTime(clearance.createdAt)} ({formatDateTimeVi(clearance.createdAt)})
        </time>
      </div>

      <div className="mod-card-body">
        <div className="mod-main-info">
          <h3>
            Yêu cầu gỡ điểm ngập:{' '}
            {targetAlert ? `${targetAlert.address} (${targetAlert.depthCm}cm)` : 'Điểm ngập'}
          </h3>
          {targetAlert && <p className="mod-address">Tình trạng gốc: {targetAlert.title}</p>}

          <dl className="mod-meta-list">
            <div>
              <dt>Người báo hết ngập</dt>
              <dd>{author}</dd>
            </div>
            <div>
              <dt>Giờ máy người gửi</dt>
              <dd>
                {clearance.reportedAtLocal ? formatDateTimeVi(clearance.reportedAtLocal) : 'Không có'}
              </dd>
            </div>
          </dl>

          {clearance.note && (
            <p className="mod-user-note">
              <b>Ghi chú rút nước:</b> {clearance.note}
            </p>
          )}

          <div className={`mod-ai-box ${suspicious ? 'score-low' : 'score-high'}`}>
            <div className="mod-ai-header">
              <strong>
                Điểm tin cậy rút nước: {clearance.aiCheck?.score ?? 0}/100 điểm
              </strong>
              <span>{suspicious ? 'Cảnh báo nghi vấn báo giả' : 'Hợp lệ · Chờ xác nhận'}</span>
            </div>
            <p>{clearance.aiCheck?.reason || 'Đang chờ Kiểm duyệt viên xác minh.'}</p>
          </div>
        </div>

        <div className="mod-media-col">
          {clearance.photoUrl && !photoFailed ? (
            <a href={clearance.photoUrl} target="_blank" rel="noreferrer" className="mod-photo-link">
              <img
                src={clearance.photoUrl}
                alt="Ảnh xác nhận hết ngập"
                loading="lazy"
                onError={() => setPhotoFailed(true)}
              />
              <span>Mở ảnh gốc</span>
            </a>
          ) : (
            <div className="mod-photo-empty">
              <Icon name="camera" size={24} />
              <span>{photoFailed ? 'Ảnh không khả dụng hoặc đã hết hạn lưu trữ' : 'Không có ảnh rút nước'}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mod-controls">
        <input
          aria-label="Ghi chú xử lý báo hết ngập"
          className="mod-note-input"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ghi chú xử lý báo hết ngập (tùy chọn)..."
        />

        <div className="mod-action-buttons">
          {confirmAction ? (
            <>
              <button
                type="button"
                className="mod-cancel-confirm-btn"
                disabled={busy}
                onClick={() => setConfirmAction(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={confirmAction === 'reject' ? 'mod-reject-btn is-confirming' : 'mod-approve-btn'}
                disabled={busy}
                onClick={() => {
                  const next = confirmAction
                  setConfirmAction(null)
                  void onAction(clearance.id, { action: next, moderationNote: note })
                }}
              >
                <Icon name={confirmAction === 'reject' ? 'close' : 'check'} size={17} />
                {confirmAction === 'reject'
                  ? 'Xác nhận từ chối yêu cầu'
                  : 'Xác nhận gỡ điểm ngập này'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="mod-reject-btn"
                disabled={busy}
                onClick={() => setConfirmAction('reject')}
              >
                <Icon name="close" size={17} />
                Từ chối (Giữ cảnh báo)
              </button>
              <button
                type="button"
                className="mod-approve-btn"
                disabled={busy}
                onClick={() => setConfirmAction('approve')}
              >
                <Icon name="check" size={17} />
                Xác nhận hết ngập (Gỡ)
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  )
}

export default function ModerationPage({
  onModerated,
  onQueueCountChange,
}: ModerationPageProps) {
  const [queue, setQueue] = useState<ModerationQueueItem[]>([])
  const [counts, setCounts] = useState({ total: 0, alerts: 0, clearances: 0 })
  const [filterType, setFilterType] = useState<'all' | 'alert' | 'clearance'>('all')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const loadQueue = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      setError('')
      try {
        const data = await moderationApi.getQueue()
        setQueue(data.queue)
        setCounts(data.counts)
        onQueueCountChange?.(data.counts.total)
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Không thể tải hàng đợi kiểm duyệt.')
        }
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [onQueueCountChange],
  )

  useEffect(() => {
    void loadQueue(false)
    const timer = window.setInterval(() => {
      void loadQueue(true)
    }, 45_000)
    return () => window.clearInterval(timer)
  }, [loadQueue])

  const filteredQueue = useMemo(
    () =>
      queue.filter((entry) => filterType === 'all' || entry.queueType === filterType),
    [filterType, queue],
  )

  const handleAlertDecision = async (
    alertId: string,
    payload: { action: 'approve' | 'reject'; ttlMinutes?: number; moderationNote?: string },
  ) => {
    setBusyId(alertId)
    setError('')
    try {
      const res = await moderationApi.moderateAlert(alertId, payload)
      await Promise.all([loadQueue(false), Promise.resolve(onModerated(res.message))])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý báo cáo ngập.')
    } finally {
      setBusyId(null)
    }
  }

  const handleClearanceDecision = async (
    clearanceId: string,
    payload: { action: 'approve' | 'reject'; moderationNote?: string },
  ) => {
    setBusyId(clearanceId)
    setError('')
    try {
      const res = await moderationApi.moderateClearance(clearanceId, payload)
      await Promise.all([loadQueue(false), Promise.resolve(onModerated(res.message))])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý báo cáo hết ngập.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="app-page moderation-page">
      <div className="page-container moderation-container">
        <header className="page-header">
          <div>
            <p>Điều phối viên · Ưu tiên theo thứ tự gửi (Cũ nhất lên đầu)</p>
            <h1>Hàng đợi kiểm duyệt</h1>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => void loadQueue(false)}
            aria-label="Làm mới hàng đợi"
          >
            <Icon name="refresh" size={19} />
          </button>
        </header>

        <div className="summary-strip summary-strip-3">
          <div>
            <span>Tổng chờ xử lý</span>
            <strong>{counts.total} mục</strong>
          </div>
          <div>
            <span>Báo ngập mới</span>
            <strong>{counts.alerts} báo cáo</strong>
          </div>
          <div>
            <span>Báo hết ngập</span>
            <strong className={counts.clearances > 0 ? 'danger' : ''}>
              {counts.clearances} yêu cầu
            </strong>
          </div>
        </div>

        <div className="subtab-bar" role="tablist" aria-label="Lọc loại báo cáo chờ duyệt">
          <button
            type="button"
            role="tab"
            aria-selected={filterType === 'all'}
            className={filterType === 'all' ? 'active' : ''}
            onClick={() => setFilterType('all')}
          >
            Tất cả <span>{counts.total}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterType === 'alert'}
            className={filterType === 'alert' ? 'active' : ''}
            onClick={() => setFilterType('alert')}
          >
            Báo ngập mới <span>{counts.alerts}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterType === 'clearance'}
            className={filterType === 'clearance' ? 'active' : ''}
            onClick={() => setFilterType('clearance')}
          >
            Báo hết ngập <span>{counts.clearances}</span>
          </button>
        </div>

        {error && <p className="route-routing-error" role="alert">{error}</p>}

        {loading && filteredQueue.length === 0 ? (
          <div className="skeleton-list" aria-busy="true" aria-label="Đang tải hàng đợi kiểm duyệt">
            {[0, 1].map((idx) => (
              <div key={idx} className="skeleton-card is-tall">
                <span className="skeleton-line short" />
                <span className="skeleton-line wide" />
                <span className="skeleton-line medium" />
              </div>
            ))}
          </div>
        ) : filteredQueue.length === 0 ? (
          <div className="empty-state-box">
            <strong>Hàng đợi đã được xử lý sạch</strong>
            <p>Không còn báo cáo ngập hoặc yêu cầu gỡ ngập nào đang chờ xác minh.</p>
          </div>
        ) : (
          <div className="mod-queue-list">
            {filteredQueue.map((entry, idx) =>
              entry.queueType === 'alert' ? (
                <QueueAlertCard
                  key={`alert-${entry.item.id}`}
                  orderIndex={idx + 1}
                  alert={entry.item}
                  busy={busyId === entry.item.id}
                  onAction={handleAlertDecision}
                />
              ) : (
                <QueueClearanceCard
                  key={`clearance-${entry.item.id}`}
                  orderIndex={idx + 1}
                  clearance={entry.item}
                  busy={busyId === entry.item.id}
                  onAction={handleClearanceDecision}
                />
              ),
            )}
          </div>
        )}
      </div>
    </section>
  )
}
