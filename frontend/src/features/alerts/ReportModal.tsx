import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { CircleMarker, Polyline } from 'react-leaflet'
import Icon from '../../components/Icon'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { alertsApi, routesApi } from '../../services/api'
import type { AccountProfile } from '../account/account-data'
import OpenStreetMapView from '../map/OpenStreetMapView'
import {
  computeSeverityFromDepth,
  formatDateTimeVi,
  getDepthImpactLabel,
  roadTypeMeta,
  severityMeta,
} from './alert-data'
import type { Coordinate, RoadType } from './alert-data'

export type GpsSnapshot = {
  lat?: number
  lng?: number
  label: string
  loading: boolean
}

type ReportModalProps = {
  open: boolean
  account: AccountProfile | null
  gps: GpsSnapshot
  onRefreshGps: () => void
  onClose: () => void
  onRequireAuth: () => void
  onSubmitted: (message: string) => Promise<void> | void
}

const DEPTH_MILESTONES = [
  { cm: 12, text: '<15cm: Ngập mắt cá', matches: (depth: number) => depth < 15 },
  { cm: 28, text: '20–35cm: Nửa bánh / ống pô', matches: (depth: number) => depth >= 20 && depth <= 35 },
  { cm: 48, text: '>=40cm: Ngập yên / chết máy', matches: (depth: number) => depth >= 40 },
]

