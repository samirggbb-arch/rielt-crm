import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '@/api/auth'
import { getApiErrorCode, getApiErrorStatus } from '@/api/errors'
import { useAuthStore } from '@/store/authStore'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { PasswordStrengthBar } from '@/components/ui/PasswordStrengthBar'

// Map backend error codes (AUTH-UX-1) to user-facing Russian copy. Falls back to HTTP
// status when no `code` is present (older clients, network errors).
function describeRegisterError(error: unknown): string {
  const code = getApiErrorCode(error)
  if (code === 'EMAIL_TAKEN') return 'Аккаунт с этой почтой уже существует. Войдите или восстановите пароль.'
  if (code === 'VALIDATION_ERROR') return 'Проверьте поля формы: часть данных заполнена некорректно.'
  if (code === 'SERVER_ERROR') return 'Не удалось создать аккаунт. Попробуйте ещё раз чуть позже.'

  const status = getApiErrorStatus(error)
  if (status === undefined) return 'Нет соединения с сервером. Проверьте интернет и попробуйте ещё раз.'
  if (status === 409) return 'Аккаунт с этой почтой уже существует. Войдите или восстановите пароль.'
  if (status === 429) return 'Слишком много попыток регистрации. Попробуйте через минуту.'
  if (status >= 500) return 'Сервер временно недоступен. Попробуйте позже.'
  return 'Не удалось создать аккаунт. Попробуйте ещё раз.'
}

const schema = z.object({
  fullName: z.string().min(2, 'Минимум 2 символа').max(100),
  email: z.string().email('Неверный формат email'),
  companyName: z.string().max(100).optional(),
  password: z
    .string()
    .min(8, 'Минимум 8 символов')
    .regex(/[A-Z]/, 'Нужна хотя бы одна заглавная буква')
    .regex(/\d/, 'Нужна хотя бы одна цифра'),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Пароли не совпадают',
  path: ['confirmPassword'],
})

type FormData = z.infer<typeof schema>

export default function RegisterPage() {
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)
  const [serverError, setServerError] = useState('')
  const [showLoginHint, setShowLoginHint] = useState(false)

  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })

  // eslint-disable-next-line react-hooks/incompatible-library
  const password = watch('password', '')

  async function onSubmit(data: FormData) {
    setServerError('')
    setShowLoginHint(false)
    try {
      const result = await authApi.register({
        fullName: data.fullName,
        email: data.email,
        password: data.password,
        companyName: data.companyName,
      })
      const auth = result.auth
      setAuth(
        { ...auth.user, emailVerified: auth.emailVerified ?? true },
        { verificationRequired: auth.verificationRequired ?? false },
      )
      // AUTH-EMAIL-VERIFICATION-1 — when the gate is on, new accounts are unverified →
      // go to the confirm-email screen instead of the dashboard.
      if (auth.verificationRequired && !auth.emailVerified) {
        navigate('/auth/verify-pending')
      } else {
        navigate('/app/dashboard')
      }
    } catch (error) {
      setServerError(describeRegisterError(error))
      const code = getApiErrorCode(error)
      const status = getApiErrorStatus(error)
      setShowLoginHint(code === 'EMAIL_TAKEN' || status === 409)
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
          После регистрации вы сможете добавить первого клиента или подключить Telegram-бота.
        </p>
        <div className="auth-social-proof">Уже 1 200+ риэлторов работают в Comisio</div>
      </aside>
      <main className="auth-form">
      <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <div className="text-center mb-6">
          <span className="font-display text-xl font-extrabold" style={{ color: 'var(--c-accent)', letterSpacing: '-0.04em' }}>comisio</span>
          <h1 className="text-lg font-semibold text-gray-900 mt-2">Регистрация</h1>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input label="Полное имя *" placeholder="Иван Иванов" error={errors.fullName?.message} {...register('fullName')} />
          <Input label="Email *" type="email" placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
          <Input label="Компания" placeholder="ООО Риэлтор" error={errors.companyName?.message} {...register('companyName')} />
          <div>
            <Input label="Пароль *" type="password" placeholder="Минимум 8 символов" error={errors.password?.message} {...register('password')} />
            <PasswordStrengthBar password={password} />
          </div>
          <Input label="Подтвердите пароль *" type="password" placeholder="••••••••" error={errors.confirmPassword?.message} {...register('confirmPassword')} />

          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <p>{serverError}</p>
              {showLoginHint && (
                <p className="mt-1.5 text-xs">
                  Уже есть аккаунт?{' '}
                  <Link to="/auth/login" className="font-semibold text-rose-800 underline">
                    Войти
                  </Link>
                </p>
              )}
            </div>
          )}

          <Button type="submit" loading={isSubmitting} className="w-full">
            Создать аккаунт
          </Button>
        </form>

        <p className="text-center text-sm text-gray-500 mt-4">
          Уже есть аккаунт?{' '}
          <Link to="/auth/login" className="auth-link">
            Войти
          </Link>
        </p>
      </div>
      </main>
    </div>
  )
}
