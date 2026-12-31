import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import Icon from '../../components/Icon'
import { alertsApi, authApi } from '../../services/api'
import {
  alertStatusMeta,
  formatDateTimeVi,
  roadTypeMeta,
} from '../alerts/alert-data'
import type { ClearanceReport, FloodAlert } from '../alerts/alert-data'
import AccountAuth from './AccountAuth'
import { formatMemberSince, HCMC_DISTRICTS } from './account-data'
import type { AccountProfile } from './account-data'

type AccountPageProps = {
  perspectiveControl?: React.ReactNode
  account: AccountProfile | null
  refreshKey?: number
  onAuthenticate: (account: AccountProfile) => void
  onAccountUpdated: (account: AccountProfile) => void
  onNotify?: (title: string, detail?: string, tone?: 'success' | 'error') => void
  onLogout: () => void
  onOpenModeration?: () => void
}

type MyReportFilter = 'all' | 'pending' | 'active' | 'history' | 'rejected'

function VerifiedMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path
        d="M10 1.8 12.2 3l2.5-.1.9 2.3 2 1.5-.6 2.4.6 2.4-2 1.5-.9 2.3-2.5-.1-2.2 1.2-2.2-1.2-2.5.1-.9-2.3-2-1.5.6-2.4-.6-2.4 2-1.5.9-2.3 2.5.1L10 1.8Z"
        fill="currentColor"
      />
      <path
        d="m6.6 10 2.2 2.1 4.7-4.6"
        stroke="white"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function AccountPage({
  perspectiveControl,
  account,
  refreshKey = 0,
  onAuthenticate,
  onAccountUpdated,
  onNotify,
  onLogout,
  onOpenModeration,
}: AccountPageProps) {
  const [myAlerts, setMyAlerts] = useState<FloodAlert[]>([])
  const [myClearances, setMyClearances] = useState<ClearanceReport[]>([])
  const [loadingReports, setLoadingReports] = useState(false)
  const [reportFilter, setReportFilter] = useState<MyReportFilter>('all')

  const [displayName, setDisplayName] = useState(account?.displayName ?? '')
  const [selectedDistricts, setSelectedDistricts] = useState<string[]>(
    account?.alertDistricts ?? [],
  )
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)
  const [settingsNotice, setSettingsNotice] = useState('')
  const [settingsError, setSettingsError] = useState('')

  useEffect(() => {
    if (account) {
      setDisplayName(account.displayName)
      setSelectedDistricts(account.alertDistricts ?? [])
    }
  }, [account])

  const fetchMyContributions = useCallback(async () => {
    if (!account) return
    setLoadingReports(true)
    try {
      const data = await alertsApi.mine()
      setMyAlerts(data.alerts)
      setMyClearances(data.clearances)
    } catch {
      // Keep previous list if offline
    } finally {
      setLoadingReports(false)
    }
  }, [account])

  useEffect(() => {
    void fetchMyContributions()
  }, [fetchMyContributions, refreshKey])

  const counts = useMemo(() => {
    const pending = myAlerts.filter((a) => a.status === 'pending').length
    const active = myAlerts.filter((a) => a.status === 'active').length
    const history = myAlerts.filter(
      (a) => a.status === 'resolved' || a.status === 'expired',
    ).length
    const rejected = myAlerts.filter((a) => a.status === 'rejected').length
    return {
      all: myAlerts.length,
      pending,
      active,
      history,
      rejected,
      approvedTotal: active + history,
    }
  }, [myAlerts])

  const filteredAlerts = useMemo(() => {
    if (reportFilter === 'all') return myAlerts
    if (reportFilter === 'history') {
      return myAlerts.filter((a) => a.status === 'resolved' || a.status === 'expired')
    }
    return myAlerts.filter((a) => a.status === reportFilter)
  }, [myAlerts, reportFilter])

  if (!account) return <AccountAuth onAuthenticate={onAuthenticate} />

  const toggleDistrict = (district: string) => {
    setSelectedDistricts((current) =>
      current.includes(district)
        ? current.filter((item) => item !== district)
        : [...current, district],
    )
  }

  const handleSaveSettings = async (event: FormEvent) => {
    event.preventDefault()
    setSavingSettings(true)
    setSettingsError('')
    setSettingsNotice('')

    try {
      const payload: {
        displayName: string
        alertDistricts: string[]
        currentPassword?: string
        newPassword?: string
      } = {
        displayName: displayName.trim(),
        alertDistricts: selectedDistricts,
      }

      if (newPassword.trim()) {
        payload.currentPassword = currentPassword
        payload.newPassword = newPassword
      }

      const res = await authApi.updateSettings(payload)
      onAccountUpdated(res.user)
      setCurrentPassword('')
      setNewPassword('')
      setSettingsNotice('Đã lưu cập nhật thiết lập tài khoản.')
      onNotify?.(
        'Đã lưu thiết lập tài khoản',
        'Hồ sơ và danh sách khu vực theo dõi ngập đã được cập nhật.',
        'success',
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể lưu thiết lập.'
      setSettingsError(message)
      onNotify?.('Không thể lưu thiết lập', message, 'error')
    } finally {
      setSavingSettings(false)
    }
  }

  const filterButtons: { id: MyReportFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Tất cả', count: counts.all },
    { id: 'pending', label: 'Chờ duyệt', count: counts.pending },
    { id: 'active', label: 'Đang hiển thị', count: counts.active },
    { id: 'history', label: 'Đã gỡ / Lịch sử', count: counts.history },
    { id: 'rejected', label: 'Từ chối', count: counts.rejected },
  ]

  return (
    <section className="app-page profile-page">
      <div className="page-container">
        <header className="page-header">
          <div>
            <p>Hồ sơ & thiết lập</p>
            <h1>Cá nhân</h1>
          </div>
          <button className="account-logout-button" type="button" onClick={onLogout}>
            Đăng xuất
          </button>
        </header>

        {perspectiveControl}
        <div className="profile-card">
          <div className="avatar">{account.initials}</div>
          <div className="account-identity">
            <h2>{account.displayName}</h2>
            <p>{formatMemberSince(account.createdAt)}</p>
            <p className="account-email">{account.email}</p>
          </div>
          {onOpenModeration ? (
            <span className="contributor-badge">
              <VerifiedMark /> {account.role === 'admin' ? 'Quản trị viên' : 'Kiểm duyệt viên'}
            </span>
          ) : account.contributorStatus === 'verified' ? (
            <span className="contributor-badge">
              <VerifiedMark /> Đã kiểm chứng
            </span>
          ) : null}
        </div>

        {onOpenModeration && (
          <div className="moderator-shortcut-banner">
            <div>
              <strong>Quyền Điều phối viên TP.HCM đang hoạt động</strong>
              <span>Kiểm tra hàng đợi FCFS để duyệt báo ngập mới và yêu cầu gỡ ngập.</span>
            </div>
            <button type="button" onClick={onOpenModeration}>
              Mở Kiểm duyệt
            </button>
          </div>
        )}

        <div className="contribution">
          <div>
            <strong>{counts.all.toString().padStart(2, '0')}</strong>
            <span>Báo ngập đã gửi</span>
          </div>
          <div>
            <strong>{counts.pending.toString().padStart(2, '0')}</strong>
            <span>Đang chờ duyệt</span>
          </div>
          <div>
            <strong>{counts.approvedTotal.toString().padStart(2, '0')}</strong>
            <span>Đã được duyệt</span>
          </div>
        </div>

        <div className="section-title account-section-title">
          <h2>Báo cáo ngập của tôi</h2>
          <button
            type="button"
            className="inline-refresh-link"
            onClick={() => void fetchMyContributions()}
          >
            <Icon name="refresh" size={14} /> Làm mới
          </button>
        </div>

        <div className="report-filter-list" role="group" aria-label="Lọc báo cáo theo trạng thái">
          {filterButtons.map((filter) => (
            <button
              key={filter.id}
              type="button"
              aria-pressed={reportFilter === filter.id}
              className={reportFilter === filter.id ? 'active' : ''}
              onClick={() => setReportFilter(filter.id)}
            >
              {filter.label}
              <span>{filter.count}</span>
            </button>
          ))}
        </div>

        <div className="account-report-list" aria-live="polite">
          {loadingReports && myAlerts.length === 0 ? (
            <div className="skeleton-list" aria-busy="true" aria-label="Đang tải báo cáo của bạn">
              {[0, 1].map((idx) => (
                <div key={idx} className="skeleton-card">
                  <span className="skeleton-line short" />
                  <span className="skeleton-line wide" />
                  <span className="skeleton-line medium" />
                </div>
              ))}
            </div>
          ) : filteredAlerts.length > 0 ? (
            filteredAlerts.map((report) => {
              const statusInfo = alertStatusMeta[report.status]
              const road = roadTypeMeta[report.roadType] ?? roadTypeMeta.standard
              return (
                <article className="account-report-card" key={report.id}>
                  <div className="account-report-heading">
                    <span className={`detail-status-pill tone-${statusInfo.tone}`}>
                      {statusInfo.label}
                    </span>
                    <time>{formatDateTimeVi(report.createdAt)}</time>
                  </div>
                  <h3>
                    {report.title} · {report.depthCm}cm
                  </h3>
                  <p className="account-report-address">{report.address}</p>
                  <div className="report-feedback">
                    <span>
                      Hạ tầng: <b>{road.shortLabel}</b>
                    </span>
                    <span>
                      Điểm AI: <b>{report.aiCheck?.score ?? 0}/100</b>
                    </span>
                    {report.status === 'pending' && (
                      <span>Đang chờ AI & Kiểm duyệt viên xác nhận</span>
                    )}
                    {report.moderationNote && (
                      <span>
                        Phản hồi duyệt: <b>{report.moderationNote}</b>
                      </span>
                    )}
                  </div>
                </article>
              )
            })
          ) : (
            <p className="account-empty-reports">
              {myAlerts.length === 0
                ? 'Bạn chưa gửi báo cáo điểm ngập nào.'
                : 'Không có báo cáo nào thuộc trạng thái này.'}
            </p>
          )}
        </div>

        {myClearances.length > 0 && (
          <>
            <div className="section-title account-section-title">
              <h2>Lịch sử báo đã hết ngập</h2>
              <span>{myClearances.length} lần gửi</span>
            </div>
            <div className="account-report-list">
              {myClearances.map((item) => {
                const target =
                  typeof item.alertId === 'object' && item.alertId ? item.alertId : null
                return (
                  <article className="account-report-card" key={item.id}>
                    <div className="account-report-heading">
                      <span
                        className={`detail-status-pill tone-${
                          item.status === 'approved'
                            ? 'active'
                            : item.status === 'rejected'
                              ? 'rejected'
                              : 'pending'
                        }`}
                      >
                        {item.status === 'approved'
                          ? 'Đã xác nhận rút nước'
                          : item.status === 'rejected'
                            ? 'Từ chối'
                            : 'Chờ xác nhận'}
                      </span>
                      <time>{formatDateTimeVi(item.createdAt)}</time>
                    </div>
                    <h3>{target ? target.address : 'Điểm ngập cộng đồng'}</h3>
                    {item.note && <p className="account-report-address">{item.note}</p>}
                  </article>
                )
              })}
            </div>
          </>
        )}

        <form className="account-settings-form" onSubmit={handleSaveSettings}>
          <h3 className="settings-title">Thiết lập tài khoản & khu vực theo dõi</h3>

          <label className="auth-field">
            <span>Tên hiển thị</span>
            <input
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </label>

          <div className="settings-districts-block">
            <span className="settings-label">Quận / khu vực ưu tiên theo dõi ngập</span>
            <div className="district-chip-grid" role="group" aria-label="Chọn khu vực theo dõi">
              {HCMC_DISTRICTS.map((district) => {
                const active = selectedDistricts.includes(district)
                return (
                  <button
                    key={district}
                    type="button"
                    aria-pressed={active}
                    className={`district-chip ${active ? 'active' : ''}`}
                    onClick={() => toggleDistrict(district)}
                  >
                    {district}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="settings-password-grid">
            <label className="auth-field">
              <span>Mật khẩu hiện tại (nếu muốn đổi)</span>
              <input
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="Để trống nếu không đổi"
              />
            </label>
            <label className="auth-field">
              <span>Mật khẩu mới</span>
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                placeholder="Ít nhất 8 ký tự"
              />
            </label>
          </div>

          {settingsError && <p className="auth-message error" role="alert">{settingsError}</p>}
          {settingsNotice && <p className="auth-message success" role="status">{settingsNotice}</p>}

          <button type="submit" className="primary-button" disabled={savingSettings}>
            {savingSettings ? (
              <span className="btn-spinner" aria-hidden="true" />
            ) : (
              <Icon name="check" size={18} />
            )}
            {savingSettings ? 'Đang lưu thay đổi...' : 'Lưu thiết lập'}
          </button>
        </form>
      </div>
    </section>
  )
}
