import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import type { ClientFormData, ClientStatus } from '@/types/client'
import { PageHead, GlassControlCluster, NoticeBanner, StatusBadge } from '@/components/comisio'
import { STATUS_TONE } from '@/features/clients/constants'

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

/* Verbose onboarding labels — kept local per features/clients/constants.ts note. */
const statusLabels: Record<ClientStatus, string> = {
  Hot: 'Горячий · горячий лид',
  Warm: 'Тёплый · тёплый лид',
  Cold: 'Холодный · холодный лид',
  Closed: 'Закрыт · закрыт',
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
    <div className="cn-page">
      <PageHead
        crumbs="CRM › Клиенты › Новый"
        title="Новый клиент"
        subtitle="Создайте карточку клиента и добавьте первый контекст для сделки."
        actions={
          <GlassControlCluster>
            <button type="button" onClick={cancel} className="dk-icon-btn" title="Отмена">
              <Icon><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></Icon>
            </button>
            <button
              type="submit"
              form="new-client-form"
              disabled={isSubmitting}
              className="dk-primary-btn"
            >
              <Icon><path d="M20 6 9 17l-5-5" /></Icon>
              {isSubmitting ? 'Сохраняем…' : 'Сохранить клиента'}
            </button>
          </GlassControlCluster>
        }
      />

      {serverError ? (
        <div className="cn-banner-wrap">
          <NoticeBanner
            tone="err"
            action={
              <button
                type="button"
                onClick={() => setServerError('')}
                style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}
              >
                ✕
              </button>
            }
          >
            {serverError}
          </NoticeBanner>
        </div>
      ) : null}

      <form id="new-client-form" onSubmit={handleSubmit} className="cn-grid">
        <section className="cn-shell">
          <div className="cn-section-head">
            <h2 className="cn-section-title">Основная информация</h2>
            <p className="cn-section-sub">Имя, контакты и предпочтения клиента.</p>
          </div>

          <div className="cn-fields">
            <div className="cn-field">
              <div className="cn-label">
                <span>Имя и фамилия</span>
                <span className="cn-req">*</span>
              </div>
              <div className={`cn-input-shell${errors.fullName ? ' is-error' : ''}`}>
                <Icon className="h-4 w-4 cn-input-icon"><circle cx="12" cy="7" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></Icon>
                <input
                  value={form.fullName}
                  onChange={(event) => setField('fullName', event.target.value)}
                  placeholder="Например, Алексей Самойлов"
                  className="cn-input"
                />
              </div>
              {errors.fullName ? <p className="cn-err">{errors.fullName}</p> : <p className="cn-hint">2–100 символов</p>}
            </div>

            <div className="cn-field">
              <div className="cn-label">
                <span>Телефон</span>
                <span className="cn-req">*</span>
              </div>
              <div className={`cn-input-shell${errors.phone ? ' is-error' : ''}`}>
                <span className="cn-input-prefix">+7</span>
                <input
                  value={form.phone.replace(/^\+7\s*/, '')}
                  onChange={(event) => setField('phone', `+7 ${event.target.value}`)}
                  placeholder="(999) 123-45-67"
                  className="cn-input"
                />
              </div>
              {errors.phone ? <p className="cn-err">{errors.phone}</p> : <p className="cn-hint">Формат E.164</p>}
            </div>

            <div className="cn-field">
              <div className="cn-label">
                <span>Email</span>
                <span className="cn-req">*</span>
              </div>
              <div className={`cn-input-shell${errors.email ? ' is-error' : ''}`}>
                <Icon className="h-4 w-4 cn-input-icon"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></Icon>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setField('email', event.target.value)}
                  placeholder="example@mail.ru"
                  className="cn-input"
                />
              </div>
              {errors.email ? <p className="cn-err">{errors.email}</p> : null}
            </div>

            <div className="cn-field">
              <div className="cn-label">
                <span>Бюджет</span>
                <span className="cn-label-hint">— опционально</span>
              </div>
              <div className={`cn-input-shell${errors.budget ? ' is-error' : ''}`}>
                <input
                  type="number"
                  value={form.budget}
                  onChange={(event) => setField('budget', event.target.value)}
                  placeholder="0"
                  className="cn-input"
                />
                <span className="cn-input-suffix">₽</span>
              </div>
              {errors.budget ? <p className="cn-err">{errors.budget}</p> : <p className="cn-hint">До 999 999 999 ₽</p>}
            </div>

            <div className="cn-field">
              <div className="cn-label">
                <span>Статус</span>
                <span className="cn-req">*</span>
              </div>
              <div className={`cn-input-shell${errors.status ? ' is-error' : ''}`}>
                <StatusBadge size="sm" toneClass={STATUS_TONE[form.status]}>●</StatusBadge>
                <select
                  value={form.status}
                  onChange={(event) => setField('status', event.target.value as ClientStatus)}
                  className="cn-input cn-select"
                >
                  {(Object.entries(statusLabels) as [ClientStatus, string][]).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <Icon className="h-4 w-4 cn-input-icon"><path d="m6 9 6 6 6-6" /></Icon>
              </div>
            </div>

            <div className="cn-field">
              <div className="cn-label">
                <span>Тип клиента</span>
                <span className="cn-label-hint">— опционально</span>
              </div>
              <div className="cn-input-shell">
                <select
                  value={form.clientType}
                  onChange={(event) => setField('clientType', event.target.value)}
                  className="cn-input cn-select"
                >
                  <option value="buyer">Покупатель</option>
                  <option value="seller">Продавец</option>
                  <option value="tenant">Арендатор</option>
                  <option value="landlord">Собственник</option>
                </select>
                <Icon className="h-4 w-4 cn-input-icon"><path d="m6 9 6 6 6-6" /></Icon>
              </div>
            </div>

            <div className="cn-field">
              <div className="cn-label">
                <span>Источник лида</span>
                <span className="cn-label-hint">— откуда пришёл клиент</span>
              </div>
              <div className="cn-input-shell">
                <Icon className="h-4 w-4 cn-input-icon"><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></Icon>
                <select
                  value={form.leadSource}
                  onChange={(event) => setField('leadSource', event.target.value)}
                  className="cn-input cn-select"
                >
                  <option value="">— не указан</option>
                  <option value="website">Сайт</option>
                  <option value="telegram">Telegram</option>
                  <option value="referral">Рекомендация</option>
                  <option value="ads">Реклама</option>
                </select>
                <Icon className="h-4 w-4 cn-input-icon"><path d="m6 9 6 6 6-6" /></Icon>
              </div>
              <p className="cn-hint">Используется для аналитики ROI по каналам</p>
            </div>

            <div className="cn-field">
              <div className="cn-label">
                <span>UTM / Промокод</span>
                <span className="cn-label-hint">— опционально</span>
              </div>
              <div className="cn-input-shell">
                <Icon className="h-4 w-4 cn-input-icon"><path d="m8 18-6-6 6-6" /><path d="m16 6 6 6-6 6" /></Icon>
                <input
                  value={form.utm}
                  onChange={(event) => setField('utm', event.target.value)}
                  placeholder="utm_source=cian&utm_medium=cpc"
                  className="cn-input cn-input-mono"
                />
              </div>
              <p className="cn-hint">Для отслеживания платной рекламы</p>
            </div>

            <div className="cn-field cn-field-full">
              <div className="cn-label">
                <span>Заметки</span>
                <span className="cn-label-hint">— опционально · {form.notes.length} / 500</span>
              </div>
              <textarea
                value={form.notes}
                onChange={(event) => setField('notes', event.target.value)}
                placeholder="Предпочтения, договорённости, история общения…"
                className={`cn-textarea${errors.notes ? ' is-error' : ''}`}
              />
              {errors.notes ? <p className="cn-err">{errors.notes}</p> : null}
            </div>
          </div>
        </section>

        <aside className="cn-aside">
          <section className="cn-aside-card">
            <h3 className="cn-aside-title">Прогресс</h3>
            <p className="cn-aside-sub">Чем подробнее заполните карточку, тем точнее CRM подскажет следующий шаг.</p>
            <div className="cn-stats">
              <div className="cn-stat-row">
                <span>Обязательных полей</span>
                <span className="cn-stat-val">4</span>
              </div>
              <div className="cn-stat-row">
                <span>Заполнено</span>
                <span className="cn-stat-val">{completedRequired} / 4</span>
              </div>
              <div className="cn-stat-row">
                <span>Будет создано</span>
                <span className="cn-stat-val cn-stat-accent">1 запись</span>
              </div>
            </div>
          </section>

          <section className="cn-aside-card">
            <h3 className="cn-aside-title">Дальше</h3>
            <p className="cn-aside-sub">После сохранения карточки вы сможете:</p>
            <ol className="cn-steps">
              <li><span className="cn-step-num">1</span>Прикрепить объекты для подбора</li>
              <li><span className="cn-step-num">2</span>Создать сделку с клиентом</li>
              <li><span className="cn-step-num">3</span>Запланировать показ или встречу</li>
            </ol>
          </section>
        </aside>
      </form>
    </div>
  )
}
