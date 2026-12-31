import Icon from '../../components/Icon'
import {
  alertStatusMeta,
  formatRelativeTime,
  getDepthImpactLabel,
  roadTypeMeta,
  severityMeta,
} from './alert-data'
import type { FloodAlert } from './alert-data'

type AlertCardProps = {
  alert: FloodAlert
  selected?: boolean
  inFollowedDistrict?: boolean
  onClick?: () => void
}

export default function AlertCard({
  alert,
  selected,
  inFollowedDistrict = false,
  onClick,
}: AlertCardProps) {
  const sev = severityMeta[alert.severity]
  const road = roadTypeMeta[alert.roadType] ?? roadTypeMeta.standard
  const isHistory = alert.status === 'resolved' || alert.status === 'expired'
  const timeAnchor = isHistory
    ? alert.resolvedAt || alert.expiresAt || alert.createdAt
    : alert.approvedAt || alert.createdAt

  return (
    <button
      type="button"
      className={`alert-card ${selected ? 'selected' : ''} ${isHistory ? 'is-history' : ''}`}
      onClick={onClick}
    >
      <span
        className="severity-line"
        style={{ background: isHistory ? '#94a39b' : sev.color }}
      />
      <div
        className="depth"
        title={inFollowedDistrict && !isHistory ? 'Khu vực theo dõi' : undefined}
        style={{ color: isHistory ? '#4e5f57' : sev.textColor, backgroundColor: isHistory ? undefined : sev.bg }}
      >
        <b>{alert.depthCm}</b>
        <small>cm</small>
      </div>
      <div className="alert-copy">
        <strong>{alert.address}</strong>
        <p>{isHistory ? alert.title : getDepthImpactLabel(alert.depthCm)}</p>
        <span
          className="severity-label"
          style={{ color: isHistory ? '#4e5f57' : sev.textColor }}
        >
          <span>{isHistory ? alertStatusMeta[alert.status].label : sev.label}</span>
          <span>{road.shortLabel}</span>
          <span>{formatRelativeTime(timeAnchor)}</span>
          {inFollowedDistrict && !isHistory && (
            <em className="followed-district-tag">Khu vực theo dõi</em>
          )}
        </span>
      </div>
      <Icon name="chevron" size={19} />
    </button>
  )
}
