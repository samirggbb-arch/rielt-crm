import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '@/api/auth'
import { getApiErrorMessage } from '@/api/errors'
import { settingsApi } from '@/api/settings'
import { telegramApi, type TelegramConnectionStatus } from '@/api/telegram'
import { Button } from '@/components/ui/Button'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { ThemeSwitcher } from '@/components/ThemeSwitcher'
import { useAuthStore } from '@/store/authStore'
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

const tabs: Array<{ id: SettingsTab; label: string; group: string; icon: ReactNode }> = [
  { id: 'profile', label: 'Профиль', group: 'Аккаунт', icon: icon(<><circle cx="12" cy="7" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></>) },
  { id: 'security', label: 'Безопасность', group: 'Аккаунт', icon: icon(<><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>) },
  { id: 'notifications', label: 'Уведомления', group: 'Аккаунт', icon: icon(<><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 21a2 2 0 0 0 4 0" /></>) },
  { id: 'modules', label: 'Разделы CRM', group: 'Организация', icon: icon(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>) },
  { id: 'team', label: 'Команда', group: 'Организация', icon: icon(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></>) },
  { id: 'billing', label: 'Тариф и оплата', group: 'Организация', icon: icon(<><path d="M12 2l2.9 6 6.6.9-4.8 4.7 1.1 6.6L12 17.1l-5.8 3.1 1.1-6.6-4.8-4.7 6.6-.9L12 2z" /></>) },
  { id: 'api', label: 'API ключи', group: 'Разработка', icon: icon(<><path d="M8 18l-6-6 6-6" /><path d="M16 6l6 6-6 6" /></>) },
]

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

function icon(children: ReactNode) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      {children}
    </svg>
  )
}

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 rounded-full transition disabled:opacity-60 ${checked ? 'bg-[#2D5BFF]' : 'bg-slate-200'}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${checked ? 'left-6' : 'left-1'}`} />
    </button>
  )
}

function Card({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-slate-100 bg-white">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="font-display text-lg font-extrabold tracking-normal text-[#0B1020]">{title}</h2>
      </div>
      <div className="p-5">{children}</div>
      {footer ? <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4">{footer}</div> : null}
    </section>
  )
}

function capitalizeFirst(value: string) {
  const trimmed = value.trimStart()
  return trimmed ? `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}` : value
}

function Field({ label, value, onChange, type = 'text', disabled, placeholder, capitalize }: { label: string; value: string; onChange: (value: string) => void; type?: string; disabled?: boolean; placeholder?: string; capitalize?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-bold text-slate-700">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(capitalize ? capitalizeFirst(event.target.value) : event.target.value)}
        className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF] disabled:bg-slate-50 disabled:text-slate-400"
      />
    </label>
  )
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'U'
}

function money(value: number) {
  return `${value.toLocaleString('ru-RU')} ₽`
}

function dateRu(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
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
      if (token) setAuth({ id: updated.id, fullName: updated.fullName, email: updated.email, companyName: updated.companyName, avatarUrl: updated.avatarUrl }, token)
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
      if (token) setAuth({ id: updated.id, fullName: updated.fullName, email: updated.email, companyName: updated.companyName, avatarUrl: dataUrl }, token)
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
    if (!passwords.current) {
      setError('Введите текущий пароль')
      return
    }
    if (passwords.next.length < 8) {
      setError('Новый пароль должен быть не короче 8 символов')
      return
    }
    if (!/[A-ZА-ЯЁ]/.test(passwords.next) || !/\d/.test(passwords.next)) {
      setError('Новый пароль должен содержать заглавную букву и цифру')
      return
    }
    if (passwords.next !== passwords.confirm) {
      setError('Пароли не совпадают')
      return
    }
    setSaving(true)
    setError('')
    try {
      await authApi.resetPassword({ currentPassword: passwords.current, newPassword: passwords.next })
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

  async function deleteMember(id: string) {
    if (!confirm('Удалить участника из команды?')) return
    setError('')
    try {
      await settingsApi.deleteTeamMember(id)
      setSettings((current) => current ? { ...current, team: current.team.filter((member) => member.id !== id) } : current)
    } catch (deleteError) {
      setError(getApiErrorMessage(deleteError, 'Не удалось удалить участника'))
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

  async function revokeKey(id: string) {
    if (!confirm('Отозвать API ключ?')) return
    setError('')
    try {
      await settingsApi.revokeApiKey(id)
      setSettings((current) => current ? { ...current, apiKeys: current.apiKeys.filter((key) => key.id !== id) } : current)
    } catch (revokeError) {
      setError(getApiErrorMessage(revokeError, 'Не удалось отозвать ключ'))
    }
  }

  async function connectTelegram() {
    setTelegramLoading(true)
    setError('')
    try {
      const result = await telegramApi.createToken()
      setTelegramToken(result.command)
      setTelegramTokenExpiry(result.expiresAt)
      if (result.botUrl) {
        window.open(result.botUrl, '_blank', 'noopener,noreferrer')
      }
    } catch {
      setError('Не удалось создать код привязки Telegram')
    } finally {
      setTelegramLoading(false)
    }
  }

  async function disconnectTelegram() {
    if (!confirm('Отключить Telegram от CRM?')) return
    setTelegramLoading(true)
    try {
      await telegramApi.revoke()
      setTelegramStatus((current) => current ? { ...current, connected: false, connection: null } : null)
      setTelegramToken(null)
      setTelegramTokenExpiry(null)
      setNotice('Telegram отключён')
    } catch {
      setError('Не удалось отключить Telegram')
    } finally {
      setTelegramLoading(false)
    }
  }

  if (loading) {
    return <div className="px-4 py-8 md:px-7"><div className="rounded-[14px] border border-slate-100 bg-white py-20 text-center text-sm font-semibold text-slate-400">Загружаем настройки...</div></div>
  }

  return (
    <div className="bg-white">
      <div className="grid min-h-[calc(100vh-65px)] lg:grid-cols-[260px_1fr]">
        <aside className="settings-content-pad border-r border-slate-100 px-4 py-7">
          {['Аккаунт', 'Организация', 'Разработка'].map((group) => (
            <div key={group} className="mb-4">
              <div className="mb-2 px-2 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">{group}</div>
              <div className="space-y-1">
                {tabs.filter((tab) => tab.group === group).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchTab(tab.id)}
                    className={`flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-semibold ${activeTab === tab.id ? 'bg-[#E6ECFF] text-[#2D5BFF]' : 'text-slate-700 hover:bg-slate-50'}`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </aside>

        <main className="settings-content-pad px-4 py-8 md:px-8">
          <div className="mb-6">
            <h1 className="font-display text-[28px] font-extrabold tracking-normal text-[#0B1020]">{tabTitle[0]}</h1>
            <p className="mt-1 text-base font-semibold text-slate-500">{tabTitle[1]}</p>
          </div>

          {notice ? <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{notice}</div> : null}
          {error ? <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-600">{error}</div> : null}

          {activeTab === 'profile' && (
            <div className="space-y-5">
              <Card title="Внешний вид">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="font-display text-base font-extrabold">Тема интерфейса</div>
                    <p className="mt-1 text-sm font-semibold text-slate-500">Светлая, тёмная или системная тема.</p>
                  </div>
                  <ThemeSwitcher />
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
                  <div>
                    <div className="font-display text-base font-extrabold">{t('settings.language')}</div>
                    <p className="mt-1 text-sm font-semibold text-slate-500">{t('settings.languageDesc')}</p>
                  </div>
                  <LanguageSwitcher />
                </div>
              </Card>
              <Card
                title="Личные данные"
                footer={<><Button variant="secondary" onClick={() => settings && setProfileForm(settings.profile)}>Отмена</Button><Button loading={saving} onClick={saveProfile}>Сохранить изменения</Button></>}
              >
                <div className="mb-6 flex flex-wrap items-center gap-5">
                  {profileForm.avatarUrl ? (
                    <img src={profileForm.avatarUrl} alt="" className="h-20 w-20 rounded-full object-cover" />
                  ) : (
                    <div className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-[#C4CDF5] to-[#2D5BFF] font-display text-2xl font-extrabold text-white">{initials(profileForm.fullName || profileForm.email)}</div>
                  )}
                  <div>
                    <div className="font-display text-lg font-extrabold">{profileForm.fullName || 'Пользователь'}</div>
                    <div className="text-sm font-semibold text-slate-500">{profileForm.position || 'Риэлтор'} · {settings?.plan.name ?? 'Pro'} план</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <label className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-[#2D5BFF] px-4 text-sm font-bold text-white shadow-[0_8px_16px_-8px_rgba(45,91,255,0.8)]">
                        Загрузить фото
                        <input type="file" accept="image/*" className="hidden" onChange={(event) => event.target.files?.[0] && void uploadAvatar(event.target.files[0])} />
                      </label>
                      <Button variant="secondary" onClick={() => setProfileForm((current) => ({ ...current, avatarUrl: '' }))}>Удалить</Button>
                    </div>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Имя" value={profileForm.firstName} onChange={(value) => setProfileForm((current) => ({ ...current, firstName: value }))} capitalize />
                  <Field label="Фамилия" value={profileForm.lastName} onChange={(value) => setProfileForm((current) => ({ ...current, lastName: value }))} capitalize />
                  <Field label="Email" value={profileForm.email} onChange={() => undefined} disabled />
                  <Field label="Телефон" value={profileForm.phone} placeholder="+7 (900) 000-00-00" onChange={(value) => setProfileForm((current) => ({ ...current, phone: value }))} />
                  <Field label="Должность" value={profileForm.position} placeholder="Риэлтор / Агент" onChange={(value) => setProfileForm((current) => ({ ...current, position: value }))} capitalize />
                  <Field label="Агентство" value={profileForm.companyName} placeholder="ООО Название" onChange={(value) => setProfileForm((current) => ({ ...current, companyName: value }))} capitalize />
                  <div className="md:col-span-2">
                    <Field label="Город работы" value={profileForm.city} onChange={(value) => setProfileForm((current) => ({ ...current, city: value }))} />
                  </div>
                </div>
              </Card>
              <section className="rounded-[14px] border border-rose-100 bg-rose-50 p-5">
                <h2 className="font-display text-lg font-extrabold text-rose-600">Опасная зона</h2>
                <p className="mt-1 text-sm font-semibold text-rose-500">Удаление аккаунта пока отключено, чтобы не потерять рабочие данные CRM.</p>
              </section>
            </div>
          )}

          {activeTab === 'security' && notifications && (
            <div className="space-y-6">
              <Card title="Смена пароля" footer={<><Button variant="secondary" onClick={() => setPasswords({ current: '', next: '', confirm: '' })}>Отмена</Button><Button loading={saving} onClick={changePassword}>Сменить пароль</Button></>}>
                <div className="space-y-4">
                  <Field label="Текущий пароль" type="password" value={passwords.current} onChange={(value) => setPasswords((current) => ({ ...current, current: value }))} />
                  <Field label="Новый пароль" type="password" value={passwords.next} onChange={(value) => setPasswords((current) => ({ ...current, next: value }))} />
                  <p className="-mt-2 text-sm font-semibold text-slate-400">Используйте буквы, цифры и спецсимволы</p>
                  <Field label="Подтвердите пароль" type="password" value={passwords.confirm} onChange={(value) => setPasswords((current) => ({ ...current, confirm: value }))} />
                </div>
              </Card>
              <Card title="Двухфакторная аутентификация">
                <SettingRow title="Подтверждение по SMS" text="Код из SMS при каждом входе на новом устройстве" checked={notifications.smsLogin} onChange={(checked) => saveNotifications({ ...notifications, smsLogin: checked })} />
                <SettingRow title="Подтверждение через Telegram" text="Получать коды входа прямо в Telegram-бот" checked={notifications.telegramLogin} onChange={(checked) => saveNotifications({ ...notifications, telegramLogin: checked })} />
              </Card>
            </div>
          )}

          {activeTab === 'notifications' && notifications && (
            <div className="space-y-6">
              <Card title="Email-уведомления">
                <SettingRow title="Новая сделка назначена" text="Когда руководитель назначает сделку на вас" checked={notifications.emailNewDeal} onChange={(checked) => saveNotifications({ ...notifications, emailNewDeal: checked })} />
                <SettingRow title="Комментарий в сделке" text="Когда кто-то оставляет комментарий в вашей сделке" checked={notifications.emailDealComment} onChange={(checked) => saveNotifications({ ...notifications, emailDealComment: checked })} />
                <SettingRow title="Еженедельный дайджест" text="Сводка по сделкам и задачам каждый понедельник" checked={notifications.emailWeeklyDigest} onChange={(checked) => saveNotifications({ ...notifications, emailWeeklyDigest: checked })} />
              </Card>
              <Card title="Браузерные push-уведомления">
                <SettingRow title="Показы и встречи" text="Напоминание за 30 минут до запланированного показа" checked={notifications.pushShowings} onChange={(checked) => saveNotifications({ ...notifications, pushShowings: checked })} />
                <SettingRow title="Горячий клиент добавлен" text="Когда новый клиент получает статус «Горячий»" checked={notifications.pushHotClient} onChange={(checked) => saveNotifications({ ...notifications, pushHotClient: checked })} />
              </Card>
              <Card title="Подключить Telegram">
                {telegramStatus?.connected && telegramStatus.connection ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 flex-shrink-0 text-emerald-600"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-emerald-700">Telegram подключён</div>
                        {telegramStatus.connection.username && (
                          <div className="text-xs font-semibold text-emerald-600">@{telegramStatus.connection.username}</div>
                        )}
                      </div>
                      <Button variant="secondary" className="border-rose-200 text-rose-500 hover:bg-rose-50 flex-shrink-0" onClick={() => void disconnectTelegram()} disabled={telegramLoading}>
                        Отключить
                      </Button>
                    </div>
                    <p className="text-sm font-semibold text-slate-500">Вы получаете уведомления о новых клиентах, показах и закрытых сделках прямо в Telegram.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm font-semibold text-slate-600">
                      Подключите Telegram-бот, чтобы получать уведомления о новых клиентах, напоминания о показах и оповещения о закрытых сделках.
                    </p>
                    {telegramToken ? (
                      <div className="space-y-3">
                        <div className="rounded-xl border border-[#C8D5FF] bg-[#EEF3FF] p-4">
                          <div className="mb-2 text-sm font-bold text-[#2D5BFF]">Отправьте боту эту команду:</div>
                          <div className="flex items-center gap-2">
                            <code className="flex-1 rounded-lg bg-white px-3 py-2 font-mono text-sm font-bold text-slate-800 border border-slate-200">{telegramToken}</code>
                            <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(telegramToken)}>
                              Копировать
                            </Button>
                          </div>
                          {telegramTokenExpiry && (
                            <p className="mt-2 text-xs font-semibold text-slate-400">
                              Действует до {new Date(telegramTokenExpiry).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          )}
                        </div>
                        {telegramStatus?.botUrl && (
                          <a href={telegramStatus.botUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#229ED9] px-4 text-sm font-bold text-white hover:bg-[#1a8cbf]">
                            <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12l-6.871 4.326-2.962-.924c-.643-.204-.657-.643.136-.953l11.57-4.461c.537-.194 1.006.131.833.94z" /></svg>
                            Открыть бота в Telegram
                          </a>
                        )}
                      </div>
                    ) : (
                      <Button loading={telegramLoading} onClick={() => void connectTelegram()}>
                        Подключить Telegram
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            </div>
          )}

          {activeTab === 'modules' && (
            <Card title="Видимые разделы">
              <p className="-mt-2 mb-4 text-sm font-semibold text-slate-500">
                Отключенный раздел исчезает из левого меню. Данные не удаляются и можно вернуть раздел обратно в любой момент.
              </p>
              {moduleRows.map((row) => (
                <SettingRow
                  key={row.key}
                  title={row.title}
                  text={row.locked ? `${row.text} Базовый раздел, лучше держать включенным.` : row.text}
                  checked={modules[row.key]}
                  onChange={(checked) => void saveModules({ ...modules, [row.key]: checked })}
                />
              ))}
            </Card>
          )}

          {activeTab === 'team' && settings && (
            <Card title={`Участники (${settings.usage.agents} из ${settings.plan.limits.agents})`}>
              <p className="-mt-2 mb-4 text-sm font-semibold text-slate-500">{settings.plan.name} план · до {settings.plan.limits.agents} агентов</p>
              <div className="-mx-5">
                {settings.team.map((member) => (
                  <div key={member.id} className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-5 py-4 first:border-t-0">
                    {member.avatarUrl ? (
                      <img src={member.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
                    ) : (
                      <div className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-emerald-300 to-[#2D5BFF] font-display text-sm font-extrabold text-white">{initials(member.fullName)}</div>
                    )}
                    <div className="min-w-[220px] flex-1">
                      <div className="font-display text-base font-extrabold">{member.fullName}</div>
                      <div className="text-sm font-semibold text-slate-400">{member.email}{member.isCurrentUser ? ' · вы' : ''}</div>
                    </div>
                    {member.role === 'owner' ? <span className="rounded-md bg-amber-100 px-3 py-1 text-sm font-bold text-amber-700">Владелец</span> : (
                      <select value={member.role} onChange={(event) => void updateMember(member, event.target.value as 'admin' | 'agent')} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold">
                        <option value="agent">Агент</option>
                        <option value="admin">Администратор</option>
                      </select>
                    )}
                    <Button variant="secondary" disabled={member.role === 'owner'} onClick={() => void deleteMember(member.id)}>{member.role === 'owner' ? 'Изменить' : 'Удалить'}</Button>
                  </div>
                ))}
              </div>
              {settings.usage.agents >= settings.plan.limits.agents ? (
                <div className="-mx-5 -mb-5 mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-amber-100 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-800">
                  <span>Достигнут лимит {settings.plan.name} плана ({settings.plan.limits.agents} агента). Перейдите на Enterprise для добавления агентов.</span>
                  <Button className="bg-amber-500 hover:bg-amber-600">Upgrade →</Button>
                </div>
              ) : null}
            </Card>
          )}

          {activeTab === 'billing' && settings && (
            <div className="space-y-6">
              <section className="overflow-hidden rounded-[14px] bg-gradient-to-br from-[#1C3FD1] to-[#2D5BFF] p-7 text-white">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-3xl font-extrabold">{settings.plan.name} план</h2>
                    <p className="mt-2 text-lg font-bold text-white/75">{money(settings.plan.price_monthly)} / месяц · оплата картой •••• {settings.plan.card_last_four}</p>
                    <ul className="mt-5 space-y-2 text-base font-bold text-white/90">
                      <li>✓ {settings.plan.limits.agents} агента в команде</li>
                      <li>✓ {settings.plan.limits.clients.toLocaleString('ru-RU')} клиентов в базе</li>
                      <li>✓ Telegram-бот и аналитика</li>
                      <li>✓ Экспорт отчётов в Excel и PDF</li>
                    </ul>
                  </div>
                  <span className="rounded-full border border-white/30 bg-white/15 px-4 py-1 text-sm font-bold">Активен до {dateRu(settings.plan.active_until)}</span>
                </div>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Button className="bg-white text-[#2D5BFF] hover:bg-slate-50">Перейти на Enterprise</Button>
                  <Button variant="secondary" className="border-white/35 bg-white/10 text-white hover:bg-white/15">Управление картой</Button>
                </div>
              </section>
              <Card title="Использование ресурсов">
                <Usage label="Клиенты" value={settings.usage.clients} max={settings.plan.limits.clients} />
                <Usage label="Агенты" value={settings.usage.agents} max={settings.plan.limits.agents} warn />
                <Usage label="Объекты" value={settings.usage.properties} max={settings.plan.limits.properties} />
                <Usage label="Хранилище" value={settings.plan.storage_used_gb} max={settings.plan.limits.storageGb} suffix="ГБ" />
              </Card>
              <Card title="История платежей">
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm font-semibold">
                  <span>Pro план · {money(settings.plan.price_monthly)}</span>
                  <span className="text-slate-400">10 мая 2025</span>
                </div>
              </Card>
            </div>
          )}

          {activeTab === 'api' && settings && (
            <Card title="Ваши API ключи">
              <div className="mb-5 flex flex-wrap justify-end gap-2">
                <input value={newKey} onChange={(event) => setNewKey(event.target.value)} placeholder="Название ключа" className="h-10 min-w-[240px] rounded-lg border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[#2D5BFF]" />
                <Button loading={saving} onClick={createKey}>+ Создать ключ</Button>
              </div>
              <div className="space-y-3">
                {settings.apiKeys.length === 0 ? <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-sm font-semibold text-slate-400">API ключей пока нет</div> : null}
                {settings.apiKeys.map((key) => (
                  <ApiKeyRow key={key.id} apiKey={key} onRevoke={() => void revokeKey(key.id)} />
                ))}
              </div>
              <div className="mt-5 rounded-xl border border-[#C8D5FF] bg-[#EEF3FF] p-4">
                <div className="font-display text-base font-extrabold text-[#2D5BFF]">Документация API</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-slate-600">Используйте API для интеграции RieltCRM с вашим сайтом или сторонними сервисами. Доступны endpoints для клиентов, сделок и объектов.</p>
                <a className="mt-3 inline-block text-sm font-bold text-[#2D5BFF]" href="/api/health" target="_blank" rel="noreferrer">Открыть документацию →</a>
              </div>
            </Card>
          )}
        </main>
      </div>
    </div>
  )
}

function SettingRow({ title, text, checked, onChange }: { title: string; text: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="-mx-5 flex items-center justify-between gap-4 border-t border-slate-100 px-5 py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div>
        <div className="font-display text-base font-extrabold">{title}</div>
        <div className="mt-1 text-sm font-semibold text-slate-500">{text}</div>
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  )
}

function Usage({ label, value, max, suffix = '', warn }: { label: string; value: number; max: number; suffix?: string; warn?: boolean }) {
  const pct = Math.min(100, Math.round((value / max) * 100))
  return (
    <div className="mb-4 grid items-center gap-3 last:mb-0 md:grid-cols-[160px_1fr_110px]">
      <div className="text-sm font-bold text-slate-700">{label}</div>
      <div className="h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${warn && pct >= 90 ? 'bg-amber-500' : 'bg-[#2D5BFF]'}`} style={{ width: `${pct}%` }} /></div>
      <div className={`text-right text-sm font-extrabold ${warn && pct >= 90 ? 'text-amber-500' : 'text-slate-700'}`}>{value} / {max} {suffix}</div>
    </div>
  )
}

function ApiKeyRow({ apiKey, onRevoke }: { apiKey: ApiKey; onRevoke: () => void }) {
  async function copy() {
    await navigator.clipboard.writeText(apiKey.token || apiKey.maskedKey)
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4">
      <div className="min-w-[220px] flex-1">
        <div className="font-display text-base font-extrabold">{apiKey.name}</div>
        <div className="mt-1 font-mono text-sm font-bold text-slate-400">{apiKey.token || apiKey.maskedKey}</div>
      </div>
      <div className="text-sm font-semibold text-slate-400">Создан {dateRu(apiKey.createdAt)}</div>
      <Button variant="secondary" onClick={copy}>Копировать</Button>
      <Button variant="secondary" className="border-rose-200 text-rose-500 hover:bg-rose-50" onClick={onRevoke}>Отозвать</Button>
    </div>
  )
}
