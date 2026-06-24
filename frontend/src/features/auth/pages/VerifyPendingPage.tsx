import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '@/api/auth'
import { getApiErrorCode, getApiErrorStatus } from '@/api/errors'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/Button'

// AUTH-EMAIL-VERIFICATION-1 / AUTH-VERIFY-PENDING-RECOVERY-UX-1 — the "Подтвердите email"
// screen for a signed-in but unverified user. Provides every recovery path so a user who
// never received the email (or forgot their password) is never trapped:
//   • resend the verification email (rate-limited)
//   • recover via password reset (does NOT require a verified email)
//   • sign out / sign in with another account
// If the account turns out to be already verified, it escapes to the app (no dead-end).
export default function VerifyPendingPage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const setAuth = useAuthStore((s) => s.setAuth)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [devLink, setDevLink] = useState('')
  const checked = useRef(false)

  // Escape hatch: if the account is already verified (e.g. confirmed in another tab),
  // refresh auth state and leave the pending screen instead of getting stuck.
  useEffect(() => {
    if (checked.current) return
    checked.current = true
    authApi.me()
      .then((res) => {
        if (res.emailVerified && res.user) {
          setAuth(
            {
              id: res.user.id,
              email: res.user.email,
              fullName: res.user.fullName,
              avatarUrl: res.user.avatarUrl ?? undefined,
              emailVerified: true,
            },
            { verificationRequired: res.verificationRequired },
          )
          navigate('/app/dashboard', { replace: true })
        }
      })
      .catch(() => { /* stay on the page; neutral — recovery actions remain available */ })
  }, [navigate, setAuth])

  async function handleResend() {
    setNotice('')
    setError('')
    setSending(true)
    try {
      const res = await authApi.resendVerification()
      if (res.alreadyVerified) {
        setNotice('Email уже подтверждён. Можно войти.')
        return
      }
      setNotice('Письмо отправлено. Проверьте почту. Если письмо не пришло, проверьте «Спам» или «Промоакции», либо отправьте ещё раз позже.')
      if (res.devVerificationLink) setDevLink(res.devVerificationLink)
    } catch (err) {
      const code = getApiErrorCode(err)
      const status = getApiErrorStatus(err)
      if (code === 'RESEND_COOLDOWN' || status === 429) {
        setError('Письмо уже отправлено. Повторная отправка будет доступна чуть позже.')
      } else {
        setError('Не удалось отправить письмо. Попробуйте позже.')
      }
    } finally {
      setSending(false)
    }
  }

  async function handleLogout() {
    try {
      await authApi.logout()
    } catch {
      /* local cleanup still matters */
    }
    logout()
    navigate('/auth/login')
  }

  // Staging/dev-only: show the test link if the backend returned one (DEV_RETURN_LINK)
  // AND we are on a staging/local host. NEVER on comisio.ru. Token is never logged.
  const isStagingLike = typeof window !== 'undefined'
    && ['staging.evometr.ru', 'localhost', '127.0.0.1'].includes(window.location.hostname)
  const showDevLink = Boolean(devLink) && isStagingLike

  return (
    <div className="auth-layout">
      <aside className="auth-brand">
        <div className="auth-logo">comisio</div>
        <h1>Подтвердите email</h1>
        <p className="auth-next-step">
          Мы отправили письмо со ссылкой для подтверждения. Подтвердите email, чтобы активировать
          аккаунт и получить пробные ИИ-коины.
        </p>
      </aside>
      <main className="auth-form">
        <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
          <div className="text-center mb-6">
            <span className="font-display text-xl font-extrabold" style={{ color: 'var(--c-accent)', letterSpacing: '-0.04em' }}>comisio</span>
            <h1 className="text-lg font-semibold text-gray-900 mt-2">Подтвердите email</h1>
          </div>

          <p className="text-sm text-gray-600">
            Мы отправили письмо со ссылкой для подтверждения
            {user?.email ? <> на <strong>{user.email}</strong></> : null}. Проверьте почту и нажмите на ссылку.
          </p>
          <p className="mt-2 text-xs text-gray-500">
            Если письма нет, проверьте папки «Спам» и «Промоакции» — или отправьте письмо ещё раз.
          </p>

          {notice && (
            <div className="mt-4 rounded-lg px-3 py-2 text-sm" role="status" style={{ border: '1px solid var(--c-green-soft)', background: 'var(--c-green-soft)', color: 'var(--c-green)' }}>
              {notice}
            </div>
          )}
          {error && (
            <div className="mt-4 rounded-lg px-3 py-2 text-sm" role="alert" style={{ border: '1px solid var(--c-rose-soft)', background: 'var(--c-rose-soft)', color: 'var(--c-rose)' }}>
              {error}
            </div>
          )}

          <Button type="button" onClick={handleResend} loading={sending} className="w-full mt-5">
            Отправить письмо ещё раз
          </Button>

          {showDevLink && (
            <div style={{ marginTop: 12, padding: '8px 10px', borderRadius: 8, border: '1px dashed var(--c-line)', background: 'var(--c-glass, rgba(0,0,0,0.03))' }}>
              <div className="text-xs font-semibold text-gray-700">Тестовая ссылка подтверждения (только staging)</div>
              <a href={devLink} className="text-xs" style={{ wordBreak: 'break-all', color: 'var(--c-accent)' }}>{devLink}</a>
            </div>
          )}

          {/* Recovery: password reset does NOT require a verified email — critical escape
              for users who never received the verification email. */}
          <div className="mt-6 border-t border-gray-100 pt-4">
            <p className="text-xs text-gray-500">Забыли пароль или не получается войти?</p>
            <Link to="/auth/forgot-password" className="auth-link text-sm">Восстановить пароль</Link>
          </div>

          <div className="mt-4 flex items-center justify-between text-sm">
            <Link to="/auth/login" className="auth-link">Уже подтвердили? Войти</Link>
            <button type="button" onClick={handleLogout} className="text-gray-500 underline">Выйти и сменить аккаунт</button>
          </div>
        </div>
      </main>
    </div>
  )
}
