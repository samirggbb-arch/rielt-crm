import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Button } from '@/components/ui/Button'
import type { ClientFormData } from '@/types/client'
import { formatEmail, getTelegramId } from '@/utils/formatContact'

const schema = z.object({
  fullName: z.string().min(2, 'Минимум 2 символа').max(100),
  phone: z.string().refine((value) => value.startsWith('Telegram ID:') || /^\+7\s?\(?\d{3}\)?\s?\d{3}-?\d{2}-?\d{2}$/.test(value), 'Формат: +7 (999) 999-9999'),
  email: z.string().email('Неверный email'),
  status: z.enum(['Hot', 'Warm', 'Cold', 'Closed']),
  budget: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : Number(value)),
    z.number().min(0, 'Бюджет не может быть меньше 0').max(999_999_999, 'Слишком большой бюджет').optional(),
  ),
  notes: z.string().max(500).optional(),
})

type FormInput = z.input<typeof schema>
type FormData = z.output<typeof schema>

interface Props {
  defaultValues?: Partial<ClientFormData>
  onSubmit: (data: ClientFormData) => Promise<void>
  onCancel?: () => void
  onDelete?: () => void
  isSubmitting?: boolean
  isDeleting?: boolean
  submitLabel?: string
  serverError?: string
}

const STATUS_OPTIONS = [
  { value: 'Hot', label: 'Горячий' },
  { value: 'Warm', label: 'Теплый' },
  { value: 'Cold', label: 'Холодный' },
  { value: 'Closed', label: 'Закрыт' },
]

export function ClientForm({
  defaultValues,
  onSubmit,
  onCancel,
  onDelete,
  isSubmitting,
  isDeleting,
  submitLabel = 'Сохранить',
  serverError,
}: Props) {
  const tgId = getTelegramId(defaultValues?.phone, defaultValues?.email)
  const { register, handleSubmit, formState: { errors } } = useForm<FormInput, undefined, FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: defaultValues?.fullName ?? '',
      phone: tgId ? `Telegram ID: ${tgId}` : defaultValues?.phone ?? '',
      email: formatEmail(defaultValues?.email) ?? '',
      status: defaultValues?.status ?? 'Warm',
      budget: defaultValues?.budget,
      notes: defaultValues?.notes ?? '',
    },
  })

  async function handleFormSubmit(data: FormData) {
    await onSubmit({
      fullName: data.fullName,
      phone: defaultValues?.phone?.startsWith('tg:') ? defaultValues.phone : data.phone,
      email: data.email || defaultValues?.email || '',
      status: data.status,
      budget: data.budget ?? null,
      notes: data.notes?.trim() || null,
    })
  }

  return (
    <form onSubmit={handleSubmit((data) => handleFormSubmit(data))} className="space-y-4">
      <Input label="Полное имя *" placeholder="Иван Иванов" error={errors.fullName?.message} {...register('fullName')} />
      <Input label="Контактный телефон *" placeholder="+7 (999) 999-99-99" disabled={Boolean(tgId)} error={errors.phone?.message} {...register('phone')} />
      {tgId ? <p className="-mt-3 text-xs font-semibold text-slate-400">Telegram ID (автоматически)</p> : null}
      <Input label="Электронная почта *" type="email" placeholder="example@email.com" error={errors.email?.message} {...register('email')} />
      {tgId ? <span className="badge-tg -mt-3 w-fit">через Telegram</span> : null}
      <Select label="Статус клиента *" options={STATUS_OPTIONS} error={errors.status?.message} {...register('status')} />
      <Input label="Планируемый бюджет (₽)" type="number" placeholder="5 000 000" error={errors.budget?.message} {...register('budget')} />
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">Комментарий</label>
        <textarea
          className={`px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--c-accent)] resize-none h-24 ${errors.notes ? 'border-red-500' : 'border-gray-300'}`}
          placeholder="Например: ипотека одобрена, предпочитает центр, нужен быстрый выход на сделку..."
          {...register('notes')}
        />
        {errors.notes && <p className="text-xs text-red-500">{errors.notes.message}</p>}
      </div>

      {serverError ? <p className="text-sm text-red-500">{serverError}</p> : null}

      <div className="flex gap-3 pt-2">
        <Button type="submit" loading={isSubmitting} className="flex-1">
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting || isDeleting}>
            Отмена
          </Button>
        ) : null}
        {onDelete && (
          <Button type="button" variant="danger" onClick={onDelete} loading={isDeleting} disabled={isSubmitting}>
            Удалить клиента
          </Button>
        )}
      </div>
    </form>
  )
}
