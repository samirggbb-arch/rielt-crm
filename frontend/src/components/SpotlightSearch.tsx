import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { dealsApi } from '@/api/deals'
import { propertiesApi } from '@/api/properties'
import { tasksApi } from '@/api/tasks'
import type { Client } from '@/types/client'
import type { Deal } from '@/types/deal'
import type { Property } from '@/types/property'
import type { Task } from '@/types/task'
import type { ReactNode } from 'react'

interface Props {
  isOpen: boolean
  onClose: () => void
}

type ItemType = 'nav' | 'client' | 'deal' | 'property' | 'task'

interface ResultItem {
  id: string
  title: string
  subtitle?: string
  type: ItemType
  route: string
  icon: ReactNode
}

const TYPE_LABELS: Record<ItemType, string> = {
  nav: 'Раздел',
  client: 'Клиент',
  deal: 'Сделка',
  property: 'Объект',
  task: 'Задача',
}

// Small icon for result rows
function SpotIc({ d }: { d: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" style={{ width: 15, height: 15 }} aria-hidden="true">
      {d}
    </svg>
  )
}

// Larger icon for quick action circles
function QAIc({ d }: { d: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" style={{ width: 24, height: 24 }} aria-hidden="true">
      {d}
    </svg>
  )
}

const QUICK_ACTIONS = [
  {
    label: 'Сделки',
    route: '/app/deals',
    icon: <QAIc d={<><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></>} />,
  },
  {
    label: 'Клиенты',
    route: '/app/dashboard/clients',
    icon: <QAIc d={<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></>} />,
  },
  {
    label: 'Объекты',
    route: '/app/properties',
    icon: <QAIc d={<path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10z" />} />,
  },
  {
    label: 'Задачи',
    route: '/app/tasks',
    icon: <QAIc d={<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" /></>} />,
  },
  {
    label: 'Настройки',
    route: '/app/settings',
    icon: <QAIc d={<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>} />,
  },
]

const NAV_ITEMS: ResultItem[] = [
  {
    id: 'nav-dashboard', title: 'Дашборд', subtitle: 'Главная страница', type: 'nav', route: '/app/dashboard',
    icon: <SpotIc d={<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>} />,
  },
  {
    id: 'nav-deals', title: 'Сделки', subtitle: 'Воронка и карточки сделок', type: 'nav', route: '/app/deals',
    icon: <SpotIc d={<><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></>} />,
  },
  {
    id: 'nav-clients', title: 'Клиенты', subtitle: 'База клиентов', type: 'nav', route: '/app/dashboard/clients',
    icon: <SpotIc d={<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></>} />,
  },
  {
    id: 'nav-properties', title: 'Объекты', subtitle: 'Каталог недвижимости', type: 'nav', route: '/app/properties',
    icon: <SpotIc d={<path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10z" />} />,
  },
  {
    id: 'nav-calendar', title: 'Календарь', subtitle: 'Показы и события', type: 'nav', route: '/app/calendar',
    icon: <SpotIc d={<><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></>} />,
  },
  {
    id: 'nav-tasks', title: 'Задачи', subtitle: 'Мои задачи', type: 'nav', route: '/app/tasks',
    icon: <SpotIc d={<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" /></>} />,
  },
  {
    id: 'nav-settings', title: 'Настройки', subtitle: 'Профиль, тариф, интеграции', type: 'nav', route: '/app/settings',
    icon: <SpotIc d={<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>} />,
  },
  // FE-STUB-PAGES-1 — "Отчёты" is a placeholder shell (no backend reports endpoint
  // yet) and is gated off everywhere else via `modules.reports=false`. Removed from
  // Spotlight so search never surfaces a "Coming Soon" page. Re-add when it's real.
  {
    id: 'nav-integrations', title: 'Интеграции', subtitle: 'Telegram, сторонние сервисы', type: 'nav', route: '/app/integrations',
    icon: <SpotIc d={<path d="M21 4L3 11l7 3 3 7 8-17z" />} />,
  },
]

const CLIENT_IC = <SpotIc d={<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></>} />
const DEAL_IC = <SpotIc d={<><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></>} />
const PROP_IC = <SpotIc d={<path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10z" />} />
const TASK_IC = <SpotIc d={<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" /></>} />

function isTechnicalEmail(email: string): boolean {
  return (
    email.endsWith('@rieltcrm.local') ||
    email.startsWith('telegram-') ||
    email.includes('@comisio.local')
  )
}

function formatPhoneForDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    const d = digits.startsWith('8') ? '7' + digits.slice(1) : digits
    return `+${d[0]} ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9, 11)}`
  }
  return phone
}

function formatClientSubtitle(client: Pick<Client, 'phone' | 'email'>): string {
  const parts: string[] = []
  const hasTelegramEmail = client.email?.startsWith('telegram-') ?? false

  if (client.phone) {
    if (client.phone.startsWith('tg:')) {
      // tg: pseudo-phone — show Telegram label only if email branch won't already add it
      if (!hasTelegramEmail) parts.push('Telegram')
    } else {
      parts.push(formatPhoneForDisplay(client.phone))
    }
  }
  if (client.email) {
    if (isTechnicalEmail(client.email)) {
      if (hasTelegramEmail) parts.push('Telegram')
      // @rieltcrm.local / @comisio.local silently skipped
    } else {
      parts.push(client.email)
    }
  }
  return parts.join(' · ')
}

export function SpotlightSearch({ isOpen, onClose }: Props) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)

  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [clients, setClients] = useState<Client[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [properties, setProperties] = useState<Property[]>([])
  const [tasks, setTasks] = useState<Task[]>([])

  // Fetch all searchable data once when overlay opens
  useEffect(() => {
    if (!isOpen) return
    setQuery('')
    setSelectedIndex(0)
    const timerId = setTimeout(() => inputRef.current?.focus(), 30)

    void Promise.allSettled([
      clientsApi.options(),
      dealsApi.getAll(),
      propertiesApi.getAll({ limit: 100 }),
      tasksApi.getAll(),
    ]).then(([c, d, p, t]) => {
      if (c.status === 'fulfilled') setClients(c.value.data.data)
      if (d.status === 'fulfilled') setDeals(d.value.data)
      if (p.status === 'fulfilled') setProperties(p.value.data.data)
      if (t.status === 'fulfilled') setTasks(t.value)
    })

    return () => clearTimeout(timerId)
  }, [isOpen])

  // Body scroll lock while open
  useEffect(() => {
    if (!isOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [isOpen])

  if (!isOpen) return null

  const q = query.toLowerCase().trim()
  const hasQuery = q.length > 0

  const navResults = hasQuery
    ? NAV_ITEMS.filter(item =>
        item.title.toLowerCase().includes(q) ||
        (item.subtitle?.toLowerCase().includes(q) ?? false)
      )
    : []

  const clientResults: ResultItem[] = hasQuery
    ? clients
        .filter(c =>
          c.fullName.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          c.email.toLowerCase().includes(q)
        )
        .slice(0, 5)
        .map(c => ({
          id: `client-${c.id}`,
          title: c.fullName,
          subtitle: formatClientSubtitle(c),
          type: 'client' as const,
          route: `/app/clients/${c.id}`,
          icon: CLIENT_IC,
        }))
    : []

  const dealResults: ResultItem[] = hasQuery
    ? deals
        .filter(d =>
          d.title.toLowerCase().includes(q) ||
          (d.client?.fullName.toLowerCase().includes(q) ?? false)
        )
        .slice(0, 4)
        .map(d => ({
          id: `deal-${d.id}`,
          title: d.title,
          subtitle: d.client?.fullName
            ? `${d.client.fullName} · ${d.amount.toLocaleString('ru-RU')} ₽`
            : `${d.amount.toLocaleString('ru-RU')} ₽`,
          type: 'deal' as const,
          route: `/app/deals/${d.id}`,
          icon: DEAL_IC,
        }))
    : []

  const propertyResults: ResultItem[] = hasQuery
    ? properties
        .filter(p => p.address.toLowerCase().includes(q))
        .slice(0, 4)
        .map(p => ({
          id: `prop-${p.id}`,
          title: p.address,
          subtitle: `${p.price.toLocaleString('ru-RU')} ₽${p.area ? ` · ${p.area} м²` : ''}`,
          type: 'property' as const,
          route: `/app/properties/${p.id}`,
          icon: PROP_IC,
        }))
    : []

  const taskResults: ResultItem[] = hasQuery
    ? tasks
        .filter(t => t.title.toLowerCase().includes(q))
        .slice(0, 4)
        .map(t => ({
          id: `task-${t.id}`,
          title: t.title,
          subtitle: t.client?.fullName ?? undefined,
          type: 'task' as const,
          route: '/app/tasks',
          icon: TASK_IC,
        }))
    : []

  const sections: Array<{ label: string; items: ResultItem[] }> = [
    ...(navResults.length > 0 ? [{ label: 'Разделы', items: navResults }] : []),
    ...(clientResults.length > 0 ? [{ label: 'Клиенты', items: clientResults }] : []),
    ...(dealResults.length > 0 ? [{ label: 'Сделки', items: dealResults }] : []),
    ...(propertyResults.length > 0 ? [{ label: 'Объекты', items: propertyResults }] : []),
    ...(taskResults.length > 0 ? [{ label: 'Задачи', items: taskResults }] : []),
  ]

  const allItems = sections.flatMap(s => s.items)

  function goTo(item: ResultItem) {
    navigate(item.route)
    onClose()
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (!hasQuery) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(i => (i + 1) % Math.max(allItems.length, 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(i => (i - 1 + Math.max(allItems.length, 1)) % Math.max(allItems.length, 1))
    } else if (e.key === 'Enter') {
      const item = allItems[selectedIndex]
      if (item) goTo(item)
    }
  }

  let idx = 0

  return (
    <div
      className="spotlight-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Поиск"
      onClick={onClose}
    >
      <div className="spotlight-panel" onClick={e => e.stopPropagation()}>

        {/* ── Search bar ── */}
        <div className="spotlight-searchbar">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
            strokeLinecap="round" strokeLinejoin="round" className="spotlight-search-icon" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            className="spotlight-input"
            placeholder="Поиск клиентов, сделок, объектов…"
            value={query}
            onChange={e => { setQuery(e.target.value); setSelectedIndex(0) }}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              className="spotlight-clear-btn"
              onClick={() => { setQuery(''); setSelectedIndex(0); inputRef.current?.focus() }}
              aria-label="Очистить"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
                strokeLinecap="round" style={{ width: 10, height: 10 }} aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          ) : (
            <span className="spotlight-esc-badge">esc</span>
          )}
        </div>

        {/* ── State A: Quick action circles (no query) ── */}
        {!hasQuery && (
          <div className="spotlight-quick-actions">
            {QUICK_ACTIONS.map(action => (
              <button
                key={action.label}
                type="button"
                className="spotlight-action-circle"
                onClick={() => { navigate(action.route); onClose() }}
              >
                <span className="spotlight-action-icon">{action.icon}</span>
                <span className="spotlight-action-label">{action.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* ── State B: Results list (has query) ── */}
        {hasQuery && (
          <div className="spotlight-results">
            {allItems.length === 0 ? (
              <div className="spotlight-empty">
                Ничего не найдено по запросу «{query}»
              </div>
            ) : (
              sections.map(section => (
                <div key={section.label}>
                  <div className="spotlight-group">{section.label}</div>
                  {section.items.map(item => {
                    const itemIdx = idx++
                    const isSelected = itemIdx === selectedIndex
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`spotlight-result-row${isSelected ? ' selected' : ''}`}
                        onClick={() => goTo(item)}
                        onMouseEnter={() => setSelectedIndex(itemIdx)}
                      >
                        <span className={`spot-ic${isSelected ? ' selected' : ''}`}>{item.icon}</span>
                        <span className="spot-label">
                          <span>{item.title}</span>
                          {item.subtitle && <div className="spot-sub">{item.subtitle}</div>}
                        </span>
                        <span className="spot-type-badge">{TYPE_LABELS[item.type]}</span>
                      </button>
                    )
                  })}
                </div>
              ))
            )}
          </div>
        )}

      </div>
    </div>
  )
}
