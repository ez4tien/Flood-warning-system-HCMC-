import Icon from '../../components/Icon'
import {
  alertStatusMeta,
  formatRelativeTime,
  roadTypeMeta,
  severityMeta,
} from './alert-data'
import type { FloodAlert } from './alert-data'

type AlertCardProps = {
  alert: FloodAlert
  selected?: boolean
  onClick?: () => void
}

export default function AlertCard({ alert, selected, onClick }: AlertCardProps) {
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
        style={{ color: isHistory ? '#4e5f57' : sev.color }}
      >
        <b>{alert.depthCm}</b>
        <small>cm</small>
      </div>
      <div className="alert-copy">
        <span
          className="severity-label"
          style={{ color: isHistory ? '#4e5f57' : sev.color }}
        >
          {isHistory ? alertStatusMeta[alert.status].label : sev.label}
          {' · '}
          {road.shortLabel}
          {' · '}
          {formatRelativeTime(timeAnchor)}
        </span>
        <strong>{alert.title}</strong>
        <p>{alert.address}</p>
      </div>
      <Icon name="chevron" size={19} />
    </button>
  )
}
