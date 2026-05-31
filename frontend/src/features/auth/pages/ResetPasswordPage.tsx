import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useEffect } from 'react'
import { authApi } from '@/api/auth'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { PasswordStrengthBar } from '@/components/ui/PasswordStrengthBar'

const schema = z.object({
  newPassword: z
    .string()
    .min(8, 'Минимум 8 символов')
    .regex(/[A-Z]/, 'Нужна заглавная буква')
    .regex(/\d/, 'Нужна цифра'),
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, {
  message: 'Пароли не совпадают',
  path: ['confirmPassword'],
})

type FormData = z.infer<typeof schema>

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token')

  useEffect(() => {
    if (!token) navigate('/auth/forgot-password', { replace: true })
  }, [token, navigate])

  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })
  // eslint-disable-next-line react-hooks/incompatible-library
  const newPassword = watch('newPassword', '')

  async function onSubmit(data: FormData) {
    try {
      await authApi.resetPassword({ token: token!, newPassword: data.newPassword })
      navigate('/auth/login')
    } catch {
      navigate('/auth/forgot-password')
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
        <div className="text-center mb-6">
          <span className="font-display text-xl font-extrabold" style={{ color: 'var(--c-accent)', letterSpacing: '-0.04em' }}>comisio</span>
          <h1 className="text-lg font-semibold text-gray-900 mt-2">Сброс пароля</h1>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Input
              label="Новый пароль *"
              type="password"
              placeholder="Минимум 8 символов"
              error={errors.newPassword?.message}
              {...register('newPassword')}
            />
            <PasswordStrengthBar password={newPassword} />
          </div>
          <Input
            label="Подтвердите пароль *"
            type="password"
            placeholder="••••••••"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          <Button type="submit" loading={isSubmitting} className="w-full">
            Сбросить пароль
          </Button>
          <Link to="/auth/login">
            <Button type="button" variant="secondary" className="w-full">
              Отмена
            </Button>
          </Link>
        </form>
      </div>
    </div>
  )
}
