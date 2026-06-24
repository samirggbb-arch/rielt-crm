import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '@/api/auth'
import { aiApi, type CoinsBalance } from '@/api/ai'
import { getApiErrorMessage, getApiErrorCode, getApiErrorStatus } from '@/api/errors'
import { settingsApi } from '@/api/settings'
import { telegramApi, type TelegramConnectionStatus } from '@/api/telegram'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { ThemeSwitcher } from '@/components/ThemeSwitcher'
import { useAuthStore } from '@/store/authStore'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  InsightBanner,
  AiCoinExplain,
  ConfirmDialog,
} from '@/components/comisio'
import type { ApiKey, AppModules, NotificationPrefs, SettingsProfile, SettingsResponse, TeamMember } from '@/types/settings'

function compressAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onerror = reject
    img.onload = () => {
      const MAX = 200
      const scale = Math.min(MAX / img.width, MAX / img.height, 1)
      const w = Math.round(img.width * scale)
      const h = Math.round(img.height * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
      URL.revokeObjectURL(img.src)
      resolve(canvas.toDataURL('image/jpeg', 0.85))
    }
    img.src = URL.createObjectURL(file)
  })
}

type SettingsTab = 'profile' | 'security' | 'notifications' | 'modules' | 'team' | 'billing' | 'api'

function svgIcon(children: ReactNode) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

const tabs: Array<{ id: SettingsTab; label: string; group: string; icon: ReactNode }> = [
  { id: 'profile', label: 'Профиль', group: 'Аккаунт', icon: svgIcon(<><circle cx="12" cy="7" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></>) },
  { id: 'security', label: 'Безопасность', group: 'Аккаунт', icon: svgIcon(<><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>) },
  { id: 'notifications', label: 'Уведомления', group: 'Аккаунт', icon: svgIcon(<><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 21a2 2 0 0 0 4 0" /></>) },
  { id: 'modules', label: 'Разделы CRM', group: 'Организация', icon: svgIcon(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>) },
  { id: 'team', label: 'Команда', group: 'Организация', icon: svgIcon(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></>) },
  { id: 'billing', label: 'Тариф и оплата', group: 'Организация', icon: svgIcon(<><path d="M12 2l2.9 6 6.6.9-4.8 4.7 1.1 6.6L12 17.1l-5.8 3.1 1.1-6.6-4.8-4.7 6.6-.9L12 2z" /></>) },
  { id: 'api', label: 'API ключи', group: 'Разработка', icon: svgIcon(<><path d="M8 18l-6-6 6-6" /><path d="M16 6l6 6-6 6" /></>) },
]

const TAB_GROUPS = ['Аккаунт', 'Организация', 'Разработка'] as const

const emptyProfile: SettingsProfile = {
  id: '',
  fullName: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  position: '',
  companyName: '',
  city: '',
  avatarUrl: '',
  currency: 'RUB',
}

const defaultModules: AppModules = {
  dashboard: true,
  deals: true,
  clients: true,
  properties: true,
  calendar: true,
  tasks: true,
  reports: true,
  integrations: true,
}

const moduleRows: Array<{ key: keyof AppModules; title: string; text: string; locked?: boolean }> = [
  { key: 'dashboard', title: 'Дашборд', text: 'Главная сводка, KPI и последние активности.' },
  { key: 'deals', title: 'Сделки', text: 'Воронка продаж, аренды, задачи и показы.', locked: true },
  { key: 'clients', title: 'Клиенты', text: 'База клиентов, статусы и быстрые контакты.', locked: true },
  { key: 'properties', title: 'Объекты', text: 'Продажа, аренда и коммерческая недвижимость.' },
  { key: 'calendar', title: 'Календарь', text: 'Показы, встречи и напоминания.' },
  { key: 'tasks', title: 'Задачи', text: 'Ежедневные задачи и контроль просрочек.' },
  { key: 'reports', title: 'Отчёты', text: 'Аналитика, экспорт и управленческие показатели.' },
  { key: 'integrations', title: 'Интеграции', text: 'Telegram, сайты, API и внешние сервисы.' },
]

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`st-toggle${checked ? ' is-on' : ''}`}
      aria-pressed={checked}
    />
  )
}

function Card({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="st-card">
      <div className="st-card-head"><h2 className="st-card-title">{title}</h2></div>
      <div className="st-card-body">{children}</div>
      {footer ? <div className="st-card-foot">{footer}</div> : null}
    </section>
  )
}

function capitalizeFirst(value: string) {
  const trimmed = value.trimStart()
  return trimmed ? `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}` : value
}

function Field({ label, value, onChange, type = 'text', disabled, placeholder, capitalize }: { label: string; value: string; onChange: (value: string) => void; type?: string; disabled?: boolean; placeholder?: string; capitalize?: boolean }) {
  return (
    <label className="st-field">
      <span className="st-field-label">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(capitalize ? capitalizeFirst(event.target.value) : event.target.value)}
        className="st-input"
      />
    </label>
  )
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'U'
}

function dateRu(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
}

// AUTH-EMAIL-VERIFICATION-SETTINGS-CTA-1 — email verification status + resend CTA.
// Reads authoritative status from /auth/me (avoids stale/legacy persisted auth state),
// so it never shows a false "not verified" warning before the status is confirmed.
type EmailVerifyState = 'loading' | 'verified' | 'unverified' | 'unknown'

