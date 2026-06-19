import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { analyticsApi } from '@/api/analytics'
import { clientsApi } from '@/api/clients'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { tasksApi } from '@/api/tasks'
import { CreateDealModal } from '@/features/deals/components/CreateDealModal'
import { CreateTaskPanel } from '@/features/tasks/components/CreateTaskPanel'
import DealQuickView from '@/features/deals/components/DealQuickView'
import ShowingQuickView from '@/features/deals/components/ShowingQuickView'
import ClientQuickView from '@/features/clients/components/ClientQuickView'
import TaskQuickView from '@/features/tasks/components/TaskQuickView'
import { WeeklyReportWidget } from '@/features/dashboard/components/WeeklyReportWidget'
import { useAuthStore } from '@/store/authStore'
import type { AnalyticsData } from '@/types/analytics'
import type { Client, ClientStatus } from '@/types/client'
import type { Deal, DealShowing, DealStatus } from '@/types/deal'
import type { Task, TaskPriority } from '@/types/task'
import { formatPhone, getTelegramId } from '@/utils/formatContact'

// ── Types ──────────────────────────────────────────────────────────────────
type ExtendedShowing = DealShowing & { deal: Deal }
type BlockId = 'funnel' | 'tasks' | 'recent' | 'showings' | 'leads'

// ── Draggable block registry ───────────────────────────────────────────────
const BLOCK_ORDER_KEY = 'comisio.dashboard.order.v2'
const DEFAULT_BLOCK_ORDER: BlockId[] = ['funnel', 'tasks', 'leads', 'showings', 'recent']
const BLOCK_SPANS: Record<BlockId, string> = {
  funnel:   'col-span-12 lg:col-span-8',
  tasks:    'col-span-12 lg:col-span-4',
  leads:    'col-span-12 lg:col-span-4',
  showings: 'col-span-12 lg:col-span-3',
  recent:   'col-span-12 lg:col-span-5',
}

function loadBlockOrder(): BlockId[] {
  try {
    const raw = localStorage.getItem(BLOCK_ORDER_KEY)
    if (!raw) return [...DEFAULT_BLOCK_ORDER]
    const saved = JSON.parse(raw) as unknown
    if (
      Array.isArray(saved) &&
      saved.length === DEFAULT_BLOCK_ORDER.length &&
      saved.every((k: unknown) => (DEFAULT_BLOCK_ORDER as unknown[]).includes(k))
    ) {
      return saved as BlockId[]
    }
  } catch {}
  return [...DEFAULT_BLOCK_ORDER]
}

// ── Constants ──────────────────────────────────────────────────────────────
const DEAL_STATUS_LABELS: Record<DealStatus, string> = {
  inquiry: 'Лид', viewing: 'Показ', offer: 'Оффер', closed: 'Закрыто', cancelled: 'Отменено',
}
const DEAL_TYPE_LABELS: Record<Deal['dealType'], string> = {
  purchase: 'Покупка', sale: 'Продажа', rent: 'Аренда', commercial: 'Коммерция',
}
const FUNNEL_COLS: { key: DealStatus; label: string; dotColor: string }[] = [
  { key: 'inquiry', label: 'Лид',   dotColor: 'var(--c-muted)' },
  { key: 'viewing', label: 'Показ', dotColor: '#38BDF8' },
  { key: 'offer',   label: 'Оффер', dotColor: 'var(--c-amber)' },
]

// ── Helpers ────────────────────────────────────────────────────────────────
function formatMoney(value: number) {
  if (value >= 1_000_000) return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value / 1_000_000)} млн ₽`
  if (value >= 1_000) return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value / 1_000)} тыс ₽`
  return `${new Intl.NumberFormat('ru-RU').format(value)} ₽`
}
function fmtKpiMoney(v: number): { val: string; unit: string } {
  if (v === 0) return { val: '—', unit: '' }
  if (v >= 1_000_000) return { val: new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(v / 1_000_000), unit: 'млн ₽' }
  if (v >= 1_000) return { val: new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(v / 1_000), unit: 'тыс ₽' }
  return { val: new Intl.NumberFormat('ru-RU').format(v), unit: '₽' }
}
function timeAgo(dateStr: string) {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000))
  if (diff < 60) return 'только что'
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`
  return `${Math.floor(diff / 86400)} дн назад`
}
function isToday(dateStr: string) {
  const d = new Date(dateStr); const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}
function isTomorrow(dateStr: string) {
  const d = new Date(dateStr); const tom = new Date(); tom.setDate(tom.getDate() + 1)
  return d.getFullYear() === tom.getFullYear() && d.getMonth() === tom.getMonth() && d.getDate() === tom.getDate()
}
function daysSinceDate(dateStr: string) {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86_400_000)
}
function isTaskOverdue(task: Task) {
  return Boolean(task.dueAt && task.status !== 'done' && task.status !== 'cancelled' && new Date(task.dueAt).getTime() < Date.now())
}
function formatTaskDue(dueAt: string | null) {
  if (!dueAt) return 'Без срока'
  const date = new Date(dueAt)
  const hasTime = !dueAt.includes('T00:00:00')
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
  return hasTime ? `${day}, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : day
}
function emptyAnalytics(): AnalyticsData {
  const now = new Date()
  return {
    kpi: { totalDeals: 0, revenue: 0, closed: 0, avgDeal: 0, conversion: 0, avgDays: 0, commissionMonth: 0, viewingsWeek: 0, activeDeals: 0, dealsInThinking: 0, coldDeals: 0 },
    revenueChart: Array.from({ length: 6 }).map((_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
      return { date: d.toLocaleDateString('ru-RU', { month: 'short' }), revenue: 0, deals: 0 }
    }),
    funnel: { inquiry: 0, viewing: 0, offer: 0, closed: 0 },
  }
}

// ── Primitive components ───────────────────────────────────────────────────
function Icon({ children, className = 'h-3.5 w-3.5' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}
function GripHandle() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" className="h-3.5 w-3.5" aria-hidden="true">
      <circle cx="9" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="9" cy="18" r="1" />
      <circle cx="15" cy="6" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="15" cy="18" r="1" />
    </svg>
  )
}

