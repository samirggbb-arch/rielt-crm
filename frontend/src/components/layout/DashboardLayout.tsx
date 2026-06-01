import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { adminApi } from '@/api/admin'
import { authApi } from '@/api/auth'
import { settingsApi } from '@/api/settings'
import { aiApi, type CoinsBalance } from '@/api/ai'
import { ThemeSwitcher } from '@/components/ThemeSwitcher'
import { SpotlightSearch } from '@/components/SpotlightSearch'
import { BottomNav } from '@/components/BottomNav'
import { FloatingActionButton } from '@/components/FloatingActionButton'
import { CreateDealModal } from '@/features/deals/components/CreateDealModal'
import { useAuthStore } from '@/store/authStore'
import FounderVisualSandbox from '@/components/internal/FounderVisualSandbox'
import { AppFooter } from '@/components/layout/AppFooter'

const _FOUNDER_EMAIL = 'me@samirgb.ru'
function isFounderLabActive(email: string | undefined): boolean {
  const runtime = window.__env?.VITE_ENABLE_FOUNDER_LAB
  const enabled = (runtime && !runtime.includes('%%')) ? runtime === 'true' : import.meta.env.VITE_ENABLE_FOUNDER_LAB === 'true'
  return enabled && email === _FOUNDER_EMAIL
}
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

function Rosette() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="rosG-nav" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C7CFF" />
          <stop offset="1" stopColor="#6366F1" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="5" r="2.4" fill="url(#rosG-nav)" />
      <circle cx="18.06" cy="8.5" r="2.4" fill="url(#rosG-nav)" />
      <circle cx="18.06" cy="15.5" r="2.4" fill="url(#rosG-nav)" />
      <circle cx="12" cy="19" r="2.4" fill="url(#rosG-nav)" />
      <circle cx="5.94" cy="15.5" r="2.4" fill="url(#rosG-nav)" />
      <circle cx="5.94" cy="8.5" r="2.4" fill="url(#rosG-nav)" />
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
                    ? 'cm-tone-accent font-semibold'
                    : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
              {badge ? (
                <span
                  className="ml-auto rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white"
                  style={{
                    background: item.to === '/app/tasks' ? 'var(--c-rose)' : 'var(--c-accent)',
                  }}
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

function formatHeaderDateTime(): string {
  const now = new Date()
  const datePart = now.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })
  const timePart = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  return `${datePart} · ${timePart}`
}

// Primary links shown in desktop pill nav
const PRIMARY_DESKTOP_NAV: Array<{
  to: string
  label: string
  mod: keyof AppModules
  end?: boolean
}> = [
  { to: '/app/dashboard', label: 'Главный', mod: 'dashboard', end: true },
  { to: '/app/deals', label: 'Сделки', mod: 'deals' },
  { to: '/app/dashboard/clients', label: 'Клиенты', mod: 'clients' },
  { to: '/app/properties', label: 'Объекты', mod: 'properties' },
  { to: '/app/calendar', label: 'Календарь', mod: 'calendar' },
  { to: '/app/tasks', label: 'Задачи', mod: 'tasks' },
]

type MobileMoreSheetProps = {
  open: boolean
  onClose: () => void
  onSearch: () => void
  modules: AppModules
  initials: string
  avatarUrl?: string
  displayName: string
  email: string
  onLogout: () => void
}