function EmailVerificationCard() {
  const [state, setState] = useState<EmailVerifyState>('loading')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [devLink, setDevLink] = useState('')

  useEffect(() => {
    let active = true
    authApi.me()
      .then((res) => { if (active) setState(res.emailVerified ? 'verified' : 'unverified') })
      // On a failed status fetch, stay neutral — never show a false "not verified" warning.
      .catch(() => { if (active) setState('unknown') })
    return () => { active = false }
  }, [])

  async function resend() {
    setSending(true); setError(''); setNotice('')
    try {
      const res = await authApi.resendVerification()
      if (res.alreadyVerified) {
        setState('verified')
        setNotice('Email уже подтверждён.')
        return
      }
      setNotice('Письмо отправлено. Проверьте почту. Если письмо не пришло, проверьте папку «Спам» или отправьте ещё раз позже.')
      if (res.devVerificationLink) setDevLink(res.devVerificationLink)
    } catch (err) {
      const code = getApiErrorCode(err)
      const status = getApiErrorStatus(err)
      if (code === 'RESEND_COOLDOWN' || status === 429) {
        setError('Повторная отправка будет доступна чуть позже.')
      } else {
        setError('Не удалось отправить письмо. Попробуйте позже.')
      }
    } finally {
      setSending(false)
    }
  }

  // Staging/dev-only: surface the test link if the backend returned one (DEV_RETURN_LINK)
  // AND we are on a staging/local host. NEVER on comisio.ru. Token is never logged.
  const isStagingLike = typeof window !== 'undefined'
    && ['staging.evometr.ru', 'localhost', '127.0.0.1'].includes(window.location.hostname)
  const showDevLink = Boolean(devLink) && isStagingLike

  if (state === 'loading') {
    return (
      <Card title="Подтверждение email">
        <div className="st-row-text">Проверяем статус…</div>
      </Card>
    )
  }

  if (state === 'verified') {
    return (
      <Card title="Подтверждение email">
        <div className="st-row">
          <div className="st-row-info">
            <div className="st-row-title" style={{ color: 'var(--c-green)' }}>✓ Email подтверждён</div>
            <div className="st-row-text">Ваш адрес электронной почты подтверждён.</div>
          </div>
        </div>
      </Card>
    )
  }

  if (state === 'unknown') {
    return (
      <Card title="Подтверждение email">
        <div className="st-row-text">Не удалось загрузить статус подтверждения. Обновите страницу позже.</div>
      </Card>
    )
  }

  // unverified
  return (
    <Card title="Подтверждение email">
      <div className="st-row">
        <div className="st-row-info">
          <div className="st-row-title" style={{ color: 'var(--c-amber, #b45309)' }}>Email не подтверждён</div>
          <div className="st-row-text">
            Подтвердите email, чтобы защитить аккаунт и пользоваться всеми возможностями сервиса.
            Мы отправим письмо со ссылкой для подтверждения. Если письмо не пришло, проверьте папку «Спам».
          </div>
        </div>
        <button type="button" className="st-btn primary" disabled={sending} onClick={() => void resend()}>
          {sending ? 'Отправляем…' : 'Отправить письмо подтверждения'}
        </button>
      </div>
      {notice && (
        <div className="st-row-text" role="status" style={{ marginTop: 8, color: 'var(--c-green)' }}>{notice}</div>
      )}
      {error && (
        <div className="st-row-text" role="alert" style={{ marginTop: 8, color: 'var(--c-rose, #e11d48)' }}>{error}</div>
      )}
      {showDevLink && (
        <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, border: '1px dashed var(--c-line)', background: 'var(--c-glass, rgba(0,0,0,0.03))' }}>
          <div className="st-row-text" style={{ fontWeight: 700 }}>Тестовая ссылка подтверждения (только staging)</div>
          <a href={devLink} className="st-row-text" style={{ wordBreak: 'break-all', color: 'var(--c-accent)' }}>{devLink}</a>
        </div>
      )}
    </Card>
  )
}

// BILLING-PLANS-AND-CREDITS-UX-1 — honest, user-facing tariffs + AI-credits UX.
// Reads the REAL current plan + balance from /api/ai/balance (user-scoped). NO real
// payment provider is connected: every paid CTA is an honest non-payment action
// (notice / "Скоро"), never "Оплатить" and never a fake successful purchase.
const PLAN_LABELS: Record<string, string> = { free: 'Free', trial: 'Пробный период', pro: 'Pro', business: 'Agency' }

const TOPUP_PACKS = [
  { id: 'mini', name: 'Мини', credits: 100, price: '199 ₽' },
  { id: 'std', name: 'Стандарт', credits: 300, price: '499 ₽' },
  { id: 'max', name: 'Максимум', credits: 1000, price: '1 490 ₽' },
]

function PlanCard({ name, price, tagline, features, cta, current }: {
  name: string; price: string; tagline: string; features: string[]
  cta?: { label: string; onClick?: () => void; disabled?: boolean }; current?: boolean
}) {
  return (
    <div style={{ position: 'relative', border: `1px solid ${current ? 'var(--c-accent)' : 'var(--c-line)'}`, borderRadius: 16, padding: 16, background: 'var(--c-surface)', display: 'flex', flexDirection: 'column', gap: 8 }}>
      {current && <span style={{ position: 'absolute', top: 10, right: 10, fontSize: 10, fontWeight: 800, color: 'var(--c-accent)', background: 'var(--c-accent-soft)', borderRadius: 6, padding: '2px 6px' }}>ВАШ ТАРИФ</span>}
      <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--c-ink)' }}>{name}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--c-ink)' }}>{price}</div>
      <div style={{ fontSize: 12, color: 'var(--c-muted)' }}>{tagline}</div>
      <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {features.map((f) => <li key={f} style={{ fontSize: 12, color: 'var(--c-muted)' }}>· {f}</li>)}
      </ul>
      {cta && (
        <button type="button" className="st-btn primary" disabled={cta.disabled} onClick={cta.onClick} style={{ marginTop: 'auto' }}>
          {cta.label}
        </button>
      )}
    </div>
  )
}

