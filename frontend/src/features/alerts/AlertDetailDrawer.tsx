import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Icon from '../../components/Icon'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { alertsApi } from '../../services/api'
import type { AccountProfile } from '../account/account-data'
import {
  alertStatusMeta,
  formatDateTimeVi,
  formatRemainingCountdown,
  getDepthImpactLabel,
  photoSourceLabel,
  roadTypeMeta,
  severityMeta,
} from './alert-data'
import type { FloodAlert } from './alert-data'

type AlertDetailDrawerProps = {
  alert: FloodAlert | null
  account: AccountProfile | null
  onClose: () => void
  onFocusOnMap?: (alert: FloodAlert) => void
  onAvoid: (alert: FloodAlert) => void
  missing: boolean
  stale: boolean
  onRequireAuth: () => void
  onAlertUpdated: (message: string) => Promise<void> | void
}

export default function AlertDetailDrawer({
  alert,
  account,
  onClose,
  onFocusOnMap,
  onAvoid, missing, stale,
  onRequireAuth,
  onAlertUpdated,
}: AlertDetailDrawerProps) {
  const drawerRef = useRef<HTMLElement | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [clearanceOpen, setClearanceOpen] = useState(false)
  const [clearanceNote, setClearanceNote] = useState('')
  const [clearanceFile, setClearanceFile] = useState<File | null>(null)
  const [clearancePreview, setClearancePreview] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [photoLoaded, setPhotoLoaded] = useState(false)
  const [photoFailed, setPhotoFailed] = useState(false)

  useAccessibleDialog(Boolean(alert), drawerRef, onClose)

  useEffect(() => {
    setClearanceOpen(false)
    setClearanceNote('')
    setClearanceFile(null)
    setClearancePreview(null)
    setError('')
    setPhotoLoaded(false)
    setPhotoFailed(false)
  }, [alert?.id, alert?.photoUrl])

  useEffect(() => {
    return () => {
      if (clearancePreview) {
        URL.revokeObjectURL(clearancePreview)
      }
    }
  }, [clearancePreview])

  useEffect(() => {
    if (!alert || alert.status !== 'active' || !alert.expiresAt) return
    setNowMs(Date.now())
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [alert])

  if (!alert) return null

  const sev = severityMeta[alert.severity]
  const road = roadTypeMeta[alert.roadType] ?? roadTypeMeta.standard
  const statusInfo = alertStatusMeta[alert.status]
  const countdown = formatRemainingCountdown(alert.expiresAt, nowMs)
  const ended = alert.status === 'active' && (missing || countdown.expired)
  const canAct = alert.status === 'active' && !ended && !stale
  const reporterName =
    typeof alert.userId === 'object' && alert.userId?.displayName
      ? alert.userId.displayName
      : 'Người dùng cộng đồng'

  const handleClearanceSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canAct) return
    if (!account) {
      onRequireAuth()
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const response = await alertsApi.submitClearance(alert.id, {
        photo: clearanceFile,
        note: clearanceNote,
        reportedAtLocal: new Date().toISOString(),
      })
      await onAlertUpdated(response.message)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi báo cáo hết ngập.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-detail-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="detail-drawer" ref={drawerRef} tabIndex={-1}>
        <header className="detail-drawer-header">
          <div className="detail-badges">
            <span
              className="detail-severity-pill"
              style={{ color: sev.textColor, background: sev.bg }}
            >
              {sev.label} · {alert.depthCm}cm
            </span>
            <span className={`detail-status-pill tone-${statusInfo.tone}`}>
              {ended ? 'Không còn hiệu lực' : stale && alert.status === 'active' ? 'Chưa cập nhật' : statusInfo.label}
            </span>
          </div>
          <button
            type="button"
            className="detail-close-btn"
            onClick={onClose}
            aria-label="Đóng chi tiết điểm ngập"
          >
            <Icon name="close" size={20} />
          </button>
        </header>

        <div className="detail-body">
          <h2 id="alert-detail-title">{alert.title}</h2>
          <p className="detail-address">{alert.address}</p>
          {(alert.startLocation || alert.endLocation) && (
            <p className="detail-endpoints">
              Đoạn ghi nhận: <b>{alert.startLocation || 'Đầu tuyến'}</b> → <b>{alert.endLocation || 'Cuối tuyến'}</b>
            </p>
          )}

          <p
            className="detail-impact-banner"
            style={{
              color: sev.textColor,
              background: sev.bg,
              borderColor: `${sev.color}40`,
            }}
          >
            {getDepthImpactLabel(alert.depthCm)}
          </p>

          {ended ? (
            <p role="status" className="route-routing-error">
              Điểm này không còn trong danh sách đang ngập. Bạn có thể quay lại bản đồ để xem các cảnh báo khác.
            </p>
          ) : stale && alert.status === 'active' ? (
            <p role="alert" className="route-routing-error">Chưa cập nhật được tình trạng ngập. Hãy thử lại từ bản đồ.</p>
          ) : alert.status === 'active' && (
            <div className={`detail-ttl-banner ${countdown.expired ? 'is-expired' : ''}`}>
              <Icon name="clock" size={18} />
              <div>
                <span>Thời gian hiệu lực còn lại trước khi tự gỡ</span>
                <strong>{countdown.text}</strong>
              </div>
            </div>
          )}

          {canAct && (
            <button className="avoid-link" type="button" onClick={() => onAvoid(alert)}>
              <Icon name="route" size={19} /> Tìm đường tránh đoạn này
            </button>
          )}

          {alert.photoUrl && !photoFailed ? (
            <figure className="detail-photo-frame">
              <div className={`detail-photo-stage ${photoLoaded ? 'is-loaded' : 'is-loading'}`}>
                {!photoLoaded && <div className="detail-photo-shimmer" aria-hidden="true" />}
                <img
                  src={alert.photoUrl}
                  alt={`${photoSourceLabel(alert.photoUrl)} · ${alert.address}`}
                  loading="lazy"
                  onLoad={() => setPhotoLoaded(true)}
                  onError={() => setPhotoFailed(true)}
                />
              </div>
              <figcaption>
                <span>{photoSourceLabel(alert.photoUrl)}</span>
                <a href={alert.photoUrl} target="_blank" rel="noreferrer">
                  Mở ảnh gốc
                </a>
              </figcaption>
            </figure>
          ) : (
            <div className="detail-no-photo">
              <Icon name="camera" size={20} />
              <span>
                {photoFailed
                  ? 'Không thể tải ảnh hiện trường lúc này (hoặc ảnh đã được hệ thống tự động dọn).'
                  : 'Báo cáo này không đính kèm ảnh (hoặc ảnh đã tự động dọn sau thời hạn lưu trữ).'}
              </span>
            </div>
          )}

          <dl className="detail-meta-grid">
            <div>
              <dt>Phân cấp hạ tầng</dt>
              <dd>{road.label}</dd>
            </div>
            <div>
              <dt>{alert.status === 'active' ? 'Độ sâu ghi nhận' : alert.status === 'resolved' ? 'Thời điểm rút nước' : 'Hết hiệu lực lúc'}</dt>
              <dd>
                {alert.status === 'active' ? `${alert.depthCm} cm` : formatDateTimeVi(
                  alert.status === 'resolved' ? alert.resolvedAt : alert.expiresAt || alert.createdAt,
                )}
              </dd>
            </div>
            <div>
              <dt>Người báo cáo</dt>
              <dd>{reporterName}</dd>
            </div>
            <div>
              <dt>Thời điểm duyệt / gửi</dt>
              <dd>{formatDateTimeVi(alert.approvedAt || alert.createdAt)}</dd>
            </div>
          </dl>

          {alert.note && (
            <div className="detail-note-box">
              <span>Ghi chú hiện trường</span>
              <p>{alert.note}</p>
            </div>
          )}

          <div className="detail-actions-row">
            {onFocusOnMap && (
              <button
                type="button"
                className="secondary-action-btn"
                onClick={() => {
                  onFocusOnMap(alert)
                  onClose()
                }}
              >
                <Icon name="location" size={18} />
                {ended ? 'Quay lại bản đồ' : 'Xem trên bản đồ'}
              </button>
            )}

            {canAct && !clearanceOpen && (
              <button
                type="button"
                className="primary-action-btn"
                onClick={() => {
                  if (!account) {
                    onRequireAuth()
                    return
                  }
                  setClearanceOpen(true)
                }}
              >
                <Icon name="check" size={18} />
                Báo đã hết ngập
              </button>
            )}
          </div>

          {canAct && clearanceOpen && (
            <form className="clearance-form" onSubmit={handleClearanceSubmit}>
              <div className="clearance-form-head">
                <strong>Xác nhận tuyến đường đã rút nước</strong>
                <button type="button" onClick={() => setClearanceOpen(false)}>
                  Thu gọn
                </button>
              </div>
              <p className="clearance-helper">
                Cần 2 người dùng xác nhận hợp lệ (hoặc 1 Kiểm duyệt viên) để gỡ điểm ngập. Báo rút quá sớm sẽ được AI chuyển cho Kiểm duyệt viên đối chiếu.
              </p>

              <label className="clearance-photo-picker">
                <Icon name="camera" size={18} />
                <span>{clearanceFile ? clearanceFile.name : 'Đính kèm ảnh đường đã khô ráo (khuyến nghị)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null
                    setClearanceFile(file)
                    if (clearancePreview) URL.revokeObjectURL(clearancePreview)
                    setClearancePreview(file ? URL.createObjectURL(file) : null)
                  }}
                />
              </label>

              {clearancePreview && (
                <div className="clearance-photo-preview">
                  <img src={clearancePreview} alt="Ảnh xác nhận hết ngập" />
                </div>
              )}

              <textarea
                aria-label="Ghi chú xác nhận đã hết ngập"
                value={clearanceNote}
                onChange={(event) => setClearanceNote(event.target.value)}
                placeholder="Ghi chú thêm (VD: Nước đã rút sát vỉa hè, xe lưu thông bình thường...)"
                rows={2}
              />

              {error && <p className="segment-error" role="alert">{error}</p>}

              <button type="submit" className="primary-button" disabled={submitting}>
                {submitting ? (
                  <span className="btn-spinner" aria-hidden="true" />
                ) : (
                  <Icon name="check" size={18} />
                )}
                {submitting ? 'Đang gửi xác nhận...' : 'Gửi báo cáo đã hết ngập'}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