type BadgeVariant = 'neutral' | 'hot' | 'warm' | 'active' | 'won' | 'muted'
function CBadge({ children, variant = 'neutral' }: { children: ReactNode; variant?: BadgeVariant }) {
  const extra = variant !== 'neutral' ? ` c-badge-${variant}` : ''
  return <span className={`c-badge${extra}`}>{children}</span>
}
function statusToBadge(status: DealStatus): BadgeVariant {
  const map: Record<DealStatus, BadgeVariant> = {
    inquiry: 'active', viewing: 'warm', offer: 'hot', closed: 'won', cancelled: 'muted',
  }
  return map[status]
}
function CHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  /* DASHBOARD-ACTION-OVERLAP-FIX-1: `dash-card-head` marker class lets
     dashboard.css reserve right-padding only inside `.dash-grid-block`
     wrappers (the draggable grid), so the action arrow ("Все →") doesn't
     sit under the desktop drag grip positioned `absolute top-2.5 right-
     2.5 z-20` in the wrapper. Non-draggable CHead instances elsewhere
     (AI Command Strip, KPI sections) are unaffected. */
  return (
    <div className="dash-card-head mb-4 flex items-start justify-between gap-2">
      <div>
        <h3 className="text-[14px] font-semibold tracking-[-0.01em]" style={{ color: 'var(--c-ink)' }}>{title}</h3>
        {sub ? <span className="text-[11.5px]" style={{ color: 'var(--c-muted-2)' }}>{sub}</span> : null}
      </div>
      {action}
    </div>
  )
}
function CEmpty({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-xl border border-dashed py-5 text-center" style={{ borderColor: 'var(--c-line-2)', background: 'var(--c-surface-2)' }}>
      <p className="text-[12.5px] font-semibold" style={{ color: 'var(--c-ink)' }}>{title}</p>
      <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--c-muted)' }}>{text}</p>
    </div>
  )
}

// ── AI Command Strip ───────────────────────────────────────────────────────
function AiCommandStrip({ tasks, deals, showings, onRefresh, onCreateDeal }: {
  tasks: Task[]
  deals: Deal[]
  showings: ExtendedShowing[]
  onRefresh?: () => void
  onCreateDeal?: () => void
}) {
  const overdue = tasks.filter(isTaskOverdue)
  const stale = deals.filter(d => !['closed', 'cancelled'].includes(d.status) && daysSinceDate(d.updatedAt) >= 5)
  const todayS = showings.filter(s => s.result === 'planned' && isToday(s.scheduledAt))

  const parts: ReactNode[] = []
  if (overdue.length > 0) {
    const n = overdue.length
    parts.push(
      <span key="overdue">
        <strong>{n} {n === 1 ? 'задача просрочена' : n < 5 ? 'задачи просрочены' : 'задач просрочено'}</strong>
        {' — нужно разобраться'}
      </span>
    )
  }
  if (stale.length > 0) {
    parts.push(
      <span key="stale">
        {stale.length} сделок без движения 5+ дней — стоит позвонить
      </span>
    )
  }
  if (todayS.length > 0) {
    const n = todayS.length
    parts.push(
      <span key="showings">
        <strong>{n} {n === 1 ? 'показ' : n < 5 ? 'показа' : 'показов'} сегодня</strong>
        {todayS[0]?.deal?.client?.fullName ? ` · ${todayS[0].deal.client.fullName}` : ''}
      </span>
    )
  }

  const hasAlerts = overdue.length > 0

  return (
    <div className="ai-command-strip">
      {/* Left: icon + label.
          DASHBOARD-AI-WIDGET-POLISH-1: this strip is a NON-AI, locally-computed
          "what matters" summary — fully de-AI'd. The decorative AiIcon star was
          replaced with a neutral overview glyph so nothing implies AI analysis
          (the genuine AI surface is <WeeklyReportWidget /> below). */}
      <div className="ai-cs-left">
        <div className={`ai-cs-dot${hasAlerts ? ' has-alerts' : ''}`}>
          <Icon><path d="M3 3v18h18" /><path d="M7 13l3-3 3 3 5-6" /></Icon>
        </div>
        <div className="ai-cs-label">Сводка · что важно</div>
      </div>

      <div className="ai-cs-sep" />

      {/* Body */}
      <div className="ai-cs-body">
        {parts.length === 0 ? (
          <span className="ai-cs-all-good">Всё под контролем — срочных действий нет.</span>
        ) : (
          parts.reduce<ReactNode[]>((acc, node, i) => {
            if (i > 0) acc.push(<span key={`sep-${i}`} style={{ color: 'var(--c-line-strong)', margin: '0 6px' }}>·</span>)
            acc.push(node)
            return acc
          }, [])
        )}
      </div>

      {/* Pills */}
      <div className="ai-cs-pills">
        <Link to="/app/tasks" className="ai-cs-pill">
          <Icon><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" /></Icon>
          Задачи
          {overdue.length > 0 && <span className="ai-cs-badge rose">{overdue.length}</span>}
        </Link>
        <Link to="/app/deals" className="ai-cs-pill">
          <Icon><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></Icon>
          Сделки
          {stale.length > 0 && <span className="ai-cs-badge amber">{stale.length}</span>}
        </Link>
        <Link to="/app/calendar" className="ai-cs-pill">
          <Icon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Icon>
          Показы
        </Link>
        {(onRefresh || onCreateDeal) && <div className="ai-cs-pill-sep" />}
        {onRefresh && (
          <button type="button" className="ai-cs-ic-btn" onClick={onRefresh} title="Обновить">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" />
            </svg>
          </button>
        )}
        {onCreateDeal && (
          <button type="button" className="ai-cs-create-btn" onClick={onCreateDeal}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
              strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Сделка
          </button>
        )}
      </div>
    </div>
  )
}

