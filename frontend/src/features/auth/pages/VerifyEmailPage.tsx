import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { authApi } from '@/api/auth'
import { getApiErrorCode } from '@/api/errors'

type State = 'verifying' | 'success' | 'expired' | 'invalid'

// AUTH-EMAIL-VERIFICATION-1 — public result page for the email-confirmation link.
// Reads ?token, POSTs it once, and shows a clear outcome. Token-based, so it never
// reveals whether an email exists.
export default function VerifyEmailPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  // Initial state derived from token presence (no synchronous setState in the effect).
  const [state, setState] = useState<State>(token ? 'verifying' : 'invalid')
  // StrictMode mounts effects twice in dev — guard so we POST the token only once.
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current || !token) return
    ran.current = true
    authApi
      .verifyEmail(token)
      .then(() => setState('success'))
      .catch((err) => {
        const code = getApiErrorCode(err)
        setState(code === 'VERIFICATION_TOKEN_EXPIRED' ? 'expired' : 'invalid')
      })
  }, [token])

  return (
    <div className="auth-layout">
      <aside className="auth-brand">
        <div className="auth-logo">comisio</div>
        <h1>Подтверждение email</h1>
      </aside>
      <main className="auth-form">
        <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-8 shadow-sm text-center">
          <span className="font-display text-xl font-extrabold" style={{ color: 'var(--c-accent)', letterSpacing: '-0.04em' }}>comisio</span>

          {state === 'verifying' && (
            <>
              <h1 className="text-lg font-semibold text-gray-900 mt-3">Подтверждаем email…</h1>
              <div className="mt-5 flex justify-center">
                <div className="h-7 w-7 animate-spin rounded-full border-4 border-[var(--c-accent)] border-t-transparent" />
              </div>
            </>
          )}

          {state === 'success' && (
            <>
              <h1 className="text-lg font-semibold text-gray-900 mt-3">Email подтверждён</h1>
              <p className="mt-2 text-sm text-gray-600">Теперь можно войти и начать работу.</p>
              <Link to="/auth/login" className="mt-5 inline-block w-full rounded-lg bg-[var(--c-accent)] px-4 py-2.5 text-sm font-semibold text-white">
                Войти
              </Link>
            </>
          )}

          {state === 'expired' && (
            <>
              <h1 className="text-lg font-semibold text-gray-900 mt-3">Ссылка устарела</h1>
              <p className="mt-2 text-sm text-gray-600">Войдите и отправьте новое письмо для подтверждения.</p>
              <Link to="/auth/login" className="mt-5 inline-block w-full rounded-lg bg-[var(--c-accent)] px-4 py-2.5 text-sm font-semibold text-white">
                Войти и отправить заново
              </Link>
            </>
          )}

          {state === 'invalid' && (
            <>
              <h1 className="text-lg font-semibold text-gray-900 mt-3">Ссылка недействительна</h1>
              <p className="mt-2 text-sm text-gray-600">Возможно, ссылка уже использована. Войдите — если email ещё не подтверждён, можно отправить письмо заново.</p>
              <Link to="/auth/login" className="mt-5 inline-block w-full rounded-lg bg-[var(--c-accent)] px-4 py-2.5 text-sm font-semibold text-white">
                Войти
              </Link>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