function BillingPlansSection() {
  const [bal, setBal] = useState<CoinsBalance | null>(null)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    aiApi.getBalance()
      .then((b) => { if (active) { setBal(b); setLoading(false) } })
      .catch(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  // Honest non-payment action: no provider is connected, so we never claim a purchase.
  function requestNotice() {
    setNotice('Онлайн-оплата скоро. Чтобы подключить тариф или докупить AI-коины раньше — напишите нам в поддержку.')
  }

  const plan = bal?.plan ?? 'free'
  const planLabel = PLAN_LABELS[plan] ?? plan
  const isTrial = plan === 'trial'

  const gridStyle: React.CSSProperties = { display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }

  return (
    <>
      <Card title="Ваш тариф">
        {loading ? (
          <div className="st-row-text">Загружаем…</div>
        ) : (
          <>
            <div className="st-row-text">Текущий тариф: <strong>{planLabel}</strong></div>
            <div className="st-row-text" style={{ marginTop: 4 }}>
              AI-коины: <strong>{bal?.totalAvailable ?? 0}</strong>
              {' '}(месячные: {bal?.monthlyRemaining ?? 0} из {bal?.monthlyLimit ?? 0} · купленные: {bal?.purchasedBalance ?? 0})
            </div>
            {bal && bal.resetInDays > 0 && (
              <div className="st-row-text" style={{ marginTop: 4 }}>Месячные коины обновятся через {bal.resetInDays} дн.</div>
            )}
            {bal?.isAiBlocked && (
              <div className="st-row-text" style={{ marginTop: 4, color: 'var(--c-rose, #e11d48)' }}>AI временно отключён для аккаунта.</div>
            )}
            <AiCoinExplain />
          </>
        )}
      </Card>

      {isTrial && (
        <Card title="Пробный период">
          <div className="st-row-text">7 дней · 100 AI-коинов · Telegram AI-агент · AI-разбор заявок и объектов.</div>
        </Card>
      )}

      <Card title="Тарифы">
        <div style={gridStyle}>
          <PlanCard
            name="Free" price="0 ₽" tagline="Для знакомства"
            features={['0 AI-коинов', 'Базовая CRM', 'Без AI-анализа']}
            current={plan === 'free'}
          />
          <PlanCard
            name="Pro" price="1 490 ₽ / месяц" tagline="Для активного риэлтора"
            features={['250 AI-коинов / месяц', 'Telegram AI-агент', 'AI-разбор заявок', 'AI-разбор объектов', 'Подборки, задачи, показы, сделки']}
            current={plan === 'pro'}
            cta={{ label: 'Запросить подключение', onClick: requestNotice }}
          />
          <PlanCard
            name="Agency" price="Скоро" tagline="Для агентств и команд"
            features={['Сотрудники и роли', 'Общая база объектов', 'Расширенные лимиты', '1000+ AI-коинов']}
            cta={{ label: 'Скоро', disabled: true }}
          />
        </div>
        <p className="st-row-text" style={{ marginTop: 10, fontSize: 11, color: 'var(--c-muted-2)' }}>
          Comisio — AI-ассистент для риэлторов с CRM внутри. Онлайн-оплата появится позже.
        </p>
      </Card>

      <Card title="Докупить AI-коины">
        <div style={gridStyle}>
          {TOPUP_PACKS.map((p) => (
            <div key={p.id} style={{ border: '1px solid var(--c-line)', borderRadius: 16, padding: 16, background: 'var(--c-surface)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--c-ink)' }}>{p.name}</div>
              <div style={{ fontSize: 13, color: 'var(--c-muted)' }}>{p.credits} AI-коинов</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--c-ink)' }}>{p.price}</div>
              <button type="button" className="st-btn primary" onClick={requestNotice} style={{ marginTop: 'auto' }}>Запросить пополнение</button>
            </div>
          ))}
        </div>
      </Card>

      {notice && (
        <div className="rounded-lg px-3 py-2 text-sm" role="status" style={{ marginTop: 4, border: '1px solid var(--c-green-soft)', background: 'var(--c-green-soft)', color: 'var(--c-green)' }}>
          {notice}
        </div>
      )}
    </>
  )
}