// ── KPI Cubes Row ──────────────────────────────────────────────────────────
function KpiCubesRow({ kpi, staleDealsCount, pipelineAmount }: {
  kpi: AnalyticsData['kpi'] | undefined
  staleDealsCount: number
  pipelineAmount: number
}) {
  const commission = fmtKpiMoney(kpi?.commissionMonth ?? 0)
  const pipeline = fmtKpiMoney(pipelineAmount)
  const thinking = kpi?.dealsInThinking ?? 0
  const stale = staleDealsCount

  const cubes: {
    id: string
    label: string
    val: string
    unit?: string
    helper: string
    icon: ReactNode
    variant?: string
  }[] = [
    {
      id: 'com',
      label: 'Комиссия',
      val: commission.val,
      unit: commission.unit,
      helper: 'за месяц',
      icon: <Icon className="h-3.5 w-3.5"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></Icon>,
      variant: 'kpi-accent',
    },
    {
      id: 'viewings',
      label: 'Показы',
      val: String(kpi?.viewingsWeek ?? 0),
      helper: 'за неделю',
      icon: <Icon className="h-3.5 w-3.5"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Icon>,
    },
    {
      id: 'active',
      label: 'Активные',
      val: String(kpi?.activeDeals ?? 0),
      helper: 'сделок в воронке',
      icon: <Icon className="h-3.5 w-3.5"><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></Icon>,
    },
    {
      id: 'thinking',
      label: 'Думают',
      val: String(thinking),
      helper: 'нужен follow-up',
      icon: <Icon className="h-3.5 w-3.5"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></Icon>,
    },
    {
      id: 'stale',
      label: 'Застряли',
      val: stale > 0 ? String(stale) : '—',
      helper: stale > 0 ? '5+ дней без движения' : 'всё двигается',
      icon: <Icon className="h-3.5 w-3.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><path d="M12 9v4M12 17h.01" /></Icon>,
      variant: stale > 0 ? 'kpi-amber' : undefined,
    },
    {
      id: 'pipeline',
      label: 'Потенциал',
      val: pipeline.val,
      unit: pipeline.unit,
      helper: 'в активной воронке',
      icon: <Icon className="h-3.5 w-3.5"><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></Icon>,
    },
  ]

  return (
    <div className="dash-kpi-grid">
      {cubes.map(cube => (
        <div key={cube.id} className={`dash-kpi-card${cube.variant ? ` ${cube.variant}` : ''}`}>
          <div className={`dash-kpi-icon${cube.variant === 'kpi-accent' ? ' !text-[var(--c-accent)] !bg-[var(--c-accent-soft)] !border-transparent' : ''}`}>{cube.icon}</div>
          <div className="dash-kpi-label">{cube.label}</div>
          <div>
            <span className="dash-kpi-value">{cube.val}</span>
            {cube.unit && <span className="dash-kpi-unit">{cube.unit}</span>}
          </div>
          <div className="dash-kpi-helper">{cube.helper}</div>
        </div>
      ))}
    </div>
  )
}

