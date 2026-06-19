import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '@/api/auth'
import { getApiErrorCode, getApiErrorStatus } from '@/api/errors'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/Button'

// AUTH-EMAIL-VERIFICATION-1 — "Подтвердите email" screen shown to a signed-in but
// unverified user. Lets them resend the confirmation email (rate-limited) or sign out.
export default function VerifyPendingPage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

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
      setNotice('Мы отправили письмо ещё раз. Проверьте почту.')
    } catch (err) {
      const code = getApiErrorCode(err)
      const status = getApiErrorStatus(err)
      if (code === 'RESEND_COOLDOWN' || status === 429) {
        setError('Письмо уже отправлено. Подождите немного перед повторной отправкой.')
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

  return (
    <div className="auth-layout">
      <aside className="auth-brand">
        <div className="auth-logo">comisio</div>
        <h1>Подтвердите email</h1>
        <p className="auth-next-step">
          Мы отправили письмо со ссылкой для подтверждения. Проверьте почту и нажмите на ссылку,
          чтобы активировать аккаунт и получить пробные ИИ-коины.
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
            Не пришло письмо? Проверьте папку «Спам» или отправьте письмо ещё раз.
          </p>

          {notice && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {notice}
            </div>
          )}
          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <Button type="button" onClick={handleResend} loading={sending} className="w-full mt-5">
            Отправить письмо ещё раз
          </Button>

          <div className="mt-4 flex items-center justify-between text-sm">
            <Link to="/auth/login" className="auth-link">Уже подтвердили? Войти</Link>
            <button type="button" onClick={handleLogout} className="text-gray-500 underline">Выйти</button>
          </div>
        </div>
      </main>
    </div>
  )
}
