import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import type { ClientFormData, ClientStatus } from '@/types/client'

type FormState = {
  fullName: string
  phone: string
  email: string
  budget: string
  status: ClientStatus
  clientType: string
  leadSource: string
  utm: string
  notes: string
}

type FormErrors = Partial<Record<keyof FormState, string>>

const initialForm: FormState = {
  fullName: '',
  phone: '',
  email: '',
  budget: '',
  status: 'Hot',
  clientType: 'buyer',
  leadSource: '',
  utm: '',
  notes: '',
}

const statusLabels: Record<ClientStatus, string> = {
  Hot: 'Горячий · горячий лид',
  Warm: 'Тёплый · тёплый лид',
  Cold: 'Холодный · холодный лид',
  Closed: 'Закрыт · закрыт',
}

const statusDot: Record<ClientStatus, string> = {
  Hot: 'bg-rose-500',
  Warm: 'bg-amber-500',
  Cold: 'bg-sky-500',
  Closed: 'bg-slate-400',
}

function Icon({ children, className = 'h-4 w-4' }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

function Label({
  title,
  required,
  hint,
}: {
  title: string
  required?: boolean
  hint?: string
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <label className="text-[13px] font-extrabold text-slate-800">
        {title}
        {required ? <span className="float-right ml-2 text-[#2D5BFF]">*</span> : null}
      </label>
      {hint ? <span className="text-[12px] font-bold text-slate-400">{hint}</span> : null}
    </div>
  )
}

function FieldShell({
  children,
  error,
}: {
  children: ReactNode
  error?: string
}) {
  return (
    <>
      <div
        className={`flex h-11 items-center gap-2 rounded-lg border bg-white px-3 text-sm transition focus-within:border-[#2D5BFF] focus-within:ring-2 focus-within:ring-[#E6ECFF] ${
          error ? 'border-rose-300' : 'border-slate-200'
        }`}
      >
        {children}
      </div>
      {error ? <p className="mt-1 text-xs font-semibold text-rose-500">{error}</p> : null}
    </>
  )
}

function Helper({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-[12px] font-semibold text-slate-400">{children}</p>
}

function validate(form: FormState) {
  const errors: FormErrors = {}
  if (form.fullName.trim().length < 2) errors.fullName = 'Введите имя клиента'
  if (!/^\+7\s?\(?\d{3}\)?\s?\d{3}-?\d{2}-?\d{2}$/.test(form.phone.trim())) {
    errors.phone = 'Формат: +7 (999) 123-45-67'
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Введите корректный email'
  if (!form.status) errors.status = 'Выберите статус'
  const budget = form.budget.trim()
  if (budget && (Number.isNaN(Number(budget)) || Number(budget) < 0 || Number(budget) > 999_999_999)) {
    errors.budget = 'Бюджет должен быть до 999 999 999 ₽'
  }
  if (form.notes.length > 500) errors.notes = 'Максимум 500 символов'
  return errors
}

export default function ClientNewPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState<FormState>(initialForm)
  const [errors, setErrors] = useState<FormErrors>({})
  const [serverError, setServerError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const completedRequired = useMemo(() => {
    const checks = [
      form.fullName.trim().length >= 2,
      /^\+7\s?\(?\d{3}\)?\s?\d{3}-?\d{2}-?\d{2}$/.test(form.phone.trim()),
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()),
      Boolean(form.status),
    ]
    return checks.filter(Boolean).length
  }, [form.email, form.fullName, form.phone, form.status])

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setServerError('')

    const nextErrors = validate(form)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const payload: ClientFormData = {
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim().toLowerCase(),
      status: form.status,
      budget: form.budget.trim() ? Number(form.budget) : null,
      notes: form.notes.trim() || null,
    }

    setIsSubmitting(true)
    try {
      await clientsApi.create(payload)
      navigate('/app/dashboard/clients', { state: { notice: 'Клиент создан' } })
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Не удалось создать клиента'))
    } finally {
      setIsSubmitting(false)
    }
  }

  function cancel() {
    navigate('/app/dashboard/clients')
  }

  return (
    <div className="px-4 py-7 md:px-8 md:py-9">
      <form id="new-client-form" onSubmit={handleSubmit}>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-[30px] font-extrabold tracking-normal text-[#0B1020]">
              Новый клиент
            </h1>
            <p className="mt-2 text-[15px] font-semibold text-slate-500">
              Заполните основные данные. Поля со <span className="text-[#2D5BFF]">*</span> — обязательные.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cancel}
              className="h-11 rounded-lg border border-slate-200 bg-white px-5 text-sm font-extrabold text-slate-900 transition hover:bg-slate-50"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#2D5BFF] px-5 text-sm font-extrabold text-white shadow-[0_10px_22px_-10px_rgba(45,91,255,0.9)] transition hover:bg-[#234CE5] disabled:cursor-not-allowed disabled:bg-blue-300"
            >
              <Icon className="h-4 w-4"><path d="M20 6 9 17l-5-5" /></Icon>
              {isSubmitting ? 'Сохраняем...' : 'Сохранить клиента'}
            </button>
          </div>
        </div>

        {serverError ? (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600">
            {serverError}
          </div>
        ) : null}

        <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
          <section className="rounded-[14px] border border-slate-100 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="mb-6">
              <h2 className="font-display text-lg font-extrabold tracking-normal text-[#0B1020]">
                Основная информация
              </h2>
              <p className="mt-2 text-sm font-semibold text-slate-500">
                Имя, контакты и предпочтения клиента.
              </p>
            </div>

            <div className="grid gap-x-4 gap-y-5 md:grid-cols-2">
              <div>
                <Label title="Имя и фамилия" required />
                <FieldShell error={errors.fullName}>
                  <Icon className="h-4 w-4 text-slate-400"><circle cx="12" cy="7" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></Icon>
                  <input
                    value={form.fullName}
                    onChange={(event) => setField('fullName', event.target.value)}
                    placeholder="Например, Алексей Самойлов"
                    className="min-w-0 flex-1 bg-transparent font-semibold text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </FieldShell>
                <Helper>2–100 символов</Helper>
              </div>

              <div>
                <Label title="Телефон" required />
                <FieldShell error={errors.phone}>
                  <span className="font-extrabold text-slate-400">+7</span>
                  <input
                    value={form.phone.replace(/^\+7\s*/, '')}
                    onChange={(event) => setField('phone', `+7 ${event.target.value}`)}
                    placeholder="(999) 123-45-67"
                    className="min-w-0 flex-1 bg-transparent font-semibold text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </FieldShell>
                <Helper>Формат E.164</Helper>
              </div>

              <div>
                <Label title="Email" required />
                <FieldShell error={errors.email}>
                  <Icon className="h-4 w-4 text-slate-400"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></Icon>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => setField('email', event.target.value)}
                    placeholder="example@mail.ru"
                    className="min-w-0 flex-1 bg-transparent font-semibold text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </FieldShell>
              </div>

              <div>
                <Label title="Бюджет" hint="— опционально" />
                <FieldShell error={errors.budget}>
                  <input
                    type="number"
                    value={form.budget}
                    onChange={(event) => setField('budget', event.target.value)}
                    placeholder="0"
                    className="min-w-0 flex-1 bg-transparent font-semibold text-slate-900 outline-none placeholder:text-slate-400"
                  />
                  <span className="font-extrabold text-slate-400">₽</span>
                </FieldShell>
                <Helper>До 999 999 999 ₽</Helper>
              </div>

              <div>
                <Label title="Статус" required />
                <FieldShell error={errors.status}>
                  <span className={`h-2.5 w-2.5 rounded-full ${statusDot[form.status]}`} />
                  <select
                    value={form.status}
                    onChange={(event) => setField('status', event.target.value as ClientStatus)}
                    className="min-w-0 flex-1 appearance-none bg-transparent font-extrabold text-slate-900 outline-none"
                  >
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                  <Icon className="h-4 w-4 text-slate-400"><path d="m6 9 6 6 6-6" /></Icon>
                </FieldShell>
              </div>

              <div>
                <Label title="Тип клиента" hint="— опционально" />
                <FieldShell>
                  <select
                    value={form.clientType}
                    onChange={(event) => setField('clientType', event.target.value)}
                    className="min-w-0 flex-1 appearance-none bg-transparent font-extrabold text-slate-900 outline-none"
                  >
                    <option value="buyer">Покупатель</option>
                    <option value="seller">Продавец</option>
                    <option value="tenant">Арендатор</option>
                    <option value="landlord">Собственник</option>
                  </select>
                  <Icon className="h-4 w-4 text-slate-400"><path d="m6 9 6 6 6-6" /></Icon>
                </FieldShell>
              </div>

              <div>
                <Label title="Источник лида" hint="— откуда пришёл клиент" />
                <FieldShell>
                  <Icon className="h-4 w-4 text-slate-400"><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></Icon>
                  <select
                    value={form.leadSource}
                    onChange={(event) => setField('leadSource', event.target.value)}
                    className="min-w-0 flex-1 appearance-none bg-transparent font-extrabold text-slate-900 outline-none"
                  >
                    <option value="">— не указан</option>
                    <option value="website">Сайт</option>
                    <option value="telegram">Telegram</option>
                    <option value="referral">Рекомендация</option>
                    <option value="ads">Реклама</option>
                  </select>
                  <Icon className="h-4 w-4 text-slate-700"><path d="m6 9 6 6 6-6" /></Icon>
                </FieldShell>
                <Helper>Используется для аналитики ROI по каналам</Helper>
              </div>

              <div>
                <Label title="UTM / Промокод" hint="— опционально" />
                <FieldShell>
                  <Icon className="h-4 w-4 text-slate-400"><path d="m8 18-6-6 6-6" /><path d="m16 6 6 6-6 6" /></Icon>
                  <input
                    value={form.utm}
                    onChange={(event) => setField('utm', event.target.value)}
                    placeholder="utm_source=cian&utm_medium=cpc"
                    className="min-w-0 flex-1 bg-transparent font-mono text-[13px] font-bold text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </FieldShell>
                <Helper>Для отслеживания платной рекламы</Helper>
              </div>

              <div className="md:col-span-2">
                <Label title="Заметки" hint={`— опционально                              ${form.notes.length} / 500`} />
                <textarea
                  value={form.notes}
                  onChange={(event) => setField('notes', event.target.value)}
                  placeholder="Предпочтения, договорённости, история общения..."
                  className={`min-h-[122px] w-full resize-y rounded-lg border bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF] ${
                    errors.notes ? 'border-rose-300' : 'border-slate-200'
                  }`}
                />
                {errors.notes ? <p className="mt-1 text-xs font-semibold text-rose-500">{errors.notes}</p> : null}
              </div>
            </div>
          </section>

          <aside className="space-y-4">
            <section className="rounded-[14px] border border-slate-100 bg-white p-5">
              <h2 className="font-display text-base font-extrabold tracking-normal">Совет</h2>
              <p className="mt-3 text-sm font-semibold leading-6 text-slate-500">
                Чем подробнее заполните карточку — тем лучше CRM подскажет, что предложить клиенту.
              </p>
              <div className="mt-5 space-y-3 text-sm font-semibold text-slate-500">
                <div className="flex justify-between gap-3">
                  <span>Обязательных полей</span>
                  <span className="font-extrabold text-slate-900">4</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>Заполнено</span>
                  <span className="font-extrabold text-slate-900">{completedRequired} / 4</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>Будет создано</span>
                  <span className="font-extrabold text-[#2D5BFF]">1 запись</span>
                </div>
              </div>
            </section>

            <section className="rounded-[14px] border border-slate-100 bg-white p-5">
              <h2 className="font-display text-base font-extrabold tracking-normal">Дальше</h2>
              <p className="mt-3 text-sm font-semibold text-slate-500">После сохранения вы сможете:</p>
              <div className="mt-5 space-y-4 text-sm font-extrabold text-slate-800">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">→</span>
                  <span>Прикрепить объекты</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">→</span>
                  <span>Создать сделку</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">→</span>
                  <span>Запланировать показ</span>
                </div>
              </div>
            </section>
          </aside>

          <section className="rounded-[14px] border border-slate-100 bg-white p-4 xl:col-span-1">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
                <Icon className="h-4 w-4"><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></Icon>
                <span>После сохранения сможете прикрепить объекты и создать сделки</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancel}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-5 text-sm font-extrabold text-slate-900 transition hover:bg-slate-50"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-10 rounded-lg bg-[#2D5BFF] px-5 text-sm font-extrabold text-white shadow-[0_10px_20px_-10px_rgba(45,91,255,0.9)] transition hover:bg-[#234CE5] disabled:cursor-not-allowed disabled:bg-blue-300"
                >
                  {isSubmitting ? 'Сохраняем...' : 'Сохранить'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </form>
    </div>
  )
}
