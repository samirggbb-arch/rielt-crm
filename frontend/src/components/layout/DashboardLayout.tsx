import { type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { adminApi } from '@/api/admin'
import { authApi } from '@/api/auth'
import { settingsApi } from '@/api/settings'
import { aiApi, type CoinsBalance } from '@/api/ai'
import { ThemeSwitcher } from '@/components/ThemeSwitcher'
import { BottomNav } from '@/components/BottomNav'
import { FloatingActionButton } from '@/components/FloatingActionButton'
import { useAuthStore } from '@/store/authStore'
import { dealsApi } from '@/api/deals'
import { tasksApi } from '@/api/tasks'
import type { AppModules } from '@/types/settings'

type NavItem = {
  to: string
  label: string
  module: keyof AppModules
  icon: ReactNode
  badge?: string
  end?: boolean
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const mainNav: NavItem[] = [
  {
    to: '/app/dashboard',
    label: 'Дашборд',
    module: 'dashboard',
    end: true,
    icon: (
      <Icon>
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </Icon>
    ),
  },
  {
    to: '/app/deals',
    label: 'Сделки',
    module: 'deals',
    icon: (
      <Icon>
        <rect x="3" y="4" width="5" height="16" rx="1.5" />
        <rect x="10" y="4" width="5" height="11" rx="1.5" />
        <rect x="17" y="4" width="4" height="7" rx="1.5" />
      </Icon>
    ),
  },
  {
    to: '/app/dashboard/clients',
    label: 'Клиенты',
    module: 'clients',
    icon: (
      <Icon>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
      </Icon>
    ),
  },
  {
    to: '/app/properties',
    label: 'Объекты',
    module: 'properties',
    icon: (
      <Icon>
        <path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10z" />
      </Icon>
    ),
  },
  {
    to: '/app/calendar',
    label: 'Календарь',
    module: 'calendar',
    icon: (
      <Icon>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M3 9h18M8 2v4M16 2v4" />
      </Icon>
    ),
  },
  {
    to: '/app/tasks',
    label: 'Задачи',
    module: 'tasks',
    badge: '7',
    icon: (
      <Icon>
        <path d="M9 11l3 3 8-8" />
        <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" />
      </Icon>
    ),
  },
]

const analyticsNav: NavItem[] = [
  {
    to: '/app/reports',
    label: 'Отчёты',
    module: 'reports',
    icon: (
      <Icon>
        <path d="M3 17l6-6 4 4 8-9" />
        <path d="M14 6h7v7" />
      </Icon>
    ),
  },
  {
    to: '/app/integrations',
    label: 'Интеграции',
    module: 'integrations',
    icon: (
      <Icon>
        <path d="M21 4L3 11l7 3 3 7 8-17z" />
      </Icon>
    ),
  },
]

const routeTitles: Array<{ match: (pathname: string) => boolean; title: string }> = [
  { match: (pathname) => pathname === '/app/dashboard', title: 'Дашборд' },
  { match: (pathname) => pathname.startsWith('/app/deals'), title: 'Сделки' },
  { match: (pathname) => pathname.startsWith('/app/dashboard/clients'), title: 'Клиенты' },
  { match: (pathname) => pathname.startsWith('/app/properties'), title: 'Объекты' },
  { match: (pathname) => pathname.startsWith('/app/calendar'), title: 'Календарь' },
  { match: (pathname) => pathname.startsWith('/app/tasks'), title: 'Задачи' },
  { match: (pathname) => pathname.startsWith('/app/reports'), title: 'Отчёты' },
  { match: (pathname) => pathname.startsWith('/app/integrations'), title: 'Интеграции' },
  { match: (pathname) => pathname.startsWith('/app/settings'), title: 'Настройки' },
  { match: (pathname) => pathname.startsWith('/app/help'), title: 'Помощь' },
  { match: (pathname) => pathname.startsWith('/app/notifications'), title: 'Уведомления' },
]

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

function NavGroup({
  title,
  items,
  badgeOverrides = {},
  onItemClick,
}: {
  title: string
  items: NavItem[]
  badgeOverrides?: Record<string, string>
  onItemClick?: () => void
}) {
  return (
    <div>
      <div className="px-3 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
        {title}
      </div>
      <div className="space-y-1">
        {items.map((item) => {
          const badge = badgeOverrides[item.to] ?? item.badge
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onItemClick}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13.5px] transition-colors ${
                  isActive
                    ? 'bg-[#E6ECFF] font-semibold text-[#2D5BFF]'
                    : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
              {badge ? (
                <span
                  className={`ml-auto rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                    item.to === '/app/tasks'
                      ? 'bg-rose-500 text-white'
                      : 'bg-[#2D5BFF] text-white'
                  }`}
                >
                  {badge}
                </span>
              ) : null}
            </NavLink>
          )
        })}
      </div>
    </div>
  )
}

