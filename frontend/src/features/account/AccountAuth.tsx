import { useState } from 'react'
import type { FormEvent } from 'react'
import { authApi } from '../../services/api'
import type { AccountProfile } from './account-data'

type AuthMode = 'login' | 'register'

type AccountAuthProps = {
  onAuthenticate: (account: AccountProfile) => void
}

export default function AccountAuth({ onAuthenticate }: AccountAuthProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setError('')
    setShowPassword(false)
  }

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const email = String(formData.get('email') ?? '').trim().toLowerCase()
    const password = String(formData.get('password') ?? '')

    setSubmitting(true)
    setError('')
    try {
      const response = await authApi.login({ email, password })
      onAuthenticate(response.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const displayName = String(formData.get('displayName') ?? '').trim()
    const email = String(formData.get('email') ?? '').trim().toLowerCase()
    const password = String(formData.get('password') ?? '')
    const confirmPassword = String(formData.get('confirmPassword') ?? '')

    if (displayName.length < 2) {
      setError('Vui lòng nhập tên hiển thị có ít nhất 2 ký tự.')
      return
    }
    if (password.length < 8) {
      setError('Mật khẩu cần có ít nhất 8 ký tự.')
      return
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận chưa khớp.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const response = await authApi.register({ displayName, email, password })
      onAuthenticate(response.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo tài khoản.')
    } finally {
      setSubmitting(false)
    }
  }

  const title = mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'
  const subtitle =
    mode === 'login'
      ? 'Đăng nhập để gửi báo cáo ngập, xác nhận rút nước và quản lý khu vực theo dõi.'
      : 'Tạo hồ sơ cộng đồng để đóng góp cảnh báo ngập lụt tại TP.HCM.'

  return (
    <section className="app-page auth-page">
      <div className="page-container auth-container">
        <header className="page-header">
          <div>
            <p>Tài khoản cộng đồng</p>
            <h1>{title}</h1>
          </div>
        </header>

        <div className="auth-card">
          <div className="auth-card-head">
            <span className="auth-emblem-inline" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path d="M16 3 26 7v7c0 7-4.3 12.1-10 15-5.7-2.9-10-8-10-15V7l10-4Z" />
                <path d="M10 17h12M16 11v12" />
              </svg>
            </span>
            <h2>{mode === 'login' ? 'Chào mừng bạn trở lại' : 'Đăng ký thành viên mới'}</h2>
          </div>
          <p className="auth-subtitle">{subtitle}</p>

          {mode === 'login' ? (
            <form className="auth-form" onSubmit={handleLogin}>
              <label className="auth-field">
                <span>Email</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="ban@email.com"
                  required
                />
              </label>
              <label className="auth-field">
                <span>Mật khẩu</span>
                <span className="auth-password-field">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu"
                    required
                  />
                  <button type="button" onClick={() => setShowPassword((value) => !value)}>
                    {showPassword ? 'Ẩn' : 'Hiện'}
                  </button>
                </span>
              </label>

              <button className="auth-submit" type="submit" disabled={submitting}>
                {submitting && <span className="btn-spinner" aria-hidden="true" />}
                {submitting ? 'Đang xác thực...' : 'Đăng nhập'}
              </button>

              <p className="auth-switch">
                Chưa có tài khoản?{' '}
                <button
                  type="button"
                  className="auth-text-button"
                  onClick={() => changeMode('register')}
                >
                  Tạo tài khoản
                </button>
              </p>
            </form>
          ) : (
            <form className="auth-form" onSubmit={handleRegister}>
              <label className="auth-field">
                <span>Tên hiển thị</span>
                <input
                  type="text"
                  name="displayName"
                  autoComplete="name"
                  placeholder="Tên của bạn"
                  minLength={2}
                  maxLength={80}
                  required
                />
              </label>
              <label className="auth-field">
                <span>Email</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="ban@email.com"
                  required
                />
              </label>
              <label className="auth-field">
                <span>Mật khẩu</span>
                <span className="auth-password-field">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="new-password"
                    placeholder="Ít nhất 8 ký tự"
                    minLength={8}
                    required
                  />
                  <button type="button" onClick={() => setShowPassword((value) => !value)}>
                    {showPassword ? 'Ẩn' : 'Hiện'}
                  </button>
                </span>
              </label>
              <label className="auth-field">
                <span>Nhập lại mật khẩu</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Nhập lại mật khẩu"
                  minLength={8}
                  required
                />
              </label>

              <button className="auth-submit" type="submit" disabled={submitting}>
                {submitting && <span className="btn-spinner" aria-hidden="true" />}
                {submitting ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}
              </button>

              <p className="auth-switch">
                Đã có tài khoản?{' '}
                <button
                  type="button"
                  className="auth-text-button"
                  onClick={() => changeMode('login')}
                >
                  Đăng nhập
                </button>
              </p>
            </form>
          )}

          {error && (
            <p className="auth-message error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