function MobileMoreSheet({ open, onClose, onSearch, modules, initials, avatarUrl, displayName, email, onLogout }: MobileMoreSheetProps) {
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <div className="mms-backdrop lg:hidden" onClick={onClose} aria-hidden="true" />
      <div className="mms-sheet lg:hidden" role="dialog" aria-modal="true" aria-label="Дополнительное меню">
        <div className="mms-handle" />
        <div className="mms-grid">
          {modules.properties && (
            <NavLink to="/app/properties" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10z" />
              </svg>
              <span className="mms-tile-label">Объекты</span>
            </NavLink>
          )}
          {modules.calendar && (
            <NavLink to="/app/calendar" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <rect x="3" y="4" width="18" height="17" rx="2" />
                <path d="M3 9h18M8 2v4M16 2v4" />
              </svg>
              <span className="mms-tile-label">Календарь</span>
            </NavLink>
          )}
          {modules.reports && (
            <NavLink to="/app/reports" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <path d="M3 17l6-6 4 4 8-9" />
                <path d="M14 6h7v7" />
              </svg>
              <span className="mms-tile-label">Отчёты</span>
            </NavLink>
          )}
          {modules.integrations && (
            <NavLink to="/app/integrations" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <path d="M21 4L3 11l7 3 3 7 8-17z" />
              </svg>
              <span className="mms-tile-label">Интеграции</span>
            </NavLink>
          )}
          <NavLink to="/app/settings" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
            <span className="mms-tile-label">Настройки</span>
          </NavLink>
          <button type="button" onClick={() => { onClose(); onSearch() }} className="mms-tile">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span className="mms-tile-label">Поиск</span>
          </button>
        </div>
        <div className="mms-user-row">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="mms-avatar-img" />
          ) : (
            <span className="mms-avatar">{initials}</span>
          )}
          <div className="mms-user-info">
            <strong className="mms-user-name">{displayName}</strong>
            <span className="mms-user-email">{email}</span>
          </div>
          <button type="button" onClick={onLogout} className="mms-logout-btn">Выйти</button>
        </div>
      </div>
    </>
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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [spotlightOpen, setSpotlightOpen] = useState(false)
  const [createDealOpen, setCreateDealOpen] = useState(false)
  const [moreSheetOpen, setMoreSheetOpen] = useState(false)
  const [headerTime, setHeaderTime] = useState(() => formatHeaderDateTime())
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const userMenuRef = useRef<HTMLDivElement>(null)

  // Live clock — updates every minute
  useEffect(() => {
    const id = setInterval(() => setHeaderTime(formatHeaderDateTime()), 60_000)
    return () => clearInterval(id)
  }, [])

  // Close all overlay menus on route change
  useEffect(() => {
    setSidebarOpen(false)
    setMoreMenuOpen(false)
    setUserMenuOpen(false)
    setMoreSheetOpen(false)
  }, [location.pathname])

  // ⌘K / Ctrl+K global shortcut to open spotlight
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setSpotlightOpen(true)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  // Outside-click to dismiss the "Ещё" dropdown
  useEffect(() => {
    if (!moreMenuOpen) return
    function handler(e: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [moreMenuOpen])

  // Outside-click to dismiss the user menu
  useEffect(() => {
    if (!userMenuOpen) return
    function handler(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [userMenuOpen])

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
            <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--c-muted-2)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Comisio Coins
            </span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--c-ink)' }}>
              {coinsBalance.monthlyRemaining} / {coinsBalance.monthlyLimit}
            </span>
            {coinsBalance.purchasedBalance > 0 && (
              <span style={{ fontSize: '11px', color: 'var(--c-muted)' }}>
                Купленные: {coinsBalance.purchasedBalance}
              </span>
            )}
            {coinsBalance.resetInDays > 0 && (
              <span style={{ fontSize: '11px', color: 'var(--c-muted)' }}>
                Обновятся через {coinsBalance.resetInDays} дн.
              </span>
            )}
          </>
        )}
      </div>
    </>
  ) : null

  const isFounderLab = isFounderLabActive(user?.email)

  const userDropdownContent = (
    <>
      <div className="user-dropdown-header">
        <strong>{displayName}</strong>
        <span>{user?.email || 'email не указан'}</span>
        <span className="plan-badge">{planName} план</span>
      </div>
      {coinsBlock}
      <div className="user-dropdown-divider" />
      <NavLink to="/app/settings" onClick={() => setUserMenuOpen(false)}>Настройки профиля</NavLink>
      <NavLink to="/app/settings" onClick={() => setUserMenuOpen(false)}>Тариф и оплата</NavLink>
      {isFounderLab && (
        <>
          <div className="user-dropdown-divider" />
          <button
            type="button"
            className="logout-btn"
            style={{ color: '#9091F0' }}
            onClick={() => {
              setUserMenuOpen(false)
              document.dispatchEvent(new CustomEvent('founder-lab:open'))
            }}
          >
            ⚗ Founder Lab
          </button>
        </>
      )}
      <div className="user-dropdown-divider" />
      <button type="button" onClick={handleLogout} className="logout-btn">{t('auth.logout')}</button>
    </>
  )

  const avatarEl = user?.avatarUrl ? (
    <img src={user.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
  ) : (
    <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-[var(--c-accent-2)] to-[var(--c-accent)] font-display text-xs font-bold text-white">
      {initials}
    </span>
  )

  const sidebarContent = (
    <>
      {/* Brand */}
      <div className="mb-2 flex items-center gap-2.5 border-b border-slate-100 px-2.5 pb-5">
        <Rosette />
        <span className="font-display text-[17px] font-extrabold" style={{ color: 'var(--c-ink)', letterSpacing: '-0.04em' }}>
          comisio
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
              isActive ? 'cm-tone-accent font-semibold' : 'text-slate-700 hover:bg-slate-100'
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
          <div
            className="mt-2 overflow-hidden rounded-xl p-3.5 text-white"
            style={{ background: 'linear-gradient(135deg, var(--c-accent-2) 0%, var(--c-accent) 100%)' }}
          >
            <h4 className="font-display text-sm font-bold">Обновитесь до Pro</h4>
            <p className="mt-1 text-[11.5px] leading-5 text-white/80">
              Безлимит сделок, Telegram-бот и расширенная аналитика.
            </p>
            <NavLink
              to="/app/settings"
              onClick={() => setSidebarOpen(false)}
              className="mt-3 flex h-8 items-center justify-center rounded-lg bg-white px-3 text-xs font-semibold"
              style={{ color: 'var(--c-accent)' }}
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

      {/* Sidebar — mobile overlay only (fixed, slides in from left) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-y-auto border-r border-slate-100 bg-slate-50 px-3.5 py-4 transition-transform duration-200 ease-in-out ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
          aria-label="Закрыть меню"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        {sidebarContent}
      </aside>

      {/* ── Desktop floating pill nav (lg+) ─────────────────────────────── */}
      <div
        className="fixed inset-x-0 top-0 z-30 hidden lg:flex justify-center px-5 pointer-events-none"
        style={{ paddingTop: '14px' }}
      >
        <nav
          className="desktop-nav-pill pointer-events-auto"
          aria-label="Навигация"
        >
          {/* Brand */}
          <NavLink to="/app/dashboard" end className="comisio-brand">
            <Rosette />
            <span>comisio</span>
          </NavLink>

          {/* Primary nav links */}
          <div className="flex items-center gap-0.5">
            {PRIMARY_DESKTOP_NAV.filter((item) => modules[item.mod]).map((item) => {
              const badge =
                item.mod === 'deals' && activeDealCount != null && activeDealCount > 0
                  ? String(activeDealCount)
                  : item.mod === 'tasks' && activeTaskCount != null && activeTaskCount > 0
                  ? String(activeTaskCount)
                  : undefined
              const badgeRose = item.mod === 'tasks'
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12.5px] font-[500] whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-black/[0.06] text-[var(--c-ink)]'
                        : 'text-[var(--c-muted)] hover:bg-black/[0.04] hover:text-[var(--c-ink)]'
                    }`
                  }
                >
                  <span style={{ letterSpacing: '-0.005em' }}>{item.label}</span>
                  {badge && (
                    <span
                      className={`ml-0.5 rounded-[4px] px-[5px] py-[1px] text-[9.5px] font-bold ${
                        badgeRose
                          ? 'bg-rose-500/10 text-rose-500'
                          : 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </NavLink>
              )
            })}
          </div>

          {/* Spacer + live clock */}
          <div className="flex-1 min-w-3" />
          <span className="header-clock hidden xl:inline-flex">{headerTime}</span>

          {/* Search / cmdk */}
          <button
            type="button"
            className="nav-cmdk"
            onClick={() => setSpotlightOpen(true)}
            title="Поиск (⌘K)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
              strokeLinecap="round" strokeLinejoin="round"
              className="h-[13px] w-[13px] shrink-0" style={{ color: 'var(--c-accent)' }} aria-hidden="true">
              <path d="M12 3L13.9 8.6L19.8 8.6L15 12.3L16.9 18L12 14.4L7.1 18L9 12.3L4.2 8.6L10.1 8.6L12 3Z" />
            </svg>
            <span>Спросить или найти…</span>
            <span className="nav-cmdk-kbds">
              <span className="nav-cmdk-kbd">⌘</span>
              <span className="nav-cmdk-kbd">K</span>
            </span>
          </button>

          {/* "Ещё" — secondary nav dropdown */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              className="nav-ic-btn"
              onClick={() => { setMoreMenuOpen((v) => !v); setUserMenuOpen(false) }}
              title="Ещё"
              aria-expanded={moreMenuOpen}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                <circle cx="5" cy="12" r="1.5" />
                <circle cx="12" cy="12" r="1.5" />
                <circle cx="19" cy="12" r="1.5" />
              </svg>
            </button>
            {moreMenuOpen && (
              <div className="nav-more-dropdown">
                {modules.reports && (
                  <NavLink
                    to="/app/reports"
                    onClick={() => setMoreMenuOpen(false)}
                    className={({ isActive }) => `nav-more-item${isActive ? ' active' : ''}`}
                  >
                    <Icon><path d="M3 17l6-6 4 4 8-9" /><path d="M14 6h7v7" /></Icon>
                    Отчёты
                  </NavLink>
                )}
                {modules.integrations && (
                  <NavLink
                    to="/app/integrations"
                    onClick={() => setMoreMenuOpen(false)}
                    className={({ isActive }) => `nav-more-item${isActive ? ' active' : ''}`}
                  >
                    <Icon><path d="M21 4L3 11l7 3 3 7 8-17z" /></Icon>
                    Интеграции
                  </NavLink>
                )}
                <NavLink
                  to="/app/settings"
                  onClick={() => setMoreMenuOpen(false)}
                  className={({ isActive }) => `nav-more-item${isActive ? ' active' : ''}`}
                >
                  <Icon>
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
                  </Icon>
                  Настройки
                </NavLink>
                {isAdmin && (
                  <>
                    <div className="nav-more-divider" />
                    <button
                      type="button"
                      className="nav-more-item"
                      onClick={() => { window.open('/admin', '_blank', 'noopener,noreferrer'); setMoreMenuOpen(false) }}
                    >
                      <Icon>
                        <path d="M12 3l8 4v5c0 5-3.4 8-8 9-4.6-1-8-4-8-9V7l8-4z" />
                        <path d="M9 12l2 2 4-5" />
                      </Icon>
                      Админ-панель
                      <span className="ml-auto rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">admin</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Notifications */}
          <button
            type="button"
            className="nav-ic-btn relative"
            onClick={() => navigate('/app/notifications')}
            aria-label="Уведомления"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 0 0 4 0" />
            </svg>
            <span
              className="absolute right-[5px] top-[5px] h-[7px] w-[7px] rounded-full bg-rose-500"
              style={{ border: '2px solid var(--c-surface)' }}
            />
          </button>

          {/* Theme switcher */}
          <ThemeSwitcher compact />

          {/* User menu */}
          <div className="user-menu" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => { setUserMenuOpen((v) => !v); setMoreMenuOpen(false) }}
              className="user-menu-trigger"
              title="Профиль"
            >
              {avatarEl}
              <Icon><path d="m6 9 6 6 6-6" /></Icon>
            </button>
            {userMenuOpen ? (
              <div className="user-dropdown">{userDropdownContent}</div>
            ) : null}
          </div>
        </nav>
      </div>

      {/* ── Mobile sticky header (< lg) ─────────────────────────────────── */}
      <header className="sticky top-0 z-30 lg:hidden">
        <div className="mobile-app-header relative flex h-14 items-center justify-between px-4">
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

          {/* Centered Comisio brand */}
          <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 flex items-center gap-2 whitespace-nowrap">
            <Rosette />
            <span className="font-display text-[16px] font-extrabold" style={{ color: 'var(--c-ink)', letterSpacing: '-0.04em' }}>
              comisio
            </span>
          </span>

          <div className="relative z-10 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSpotlightOpen(true)}
              className="relative grid h-10 w-10 place-items-center rounded-xl text-slate-600 active:bg-slate-100"
              aria-label="Поиск"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </button>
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
                <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[var(--c-accent-2)] to-[var(--c-accent)] font-display text-xs font-bold text-white">
                  {initials}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Spotlight search overlay */}
      <SpotlightSearch isOpen={spotlightOpen} onClose={() => setSpotlightOpen(false)} />

      {/* Mobile user dropdown */}
      {userMenuOpen ? (
        <div className="user-dropdown lg:hidden" style={{ position: 'fixed', top: '60px', right: '16px', zIndex: 100 }}>
          {userDropdownContent}
        </div>
      ) : null}

      {/* ── Content area ─────────────────────────────────────────────────── */}
      <main className="min-w-0 lg:pt-[76px] app-ambient-canvas">
        <div className="mobile-outlet">
          <Outlet />
        </div>

        <AppFooter />

        {/* Bottom navigation — mobile/tablet only */}
        <BottomNav onMoreClick={() => setMoreSheetOpen(true)} />

        {/* Floating action button — mobile/tablet only */}
        <FloatingActionButton onCreateDeal={() => setCreateDealOpen(true)} />
      </main>

      {createDealOpen && (
        <CreateDealModal
          onClose={() => setCreateDealOpen(false)}
          onCreated={() => setCreateDealOpen(false)}
        />
      )}

      <MobileMoreSheet
        open={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        onSearch={() => setSpotlightOpen(true)}
        modules={modules}
        initials={initials}
        avatarUrl={user?.avatarUrl}
        displayName={displayName}
        email={user?.email || ''}
        onLogout={handleLogout}
      />

      <FounderVisualSandbox />
    </div>
  )
}
