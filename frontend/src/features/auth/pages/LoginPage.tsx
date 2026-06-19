import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '@/api/auth'
import { adminApi } from '@/api/admin'
import { getApiErrorCode, getApiErrorStatus } from '@/api/errors'
import { useAuthStore } from '@/store/authStore'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

const schema = z.object({
  email: z.string().email('Неверный формат email'),
  password: z.string().min(1, 'Введите пароль'),
  rememberMe: z.boolean().optional(),
})

type FormData = z.infer<typeof schema>

// Map backend error codes (AUTH-UX-1) to user-facing Russian copy. HTTP status is the
// fallback when the backend reply has no `code` (older clients, network errors, etc.).
function describeLoginError(error: unknown): string {
  const code = getApiErrorCode(error)
  if (code === 'INVALID_CREDENTIALS') return 'Неверная почта или пароль. Проверьте данные и попробуйте ещё раз.'
  if (code === 'VALIDATION_ERROR') return 'Проверьте поля формы: часть данных заполнена некорректно.'
  if (code === 'SERVER_ERROR') return 'Не удалось выполнить запрос. Попробуйте ещё раз чуть позже.'

  const status = getApiErrorStatus(error)
  if (status === undefined) return 'Нет соединения с сервером. Проверьте интернет и попробуйте ещё раз.'
  if (status === 401) return 'Неверная почта или пароль. Проверьте данные и попробуйте ещё раз.'
  if (status === 429) return 'Слишком много попыток входа. Попробуйте через минуту.'
  if (status >= 500) return 'Сервер временно недоступен. Попробуйте позже.'
  return 'Не удалось войти. Попробуйте ещё раз.'
}

export default function LoginPage() {
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)
  const [serverError, setServerError] = useState('')
  const [showForgotHint, setShowForgotHint] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })

  async function onSubmit(data: FormData) {
    setServerError('')
    setShowForgotHint(false)
    try {
      const body = await authApi.login(data)
      setAuth(
        { ...body.user, emailVerified: body.emailVerified ?? true },
        { verificationRequired: body.verificationRequired ?? false },
      )
      // AUTH-EMAIL-VERIFICATION-1 — route unverified users to the confirm-email screen
      // when the gate is on (existing/backfilled users are verified → unaffected).
      if (body.verificationRequired && !body.emailVerified) {
        navigate('/auth/verify-pending')
        return
      }
      try {
        const { data: adminData } = await adminApi.access()
        navigate(adminData.isAdmin ? '/admin' : '/app/dashboard')
      } catch {
        navigate('/app/dashboard')
      }
    } catch (err) {
      setServerError(describeLoginError(err))
      // Surface "forgot password?" hint only when the failure looks like a credentials
      // problem — not on 5xx / network where it would be misleading.
      const code = getApiErrorCode(err)
      const status = getApiErrorStatus(err)
      setShowForgotHint(code === 'INVALID_CREDENTIALS' || status === 401)
    }
  }

  return (
    <div className="auth-layout">
      <aside className="auth-brand">
        <div className="auth-logo">comisio</div>
        <h1>CRM для арендных риэлторов</h1>
        <ul className="auth-benefits">
          <li>Не теряй лидов пока на показе</li>
          <li>Напоминания и показы прямо в Telegram</li>
          <li>AI-матчинг клиент ↔ объект</li>
        </ul>
        <p className="auth-next-step">
          После входа вы сможете добавить первого клиента или подключить Telegram-бота.
        </p>
        <div className="auth-social-proof">Уже 1 200+ риэлторов работают в Comisio</div>
      </aside>
      <main className="auth-form">
      <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <div className="text-center mb-6">
          <span className="font-display text-xl font-extrabold" style={{ color: 'var(--c-accent)', letterSpacing: '-0.04em' }}>comisio</span>
          <h1 className="text-lg font-semibold text-gray-900 mt-2">Вход</h1>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label="Email"
            type="email"
            placeholder="you@example.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <div>
            <div className="relative">
              <Input
                label="Пароль"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                error={errors.password?.message}
                className="pr-10"
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-8 text-gray-400 text-xs"
              >
                {showPassword ? 'Скрыть' : 'Показать'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-sm">
            <label className="flex items-center gap-2 text-gray-600">
              <input type="checkbox" {...register('rememberMe')} />
              Запомнить меня
            </label>
            <Link to="/auth/forgot-password" className="auth-link">
              Забыли пароль?
            </Link>
          </div>

          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <p>{serverError}</p>
              {showForgotHint && (
                <p className="mt-1.5 text-xs">
                  Забыли пароль?{' '}
                  <Link to="/auth/forgot-password" className="font-semibold text-rose-800 underline">
                    Восстановить доступ
                  </Link>
                </p>
              )}
            </div>
          )}

          <Button type="submit" loading={isSubmitting} className="w-full">
            Войти
          </Button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-4">
          Нет аккаунта?{' '}
          <Link to="/auth/signup" className="auth-link">
            Зарегистрироваться
          </Link>
        </p>
      </div>
      </main>
    </div>
  )
}
