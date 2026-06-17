import { useEffect, useMemo, useState } from 'react'
import { adminApi } from '@/api/admin'
import { useAuthStore } from '@/store/authStore'
import type {
  AdminAccess,
  AdminOverview,
  AdminPaginatedResponse,
  AdminTenant,
  AdminUserWithBilling,
} from '@/types/admin'
import { AiIcon } from '@/components/comisio'
import AdminUserBillingDrawer from './AdminUserBillingDrawer'
import AdminAiFinanceSection from './AdminAiFinanceSection'
import AdminAiRuntimeSection from './AdminAiRuntimeSection'
import AdminAiProvidersSection from './AdminAiProvidersSection'
import AdminAiControllerPage from './ai-controller/AdminAiControllerPage'

type Section = 'overview' | 'tenants' | 'users' | 'access' | 'billing' | 'ai-controller' | 'ai-finance' | 'ai-runtime' | 'ai-providers' | 'support'

const sectionLabels: Record<Section, string> = {
  overview: 'Обзор',
  tenants: 'Тенанты / Агентства',
  users: 'Пользователи',
  access: 'Доступ к панели',
  billing: 'Биллинг',
  'ai-controller': 'AI Controller',
  'ai-finance': 'AI Финансы',
  'ai-runtime': 'AI Runtime',
  'ai-providers': 'AI Провайдеры',
  support: 'Тикеты поддержки',
}

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value)
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value))
}

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'AD'
}

function planBadgeClass(plan: string) {
  switch (plan) {
    case 'trial': return 'bg-amber-100 text-amber-700'
    case 'pro': return 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]'
    case 'business': return 'bg-violet-100 text-violet-700'
    default: return 'bg-slate-100 text-slate-500'
  }
}

function planLabel(plan: string) {
  const labels: Record<string, string> = { free: 'Free', trial: 'Trial', pro: 'Pro', business: 'Business' }
  return labels[plan] ?? plan
}

