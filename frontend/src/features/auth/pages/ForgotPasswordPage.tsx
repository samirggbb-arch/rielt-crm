import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link } from 'react-router-dom'
import { authApi } from '@/api/auth'
import { getApiErrorCode, getApiErrorStatus } from '@/api/errors'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

function describeForgotError(error: unknown): string {
  const code = getApiErrorCode(error)
  if (code === 'VALIDATION_ERROR') return 'Проверьте поля формы: часть данных заполнена некорректно.'
  if (code === 'SERVER_ERROR') return 'Не удалось выполнить запрос. Попробуйте ещё раз чуть позже.'

  const status = getApiErrorStatus(error)
  if (status === undefined) return 'Нет соединения с сервером. Проверьте интернет и попробуйте ещё раз.'
  if (status === 429) return 'Слишком много запросов. Попробуйте через минуту.'
  if (status >= 500) return 'Сервер временно недоступен. Попробуйте позже.'
  return 'Не удалось отправить ссылку. Проверьте email и попробуйте ещё раз.'
}

const schema = z.object({
  email: z.string().email('Неверный формат email'),
})
type FormData = z.infer<typeof schema>

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })

  async function onSubmit(data: FormData) {
    try {
      setSubmitError(null)
      await authApi.forgotPassword(data)
      setSent(true)
      setCountdown(60)
      const interval = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) { clearInterval(interval); return 0 }
          return c - 1
        })
      }, 1000)
    } catch (err) {
      setSubmitError(describeForgotError(err))
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
        <div className="text-center mb-6">
          <span className="font-display text-xl font-extrabold" style={{ color: 'var(--c-accent)', letterSpacing: '-0.04em' }}>comisio</span>
          <h1 className="text-lg font-semibold text-gray-900 mt-2">Восстановление пароля</h1>
          <p className="text-sm text-gray-500 mt-1">Введите email — пришлём ссылку для сброса</p>
        </div>

        {sent ? (
          <div className="text-center space-y-4">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <p className="text-sm text-green-700">Если аккаунт существует, мы отправили письмо со ссылкой для восстановления пароля. Ссылка действительна 45 минут — проверьте почту (и папку «Спам»).</p>
            </div>
            {countdown > 0 ? (
              <p className="text-sm text-gray-400">Повторная отправка через {countdown} сек</p>
            ) : (
              <button
                onClick={() => setSent(false)}
                className="auth-link text-sm"
              >
                Отправить ещё раз
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {submitError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{submitError}</div>
            ) : null}
            <Input
              label="Email"
              type="email"
              placeholder="you@example.com"
              error={errors.email?.message}
              {...register('email')}
            />
            <Button type="submit" loading={isSubmitting} className="w-full">
              Отправить ссылку
            </Button>
          </form>
        )}

        <p className="text-center text-sm text-gray-500 mt-4">
          <Link to="/auth/login" className="auth-link">
            Назад к входу
          </Link>
        </p>
      </div>
    </div>
  )
}