export default function ReportModal({
  open,
  account,
  gps,
  onRefreshGps,
  onClose,
  onRequireAuth,
  onSubmitted,
}: ReportModalProps) {
  const sheetRef = useRef<HTMLElement | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [startLocation, setStartLocation] = useState('')
  const [endLocation, setEndLocation] = useState('')
  const [segmentPath, setSegmentPath] = useState<Coordinate[]>([])
  const [segmentLoading, setSegmentLoading] = useState(false)
  const [segmentError, setSegmentError] = useState('')
  const [roadType, setRoadType] = useState<RoadType>('standard')
  const [depthCm, setDepthCm] = useState<number>(30)
  const [note, setNote] = useState('')
  const [reportedAtLocal, setReportedAtLocal] = useState(() => new Date().toISOString())
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  useEffect(() => {
    if (open) {
      setReportedAtLocal(new Date().toISOString())
      setSubmitError('')
    }
  }, [open])

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview)
    }
  }, [photoPreview])

  const hasUnsavedDraft = Boolean(
    photoFile || startLocation.trim() || endLocation.trim() || note.trim(),
  )

  const handleRequestClose = useCallback(() => {
    if (submitting || segmentLoading) return
    if (hasUnsavedDraft && !window.confirm('Bạn có thông tin báo ngập chưa gửi. Đóng cửa sổ này?')) {
      return
    }
    onClose()
  }, [hasUnsavedDraft, onClose, segmentLoading, submitting])

  useAccessibleDialog(open, sheetRef, handleRequestClose)

  if (!open) return null

  const severity = computeSeverityFromDepth(depthCm)
  const sevMeta = severityMeta[severity]
  const isBusy = submitting || segmentLoading

  const handleFillStartFromGps = () => {
    if (gps.lat !== undefined && gps.lng !== undefined) {
      setStartLocation(`${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`)
      setSegmentPath([])
      setSegmentError('')
    } else {
      onRefreshGps()
    }
  }

  const resolveSegmentPath = async (): Promise<Coordinate[] | null> => {
    if (!startLocation.trim() || !endLocation.trim()) {
      setSegmentError('Vui lòng nhập đầy đủ mốc đầu và mốc cuối đoạn đường bị ngập.')
      return null
    }

    setSegmentLoading(true)
    setSegmentError('')
    try {
      const plan = await routesApi.plan({
        originQuery: startLocation.trim(),
        destinationQuery: endLocation.trim(),
      })
      if (plan.fallback || plan.routes[0]?.id.startsWith('fallback-')) {
        setSegmentPath([])
        const message = 'Chưa xác minh được đoạn đường. Bản nháp vẫn còn, hãy thử lại khi dịch vụ bản đồ kết nối lại.'
        setSegmentError(message)
        setSubmitError(message)
        return null
      }
      setSubmitError('')
      const firstPath = plan.routes[0]?.path ?? []
      if (firstPath.length < 2) {
        setSegmentError('Không tìm được hình học đoạn đường giữa hai mốc này.')
        return null
      }
      setSegmentPath(firstPath)
      return firstPath
    } catch (err) {
      setSegmentError(err instanceof Error ? err.message : 'Không thể lấy đoạn đường từ máy chủ.')
      return null
    } finally {
      setSegmentLoading(false)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isBusy) return
    if (!account) {
      onRequireAuth()
      return
    }

    setSubmitError('')
    let finalPath = segmentPath
    if (finalPath.length < 2) {
      const fetched = await resolveSegmentPath()
      if (!fetched || fetched.length < 2) {
        return
      }
      finalPath = fetched
    }

    const submissionTimestamp = new Date().toISOString()
    setReportedAtLocal(submissionTimestamp)

    const middlePoint = finalPath[Math.floor(finalPath.length / 2)]
    const address = `${startLocation.trim()} → ${endLocation.trim()}`

    setSubmitting(true)
    try {
      await alertsApi.create({
        photo: photoFile,
        startLocation: startLocation.trim(),
        endLocation: endLocation.trim(),
        address,
        roadType,
        depthCm,
        note,
        reportedAtLocal: submissionTimestamp,
        lat: middlePoint.lat,
        lng: middlePoint.lng,
        path: finalPath,
        gpsLocation: {
          ...(gps.lat !== undefined ? { lat: gps.lat } : {}),
          ...(gps.lng !== undefined ? { lng: gps.lng } : {}),
          label: gps.label,
        },
      })

      setPhotoFile(null)
      if (photoPreview) URL.revokeObjectURL(photoPreview)
      setPhotoPreview(null)
      setStartLocation('')
      setEndLocation('')
      setSegmentPath([])
      setNote('')

      await onSubmitted('Đã gửi lên hệ thống, đang chờ AI & Kiểm duyệt viên xác nhận')
      onClose()
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Không thể gửi báo cáo lên hệ thống.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleRequestClose()
      }}
    >
      <section className="report-sheet" ref={sheetRef} tabIndex={-1}>
        <header>
          <span />
          <div>
            <small>Đóng góp cộng đồng</small>
            <h2 id="report-modal-title">Báo cáo điểm ngập</h2>
          </div>
          <button type="button" onClick={handleRequestClose} aria-label="Đóng cửa sổ báo ngập">
            <Icon name="close" size={20} />
          </button>
        </header>

        {!account ? (
          <div className="report-auth-gate">
            <div className="empty-inline-head">
              <Icon name="shield" size={22} />
              <h3>Đăng nhập để gửi báo cáo ngập</h3>
            </div>
            <p>
              Hệ thống xác thực danh tính người gửi nhằm hạn chế tin giả và ghi nhận lịch sử đóng góp cộng đồng của bạn.
            </p>
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                onClose()
                onRequireAuth()
              }}
            >
              Đăng nhập / Tạo tài khoản
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <label className={`photo-upload ${photoPreview ? 'has-photo' : ''}`}>
              {photoPreview ? (
                <img src={photoPreview} alt="Ảnh hiện trường điểm ngập" />
              ) : (
                <>
                  <span><Icon name="camera" size={28} /></span>
                  <strong>Tải lên / chụp ảnh hiện trường</strong>
                  <small>Ảnh hiện trường giúp tăng điểm tin cậy và rút ngắn thời gian duyệt</small>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  setPhotoFile(file)
                  if (photoPreview) URL.revokeObjectURL(photoPreview)
                  setPhotoPreview(file ? URL.createObjectURL(file) : null)
                }}
              />
            </label>
            {photoFile && (
              <div className="photo-file-bar">
                <span>Đã chọn: {photoFile.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoFile(null)
                    if (photoPreview) URL.revokeObjectURL(photoPreview)
                    setPhotoPreview(null)
                  }}
                >
                  Gỡ ảnh
                </button>
              </div>
            )}

            <div className="form-block">
              <label>Thời gian & tọa độ GPS thiết bị</label>
              <div className="telemetry-box">
                <div className="telemetry-row">
                  <Icon name="clock" size={18} />
                  <div>
                    <strong>{formatDateTimeVi(reportedAtLocal)}</strong>
                    <small>Tự động ghi nhận theo đồng hồ thiết bị khi gửi</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="location-field telemetry-gps-btn"
                  onClick={onRefreshGps}
                >
                  <span><Icon name="location" size={19} /></span>
                  <div>
                    <strong>{gps.loading ? 'Đang lấy tọa độ GPS...' : gps.label}</strong>
                    <small>
                      {gps.lat !== undefined && gps.lng !== undefined
                        ? `GPS thực: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} · Chạm để cập nhật`
                        : 'Chạm để lấy tọa độ GPS thực từ trình duyệt'}
                    </small>
                  </div>
                  <Icon name="refresh" size={17} />
                </button>
              </div>
            </div>

            <div className="form-block segment-form">
              <div className="segment-form-heading">
                <label>Đoạn đường bị ngập</label>
                <button
                  type="button"
                  className="use-gps-chip"
                  onClick={handleFillStartFromGps}
                >
                  {gps.lat !== undefined ? 'Điền mốc đầu bằng GPS' : 'Lấy GPS hiện tại'}
                </button>
              </div>
              <div className="segment-endpoints">
                <span className="segment-point start" aria-hidden="true" />
                <label>
                  <span>Mốc đầu đoạn ngập</span>
                  <input
                    value={startLocation}
                    onChange={(event) => {
                      setStartLocation(event.target.value)
                      setSegmentPath([])
                      setSegmentError('')
                    }}
                    placeholder="VD: Cầu vượt Nguyễn Hữu Cảnh"
                    required
                  />
                </label>
                <i aria-hidden="true" />
                <span className="segment-point end" aria-hidden="true" />
                <label>
                  <span>Mốc cuối đoạn ngập</span>
                  <input
                    value={endLocation}
                    onChange={(event) => {
                      setEndLocation(event.target.value)
                      setSegmentPath([])
                      setSegmentError('')
                    }}
                    placeholder="VD: Hẻm Vạn Khoa, Bình Thạnh"
                    required
                  />
                </label>
              </div>

              <button
                className="segment-preview-button"
                type="button"
                onClick={() => void resolveSegmentPath()}
                disabled={isBusy}
              >
                {segmentLoading ? (
                  <span className="btn-spinner is-dark" aria-hidden="true" />
                ) : (
                  <Icon name="route" size={17} />
                )}
                {segmentLoading
                  ? 'Đang dựng đoạn đường...'
                  : segmentPath.length > 1
                    ? 'Cập nhật lại đoạn đường trên bản đồ'
                    : 'Xem trước đoạn đường trên bản đồ'}
              </button>

              {segmentPath.length > 1 && (
                <div className="segment-preview" aria-label="Bản đồ xem trước đoạn đường ngập">
                  <OpenStreetMapView
                    className="segment-preview-map"
                    center={[
                      segmentPath[Math.floor(segmentPath.length / 2)].lat,
                      segmentPath[Math.floor(segmentPath.length / 2)].lng,
                    ]}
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
                      pathOptions={{ color: sevMeta.color, opacity: 1, weight: 8 }}
                      interactive={false}
                    />
                    <CircleMarker
                      center={[segmentPath[0].lat, segmentPath[0].lng]}
                      radius={6}
                      pathOptions={{ color: '#fff', fillColor: '#147b59', fillOpacity: 1, weight: 2 }}
                    />
                    <CircleMarker
                      center={[
                        segmentPath[segmentPath.length - 1].lat,
                        segmentPath[segmentPath.length - 1].lng,
                      ]}
                      radius={6}
                      pathOptions={{ color: '#fff', fillColor: '#d93025', fillOpacity: 1, weight: 2 }}
                    />
                  </OpenStreetMapView>
                  <span className="segment-preview-label">
                    Đã khớp {segmentPath.length} tọa độ mặt đường
                  </span>
                </div>
              )}

              {segmentError && <p className="segment-error" role="alert">{segmentError}</p>}
            </div>

            <div className="form-block">
              <label>Phân cấp hạ tầng thoát nước</label>
              <div className="road-type-list" role="radiogroup" aria-label="Phân cấp hạ tầng đường">
                {(['major', 'standard', 'alley'] as RoadType[]).map((type) => {
                  const meta = roadTypeMeta[type]
                  const active = roadType === type
                  return (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`road-type-option ${active ? 'active' : ''}`}
                      onClick={() => setRoadType(type)}
                    >
                      <div>
                        <strong>{meta.label}</strong>
                        <small>{meta.description}</small>
                      </div>
                      <span className="road-ttl-tag">{meta.defaultTtlMinutes} phút</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="form-block">
              <div className="depth-slider-header">
                <label htmlFor="depth-range-input">Mực ngập ước tính</label>
                <span
                  className="depth-live-pill"
                  style={{ color: sevMeta.textColor, background: sevMeta.bg }}
                >
                  {depthCm} cm · {sevMeta.label}
                </span>
              </div>

              <div
                className="depth-slider-box"
                style={{
                  borderColor: `${sevMeta.color}40`,
                }}
              >
                <input
                  id="depth-range-input"
                  className="depth-range-styled"
                  type="range"
                  min={5}
                  max={80}
                  step={1}
                  value={depthCm}
                  onChange={(event) => setDepthCm(Number(event.target.value))}
                  style={{
                    background: `linear-gradient(90deg, ${sevMeta.color} 0%, ${sevMeta.color} ${((depthCm - 5) / 75) * 100}%, #dce5e0 ${((depthCm - 5) / 75) * 100}%, #dce5e0 100%)`,
                    accentColor: sevMeta.color,
                  }}
                />
                <div className="depth-scale-labels" aria-hidden="true">
                  <span>5cm<small>Mắt cá</small></span>
                  <span>20cm<small>Nửa bánh</small></span>
                  <span>40cm<small>Ngập ống pô</small></span>
                  <span>60cm<small>Ngập yên</small></span>
                  <span>80cm<small>Rất sâu</small></span>
                </div>
                <div
                  className="depth-impact-callout"
                  style={{
                    color: sevMeta.textColor,
                    background: sevMeta.bg,
                    borderColor: `${sevMeta.color}45`,
                  }}
                >
                  <strong>{depthCm} cm</strong>
                  <span>{getDepthImpactLabel(depthCm)}</span>
                </div>
                <div className="depth-presets">
                  {DEPTH_MILESTONES.map((preset) => (
                    <button
                      key={preset.cm}
                      type="button"
                      className={preset.matches(depthCm) ? 'active' : ''}
                      onClick={() => setDepthCm(preset.cm)}
                    >
                      {preset.text}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="form-block">
              <label htmlFor="report-note-input">
                Ghi chú hiện trường <span>Không bắt buộc</span>
              </label>
              <textarea
                id="report-note-input"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Ví dụ: Nước chảy xiết bên làn xe máy, nên đi sát làn giữa hoặc quay đầu..."
              />
            </div>

            {submitError && <p className="segment-error" role="alert">{submitError}</p>}

            <button className="submit-report" type="submit" disabled={isBusy}>
              {isBusy ? (
                <span className="btn-spinner" aria-hidden="true" />
              ) : (
                <Icon name="check" size={19} />
              )}
              {segmentLoading
                ? 'Đang khớp đoạn đường & gửi báo cáo...'
                : submitting
                  ? 'Đang tải ảnh & gửi báo cáo...'
                  : 'Gửi báo cáo ngập'}
            </button>

            <p className="report-note">
              <Icon name="shield" size={15} />
              Báo cáo mới sẽ được AI chấm điểm tin cậy và Kiểm duyệt viên xác nhận trước khi hiển thị công khai.
            </p>
          </form>
        )}
      </section>
    </div>
  )
}