// ── Funnel Mini Kanban ─────────────────────────────────────────────────────
function FunnelMiniKanban({
  deals,
  onOpenDeal,
  onMoveDeal,
}: {
  deals: Deal[]
  onOpenDeal: (deal: Deal) => void
  onMoveDeal: (dealId: string, targetStatus: DealStatus) => void
}) {
  const activeDeals = deals.filter(d => !['closed', 'cancelled'].includes(d.status))
  const totalAmount = activeDeals.reduce((sum, d) => sum + d.amount, 0)
  const MAX_CARDS = 4

  const dealDraggedId = useRef<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overStatus, setOverStatus] = useState<DealStatus | null>(null)

  function handleDealDragStart(dealId: string, e: React.DragEvent) {
    e.stopPropagation()
    dealDraggedId.current = dealId
    setDraggingId(dealId)
    e.dataTransfer.effectAllowed = 'move'
  }
  function handleDealDragEnd() {
    dealDraggedId.current = null
    setDraggingId(null)
    setOverStatus(null)
  }
  function handleColumnDragOver(status: DealStatus, e: React.DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    setOverStatus(status)
  }
  function handleColumnDragLeave(status: DealStatus) {
    setOverStatus(prev => (prev === status ? null : prev))
  }
  function handleColumnDrop(status: DealStatus, e: React.DragEvent) {
    e.stopPropagation()
    const id = dealDraggedId.current
    dealDraggedId.current = null
    setDraggingId(null)
    setOverStatus(null)
    if (id) onMoveDeal(id, status)
  }

  return (
    <div className="dash-liquid-card">
      <CHead
        title="Активная воронка"
        sub={`${activeDeals.length} сделок · ${formatMoney(totalAmount)}`}
        action={
          <Link to="/app/deals" className="text-[12px] font-medium whitespace-nowrap" style={{ color: 'var(--c-accent)' }}>
            К сделкам →
          </Link>
        }
      />
      {activeDeals.length === 0 ? (
        <CEmpty title="Нет активных сделок" text="Создай первую сделку — она появится здесь." />
      ) : (
        <div
          className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-3 md:overflow-visible md:pb-0"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          {FUNNEL_COLS.map(col => {
            const allColDeals = activeDeals.filter(d => d.status === col.key)
            const colDeals = allColDeals.slice(0, MAX_CARDS)
            const moreCount = allColDeals.length - MAX_CARDS
            const isOver = overStatus === col.key
            const colSum = allColDeals.reduce((s, d) => s + d.amount, 0)

            return (
              <div
                key={col.key}
                className={`mk-col shrink-0 flex flex-col${isOver ? ' is-over' : ''}`}
                onDragOver={(e) => handleColumnDragOver(col.key, e)}
                onDragLeave={() => handleColumnDragLeave(col.key)}
                onDrop={(e) => handleColumnDrop(col.key, e)}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--c-ink-2)' }}>
                    <span className="h-[5px] w-[5px] rounded-full shrink-0" style={{ background: col.dotColor }} />
                    {col.label}
                  </span>
                  <div className="text-right">
                    <span className="font-mono-ui text-[10px] rounded-[4px] px-1.5 py-0.5"
                      style={{ color: 'var(--c-muted-2)', background: 'var(--c-surface-2)' }}>
                      {allColDeals.length}
                    </span>
                    {colSum > 0 && (
                      <div className="font-mono-ui text-[9px] mt-0.5" style={{ color: 'var(--c-muted)' }}>
                        {formatMoney(colSum)}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 flex-1">
                  {colDeals.length === 0 ? (
                    <div
                      className="flex-1 rounded-[7px] border border-dashed py-5 text-center text-[10.5px] transition-colors"
                      style={{
                        borderColor: isOver ? 'var(--c-accent)' : 'var(--c-line)',
                        background: isOver ? 'var(--c-accent-soft)' : 'transparent',
                        color: isOver ? 'var(--c-accent)' : 'var(--c-muted-2)',
                      }}
                    >
                      {isOver ? '↓ Переместить сюда' : '—'}
                    </div>
                  ) : (
                    <>
                      {colDeals.map(deal => (
                        <button
                          key={deal.id}
                          type="button"
                          draggable
                          onDragStart={(e) => handleDealDragStart(deal.id, e)}
                          onDragEnd={handleDealDragEnd}
                          onClick={() => onOpenDeal(deal)}
                          className={`mk-card text-left w-full cursor-grab active:cursor-grabbing${draggingId === deal.id ? ' is-dragging' : ''}`}
                          style={{ userSelect: 'none' }}
                        >
                          <div className="text-[11.5px] font-medium leading-tight" style={{ color: 'var(--c-ink)' }}>
                            {deal.title || `${DEAL_TYPE_LABELS[deal.dealType]} · ${deal.client?.fullName?.split(' ').slice(-1)[0] ?? 'клиент'}`}
                          </div>
                          {deal.property?.address ? (
                            <div className="mt-0.5 text-[10px] truncate" style={{ color: 'var(--c-muted-2)' }}>{deal.property.address}</div>
                          ) : deal.client?.fullName ? (
                            <div className="mt-0.5 text-[10px] truncate" style={{ color: 'var(--c-muted-2)' }}>{deal.client.fullName}</div>
                          ) : null}
                          <div className="mt-1.5 flex items-center justify-between">
                            <span className="font-mono-ui text-[11px] font-semibold" style={{ color: 'var(--c-ink)' }}>
                              {formatMoney(deal.amount)}
                            </span>
                            {deal.updatedAt && daysSinceDate(deal.updatedAt) >= 5 ? (
                              <span className="font-mono-ui text-[9.5px] font-medium px-1 py-0.5 rounded-[4px]"
                                style={{ color: 'var(--c-amber)', background: 'var(--c-amber-soft)' }}>
                                {daysSinceDate(deal.updatedAt)}д
                              </span>
                            ) : null}
                          </div>
                        </button>
                      ))}
                      {moreCount > 0 && (
                        <Link to="/app/deals"
                          className="text-center text-[10.5px] font-medium py-1.5 rounded-[7px] transition-colors"
                          style={{ color: 'var(--c-accent)', background: 'var(--c-accent-soft)' }}>
                          + {moreCount} ещё
                        </Link>
                      )}
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Tasks List ─────────────────────────────────────────────────────────────
function CTasksList({ tasks, onToggle, onOpen }: {
  tasks: Task[]
  onToggle: (task: Task) => void
  onOpen?: (task: Task) => void
}) {
  if (tasks.length === 0) {
    return <CEmpty title="Нет задач на сегодня" text="Задачи с дедлайном появятся здесь." />
  }
  return (
    <div className="dlr-list">
      {tasks.map(task => {
        const overdue = isTaskOverdue(task)
        const done = task.status === 'done'
        const priority = (task as Task & { priority?: string }).priority
        return (
          <div
            key={task.id}
            className={`dlr dlr-task${overdue ? ' overdue' : ''}`}
            data-priority={!overdue ? priority : undefined}
            onClick={() => onOpen?.(task)}
          >
            <button
              type="button"
              onClick={e => { e.stopPropagation(); onToggle(task) }}
              className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] transition-colors"
              style={{
                border: done ? '1.5px solid var(--c-accent)' : '1.5px solid var(--c-line-strong)',
                background: done ? 'var(--c-accent)' : 'transparent',
              }}
              aria-label={done ? 'Вернуть задачу' : 'Выполнить задачу'}
            >
              {done ? (
                <svg viewBox="0 0 12 12" className="h-full w-full" aria-hidden="true">
                  <path d="M2.5 6L5 8.5L9.5 3.5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : null}
            </button>
            <div className="min-w-0">
              <span
                className={`block text-[12.5px] font-medium leading-snug ${done ? 'line-through' : ''}`}
                style={{ color: done ? 'var(--c-muted-2)' : 'var(--c-ink)' }}
              >
                {task.title}
              </span>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {overdue ? (
                  <span className="font-mono-ui text-[9.5px] font-semibold px-1.5 py-px rounded-[4px]"
                    style={{ color: 'var(--c-rose)', background: 'var(--c-rose-soft)' }}>Просрочено</span>
                ) : priority === 'high' ? (
                  <span className="font-mono-ui text-[9.5px] font-semibold px-1.5 py-px rounded-[4px]"
                    style={{ color: 'var(--c-rose)', background: 'var(--c-rose-soft)' }}>Срочно</span>
                ) : priority === 'medium' ? (
                  <span className="font-mono-ui text-[9.5px] font-semibold px-1.5 py-px rounded-[4px]"
                    style={{ color: 'var(--c-amber)', background: 'var(--c-amber-soft)' }}>Важно</span>
                ) : null}
                <span className="font-mono-ui text-[10px]" style={{ color: 'var(--c-muted-2)' }}>
                  {formatTaskDue(task.dueAt)}
                </span>
                {task.client ? (
                  <span
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--c-accent)' }}
                    onClick={e => e.stopPropagation()}
                  >
                    {task.client.fullName}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Showings Card ──────────────────────────────────────────────────────────
function ShowingsCard({ showings, onOpen }: { showings: ExtendedShowing[]; onOpen: (s: ExtendedShowing) => void }) {
  const todayS = showings.filter(s => isToday(s.scheduledAt))
  const tomS = showings.filter(s => isTomorrow(s.scheduledAt))
  const all = [...todayS, ...tomS].slice(0, 4)
  const subParts: string[] = []
  if (todayS.length > 0) subParts.push(`${todayS.length} сегодня`)
  if (tomS.length > 0) subParts.push(`${tomS.length} завтра`)

  return (
    <div className="dash-liquid-card">
      <CHead
        title="Показы · скоро"
        sub={subParts.length > 0 ? subParts.join(' · ') : 'нет ближайших'}
        action={
          <Link to="/app/deals" className="text-[12px] font-medium" style={{ color: 'var(--c-accent)' }}>
            Все →
          </Link>
        }
      />
      {all.length === 0 ? (
        <CEmpty title="Нет ближайших показов" text="Показы из сделок появятся здесь." />
      ) : (
        <div className="dlr-list">
          {all.map(showing => {
            const isTodays = isToday(showing.scheduledAt)
            const timeStr = new Date(showing.scheduledAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
            return (
              <button
                key={showing.id}
                type="button"
                onClick={() => onOpen(showing)}
                className="dlr dlr-showing"
                style={{ border: 'none', textAlign: 'left', width: '100%' }}
              >
                <div className="rounded-[7px] py-1.5 px-2 text-center" style={{ background: 'var(--c-accent-soft)' }}>
                  <div className="num text-[13.5px] font-bold leading-none" style={{ color: 'var(--c-accent)' }}>{timeStr}</div>
                  <div className="mt-0.5 font-mono-ui text-[9px] uppercase tracking-[0.06em]" style={{ color: 'var(--c-accent)' }}>
                    {isTodays ? 'Сег' : 'Завт'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-medium" style={{ color: 'var(--c-ink)' }}>
                    {showing.deal.title || `${DEAL_TYPE_LABELS[showing.deal.dealType]} · ${showing.deal.client?.fullName?.split(' ').slice(-1)[0] ?? 'клиент'}`}
                  </div>
                  {showing.deal.client?.fullName ? (
                    <div className="mt-0.5 truncate font-mono-ui text-[10.5px]" style={{ color: 'var(--c-muted-2)' }}>
                      {showing.deal.client.fullName}
                    </div>
                  ) : null}
                </div>
                <CBadge variant={statusToBadge(showing.deal.status)}>
                  <span className="h-[4.5px] w-[4.5px] rounded-full bg-current" />
                  {DEAL_STATUS_LABELS[showing.deal.status]}
                </CBadge>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Onboarding Card ────────────────────────────────────────────────────────
// Auto-shows on an empty account (no deals AND no tasks) UNLESS the user has
// dismissed it. Dismissal is sticky via localStorage so power users who briefly
// have an empty workspace (e.g. after a cleanup) don't keep seeing it.
const ONBOARDING_SEEN_KEY = 'comisio.onboarding.seen.v1'

function OnboardingCard({ onCreateDeal, onDismiss }: { onCreateDeal: () => void; onDismiss: () => void }) {
  // Three primary first-actions per FLOW-FIX-1C spec. Telegram first because it's
  // the highest-leverage step (it backfills clients/deals automatically afterwards).
  const steps: { label: string; sub: string; href?: string; action?: () => void }[] = [
    {
      label: 'Подключите Telegram-бота',
      sub: 'Заявки из сообщений будут попадать в CRM.',
      href: '/app/integrations',
    },
    {
      label: 'Добавьте первого клиента',
      sub: 'Сохраните контакт, бюджет и потребность.',
      href: '/app/dashboard/clients/new',
    },
    {
      label: 'Создайте первую сделку',
      sub: 'Ведите клиента по этапам и ставьте задачи.',
      action: onCreateDeal,
    },
  ]
  return (
    <div
      className="comisio-card col-span-12 relative"
      style={{ background: 'linear-gradient(135deg, var(--c-accent-soft) 0%, var(--c-surface) 60%)' }}
    >
      <div className="h-[3px] rounded-t-[14px] -mt-5 -mx-[22px] mb-4" style={{ background: 'linear-gradient(90deg, var(--c-accent), #818CF8)' }} />
      <button
        type="button"
        onClick={onDismiss}
        className="dash-onboarding-dismiss"
        aria-label="Скрыть подсказку"
        title="Скрыть подсказку"
      >
        ✕
      </button>
      <div className="flex items-center gap-3 mb-4 pr-8">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={{ background: 'var(--c-accent-soft)' }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" style={{ color: 'var(--c-accent)' }} aria-hidden="true">
            <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
          </svg>
        </div>
        <div>
          <h3 className="text-[14px] font-bold leading-tight" style={{ color: 'var(--c-ink)' }}>Добро пожаловать в Comisio</h3>
          <p className="mt-1 text-[12.5px] leading-snug" style={{ color: 'var(--c-muted)' }}>
            Начните с трёх простых шагов: подключите Telegram-бота, добавьте первого клиента и создайте первую сделку. После этого задачи, показы и события начнут собираться в единую рабочую картину.
          </p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map((step, i) => {
          const inner = (
            <div
              className="flex h-full items-start gap-2.5 rounded-[10px] border p-3 transition-all hover:-translate-y-px hover:shadow-sm"
              style={{ border: '1px solid var(--c-line-strong)', background: 'var(--c-surface)' }}
            >
              <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono-ui text-[10px] font-bold"
                style={{ background: 'var(--c-accent-soft)', color: 'var(--c-accent)' }}>
                {i + 1}
              </span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold" style={{ color: 'var(--c-ink)' }}>{step.label}</div>
                <div className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--c-muted)' }}>{step.sub}</div>
              </div>
            </div>
          )
          if (step.href) return <Link key={step.label} to={step.href}>{inner}</Link>
          return <button key={step.label} type="button" onClick={step.action} className="text-left">{inner}</button>
        })}
      </div>
    </div>
  )
}

// ── Recent Deals Card ──────────────────────────────────────────────────────
function RecentDealsCard({ deals, onOpen }: { deals: Deal[]; onOpen: (deal: Deal) => void }) {
  const headAction = (
    <Link to="/app/deals" className="text-[12px] font-medium whitespace-nowrap" style={{ color: 'var(--c-accent)' }}>
      Все →
    </Link>
  )
  if (deals.length === 0) {
    return (
      <div className="rdc-card" style={{ padding: '20px 22px' }}>
        <CHead title="Последние сделки" sub="нет обновлений" action={headAction} />
        <CEmpty title="Сделок пока нет" text="Создай первую сделку — она появится здесь." />
      </div>
    )
  }
  return (
    <div className="rdc-card" style={{ padding: '20px 22px 0' }}>
      <CHead title="Последние сделки" sub={`обновлено ${timeAgo(deals[0]?.updatedAt ?? new Date().toISOString())}`} action={headAction} />
      <div className="dlr-list" style={{ marginBottom: 12 }}>
        {deals.map(deal => (
          <button
            key={deal.id}
            type="button"
            onClick={() => onOpen(deal)}
            className="dlr dlr-deal"
            style={{ border: 'none', textAlign: 'left', width: '100%' }}
          >
            <div className="min-w-0 flex items-center gap-2.5">
              <div className="h-7 w-7 shrink-0 rounded-[6px]" style={{ background: 'linear-gradient(135deg, var(--c-surface-2), var(--c-accent-soft))' }} />
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-medium" style={{ color: 'var(--c-ink)' }}>
                  {deal.title || `${DEAL_TYPE_LABELS[deal.dealType]} · ${deal.client?.fullName ?? 'клиент'}`}
                </div>
                <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--c-muted-2)' }}>
                  {deal.property?.address ?? deal.client?.fullName ?? '—'}
                </div>
              </div>
            </div>
            <CBadge variant={statusToBadge(deal.status)}>
              <span className="h-[4.5px] w-[4.5px] rounded-full bg-current" />{DEAL_STATUS_LABELS[deal.status]}
            </CBadge>
            <div className="shrink-0 font-mono-ui text-[12.5px] font-semibold" style={{ color: 'var(--c-ink)' }}>
              {formatMoney(deal.amount)}
            </div>
          </button>
        ))}
      </div>
      <div className="rdc-footer" style={{ margin: '0 -22px' }}>
        <span className="font-mono-ui text-[10.5px]" style={{ color: 'var(--c-muted-2)' }}>Показано {deals.length}</span>
        <Link to="/app/deals" className="font-mono-ui text-[11px] font-medium" style={{ color: 'var(--c-accent)' }}>
          Открыть все →
        </Link>
      </div>
    </div>
  )
}

// ── New Leads Card ─────────────────────────────────────────────────────────
const CLIENT_STATUS_RU: Record<ClientStatus, string> = {
  Hot: 'Горячий', Warm: 'Тёплый', Cold: 'Холодный', Closed: 'Закрыт',
}
const CLIENT_STATUS_STYLE: Record<ClientStatus, { bg: string; text: string }> = {
  Hot:    { bg: 'var(--c-rose-soft)',   text: 'var(--c-rose)' },
  Warm:   { bg: 'var(--c-amber-soft)',  text: 'var(--c-amber)' },
  Cold:   { bg: 'var(--c-surface-2)',   text: 'var(--c-muted)' },
  Closed: { bg: 'var(--c-surface-2)',   text: 'var(--c-muted)' },
}
function leadsInitials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || 'К'
}
function NewLeadsCard({ clients, onOpenClient }: { clients: Client[]; onOpenClient: (c: Client) => void }) {
  const headAction = (
    <Link to="/app/dashboard/clients" className="text-[12px] font-medium" style={{ color: 'var(--c-accent)' }}>
      Все →
    </Link>
  )
  if (clients.length === 0) {
    return (
      <div className="nlc-card" style={{ padding: '20px 22px' }}>
        <CHead title="Новые лиды" action={headAction} />
        <CEmpty title="Лидов пока нет" text="Клиенты появятся здесь после добавления." />
      </div>
    )
  }
  return (
    <div className="nlc-card" style={{ padding: '20px 22px 0' }}>
      <CHead title="Новые лиды" sub={`${clients.length} клиентов`} action={headAction} />
      <div className="dlr-list" style={{ marginBottom: 12 }}>
        {clients.map((client) => {
          const phone = formatPhone(client.phone)
          const tgId = getTelegramId(client.phone, client.email)
          const contactHint = phone ?? (tgId ? 'Telegram' : null)
          const st = CLIENT_STATUS_STYLE[client.status]
          return (
            <button
              key={client.id}
              type="button"
              onClick={() => onOpenClient(client)}
              className="dlr dlr-lead"
              style={{ border: 'none', textAlign: 'left' }}
            >
              <div className="nlc-avatar">{leadsInitials(client.fullName)}</div>
              <div style={{ minWidth: 0 }}>
                <div className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--c-ink)' }}>
                  {client.fullName}
                </div>
                {contactHint && (
                  <div className="text-[11px] truncate" style={{ color: 'var(--c-muted-2)' }}>{contactHint}</div>
                )}
              </div>
              <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                <span className="nlc-status-badge" style={{ background: st.bg, color: st.text }}>
                  <span className="nlc-status-dot" style={{ background: st.text }} />
                  {CLIENT_STATUS_RU[client.status]}
                </span>
                <span className="text-[10.5px]" style={{ color: 'var(--c-muted-2)' }}>{timeAgo(client.createdAt)}</span>
              </div>
            </button>
          )
        })}
      </div>
      <div className="nlc-footer" style={{ margin: '0 -22px' }}>
        <span className="font-mono-ui text-[10.5px]" style={{ color: 'var(--c-muted-2)' }}>
          Показано {clients.length}
        </span>
        <Link to="/app/dashboard/clients" className="font-mono-ui text-[11px] font-medium" style={{ color: 'var(--c-accent)' }}>
          Открыть всех →
        </Link>
      </div>
    </div>
  )
}

// ── Main Dashboard Page ────────────────────────────────────────────────────
// FE-AI-TELEGRAM-CLARITY-1 — short, practical explanation of what the Telegram
// bot + AI assistant do and how AI Coins are charged, plus a connect CTA. Pure
// presentational: no API calls, no spend logic, no Telegram backend behavior.
function AiTelegramHint() {
  return (
    <div className="comisio-card" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <span
        aria-hidden="true"
        style={{ flexShrink: 0, width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: 9, background: 'var(--c-accent-soft)', color: 'var(--c-accent)' }}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.24 3.64 11.95c-.88-.25-.89-.86.2-1.3L19.83 4.6c.73-.33 1.43.18 1.15 1.3l-3.26 15.32c-.19.91-.74 1.13-1.5.71L12.5 17.7l-1.99 1.93c-.23.23-.42.42-.86.42z" />
        </svg>
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="text-[13px] font-bold" style={{ color: 'var(--c-ink)' }}>Telegram-бот и ИИ-ассистент</div>
        <p className="mt-1 text-[12px] leading-snug" style={{ color: 'var(--c-muted)' }}>
          Telegram-бот помогает разобрать заявки, объекты и задачи из сообщений. Быстрый разбор без ИИ — бесплатный. ИИ-коины списываются только когда используется реальный ИИ-анализ.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <Link to="/app/integrations" className="text-[12px] font-semibold" style={{ color: 'var(--c-accent)' }}>
            Подключить Telegram →
          </Link>
          <Link to="/app/settings" className="text-[12px] font-medium" style={{ color: 'var(--c-muted)' }}>
            Тариф и ИИ-коины
          </Link>
        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  // TASK-CREATE-MODAL-DASHBOARD-PARITY-1: host the create-task modal on the
  // dashboard tasks widget, reusing the same CreateTaskPanel + tasksApi.create
  // flow as TasksPage and the layout FAB (no new component, no API change).
  const [createTaskOpen, setCreateTaskOpen] = useState(false)
  const [taskModalClients, setTaskModalClients] = useState<Client[]>([])
  const [taskModalSaving, setTaskModalSaving] = useState(false)
  const [quickViewDeal, setQuickViewDeal] = useState<Deal | null>(null)
  const [quickViewShowing, setQuickViewShowing] = useState<ExtendedShowing | null>(null)
  const [quickViewClient, setQuickViewClient] = useState<Client | null>(null)
  const [quickViewTask, setQuickViewTask] = useState<Task | null>(null)
  const [blockOrder, setBlockOrder] = useState<BlockId[]>(loadBlockOrder)
  const [dragId, setDragId] = useState<BlockId | null>(null)
  const [dragOverId, setDragOverId] = useState<BlockId | null>(null)
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try { return localStorage.getItem(ONBOARDING_SEEN_KEY) === '1' } catch { return false }
  })

  function dismissOnboarding() {
    try { localStorage.setItem(ONBOARDING_SEEN_KEY, '1') } catch { /* localStorage disabled */ }
    setOnboardingDismissed(true)
  }

  useEffect(() => { void loadDashboard() }, [])

  async function loadDashboard() {
    setLoading(true); setError('')
    try {
      const [analyticsRes, dealsRes, tasksRes, clientsRes] = await Promise.allSettled([
        analyticsApi.getAll(),
        dealsApi.getAll(),
        tasksApi.getAll(),
        clientsApi.getAll({ limit: 10, sortBy: 'createdAt', sortOrder: 'desc' }),
      ])
      setAnalytics(analyticsRes.status === 'fulfilled' ? analyticsRes.value.data : emptyAnalytics())
      setDeals(dealsRes.status === 'fulfilled' ? dealsRes.value.data : [])
      setTasks(tasksRes.status === 'fulfilled' ? tasksRes.value : [])
      setClients(clientsRes.status === 'fulfilled' ? clientsRes.value.data.data : [])
      if (dealsRes.status === 'rejected' && tasksRes.status === 'rejected') {
        setError('Не удалось загрузить сделки и задачи. Попробуйте обновить страницу.')
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить dashboard'))
      setAnalytics(emptyAnalytics()); setDeals([]); setTasks([]); setClients([])
    } finally {
      setLoading(false)
    }
  }

  // ── Derived data ───────────────────────────────────────────────────────
  const recentDeals = useMemo(
    () => [...deals].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 4),
    [deals],
  )
  const todayTasks = useMemo(
    () => tasks
      .filter(t => t.title.trim().length > 1)
      .filter(t => t.status !== 'cancelled' && t.status !== 'done' && (!t.dueAt || isToday(t.dueAt) || isTaskOverdue(t)))
      .sort((a, b) => {
        if (!a.dueAt && !b.dueAt) return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        if (!a.dueAt) return 1; if (!b.dueAt) return -1
        return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
      })
      .slice(0, 5),
    [tasks],
  )
  const upcomingShowings = useMemo(() => {
    const now = new Date(); now.setHours(0, 0, 0, 0)
    return deals
      .flatMap((d): ExtendedShowing[] => d.showings.map(s => ({ ...s, deal: d })))
      .filter(s => s.result === 'planned' && new Date(s.scheduledAt) >= now)
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
      .slice(0, 6)
  }, [deals])

  const recentClients = useMemo(
    () => [...clients].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4),
    [clients],
  )

  const overdueTasks = tasks.filter(isTaskOverdue)
  const activeTasks = tasks.filter(t => t.status === 'open' || t.status === 'in_progress')
  const staleDealsCount = deals.filter(d => !['closed', 'cancelled'].includes(d.status) && daysSinceDate(d.updatedAt) >= 5).length
  const pipelineAmount = deals.filter(d => !['closed', 'cancelled'].includes(d.status)).reduce((sum, d) => sum + d.amount, 0)

  // ── Greeting ───────────────────────────────────────────────────────────
  const nameParts = user?.fullName?.trim().split(/\s+/).filter(Boolean) ?? []
  const firstName = nameParts.length >= 2
    ? nameParts[1]
    : (nameParts[0] || user?.email?.split('@')[0] || 'Пользователь')
  // ── Task toggle ────────────────────────────────────────────────────────
  async function toggleTask(task: Task) {
    try {
      const nextStatus = task.status === 'done' ? 'open' : 'done'
      const updated = await tasksApi.updateStatus(task.id, nextStatus)
      setTasks(prev => prev.map(item => item.id === task.id ? updated : item))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось обновить задачу'))
    }
  }

  // TASK-CREATE-MODAL-DASHBOARD-PARITY-1: open the dashboard create-task modal.
  // Lazy-fetch the full client list on first open (the dashboard `clients` state
  // only holds the 10 most recent for the leads card).
  async function openCreateTaskModal() {
    setCreateTaskOpen(true)
    if (taskModalClients.length === 0) {
      try {
        const res = await clientsApi.getAll({ limit: 100, sortBy: 'fullName', sortOrder: 'asc' })
        setTaskModalClients(res.data.data)
      } catch {
        /* can still create a task without linking a client */
      }
    }
  }

  // Same tasksApi.create payload as TasksPage — no API contract change. RE-THROWS
  // on error (we never catch the create) so CreateTaskPanel keeps the modal open
  // with an inline error + preserved values (parity with TasksPage). The list
  // refresh is isolated so a refresh failure never surfaces as a create error.
  async function createTaskFromDashboard(data: {
    title: string
    description: string
    priority: TaskPriority
    dueDate: string
    dueTime: string
    clientId: string
  }) {
    setTaskModalSaving(true)
    try {
      const dueAt = data.dueDate ? `${data.dueDate}T${data.dueTime || '00:00'}:00` : null
      await tasksApi.create({
        title: data.title,
        description: data.description,
        priority: data.priority,
        dueAt,
        clientId: data.clientId || null,
      })
      window.dispatchEvent(new Event('tasks-changed'))
      try {
        const fresh = await tasksApi.getAll()
        setTasks(fresh)
      } catch {
        /* list refresh is best-effort; the task was created successfully */
      }
    } finally {
      setTaskModalSaving(false)
    }
  }

  // ── Deal stage move (dashboard funnel) ────────────────────────────────
  async function moveDeal(dealId: string, targetStatus: DealStatus) {
    const deal = deals.find(d => d.id === dealId)
    if (!deal || deal.status === targetStatus) return
    setDeals(prev => prev.map(d => d.id === dealId ? { ...d, status: targetStatus } : d))
    try {
      const res = await dealsApi.patchStatus(dealId, targetStatus)
      setDeals(prev => prev.map(d => d.id === dealId ? res.data : d))
    } catch {
      setDeals(prev => prev.map(d => d.id === dealId ? deal : d))
      setError('Не удалось обновить этап сделки')
    }
  }

  // ── Drag-drop block handlers ───────────────────────────────────────────
  function onBlockDragStart(id: BlockId) { setDragId(id) }
  function onBlockDragOver(e: React.DragEvent, id: BlockId) {
    if (!dragId) return
    e.preventDefault()
    setDragOverId(id)
  }
  function onBlockDrop(id: BlockId) {
    if (!dragId || dragId === id) return
    setBlockOrder(prev => {
      const next = [...prev]
      const fi = next.indexOf(dragId)
      const ti = next.indexOf(id)
      next.splice(fi, 1)
      next.splice(ti, 0, dragId)
      try { localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(next)) } catch {}
      return next
    })
    setDragId(null); setDragOverId(null)
  }
  function onBlockDragEnd() { setDragId(null); setDragOverId(null) }

  return (
    <div className="relative overflow-x-hidden">
      {/* Dark mode atmosphere blobs */}
      <div className="dash-stage" aria-hidden="true"><span /><span /><span /></div>

      <div className="relative z-10 px-4 pb-10 pt-5 md:px-6 md:pt-6">

        {/* ── Compact greeting ──────────────────────────────────────── */}
        <div className="mb-4">
          <h1
            className="font-display text-[22px] font-bold leading-tight tracking-[-0.03em] sm:text-[26px]"
            style={{ color: 'var(--c-ink)' }}
          >
            Привет, {firstName}
          </h1>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 rounded-xl border px-4 py-3 text-[13px] font-semibold"
            style={{ border: '1px solid var(--c-rose-soft)', background: 'var(--c-rose-soft)', color: 'var(--c-rose)' }}>
            {error}
            <button type="button" onClick={loadDashboard} className="ml-3 underline font-medium">Повторить</button>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border py-28 text-center font-mono-ui text-[12.5px]"
            style={{ border: '1px solid var(--c-line)', background: 'var(--c-surface)', color: 'var(--c-muted)' }}>
            {t('dashboard.loadingData')}
          </div>
        ) : (
          <div className="space-y-3.5">

            {/* ── Onboarding (fresh account, not dismissed) ──────── */}
            {deals.length === 0 && tasks.length === 0 && !onboardingDismissed && (
              <div className="grid grid-cols-12">
                <OnboardingCard onCreateDeal={() => setCreateOpen(true)} onDismiss={dismissOnboarding} />
              </div>
            )}

            {/* ── Summary strip (non-AI computed "what matters" view) ── */}
            <AiCommandStrip tasks={tasks} deals={deals} showings={upcomingShowings} onRefresh={loadDashboard} onCreateDeal={() => setCreateOpen(true)} />

            {/* ── AI weekly report (the genuine cached AI surface) ───── */}
            <WeeklyReportWidget />

            {/* ── FE-AI-TELEGRAM-CLARITY-1: what Telegram/AI does + coin policy ── */}
            <AiTelegramHint />

            {/* ── KPI Cubes ────────────────────────────────────────── */}
            <KpiCubesRow
              kpi={analytics?.kpi}
              staleDealsCount={staleDealsCount}
              pipelineAmount={pipelineAmount}
            />

            {/* ── Draggable 12-col grid (4 blocks) ─────────────────── */}
            <p className="dash-mobile-hint" role="note">
              Перестановка блоков удобнее на компьютере. На телефоне блоки отображаются в оптимальном порядке.
            </p>
            <div className="grid grid-cols-12 gap-3.5">
              {blockOrder.map(id => {
                const isDragging = dragId === id
                const isOver = dragOverId === id && dragId !== id
                return (
                  <div
                    key={id}
                    /* DASHBOARD-ACTION-OVERLAP-FIX-1: `dash-grid-block` marker
                       so dashboard.css can reserve right-padding on the inner
                       `.dash-card-head` only inside draggable blocks. */
                    className={`dash-grid-block relative group ${BLOCK_SPANS[id]} transition-all duration-150 ${isDragging ? 'opacity-40 scale-[0.97]' : ''}`}
                    onDragOver={e => onBlockDragOver(e, id)}
                    onDrop={() => onBlockDrop(id)}
                    style={isOver ? { outline: '2px solid var(--c-accent)', outlineOffset: '4px', borderRadius: '18px' } : undefined}
                  >
                    {/* Drag grip — desktop only (HTML5 drag is unreliable on touch,
                        and group-hover does not fire on touch devices anyway).
                        MOBILE-FIX-1A (M5): made the desktop-only intent explicit. */}
                    <div
                      draggable
                      onDragStart={() => onBlockDragStart(id)}
                      onDragEnd={onBlockDragEnd}
                      className="hidden lg:block absolute top-2.5 right-2.5 z-20 cursor-grab rounded-[5px] p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                      style={{ color: 'var(--c-muted-2)', background: 'var(--c-surface)', border: '1px solid var(--c-line)' }}
                      title="Перетащить карточку"
                    >
                      <GripHandle />
                    </div>

                    {id === 'funnel' && (
                      <FunnelMiniKanban deals={deals} onOpenDeal={setQuickViewDeal} onMoveDeal={moveDeal} />
                    )}
                    {id === 'tasks' && (
                      <div className="dash-liquid-card h-full flex flex-col">
                        <CHead
                          title="Задачи на сегодня"
                          sub={`${activeTasks.length} активных · ${overdueTasks.length} просрочено`}
                          action={
                            <div className="flex items-center gap-3">
                              {/* TASK-CREATE-MODAL-DASHBOARD-PARITY-1: opens the same
                                  CreateTaskPanel flow as TasksPage / the FAB. */}
                              <button
                                type="button"
                                onClick={() => void openCreateTaskModal()}
                                className="text-[12px] font-medium"
                                style={{ color: 'var(--c-accent)' }}
                                title="Новая задача"
                              >
                                + Задача
                              </button>
                              <Link to="/app/tasks" className="text-[12px] font-medium" style={{ color: 'var(--c-accent)' }}>
                                Все →
                              </Link>
                            </div>
                          }
                        />
                        <CTasksList tasks={todayTasks} onToggle={toggleTask} onOpen={setQuickViewTask} />
                      </div>
                    )}
                    {id === 'leads' && <NewLeadsCard clients={recentClients} onOpenClient={setQuickViewClient} />}
                    {id === 'recent' && <RecentDealsCard deals={recentDeals} onOpen={setQuickViewDeal} />}
                    {id === 'showings' && <ShowingsCard showings={upcomingShowings} onOpen={setQuickViewShowing} />}
                  </div>
                )
              })}
            </div>

          </div>
        )}
      </div>

      {createOpen && (
        <CreateDealModal
          onClose={() => setCreateOpen(false)}
          onCreated={(deal) => {
            setCreateOpen(false)
            setDeals(prev => [deal, ...prev])
            void loadDashboard()
          }}
        />
      )}

      {/* TASK-CREATE-MODAL-DASHBOARD-PARITY-1: dashboard-hosted create-task modal,
          reusing the shared CreateTaskPanel. Independent of the layout FAB modal. */}
      {createTaskOpen && (
        <CreateTaskPanel
          clients={taskModalClients}
          saving={taskModalSaving}
          onCreate={createTaskFromDashboard}
          onClose={() => setCreateTaskOpen(false)}
        />
      )}

      {quickViewDeal && (
        <DealQuickView
          deal={quickViewDeal}
          onClose={() => setQuickViewDeal(null)}
        />
      )}

      {quickViewShowing && (
        <ShowingQuickView
          showing={quickViewShowing}
          onClose={() => setQuickViewShowing(null)}
          onUpdated={() => { setQuickViewShowing(null); void loadDashboard() }}
        />
      )}

      {quickViewClient && (
        <ClientQuickView
          client={quickViewClient}
          onClose={() => setQuickViewClient(null)}
        />
      )}

      {quickViewTask && (
        <TaskQuickView
          task={quickViewTask}
          onClose={() => setQuickViewTask(null)}
          onUpdated={(updated) => {
            setTasks(prev => prev.map(t => t.id === updated.id ? updated : t))
            setQuickViewTask(updated)
          }}
        />
      )}
    </div>
  )
}