export default function SettingsPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab') as SettingsTab | null
  const activeTab = tabs.some((tab) => tab.id === tabParam) ? tabParam! : 'profile'
  const { token, setAuth } = useAuthStore()

  const [settings, setSettings] = useState<SettingsResponse | null>(null)
  const [profileForm, setProfileForm] = useState<SettingsProfile>(emptyProfile)
  const [notifications, setNotifications] = useState<NotificationPrefs | null>(null)
  const [modules, setModules] = useState<AppModules>(defaultModules)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [newKey, setNewKey] = useState('')
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [telegramStatus, setTelegramStatus] = useState<TelegramConnectionStatus | null>(null)
  const [telegramToken, setTelegramToken] = useState<string | null>(null)
  const [telegramTokenExpiry, setTelegramTokenExpiry] = useState<string | null>(null)
  const [telegramLoading, setTelegramLoading] = useState(false)
  type PendingConfirm =
    | { kind: 'member'; id: string }
    | { kind: 'apiKey'; id: string }
    | { kind: 'telegram' }
    | null
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null)
  const [confirmLoading, setConfirmLoading] = useState(false)

  useEffect(() => {
    async function load() {
      setLoading(true)
      setError('')
      try {
        const [data, tgStatus] = await Promise.all([
          settingsApi.get(),
          telegramApi.status().catch(() => null),
        ])
        setSettings(data)
        setProfileForm(data.profile)
        setNotifications(data.notifications)
        setModules({ ...defaultModules, ...data.modules })
        setTelegramStatus(tgStatus)
      } catch (loadError) {
        setError(getApiErrorMessage(loadError, 'Не удалось загрузить настройки'))
      } finally {
        setLoading(false)
      }
    }

    void load()
  }, [])

  const tabTitle = useMemo(() => {
    const titles: Record<SettingsTab, [string, string]> = {
      profile: ['Профиль', 'Ваши личные данные и настройки аккаунта'],
      security: ['Безопасность', 'Управление паролем и двухфакторной аутентификацией'],
      notifications: ['Уведомления', 'Настройте когда и как вы получаете уведомления'],
      modules: ['Разделы CRM', 'Быстро включайте и отключайте рабочие разделы'],
      team: ['Команда', 'Управление агентами и правами доступа'],
      billing: ['Тариф и оплата', 'Управление подпиской и историей платежей'],
      api: ['API ключи', 'Интеграции с внешними сервисами и вашим сайтом'],
    }
    return titles[activeTab]
  }, [activeTab])

  function switchTab(tab: SettingsTab) {
    setSearchParams(tab === 'profile' ? {} : { tab })
    setNotice('')
    setError('')
  }

  async function saveProfile() {
    setSaving(true)
    setError('')
    try {
      const updated = await settingsApi.updateProfile(profileForm)
      setProfileForm(updated)
      setSettings((current) => current ? {
        ...current,
        profile: updated,
        team: current.team.map((member) => member.isCurrentUser ? { ...member, fullName: updated.fullName, email: updated.email, avatarUrl: updated.avatarUrl } : member),
      } : current)
      if (token) setAuth({ id: updated.id, fullName: updated.fullName, email: updated.email, companyName: updated.companyName, avatarUrl: updated.avatarUrl })
      setNotice('Профиль сохранен')
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, 'Не удалось сохранить профиль'))
    } finally {
      setSaving(false)
    }
  }

  async function uploadAvatar(file: File) {
    setError('')
    try {
      const dataUrl = await compressAvatar(file)
      const updated = await settingsApi.updateProfile({ ...profileForm, avatarUrl: dataUrl })
      setProfileForm((p) => ({ ...p, avatarUrl: dataUrl }))
      if (token) setAuth({ id: updated.id, fullName: updated.fullName, email: updated.email, companyName: updated.companyName, avatarUrl: dataUrl })
      setNotice('Аватар обновлён')
    } catch {
      setError('Не удалось загрузить аватар')
    }
  }

  async function saveNotifications(next: NotificationPrefs) {
    setNotifications(next)
    setError('')
    try {
      const updated = await settingsApi.updateNotifications(next)
      setNotifications(updated)
      setSettings((current) => current ? { ...current, notifications: updated } : current)
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, 'Не удалось сохранить уведомления'))
    }
  }

  async function saveModules(next: AppModules) {
    setModules(next)
    setError('')
    try {
      const updated = await settingsApi.updateModules(next)
      setModules(updated)
      setSettings((current) => current ? { ...current, modules: updated } : current)
      setNotice('Список разделов обновлен')
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, 'Не удалось сохранить разделы'))
    }
  }

  async function changePassword() {
    if (!passwords.current) { setError('Введите текущий пароль'); return }
    if (passwords.next.length < 8) { setError('Новый пароль должен быть не короче 8 символов'); return }
    if (!/[A-ZА-ЯЁ]/.test(passwords.next) || !/\d/.test(passwords.next)) { setError('Новый пароль должен содержать заглавную букву и цифру'); return }
    if (passwords.next !== passwords.confirm) { setError('Пароли не совпадают'); return }
    setSaving(true)
    setError('')
    try {
      await authApi.changePassword({ currentPassword: passwords.current, newPassword: passwords.next })
      setPasswords({ current: '', next: '', confirm: '' })
      setNotice('Пароль обновлен')
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, 'Не удалось сменить пароль'))
    } finally {
      setSaving(false)
    }
  }

  async function updateMember(member: TeamMember, role: 'admin' | 'agent') {
    setError('')
    try {
      const updated = await settingsApi.updateTeamMember(member.id, role)
      setSettings((current) => current ? { ...current, team: current.team.map((item) => item.id === member.id ? { ...item, role: updated.role } : item) } : current)
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, 'Не удалось обновить роль'))
    }
  }

  function deleteMember(id: string) {
    setPendingConfirm({ kind: 'member', id })
  }

  async function confirmDeleteMember(id: string) {
    setError('')
    setConfirmLoading(true)
    try {
      await settingsApi.deleteTeamMember(id)
      setSettings((current) => current ? { ...current, team: current.team.filter((member) => member.id !== id) } : current)
      setPendingConfirm(null)
    } catch (deleteError) {
      setError(getApiErrorMessage(deleteError, 'Не удалось удалить участника'))
    } finally {
      setConfirmLoading(false)
    }
  }

  async function createKey() {
    setSaving(true)
    setError('')
    try {
      const key = await settingsApi.createApiKey(newKey || 'Production')
      setSettings((current) => current ? { ...current, apiKeys: [key, ...current.apiKeys] } : current)
      setNewKey(key.token ?? '')
      setNotice('API ключ создан. Полный ключ показывается только один раз.')
    } catch (createError) {
      setError(getApiErrorMessage(createError, 'Не удалось создать ключ'))
    } finally {
      setSaving(false)
    }
  }

  function revokeKey(id: string) {
    setPendingConfirm({ kind: 'apiKey', id })
  }

  async function confirmRevokeKey(id: string) {
    setError('')
    setConfirmLoading(true)
    try {
      await settingsApi.revokeApiKey(id)
      setSettings((current) => current ? { ...current, apiKeys: current.apiKeys.filter((key) => key.id !== id) } : current)
      setPendingConfirm(null)
    } catch (revokeError) {
      setError(getApiErrorMessage(revokeError, 'Не удалось отозвать ключ'))
    } finally {
      setConfirmLoading(false)
    }
  }

  async function connectTelegram() {
    setTelegramLoading(true)
    setError('')
    try {
      const result = await telegramApi.createToken()
      setTelegramToken(result.command)
      setTelegramTokenExpiry(result.expiresAt)
      if (result.botUrl) window.open(result.botUrl, '_blank', 'noopener,noreferrer')
    } catch {
      setError('Не удалось создать код привязки Telegram')
    } finally {
      setTelegramLoading(false)
    }
  }

  function disconnectTelegram() {
    setPendingConfirm({ kind: 'telegram' })
  }

  async function confirmDisconnectTelegram() {
    setTelegramLoading(true)
    setConfirmLoading(true)
    try {
      await telegramApi.revoke()
      setTelegramStatus((current) => current ? { ...current, connected: false, connection: null } : null)
      setTelegramToken(null)
      setTelegramTokenExpiry(null)
      setNotice('Telegram отключён')
      setPendingConfirm(null)
    } catch {
      setError('Не удалось отключить Telegram')
    } finally {
      setTelegramLoading(false)
      setConfirmLoading(false)
    }
  }

  // ─── status cube derivations ────────────────────────────────────────────
  const profileFilled = Boolean(profileForm.firstName && profileForm.lastName && profileForm.phone && profileForm.city)
  const notifEnabledCount = notifications
    ? Object.values(notifications).filter((v) => v === true).length
    : 0
  const notifTotal = notifications ? Object.keys(notifications).length : 0
  const tgConnected = Boolean(telegramStatus?.connected)
  const apiKeyCount = settings?.apiKeys?.length ?? 0

  return (
    <div className="st-page">
      {/* ── Page head ── */}
      <PageHead
        crumbs="CRM › Настройки"
        title="Настройки"
        subtitle="Профиль, уведомления, команда и параметры рабочего пространства."
        actions={
          <GlassControlCluster>
            <Link to="/app/integrations" className="dk-icon-btn" title="Интеграции">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 14, height: 14 }}>
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
            </Link>
            <button type="button" className="dk-icon-btn" title="Профиль" onClick={() => switchTab('profile')}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 14, height: 14 }}>
                <circle cx="12" cy="7" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
              </svg>
            </button>
          </GlassControlCluster>
        }
      />

      {/* ── Status cubes ── */}
      <KpiStrip>
        <KpiCube
          label="Профиль"
          value={profileFilled ? 'Заполнен' : 'Требует внимания'}
          valueStyle={{ fontSize: 17 }}
          delta={profileForm.email || '—'}
        />
        <KpiCube
          label="Уведомления"
          value={notifTotal > 0 ? `${notifEnabledCount}/${notifTotal}` : '—'}
          delta={notifEnabledCount > 0 ? 'каналов активно' : 'все выключены'}
        />
        <KpiCube
          label="Telegram"
          value={tgConnected ? 'Подключён' : 'Не подключён'}
          valueStyle={{ fontSize: 17 }}
          delta={tgConnected ? (telegramStatus?.connection?.username ? `@${telegramStatus.connection.username}` : 'бот активен') : 'настройте позже'}
        />
        <KpiCube
          label="API ключи"
          value={apiKeyCount > 0 ? apiKeyCount : '—'}
          delta={apiKeyCount > 0 ? 'активных ключей' : 'ключей нет'}
        />
      </KpiStrip>

      {/* ── Insight banner ── */}
      <InsightBanner
        label="Подсказка"
        actions={
          <>
            {!profileFilled ? (
              <button type="button" className="dk-ai-pill" onClick={() => switchTab('profile')}>К профилю →</button>
            ) : null}
            {!tgConnected ? (
              <button type="button" className="dk-ai-pill" onClick={() => switchTab('notifications')}>Подключить Telegram →</button>
            ) : null}
          </>
        }
      >
        {!profileFilled
          ? 'Заполните профиль и контакты — это нужно для подписей в выгрузках и приглашений в команду'
          : !tgConnected
            ? 'Подключите Telegram, чтобы получать показы и горячих клиентов прямо в мессенджер'
            : 'Настройки в порядке — проверьте план и команду перед активной работой'}
      </InsightBanner>

      {loading ? (
        <main className="st-shell" style={{ display: 'block' }}>
          <div className="st-inline-empty">Загружаем настройки…</div>
        </main>
      ) : (
        <div className="st-shell">
          {/* ── Sidebar ── */}
          <aside className="st-sidebar">
            <div className="st-sidebar-scroll">
              {TAB_GROUPS.map((group) => (
                <div key={group} className="st-group">
                  <div className="st-group-label">{group}</div>
                  {tabs.filter((tab) => tab.group === group).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => switchTab(tab.id)}
                      className={`st-side-tab${activeTab === tab.id ? ' active' : ''}`}
                    >
                      {tab.icon}
                      {tab.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </aside>

          {/* ── Content ── */}
          <main className="st-content">
            <div className="st-section-head">
              <h2 className="st-section-title">{tabTitle[0]}</h2>
              <p className="st-section-sub">{tabTitle[1]}</p>
            </div>

            {notice ? (
              <div className="cl-notice cl-notice-ok">
                <span>{notice}</span>
                <button type="button" onClick={() => setNotice('')} style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}>✕</button>
              </div>
            ) : null}
            {error ? (
              <div className="cl-notice cl-notice-err">
                <span>{error}</span>
                <button type="button" onClick={() => setError('')} style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}>✕</button>
              </div>
            ) : null}

            {activeTab === 'profile' && (
              <>
                {/* AUTH-EMAIL-VERIFICATION-SETTINGS-CTA-1 — email status + resend CTA */}
                <EmailVerificationCard />
                <Card title="Внешний вид">
                  <div className="st-row">
                    <div className="st-row-info">
                      <div className="st-row-title">Тема интерфейса</div>
                      <div className="st-row-text">Светлая, тёмная или системная тема.</div>
                    </div>
                    <ThemeSwitcher />
                  </div>
                  <div className="st-row">
                    <div className="st-row-info">
                      <div className="st-row-title">{t('settings.language')}</div>
                      <div className="st-row-text">{t('settings.languageDesc')}</div>
                    </div>
                    <LanguageSwitcher />
                  </div>
                </Card>

                <Card
                  title="Личные данные"
                  footer={
                    <>
                      <button type="button" className="st-btn" onClick={() => settings && setProfileForm(settings.profile)}>Отмена</button>
                      <button type="button" className="st-btn primary" disabled={saving} onClick={saveProfile}>{saving ? 'Сохраняем…' : 'Сохранить'}</button>
                    </>
                  }
                >
                  <div className="st-identity">
                    {profileForm.avatarUrl ? (
                      <img src={profileForm.avatarUrl} alt="" className="st-avatar" />
                    ) : (
                      <div className="st-avatar">{initials(profileForm.fullName || profileForm.email)}</div>
                    )}
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div className="st-identity-name">{profileForm.fullName || 'Пользователь'}</div>
                      <div className="st-identity-sub">{profileForm.position || 'Риэлтор'} · {settings?.plan.name ?? 'Pro'} план</div>
                      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <label className="st-btn primary file">
                          Загрузить фото
                          <input type="file" accept="image/*" onChange={(event) => event.target.files?.[0] && void uploadAvatar(event.target.files[0])} />
                        </label>
                        <button type="button" className="st-btn" onClick={() => setProfileForm((current) => ({ ...current, avatarUrl: '' }))}>Удалить</button>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                    <Field label="Имя" value={profileForm.firstName} onChange={(value) => setProfileForm((c) => ({ ...c, firstName: value }))} capitalize />
                    <Field label="Фамилия" value={profileForm.lastName} onChange={(value) => setProfileForm((c) => ({ ...c, lastName: value }))} capitalize />
                    <Field label="Email" value={profileForm.email} onChange={() => undefined} disabled />
                    <Field label="Телефон" value={profileForm.phone} placeholder="+7 (900) 000-00-00" onChange={(value) => setProfileForm((c) => ({ ...c, phone: value }))} />
                    <Field label="Должность" value={profileForm.position} placeholder="Риэлтор / Агент" onChange={(value) => setProfileForm((c) => ({ ...c, position: value }))} capitalize />
                    <Field label="Агентство" value={profileForm.companyName} placeholder="ООО Название" onChange={(value) => setProfileForm((c) => ({ ...c, companyName: value }))} capitalize />
                    <div style={{ gridColumn: '1 / -1' }}>
                      <Field label="Город работы" value={profileForm.city} onChange={(value) => setProfileForm((c) => ({ ...c, city: value }))} />
                    </div>
                  </div>
                </Card>

                <section className="st-danger">
                  <div className="st-danger-title">Опасная зона</div>
                  <div className="st-danger-text">Удаление аккаунта пока отключено, чтобы не потерять рабочие данные CRM.</div>
                </section>
              </>
            )}

            {activeTab === 'security' && notifications && (
              <>
                <Card
                  title="Смена пароля"
                  footer={
                    <>
                      <button type="button" className="st-btn" onClick={() => setPasswords({ current: '', next: '', confirm: '' })}>Отмена</button>
                      <button type="button" className="st-btn primary" disabled={saving} onClick={changePassword}>{saving ? 'Меняем…' : 'Сменить пароль'}</button>
                    </>
                  }
                >
                  <div style={{ display: 'grid', gap: 12 }}>
                    <Field label="Текущий пароль" type="password" value={passwords.current} onChange={(value) => setPasswords((c) => ({ ...c, current: value }))} />
                    <Field label="Новый пароль" type="password" value={passwords.next} onChange={(value) => setPasswords((c) => ({ ...c, next: value }))} />
                    <div style={{ fontSize: 11.5, color: 'var(--c-muted-2)', fontWeight: 600, marginTop: -4 }}>Используйте буквы, цифры и спецсимволы</div>
                    <Field label="Подтвердите пароль" type="password" value={passwords.confirm} onChange={(value) => setPasswords((c) => ({ ...c, confirm: value }))} />
                  </div>
                </Card>
                <Card title="Двухфакторная аутентификация">
                  <SettingRow title="Подтверждение по SMS" text="Код из SMS при каждом входе на новом устройстве" checked={notifications.smsLogin} onChange={(checked) => saveNotifications({ ...notifications, smsLogin: checked })} />
                  <SettingRow title="Подтверждение через Telegram" text="Получать коды входа прямо в Telegram-бот" checked={notifications.telegramLogin} onChange={(checked) => saveNotifications({ ...notifications, telegramLogin: checked })} />
                </Card>
              </>
            )}

            {activeTab === 'notifications' && notifications && (
              <>
                <Card title="Email-уведомления">
                  <SettingRow title="Новая сделка назначена" text="Когда руководитель назначает сделку на вас" checked={notifications.emailNewDeal} onChange={(checked) => saveNotifications({ ...notifications, emailNewDeal: checked })} />
                  <SettingRow title="Комментарий в сделке" text="Когда кто-то оставляет комментарий в вашей сделке" checked={notifications.emailDealComment} onChange={(checked) => saveNotifications({ ...notifications, emailDealComment: checked })} />
                  <SettingRow title="Еженедельный дайджест" text="Сводка по сделкам и задачам каждый понедельник" checked={notifications.emailWeeklyDigest} onChange={(checked) => saveNotifications({ ...notifications, emailWeeklyDigest: checked })} />
                </Card>
                <Card title="Браузерные push-уведомления">
                  <SettingRow title="Показы и встречи" text="Напоминание за 30 минут до запланированного показа" checked={notifications.pushShowings} onChange={(checked) => saveNotifications({ ...notifications, pushShowings: checked })} />
                  <SettingRow title="Горячий клиент добавлен" text="Когда новый клиент получает статус «Горячий»" checked={notifications.pushHotClient} onChange={(checked) => saveNotifications({ ...notifications, pushHotClient: checked })} />
                </Card>
                <Card title="Telegram">
                  {tgConnected && telegramStatus?.connection ? (
                    <>
                      <div className="st-info is-ok">
                        <div style={{ flex: 1 }}>
                          <div className="st-info-title">Telegram подключён</div>
                          {telegramStatus.connection.username ? (
                            <div className="st-info-sub">@{telegramStatus.connection.username}</div>
                          ) : null}
                        </div>
                        <button type="button" className="st-btn danger" disabled={telegramLoading} onClick={disconnectTelegram}>
                          Отключить
                        </button>
                      </div>
                      <p style={{ marginTop: 10, fontSize: 12, color: 'var(--c-muted)', fontWeight: 600 }}>
                        Вы получаете уведомления о новых клиентах, показах и закрытых сделках прямо в Telegram.
                      </p>
                      <div style={{ marginTop: 10 }}>
                        <AiCoinExplain variant="compact" />
                      </div>
                    </>
                  ) : (
                    <>
                      <p style={{ fontSize: 12.5, color: 'var(--c-ink-2)', fontWeight: 600 }}>
                        Подключите Telegram-бота для уведомлений о клиентах, напоминаний о показах и оповещений по сделкам.
                      </p>
                      {telegramToken ? (
                        <div style={{ marginTop: 10 }}>
                          <div className="st-info is-warn" style={{ display: 'block' }}>
                            <div className="st-info-title">Отправьте боту эту команду</div>
                            <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <code style={{
                                flex: 1, minWidth: 0, fontFamily: "'JetBrains Mono', monospace", fontSize: 13, fontWeight: 700,
                                padding: '8px 10px', borderRadius: 8, background: 'var(--c-glass)', border: '1px solid var(--c-line-2)',
                                color: 'var(--c-ink)', wordBreak: 'break-all',
                              }}>{telegramToken}</code>
                              <button type="button" className="st-btn" onClick={() => void navigator.clipboard.writeText(telegramToken)}>Копировать</button>
                            </div>
                            {telegramTokenExpiry ? (
                              <div className="st-info-sub" style={{ marginTop: 8 }}>
                                Действует до {new Date(telegramTokenExpiry).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            ) : null}
                          </div>
                          {telegramStatus?.botUrl ? (
                            <a
                              href={telegramStatus.botUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="st-btn primary"
                              style={{ marginTop: 10 }}
                            >
                              Открыть бота в Telegram
                            </a>
                          ) : null}
                        </div>
                      ) : (
                        <button type="button" className="st-btn primary" style={{ marginTop: 10 }} disabled={telegramLoading} onClick={() => void connectTelegram()}>
                          {telegramLoading ? 'Создаём…' : 'Подключить Telegram'}
                        </button>
                      )}
                      <div style={{ marginTop: 12 }}>
                        <AiCoinExplain variant="compact" />
                      </div>
                    </>
                  )}
                </Card>
              </>
            )}

            {activeTab === 'modules' && (
              <Card title="Видимые разделы">
                <p style={{ fontSize: 12, color: 'var(--c-muted)', fontWeight: 600, marginBottom: 10 }}>
                  Отключенный раздел исчезает из левого меню. Данные не удаляются — можно вернуть в любой момент.
                </p>
                {moduleRows.map((row) => (
                  <SettingRow
                    key={row.key}
                    title={row.title}
                    text={row.locked ? `${row.text} Базовый раздел, лучше держать включённым.` : row.text}
                    checked={modules[row.key]}
                    onChange={(checked) => void saveModules({ ...modules, [row.key]: checked })}
                  />
                ))}
              </Card>
            )}

            {activeTab === 'team' && settings && (
              <Card title={`Участники (${settings.usage.agents} из ${settings.plan.limits.agents})`}>
                <p style={{ fontSize: 12, color: 'var(--c-muted)', fontWeight: 600, marginBottom: 10 }}>
                  {settings.plan.name} план · до {settings.plan.limits.agents} агентов
                </p>
                {settings.team.map((member) => (
                  <div key={member.id} className="st-team-row">
                    {member.avatarUrl ? (
                      <img src={member.avatarUrl} alt="" className="st-team-avatar" />
                    ) : (
                      <div className="st-team-avatar">{initials(member.fullName)}</div>
                    )}
                    <div className="st-team-info">
                      <div className="st-team-name">{member.fullName}</div>
                      <div className="st-team-meta">{member.email}{member.isCurrentUser ? ' · вы' : ''}</div>
                    </div>
                    {member.role === 'owner' ? (
                      <span className="st-role-badge">Владелец</span>
                    ) : (
                      <select
                        value={member.role}
                        onChange={(event) => void updateMember(member, event.target.value as 'admin' | 'agent')}
                        className="st-input"
                        style={{ width: 'auto', height: 32 }}
                      >
                        <option value="agent">Агент</option>
                        <option value="admin">Администратор</option>
                      </select>
                    )}
                    <button
                      type="button"
                      className="st-btn danger"
                      disabled={member.role === 'owner'}
                      onClick={() => deleteMember(member.id)}
                    >
                      {member.role === 'owner' ? 'Изменить' : 'Удалить'}
                    </button>
                  </div>
                ))}
                {settings.usage.agents >= settings.plan.limits.agents ? (
                  <div className="st-info is-warn" style={{ marginTop: 12 }}>
                    <div style={{ flex: 1 }}>
                      Достигнут лимит {settings.plan.name} плана ({settings.plan.limits.agents} агента). Перейдите на Enterprise для добавления агентов.
                    </div>
                    <button type="button" className="st-btn primary">Upgrade →</button>
                  </div>
                ) : null}
              </Card>
            )}

            {activeTab === 'billing' && (
              // BILLING-PLANS-AND-CREDITS-UX-1 — honest plans/credits UX (real balance from
              // /api/ai/balance). Replaces the previous mock card-payment/history UI that
              // implied a payment flow that does not exist yet.
              <BillingPlansSection />
            )}

            {activeTab === 'api' && settings && (
              <Card title="Ваши API ключи">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                  <input
                    value={newKey}
                    onChange={(event) => setNewKey(event.target.value)}
                    placeholder="Название ключа"
                    className="st-input"
                    style={{ flex: 1, minWidth: 220, height: 34 }}
                  />
                  <button type="button" className="st-btn primary" disabled={saving} onClick={createKey}>
                    {saving ? 'Создаём…' : '+ Создать ключ'}
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {settings.apiKeys.length === 0 ? (
                    <div className="st-inline-empty">API ключей пока нет</div>
                  ) : null}
                  {settings.apiKeys.map((key) => (
                    <ApiKeyRow key={key.id} apiKey={key} onRevoke={() => revokeKey(key.id)} />
                  ))}
                </div>
                <div className="st-callout">
                  <div className="st-callout-title">Документация API</div>
                  <p className="st-callout-text">Используйте API для интеграции Comisio с вашим сайтом или сторонними сервисами. Доступны endpoints для клиентов, сделок и объектов.</p>
                  <a href="/api/health" target="_blank" rel="noreferrer">Открыть документацию →</a>
                </div>
              </Card>
            )}
          </main>
        </div>
      )}
      <ConfirmDialog
        open={pendingConfirm !== null}
        title={
          pendingConfirm?.kind === 'member' ? 'Удалить участника?'
            : pendingConfirm?.kind === 'apiKey' ? 'Отозвать API ключ?'
            : pendingConfirm?.kind === 'telegram' ? 'Отключить Telegram?'
            : ''
        }
        description={
          pendingConfirm?.kind === 'member' ? 'Участник потеряет доступ к рабочему пространству. Действие нельзя отменить.'
            : pendingConfirm?.kind === 'apiKey' ? 'Ключ перестанет работать сразу — все интеграции, использующие его, прекратят доступ.'
            : pendingConfirm?.kind === 'telegram' ? 'CRM перестанет получать заявки и команды из Telegram. Подключить заново можно в любой момент.'
            : ''
        }
        tone="danger"
        confirmLabel={
          pendingConfirm?.kind === 'apiKey' ? 'Отозвать'
            : pendingConfirm?.kind === 'telegram' ? 'Отключить'
            : 'Удалить'
        }
        onConfirm={() => {
          if (!pendingConfirm) return
          if (pendingConfirm.kind === 'member') void confirmDeleteMember(pendingConfirm.id)
          else if (pendingConfirm.kind === 'apiKey') void confirmRevokeKey(pendingConfirm.id)
          else void confirmDisconnectTelegram()
        }}
        onCancel={() => setPendingConfirm(null)}
        loading={confirmLoading}
      />
    </div>
  )
}

function SettingRow({ title, text, checked, onChange }: { title: string; text: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="st-row">
      <div className="st-row-info">
        <div className="st-row-title">{title}</div>
        <div className="st-row-text">{text}</div>
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  )
}

function ApiKeyRow({ apiKey, onRevoke }: { apiKey: ApiKey; onRevoke: () => void }) {
  async function copy() {
    await navigator.clipboard.writeText(apiKey.token || apiKey.maskedKey)
  }

  return (
    <div className="st-key">
      <div className="st-key-info">
        <div className="st-key-name">{apiKey.name}</div>
        <div className="st-key-token">{apiKey.token || apiKey.maskedKey}</div>
      </div>
      <div className="st-key-meta">Создан {dateRu(apiKey.createdAt)}</div>
      <button type="button" className="st-btn" onClick={copy}>Копировать</button>
      <button type="button" className="st-btn danger" onClick={onRevoke}>Отозвать</button>
    </div>
  )
}