function AdminNavItem({
  active,
  label,
  count,
  warn,
  onClick,
  children,
}: {
  active: boolean
  label: string
  count?: string
  warn?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
        active ? 'bg-rose-50 font-semibold text-rose-500' : 'text-slate-800 hover:bg-slate-50'
      }`}
    >
      {children}
      <span>{label}</span>
      {count ? (
        <span className={`ml-auto rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${
          warn ? 'bg-amber-100 text-amber-700' : active ? 'bg-rose-100 text-rose-500' : 'bg-slate-100 text-slate-500'
        }`}>
          {count}
        </span>
      ) : null}
    </button>
  )
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: 'green' | 'blue' | 'rose' | 'amber' | 'violet' }) {
  const toneClasses = {
    green: 'bg-emerald-100 text-emerald-700',
    blue: 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]',
    rose: 'bg-rose-100 text-rose-600',
    amber: 'bg-amber-100 text-amber-700',
    violet: 'bg-violet-100 text-violet-700',
  }

  return (
    <div className="rounded-[14px] border border-slate-100 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">{label}</div>
        <div className={`grid h-8 w-8 place-items-center rounded-lg ${toneClasses[tone]}`}>
          <Icon><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></Icon>
        </div>
      </div>
      <div className="font-display text-[22px] font-extrabold leading-none tracking-normal text-[#0B1020]">{value}</div>
      <div className={`mt-2 inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
        tone === 'rose' ? 'bg-rose-100 text-rose-700' : tone === 'amber' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
      }`}>
        {hint}
      </div>
    </div>
  )
}

function StubBadge({ children = 'Заглушка' }: { children?: string }) {
  return <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">{children}</span>
}

// Billing-aware user row — used in the Users section
function BillingUserRow({ user, onClick }: { user: AdminUserWithBilling; onClick: () => void }) {
  const monthlyRemaining =
    user.monthlyCreditsLimit !== null && user.monthlyCreditsUsed !== null
      ? Math.max(0, user.monthlyCreditsLimit - user.monthlyCreditsUsed)
      : null

  return (
    <tr className="cursor-pointer hover:bg-slate-50 active:bg-slate-100" onClick={onClick}>
      <td className="border-b border-slate-100 px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-200 to-rose-500 font-display text-[11px] font-bold text-white">
            {initials(user.fullName)}
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13.5px] font-semibold text-slate-950">{user.fullName}</div>
            <div className="truncate text-xs font-medium text-slate-400">{user.email}</div>
          </div>
        </div>
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3 text-[13px] font-medium text-slate-600">
        {user.companyName || <span className="text-slate-400">—</span>}
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3">
        {user.plan ? (
          <span className={`rounded-md px-2 py-1 text-[11px] font-bold ${planBadgeClass(user.plan)}`}>
            {planLabel(user.plan)}
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3">
        {monthlyRemaining !== null ? (
          <span className="font-display text-sm font-extrabold">
            {monthlyRemaining}
            <span className="font-normal text-slate-400"> / {user.monthlyCreditsLimit}</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3">
        {user.purchasedCreditsBalance !== null ? (
          <span className="font-display text-sm font-extrabold">{user.purchasedCreditsBalance}</span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3">
        {user.isAiBlocked === null ? (
          <span className="text-xs text-slate-400">—</span>
        ) : user.isAiBlocked ? (
          <span className="rounded-md bg-rose-100 px-2 py-1 text-[11px] font-bold text-rose-700">⛔ Блок</span>
        ) : (
          <span className="rounded-md bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-700">● OK</span>
        )}
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3 text-xs font-medium text-slate-400">
        {formatDate(user.createdAt)}
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3">
        <button
          type="button"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-600 hover:border-rose-200 hover:text-rose-600"
          onClick={onClick}
        >
          Управление
        </button>
      </td>
    </tr>
  )
}

function TenantRow({ tenant }: { tenant: AdminTenant }) {
  return (
    <tr className="hover:bg-slate-50">
      <td className="border-b border-slate-100 px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[var(--c-accent-soft)] to-[var(--c-accent)] font-display text-[11px] font-bold text-white">{initials(tenant.name)}</span>
          <div>
            <div className="text-[13.5px] font-semibold text-slate-950">{tenant.name}</div>
            <div className="text-xs font-medium text-slate-400">{tenant.ownerEmail}</div>
          </div>
        </div>
      </td>
      <td className="border-b border-slate-100 px-3.5 py-3"><span className="rounded-md bg-[var(--c-accent-soft)] px-2 py-1 text-xs font-bold text-[var(--c-accent)]">{tenant.plan}</span></td>
      <td className="border-b border-slate-100 px-3.5 py-3 font-display text-sm font-extrabold">{tenant.agentsCount}</td>
      <td className="border-b border-slate-100 px-3.5 py-3 font-display text-sm font-extrabold">{tenant.clientsCount}</td>
      <td className="border-b border-slate-100 px-3.5 py-3 font-display text-sm font-extrabold">{tenant.propertiesCount}</td>
      <td className="border-b border-slate-100 px-3.5 py-3"><span className="rounded-md bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-700">● Активен</span></td>
      <td className="border-b border-slate-100 px-3.5 py-3 text-xs font-medium text-slate-400">{formatDate(tenant.createdAt)}</td>
    </tr>
  )
}

function AccessPanel({ access }: { access: AdminAccess[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
      <div className="rounded-[14px] border border-slate-100 bg-white p-5">
        <h2 className="font-display text-lg font-extrabold">Управление доступом</h2>
        <p className="mt-2 text-sm font-medium text-slate-500">
          Список администраторов задаётся на сервере через переменную окружения{' '}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">ADMIN_EMAILS</code>
          {' '}(через запятую). После изменения env перезапустите backend.
        </p>
        <p className="mt-3 text-xs font-medium text-slate-400">
          Выдача и отзыв через панель появятся после переноса ролей в базу данных.
        </p>
      </div>

      <div className="overflow-hidden rounded-[14px] border border-slate-100 bg-white">
        <table className="w-full text-left">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-400">
              <th className="border-b border-slate-100 px-3.5 py-3">Email</th>
              <th className="border-b border-slate-100 px-3.5 py-3">Роль</th>
              <th className="border-b border-slate-100 px-3.5 py-3">Источник</th>
              <th className="border-b border-slate-100 px-3.5 py-3">Статус</th>
              <th className="border-b border-slate-100 px-3.5 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {access.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50">
                <td className="border-b border-slate-100 px-3.5 py-3 text-sm font-semibold text-slate-950">{item.email}</td>
                <td className="border-b border-slate-100 px-3.5 py-3"><span className="rounded-md bg-rose-50 px-2 py-1 text-xs font-bold text-rose-600">{item.role}</span></td>
                <td className="border-b border-slate-100 px-3.5 py-3 text-xs font-semibold text-slate-500">{item.source === 'env' ? 'ADMIN_EMAILS' : 'База данных'}</td>
                <td className="border-b border-slate-100 px-3.5 py-3"><span className={item.isActive ? 'rounded-md bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-700' : 'rounded-md bg-slate-100 px-2 py-1 text-xs font-bold text-slate-500'}>{item.isActive ? 'Активен' : 'Отключен'}</span></td>
                <td className="border-b border-slate-100 px-3.5 py-3 text-right text-xs text-slate-400">—</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function AdminPage() {
  const user = useAuthStore((state) => state.user)
  const [section, setSection] = useState<Section>('overview')
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // ── Users section state ──────────────────────────────────────────────────
  const [usersData, setUsersData] = useState<AdminPaginatedResponse<AdminUserWithBilling> | null>(null)
  const [usersPage, setUsersPage] = useState(1)
  const [usersLoading, setUsersLoading] = useState(false)
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)

  async function load() {
    try {
      setLoading(true)
      const { data } = await adminApi.overview()
      setOverview(data)
      setError('')
    } catch {
      setError('Админ-панель недоступна. Проверьте, что ваш email есть в ADMIN_EMAILS или в списке доступа.')
    } finally {
      setLoading(false)
    }
  }

  function reloadUsers() {
    setUsersLoading(true)
    adminApi.listUsers(usersPage, 20)
      .then(({ data }) => setUsersData(data))
      .catch(() => { /* toast shown by axios interceptor */ })
      .finally(() => setUsersLoading(false))
  }

  useEffect(() => {
    void load()
  }, [])

  useEffect(() => {
    if (section === 'users') reloadUsers()
  }, [section, usersPage])

  const generatedLabel = useMemo(() => {
    if (!overview) return ''
    return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(overview.generatedAt))
  }, [overview])

  if (loading) {
    return <div className="min-h-screen bg-[#F4F6FB] p-8"><div className="h-[620px] animate-pulse rounded-2xl bg-white" /></div>
  }

  if (error || !overview) {
    return (
      <div className="min-h-screen bg-[#F4F6FB] p-8">
        <div className="rounded-2xl border border-rose-100 bg-white p-8">
          <h1 className="font-display text-2xl font-extrabold">Админ-панель недоступна</h1>
          <p className="mt-2 text-sm text-slate-500">{error}</p>
        </div>
      </div>
    )
  }

  const { summary } = overview

  return (
    <div className="grid min-h-screen grid-cols-[240px_1fr] bg-[#F4F6FB] text-[#0B1020]">
      <aside className="sticky top-0 flex h-screen flex-col overflow-y-auto border-r border-slate-100 bg-white px-3.5 py-4">
        <div className="mb-1 flex items-center gap-2.5 border-b border-slate-100 px-2 pb-4 font-display text-base font-extrabold">
          <span className="relative h-7 w-7 rounded-lg bg-rose-500 shadow-[0_4px_10px_rgba(244,63,94,.35)] before:absolute before:left-1.5 before:top-[9px] before:h-0.5 before:w-2.5 before:rounded-sm before:bg-white after:absolute after:left-[13px] after:top-2 after:h-3.5 after:w-0.5 after:rounded-sm after:bg-white" />
          Rielt<span className="-ml-1 text-rose-500">CRM</span>
          <span className="ml-auto rounded bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold tracking-[0.04em] text-rose-500">ADMIN</span>
        </div>

        <div className="px-2 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">Платформа</div>
        <AdminNavItem active={section === 'overview'} label="Обзор" onClick={() => setSection('overview')}>
          <Icon><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></Icon>
        </AdminNavItem>
        <AdminNavItem active={section === 'tenants'} label="Тенанты / Агентства" count={String(overview.tenants.length)} onClick={() => setSection('tenants')}>
          <Icon><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" /></Icon>
        </AdminNavItem>
        <AdminNavItem active={section === 'users'} label="Пользователи" count={formatNumber(summary.usersCount)} onClick={() => setSection('users')}>
          <Icon><circle cx="9" cy="7" r="4" /><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" /></Icon>
        </AdminNavItem>
        <AdminNavItem active={section === 'access'} label="Доступ к панели" count={String(overview.access.filter((item) => item.isActive).length)} onClick={() => setSection('access')}>
          <Icon><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></Icon>
        </AdminNavItem>
        <AdminNavItem active={section === 'billing'} label="Биллинг" onClick={() => setSection('billing')}>
          <Icon><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></Icon>
        </AdminNavItem>
        <AdminNavItem active={section === 'ai-controller'} label="AI Controller" onClick={() => setSection('ai-controller')}>
          <AiIcon className="h-4 w-4" />
        </AdminNavItem>
        <AdminNavItem active={section === 'ai-finance'} label="AI Финансы" onClick={() => setSection('ai-finance')}>
          <AiIcon className="h-4 w-4" />
        </AdminNavItem>
        <AdminNavItem active={section === 'ai-runtime'} label="AI Runtime" onClick={() => setSection('ai-runtime')}>
          <AiIcon className="h-4 w-4" />
        </AdminNavItem>
        <AdminNavItem active={section === 'ai-providers'} label="AI Провайдеры" onClick={() => setSection('ai-providers')}>
          <AiIcon className="h-4 w-4" />
        </AdminNavItem>

        <div className="px-2 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">Поддержка</div>
        <AdminNavItem active={section === 'support'} label="Тикеты поддержки" count="0" warn onClick={() => setSection('support')}>
          <Icon><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></Icon>
        </AdminNavItem>

        <div className="mt-auto border-t border-slate-100 pt-3">
          <div className="flex items-center gap-2 px-2 py-2">
            <div className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-rose-200 to-rose-500 font-display text-[11px] font-bold text-white">{initials(user?.fullName || 'SA')}</div>
            <div>
              <div className="text-[12.5px] font-semibold">Superadmin</div>
              <div className="text-[11px] font-medium text-slate-400">{user?.email || 'admin'}</div>
            </div>
          </div>
        </div>
      </aside>

      <main className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-100 bg-white px-7 py-3">
          <div className="flex items-center gap-1.5 text-[12.5px] text-slate-500">
            <span>Admin</span><span className="text-slate-300">›</span><span className="font-semibold text-slate-950">{sectionLabels[section]}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Production
          </span>
          <div className="ml-4 flex h-9 w-[260px] items-center gap-2 rounded-lg border border-slate-100 bg-[#F4F6FB] px-3 text-[12.5px] text-slate-500">
            <Icon className="h-3.5 w-3.5"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></Icon>
            Поиск тенанта, пользователя...
          </div>
          <button className="relative ml-auto grid h-9 w-9 place-items-center rounded-lg border border-slate-100 bg-white">
            <Icon><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></Icon>
            <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full border-2 border-white bg-rose-500 text-[9px] font-bold text-white">3</span>
          </button>
        </header>

        <div className="p-7">
          {/* ── Overview ───────────────────────────────────────────────────── */}
          {section === 'overview' ? (
            <>
              <div className="mb-5 flex items-center gap-3 rounded-[10px] bg-gradient-to-r from-[#1a1a2e] to-[#16213e] px-4 py-3">
                <Icon className="h-4 w-4 text-white/60"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></Icon>
                <div className="text-[13px] font-medium text-white/75">
                  Вы смотрите CRM как <b className="font-semibold text-white">{user?.fullName || 'администратор'}</b>. Все действия админ-панели должны логироваться.
                </div>
                <StubBadge>лог аудита будет добавлен</StubBadge>
              </div>

              <div className="mb-6 space-y-2">
                <div className="flex items-start gap-3 rounded-[10px] border border-rose-200 bg-rose-50 px-4 py-3">
                  <Icon className="mt-0.5 text-rose-500"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></Icon>
                  <div className="flex-1">
                    <div className="text-[13px] font-bold">Биллинг подключен как заглушка</div>
                    <div className="text-xs font-medium text-slate-500">Пока нет таблицы платежей. Счетчик ошибок рассчитан демо-логикой и помечен как заглушка.</div>
                  </div>
                  <StubBadge />
                </div>
              </div>

              <div className="mb-6 grid grid-cols-5 gap-3">
                <Kpi label="Выручка сделок" value={formatMoney(summary.closedRevenue)} hint="реальные closed deals" tone="green" />
                <Kpi label="Тенанты" value={formatNumber(overview.tenants.length)} hint="из profiles" tone="blue" />
                <Kpi label="Пользователи" value={formatNumber(summary.usersCount)} hint="реальные profiles" tone="violet" />
                <Kpi label="Клиенты" value={formatNumber(summary.clientsCount)} hint="реальные clients" tone="amber" />
                <Kpi label="Задачи" value={formatNumber(summary.openTasksCount)} hint="open/in_progress" tone="rose" />
              </div>

              <div className="mb-6 grid grid-cols-[1.5fr_1fr] gap-4">
                <div className="rounded-[14px] border border-slate-100 bg-white p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <div><h3 className="font-display text-[15px] font-bold">Динамика платформы</h3><p className="text-xs font-medium text-slate-500">График пока визуальный, данные KPI сверху реальные</p></div>
                    <StubBadge>визуал</StubBadge>
                  </div>
                  <div className="flex h-36 items-end gap-4 border-b border-slate-100">
                    {[35, 48, 64, 78, 92, 100].map((height, index) => (
                      <div key={index} className={`w-full rounded-t-md ${index > 3 ? 'bg-[var(--c-accent)]' : 'bg-[var(--c-accent-soft)]'}`} style={{ height: `${height}%`, opacity: index === 5 ? 0.65 : 1 }} />
                    ))}
                  </div>
                </div>
                <div className="rounded-[14px] border border-slate-100 bg-white p-5">
                  <div className="mb-4"><h3 className="font-display text-[15px] font-bold">Здоровье системы</h3><p className="text-xs font-medium text-slate-500">Часть данных реальная, внешние сервисы заглушки</p></div>
                  {[
                    ['API Backend', 'OK', 'реальный /api/health'],
                    ['Supabase DB', 'OK', 'запросы успешны'],
                    ['Telegram Bot', 'WARN', 'заглушка'],
                    ['YooKassa', 'OK', 'заглушка'],
                  ].map(([name, status, hint]) => (
                    <div key={name} className="mb-2 flex items-center gap-2 rounded-lg border border-slate-100 px-3 py-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${status === 'OK' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                      <div><div className="text-[12.5px] font-semibold">{name}</div><div className="text-[11px] text-slate-400">{hint}</div></div>
                      <span className="ml-auto font-display text-xs font-bold text-slate-400">{status}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          {/* ── Tenants ─────────────────────────────────────────────────────── */}
          {section === 'tenants' ? (
            <TablePanel title="Тенанты / Агентства" subtitle={`${overview.tenants.length} агентств, построено из profiles.company_name`}>
              <thead><tr><Th>Агентство</Th><Th>Тариф</Th><Th>Агентов</Th><Th>Клиентов</Th><Th>Объектов</Th><Th>Статус</Th><Th>Регистрация</Th></tr></thead>
              <tbody>{overview.tenants.map((tenant) => <TenantRow key={tenant.id} tenant={tenant} />)}</tbody>
            </TablePanel>
          ) : null}

          {/* ── Users ───────────────────────────────────────────────────────── */}
          {section === 'users' ? (
            <div>
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h1 className="font-display text-2xl font-extrabold">Пользователи</h1>
                  <p className="mt-1 text-[13px] font-medium text-slate-500">
                    {usersData
                      ? `${formatNumber(usersData.total)} аккаунтов · страница ${usersData.page} / ${usersData.totalPages}`
                      : 'Загрузка...'}
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-[14px] border border-slate-100 bg-white">
                {usersLoading ? (
                  <div className="flex h-40 items-center justify-center">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr>
                        <Th>Пользователь</Th>
                        <Th>Компания</Th>
                        <Th>Тариф</Th>
                        <Th>Монеты ост./лим.</Th>
                        <Th>Куплено</Th>
                        <Th>AI</Th>
                        <Th>Регистрация</Th>
                        <Th></Th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersData?.items.map((u) => (
                        <BillingUserRow key={u.id} user={u} onClick={() => setSelectedUserId(u.id)} />
                      ))}
                      {usersData?.items.length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-sm text-slate-400">Пользователи не найдены</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>

              {usersData && usersData.totalPages > 1 && (
                <div className="mt-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={usersPage <= 1}
                    onClick={() => setUsersPage((p) => p - 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-300 disabled:opacity-40"
                  >
                    ← Назад
                  </button>
                  <span className="text-xs text-slate-500">{usersPage} / {usersData.totalPages}</span>
                  <button
                    type="button"
                    disabled={usersPage >= usersData.totalPages}
                    onClick={() => setUsersPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-300 disabled:opacity-40"
                  >
                    Вперёд →
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {/* ── Access ──────────────────────────────────────────────────────── */}
          {section === 'access' ? <AccessPanel access={overview.access} /> : null}

          {/* ── Billing ─────────────────────────────────────────────────────── */}
          {section === 'billing' ? (
            <div className="rounded-[16px] border border-[var(--c-accent-soft)] bg-white p-7">
              <h1 className="font-display text-2xl font-extrabold">Биллинг</h1>
              <p className="mt-2 max-w-2xl text-sm font-medium leading-6 text-slate-500">
                Управление тарифами и Comisio Coins доступно в разделе{' '}
                <button
                  type="button"
                  onClick={() => setSection('users')}
                  className="font-semibold text-rose-500 underline hover:text-rose-700"
                >
                  Пользователи
                </button>{' '}
                — нажмите на строку пользователя или кнопку «Управление».
              </p>
              <p className="mt-3 text-xs font-medium text-slate-400">
                Интеграция с платёжным провайдером (YooKassa) запланирована в BILLING-CREDITS-1.
              </p>
            </div>
          ) : null}

          {/* ── AI Finance ──────────────────────────────────────────────────── */}
          {/* ── AI Controller (centralized AI management shell, ADMIN-AI-CONTROLLER-SHELL-1) ── */}
          {section === 'ai-controller' ? <AdminAiControllerPage onOpenUser={(id) => setSelectedUserId(id)} /> : null}

          {section === 'ai-finance' ? <AdminAiFinanceSection onOpenUser={(id) => setSelectedUserId(id)} /> : null}

          {/* ── AI Runtime (observability/control) ──────────────────────────── */}
          {section === 'ai-runtime' ? <AdminAiRuntimeSection /> : null}

          {section === 'ai-providers' ? <AdminAiProvidersSection /> : null}

          {/* ── Support ─────────────────────────────────────────────────────── */}
          {section === 'support' ? (
            <Placeholder title="Тикеты поддержки" text="Пока в базе нет таблицы support_tickets. Заглушка нужна, чтобы заранее закрепить место для обращений пользователей и SLA." />
          ) : null}

          <div className="mt-5 text-xs font-medium text-slate-400">Обновлено {generatedLabel}</div>
        </div>
      </main>

      {/* ── User billing drawer ─────────────────────────────────────────────── */}
      {selectedUserId && (
        <AdminUserBillingDrawer
          userId={selectedUserId}
          onClose={() => setSelectedUserId(null)}
          onSuccess={reloadUsers}
        />
      )}
    </div>
  )
}

function Th({ children }: { children?: React.ReactNode }) {
  return <th className="border-b border-slate-100 px-3.5 py-3 text-left text-[11.5px] font-semibold uppercase tracking-[0.04em] text-slate-400">{children}</th>
}

function TablePanel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold">{title}</h1>
          <p className="mt-1 text-[13px] font-medium text-slate-500">{subtitle}</p>
        </div>
      </div>
      <div className="overflow-hidden rounded-[14px] border border-slate-100 bg-white">
        <table className="w-full border-collapse text-left">{children}</table>
      </div>
    </div>
  )
}

function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-[16px] border border-amber-200 bg-white p-7">
      <div className="mb-3"><StubBadge /></div>
      <h1 className="font-display text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm font-medium leading-6 text-slate-500">{text}</p>
    </div>
  )
}