export default function DashboardLayout() {
  const { t } = useTranslation()
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const [activeDealCount, setActiveDealCount] = useState<number | null>(null)
  const [activeTaskCount, setActiveTaskCount] = useState<number | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [modules, setModules] = useState<AppModules>(defaultModules)
  const [planName, setPlanName] = useState('Starter')
  const [coinsBalance, setCoinsBalance] = useState<CoinsBalance | null>(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // Close sidebar when route changes (mobile nav tap)
  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  async function refreshBadges() {
    try {
      const deals = await dealsApi.getAll()
      const active = deals.data.filter((d) => ['inquiry', 'viewing', 'offer'].includes(d.status)).length
      setActiveDealCount(active)
    } catch {
      // Counter is non-critical for navigation.
    }
    try {
      const tasks = await tasksApi.getAll()
      const open = tasks.filter((t) => ['open', 'in_progress'].includes(t.status)).length
      setActiveTaskCount(open)
    } catch {
      // Counter is non-critical for navigation.
    }
  }

  useEffect(() => {
    void refreshBadges()
  }, [])

  useEffect(() => {
    const handler = () => { void refreshBadges() }
    window.addEventListener('tasks-changed', handler)
    return () => window.removeEventListener('tasks-changed', handler)
  }, [])

  useEffect(() => {
    let active = true

    void Promise.allSettled([adminApi.access(), settingsApi.get(), aiApi.getBalance()])
      .then(([adminResult, settingsResult, coinsResult]) => {
        if (!active) return
        setIsAdmin(adminResult.status === 'fulfilled' ? Boolean(adminResult.value.data.isAdmin) : false)
        if (settingsResult.status === 'fulfilled') {
          setModules({ ...defaultModules, ...settingsResult.value.modules })
          setPlanName(settingsResult.value.plan.name)
        }
        if (coinsResult.status === 'fulfilled') {
          setCoinsBalance(coinsResult.value)
        }
      })

    return () => {
      active = false
    }
  }, [user?.id])

  const currentTitle = routeTitles.find((item) => item.match(location.pathname))?.title ?? 'Раздел'
  const displayName = user?.fullName?.trim() || user?.email?.split('@')[0] || 'Пользователь'
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'U'

  async function handleLogout() {
    try {
      await authApi.logout()
    } catch {
      // noop: local store cleanup still matters
    }
    logout()
    navigate('/auth/login')
  }

  const badgeOverrides = {
    ...(activeDealCount !== null ? { '/app/deals': String(activeDealCount) } : {}),
    ...(activeTaskCount !== null ? { '/app/tasks': String(activeTaskCount) } : {}),
  }

  const coinsBlock = coinsBalance ? (
    <>
      <div className="user-dropdown-divider" />
      <div style={{ padding: '8px 14px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {coinsBalance.isAiBlocked ? (
          <span style={{ fontSize: '11px', color: '#ef4444', fontWeight: 600 }}>AI временно отключён</span>
        ) : (
          <>
            <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Comisio Coins
            </span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
              {coinsBalance.monthlyRemaining} / {coinsBalance.monthlyLimit}
            </span>
            {coinsBalance.purchasedBalance > 0 && (
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                Купленные: {coinsBalance.purchasedBalance}
              </span>
            )}
            {coinsBalance.resetInDays > 0 && (
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                Обновятся через {coinsBalance.resetInDays} дн.
              </span>
            )}
          </>
        )}
      </div>
    </>
  ) : null

  const sidebarContent = (
    <>
      <div className="mb-2 flex items-center gap-2.5 border-b border-slate-100 px-2.5 pb-5 font-display text-[17px] font-extrabold tracking-normal">
        <span className="relative h-7 w-7 rounded-lg bg-[#2D5BFF] shadow-[0_4px_10px_rgba(45,91,255,0.35)] before:absolute before:left-1.5 before:top-[9px] before:h-0.5 before:w-2.5 before:rounded-sm before:bg-white after:absolute after:left-[13px] after:top-2 after:h-3.5 after:w-0.5 after:rounded-sm after:bg-white" />
        <span>
          Rielt<span className="text-[#2D5BFF]">CRM</span>
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto">
        <NavGroup
          title={t('nav.mainSection')}
          items={mainNav.filter((item) => modules[item.module])}
          badgeOverrides={badgeOverrides}
          onItemClick={() => setSidebarOpen(false)}
        />
        <NavGroup
          title={t('nav.analyticsSection')}
          items={analyticsNav.filter((item) => modules[item.module])}
          onItemClick={() => setSidebarOpen(false)}
        />
        {isAdmin ? (
          <div>
            <div className="px-3 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Управление
            </div>
            <button
              type="button"
              onClick={() => window.open('/admin', '_blank', 'noopener,noreferrer')}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13.5px] text-slate-700 transition-colors hover:bg-slate-100"
            >
              <Icon>
                <path d="M12 3l8 4v5c0 5-3.4 8-8 9-4.6-1-8-4-8-9V7l8-4z" />
                <path d="M9 12l2 2 4-5" />
              </Icon>
              <span>Админ-панель</span>
              <span className="ml-auto rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                new
              </span>
            </button>
          </div>
        ) : null}
      </nav>

      <div className="border-t border-slate-100 pt-4">
        <NavLink
          to="/app/settings"
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            `flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13.5px] transition-colors ${
              isActive ? 'bg-[#E6ECFF] font-semibold text-[#2D5BFF]' : 'text-slate-700 hover:bg-slate-100'
            }`
          }
        >
          <Icon>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </Icon>
          {t('nav.settings')}
        </NavLink>
        {!/pro/i.test(planName) ? (
          <div className="mt-2 overflow-hidden rounded-xl bg-gradient-to-br from-[#1a3fc7] to-[#2D5BFF] p-3.5 text-white">
            <h4 className="font-display text-sm font-bold">Обновитесь до Pro</h4>
            <p className="mt-1 text-[11.5px] leading-5 text-white/80">
              Безлимит сделок, Telegram-бот и расширенная аналитика.
            </p>
            <NavLink
              to="/app/settings"
              onClick={() => setSidebarOpen(false)}
              className="mt-3 flex h-8 items-center justify-center rounded-lg bg-white px-3 text-xs font-semibold text-[#2D5BFF]"
            >
              Перейти на Pro
            </NavLink>
          </div>
        ) : null}
      </div>
    </>
  )

  return (
    <div className="theme-page min-h-screen">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
        {/* Sidebar — fixed overlay on mobile, sticky column on desktop */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-y-auto border-r border-slate-100 bg-slate-50 px-3.5 py-4 transition-transform duration-200 ease-in-out lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Mobile close button */}
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 lg:hidden"
            aria-label="Закрыть меню"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>

          {sidebarContent}
        </aside>

        <main className="min-w-0">
          <header className="sticky top-0 z-30">
            {/* ── Mobile header ───────────────────────────────────── */}
            <div className="mobile-app-header relative flex h-14 items-center justify-between border-b border-slate-100 bg-white/90 px-4 backdrop-blur-xl md:hidden">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="relative z-10 grid h-10 w-10 place-items-center rounded-xl text-slate-600 active:bg-slate-100"
                aria-label="Открыть меню"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                  <path d="M3 6h18M3 12h18M3 18h18" />
                </svg>
              </button>

              {/* Absolutely centered logo — independent of side button widths */}
              <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-display text-[17px] font-extrabold tracking-normal">
                Rielt<span className="text-[#2D5BFF]">CRM</span>
              </span>

              <div className="relative z-10 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => navigate('/app/notifications')}
                  className="relative grid h-10 w-10 place-items-center rounded-xl text-slate-600 active:bg-slate-100"
                  aria-label="Уведомления"
                >
                  <Icon>
                    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 0 0 4 0" />
                  </Icon>
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white bg-rose-500" />
                </button>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="grid h-10 w-10 place-items-center rounded-xl active:bg-slate-100"
                  title="Профиль"
                >
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#C4CDF5] to-[#2D5BFF] font-display text-xs font-bold text-white">
                      {initials}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* ── Desktop floating glass pill nav ─────────────────── */}
            <div className="hidden px-4 pb-2.5 pt-2.5 md:flex">
              <div className="desktop-nav-pill">
                {/* Nav links — visible on xl+ only to avoid overflow */}
                <div className="hidden xl:flex items-center gap-0.5 mr-3 border-r pr-3" style={{ borderColor: 'var(--c-line-2)' }}>
                  {[
                    { to: '/app/dashboard', label: 'Главный', end: true },
                    { to: '/app/deals', label: 'Сделки', badge: activeDealCount != null && activeDealCount > 0 ? String(activeDealCount) : undefined, badgeRose: false },
                    { to: '/app/dashboard/clients', label: 'Клиенты' },
                    { to: '/app/calendar', label: 'Календарь' },
                    { to: '/app/tasks', label: 'Задачи', badge: activeTaskCount != null && activeTaskCount > 0 ? String(activeTaskCount) : undefined, badgeRose: true },
                  ].filter(item => modules[item.to === '/app/dashboard' ? 'dashboard' : item.to === '/app/deals' ? 'deals' : item.to === '/app/dashboard/clients' ? 'clients' : item.to === '/app/calendar' ? 'calendar' : 'tasks']).map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        `flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12.5px] font-[500] transition-colors ${
                          isActive
                            ? 'text-[var(--c-ink)] bg-black/[0.06]'
                            : 'text-[var(--c-muted)] hover:text-[var(--c-ink)] hover:bg-black/[0.04]'
                        }`
                      }
                    >
                      <span style={{ letterSpacing: '-0.005em' }}>{item.label}</span>
                      {item.badge ? (
                        <span className={`ml-0.5 rounded-[4px] px-[5px] py-[1px] font-mono-ui text-[9.5px] font-bold ${
                          item.badgeRose
                            ? 'text-rose-500 bg-rose-500/10'
                            : 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]'
                        }`}>{item.badge}</span>
                      ) : null}
                    </NavLink>
                  ))}
                </div>

                {/* Breadcrumb on smaller desktop (< xl) */}
                <div className="flex xl:hidden items-center gap-1.5 text-[12.5px] shrink-0 mr-3">
                  <span style={{ color: 'var(--c-muted-2)' }}>Главная</span>
                  <span style={{ color: 'var(--c-line-strong)' }}>/</span>
                  <span className="font-[500]" style={{ color: 'var(--c-ink)' }}>{currentTitle}</span>
                </div>

                {/* Search */}
                <button
                  type="button"
                  onClick={() => navigate('/app/dashboard/clients')}
                  className="flex h-8 flex-1 items-center gap-2 rounded-[9px] border px-3 text-[12.5px] transition-colors max-w-[360px]"
                  style={{ border: '1px solid var(--c-line-2)', background: 'rgba(0,0,0,0.03)', color: 'var(--c-muted-2)' }}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--c-accent)' }} aria-hidden="true">
                    <path d="M12 3L13.9 8.6L19.8 8.6L15 12.3L16.9 18L12 14.4L7.1 18L9 12.3L4.2 8.6L10.1 8.6L12 3Z" />
                  </svg>
                  <span className="truncate">Спросить или найти…</span>
                  <span className="ml-auto hidden rounded-[4px] border px-1 py-0.5 font-mono-ui text-[10px] sm:inline" style={{ borderColor: 'var(--c-line)', background: 'rgba(0,0,0,0.03)', color: 'var(--c-muted-2)' }}>
                    ⌘K
                  </span>
                </button>

                {/* Right controls */}
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => navigate('/app/notifications')}
                    className="relative grid h-8 w-8 place-items-center rounded-full border transition-colors"
                    style={{ border: '1px solid var(--c-line)', background: 'rgba(0,0,0,0.03)', color: 'var(--c-muted)' }}
                    aria-label="Уведомления"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 0 0 4 0" />
                    </svg>
                    <span className="absolute right-1 top-1 h-[7px] w-[7px] rounded-full border-2 border-white bg-rose-500" style={{ borderColor: 'var(--c-surface)' }} />
                  </button>
                  <ThemeSwitcher compact />
                  <div className="user-menu">
                    <button type="button" onClick={() => setUserMenuOpen((value) => !value)} className="user-menu-trigger" title="Профиль">
                      {user?.avatarUrl ? (
                        <img src={user.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
                      ) : (
                        <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-[#C4CDF5] to-[#2D5BFF] font-display text-xs font-bold text-white">
                          {initials}
                        </span>
                      )}
                      <Icon><path d="m6 9 6 6 6-6" /></Icon>
                    </button>
                    {userMenuOpen ? (
                      <div className="user-dropdown">
                        <div className="user-dropdown-header">
                          <strong>{displayName}</strong>
                          <span>{user?.email || 'email не указан'}</span>
                          <span className="plan-badge">{planName} план</span>
                        </div>
                        {coinsBlock}
                        <div className="user-dropdown-divider" />
                        <NavLink to="/app/settings" onClick={() => setUserMenuOpen(false)}>Настройки профиля</NavLink>
                        <NavLink to="/app/settings" onClick={() => setUserMenuOpen(false)}>Тариф и оплата</NavLink>
                        <div className="user-dropdown-divider" />
                        <button type="button" onClick={handleLogout} className="logout-btn">{t('auth.logout')}</button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            {/* Shared user dropdown for mobile (rendered outside header row) */}
            {userMenuOpen ? (
              <div className="user-dropdown md:hidden" style={{ position: 'fixed', top: '60px', right: '16px', zIndex: 100 }}>
                <div className="user-dropdown-header">
                  <strong>{displayName}</strong>
                  <span>{user?.email || 'email не указан'}</span>
                  <span className="plan-badge">{planName} план</span>
                </div>
                {coinsBlock}
                <div className="user-dropdown-divider" />
                <NavLink to="/app/settings" onClick={() => setUserMenuOpen(false)}>Настройки профиля</NavLink>
                <div className="user-dropdown-divider" />
                <button type="button" onClick={handleLogout} className="logout-btn">{t('auth.logout')}</button>
              </div>
            ) : null}
          </header>

          <div className="mobile-outlet">
            <Outlet />
          </div>

          {/* Bottom navigation — mobile only */}
          <BottomNav onMoreClick={() => setSidebarOpen(true)} />

          {/* Floating action button — mobile only */}
          <FloatingActionButton />
        </main>
      </div>
    </div>
  )
}
