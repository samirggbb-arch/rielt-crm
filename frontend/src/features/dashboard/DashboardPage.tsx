import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { analyticsApi } from '@/api/analytics'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { tasksApi } from '@/api/tasks'
import { CreateDealModal } from '@/features/deals/pages/DealsKanbanPage'
import DealQuickView from '@/features/deals/components/DealQuickView'
import { useAuthStore } from '@/store/authStore'
import type { AnalyticsData } from '@/types/analytics'
import type { Deal, DealShowing, DealStatus } from '@/types/deal'
import type { Task } from '@/types/task'

// ── Types ──────────────────────────────────────────────────────────────────
type ExtendedShowing = DealShowing & { deal: Deal }
type BlockId = 'ai' | 'com' | 'funnel' | 'tasks' | 'recent' | 'showings'

// ── Draggable block registry ───────────────────────────────────────────────
const BLOCK_ORDER_KEY = 'comisio.dashboard.order.v1'
const DEFAULT_BLOCK_ORDER: BlockId[] = ['ai', 'com', 'funnel', 'tasks', 'recent', 'showings']
// lg = 1024px — layout shifts to 2-column at lg, not xl
const BLOCK_SPANS: Record<BlockId, string> = {
  ai:       'col-span-12 lg:col-span-7',
  com:      'col-span-12 lg:col-span-5',
  funnel:   'col-span-12 lg:col-span-8',
  tasks:    'col-span-12 lg:col-span-4',
  recent:   'col-span-12 lg:col-span-7',
  showings: 'col-span-12 lg:col-span-5',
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
function formatNumber(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits }).format(value)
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
  return (
    <div className="mb-4 flex items-start justify-between gap-2">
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
    <div className="rounded-xl border border-dashed py-8 text-center" style={{ borderColor: 'var(--c-line-2)', background: 'var(--c-surface-2)' }}>
      <p className="text-[12.5px] font-semibold" style={{ color: 'var(--c-ink)' }}>{title}</p>
      <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--c-muted)' }}>{text}</p>
    </div>
  )
}

type ChipTone = 'neutral' | 'rose' | 'amber' | 'blue'
function HeroChip({ children, tone = 'neutral', dot }: { children: ReactNode; tone?: ChipTone; dot?: boolean }) {
  const styles: Record<ChipTone, { color: string; bg: string; border: string }> = {
    neutral: { color: 'var(--c-ink-2)',  bg: 'var(--c-surface-2)',  border: 'var(--c-line)' },
    rose:    { color: 'var(--c-rose)',   bg: 'var(--c-rose-soft)',  border: 'rgba(239,68,68,0.22)' },
    amber:   { color: 'var(--c-amber)',  bg: 'var(--c-amber-soft)', border: 'rgba(245,158,11,0.22)' },
    blue:    { color: 'var(--c-accent)', bg: 'var(--c-accent-soft)', border: 'rgba(99,102,241,0.22)' },
  }
  const s = styles[tone]
  return (
    <span
      className="inline-flex items-center gap-[5px] rounded-full border px-2.5 py-[3px] text-[11px] font-semibold leading-none"
      style={{ color: s.color, background: s.bg, borderColor: s.border }}
    >
      {dot && <span className="h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: s.color }} />}
      {children}
    </span>
  )
}

// ── AI Summary Card ────────────────────────────────────────────────────────
function AiSummaryCard({ tasks, deals, showings }: { tasks: Task[]; deals: Deal[]; showings: ExtendedShowing[] }) {
  const overdue = tasks.filter(isTaskOverdue)
  const todayActive = tasks.filter(t => t.status !== 'done' && t.status !== 'cancelled' && t.dueAt && isToday(t.dueAt))
  const stale = deals.filter(d => !['closed', 'cancelled'].includes(d.status) && daysSinceDate(d.updatedAt) >= 5)
  const todayShowings = showings.filter(s => s.result === 'planned' && isToday(s.scheduledAt))
  const hasData = overdue.length > 0 || stale.length > 0 || todayShowings.length > 0 || todayActive.length > 0

  return (
    <div className="comisio-card ai-hero-card flex flex-col h-full">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="ai-mark flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[8px]"
          style={{ background: 'var(--c-accent-soft)', color: 'var(--c-accent)' }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
            <path d="M12 3L13.9 8.6L19.8 8.6L15 12.3L16.9 18L12 14.4L7.1 18L9 12.3L4.2 8.6L10.1 8.6L12 3Z" />
          </svg>
        </span>
        <span className="font-mono-ui text-[10px] font-medium uppercase tracking-[0.09em]" style={{ color: 'var(--c-accent)' }}>
          AI · что важно сегодня
        </span>
        <span className="ml-auto font-mono-ui text-[10px]" style={{ color: 'var(--c-muted-2)' }}>
          из ваших данных
        </span>
      </div>

      <div className="flex-1 space-y-2.5 text-[13.5px] leading-[1.55]" style={{ color: 'var(--c-ink-2)' }}>
        {!hasData ? (
          <p style={{ color: 'var(--c-muted)' }}>
            Пока нет срочных действий — новые лиды и задачи появятся здесь автоматически.
          </p>
        ) : (
          <>
            {overdue.length > 0 && (
              <p>
                <span className="font-semibold" style={{ color: 'var(--c-ink)' }}>
                  {overdue.length} {overdue.length === 1 ? 'задача просрочена' : overdue.length < 5 ? 'задачи просрочены' : 'задач просрочено'}
                </span>
                {' — '}<span style={{ color: 'var(--c-muted)' }}>нужно разобраться.</span>
              </p>
            )}
            {stale.length > 0 && (
              <p>
                <span style={{ color: 'var(--c-muted)' }}>Сделок без движения 5+ дней: </span>
                <span className="font-semibold" style={{ color: 'var(--c-ink)' }}>{stale.length}</span>
                <span style={{ color: 'var(--c-muted)' }}> — стоит позвонить клиентам.</span>
              </p>
            )}
            {todayShowings.length > 0 && (
              <p>
                <span className="font-semibold" style={{ color: 'var(--c-ink)' }}>
                  {todayShowings.length} {todayShowings.length === 1 ? 'показ' : todayShowings.length < 5 ? 'показа' : 'показов'} сегодня
                </span>
                {todayShowings[0]?.deal?.client?.fullName
                  ? <span style={{ color: 'var(--c-muted)' }}> · {todayShowings[0].deal.client.fullName}</span>
                  : null}
              </p>
            )}
            {todayActive.length > 0 && overdue.length === 0 && (
              <p>
                <span className="font-semibold" style={{ color: 'var(--c-ink)' }}>
                  {todayActive.length} {todayActive.length === 1 ? 'задача' : todayActive.length < 5 ? 'задачи' : 'задач'} на сегодня
                </span>
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-dashed pt-4" style={{ borderColor: 'var(--c-line-2)' }}>
        <Link to="/app/tasks" className="ai-pill inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors"
          style={{ border: '1px solid var(--c-line)', color: 'var(--c-ink-2)', background: 'rgba(255,255,255,0.04)' }}>
          <Icon><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" /></Icon>
          Задачи
          {overdue.length > 0 ? <span className="ml-0.5 font-mono-ui text-[9.5px] font-bold" style={{ color: 'var(--c-rose)' }}>{overdue.length}</span> : null}
        </Link>
        <Link to="/app/deals" className="ai-pill inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors"
          style={{ border: '1px solid var(--c-line)', color: 'var(--c-ink-2)', background: 'rgba(255,255,255,0.04)' }}>
          <Icon><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></Icon>
          Сделки
          {stale.length > 0 ? <span className="ml-0.5 font-mono-ui text-[9.5px] font-bold" style={{ color: 'var(--c-amber)' }}>{stale.length}</span> : null}
        </Link>
        {todayShowings.length > 0 && (
          <Link to="/app/calendar" className="ai-pill inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors"
            style={{ border: '1px solid var(--c-line)', color: 'var(--c-ink-2)', background: 'rgba(255,255,255,0.04)' }}>
            <Icon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Icon>
            Показы · {todayShowings.length}
          </Link>
        )}
      </div>
    </div>
  )
}

// ── Sparkline SVG ──────────────────────────────────────────────────────────
function Sparkline({ data }: { data: AnalyticsData['revenueChart'] }) {
  const max = Math.max(...data.map(d => d.revenue), 1)
  const W = 200; const H = 56
  const pts: [number, number][] = data.map((d, i) => [
    Math.round((i / Math.max(data.length - 1, 1)) * W),
    H - Math.max(4, Math.round((d.revenue / max) * (H - 6))),
  ])
  const linePath = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x},${y}`).join(' ')
  const areaPath = `${linePath} L ${W},${H} L 0,${H} Z`
  const last = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-14 w-full" aria-hidden="true">
      <defs>
        <linearGradient id="spkG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--c-accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--c-accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#spkG)" />
      <path d={linePath} fill="none" stroke="var(--c-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {last && <circle cx={last[0]} cy={last[1]} r="3.5" fill="var(--c-accent)" stroke="var(--c-surface)" strokeWidth="2" />}
    </svg>
  )
}

// ── Commission Card ────────────────────────────────────────────────────────
function CommissionCard({ kpi, revenueChart }: { kpi: AnalyticsData['kpi'] | undefined; revenueChart: AnalyticsData['revenueChart'] }) {
  const commission = kpi?.commissionMonth ?? 0
  const activeDeals = kpi?.activeDeals ?? 0
  const conversion = kpi?.conversion ?? 0
  const avgDays = kpi?.avgDays ?? 0
  const month = new Date().toLocaleDateString('ru-RU', { month: 'long' })
  const commissionK = commission === 0
    ? '—'
    : commission >= 1_000_000
      ? `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(commission / 1_000_000)}`
      : `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(commission / 1_000)}`
  const commissionUnit = commission === 0 ? '' : commission >= 1_000_000 ? 'млн ₽' : 'тыс ₽'

  return (
    <div className="comisio-card com-hero-card h-full overflow-hidden !p-0" style={{
      display: 'flex', flexDirection: 'column',
    }}>
      <div className="flex-1 p-[22px] relative z-10">
        <div className="mb-2 font-mono-ui text-[10px] uppercase tracking-[0.07em]" style={{ color: 'var(--c-muted-2)' }}>
          Комиссия · {month}
        </div>
        <div className="num font-display text-[52px] font-bold leading-none tracking-[-0.05em]" style={{ color: 'var(--c-ink)' }}>
          {commissionK}
          <span className="ml-2 text-[20px] font-medium" style={{ color: 'var(--c-muted)', fontFamily: 'Inter, sans-serif', letterSpacing: '-0.02em' }}>
            {commissionUnit}
          </span>
        </div>
        <div className="mt-4">
          <Sparkline data={revenueChart} />
        </div>
      </div>
      <div className="grid grid-cols-3 border-t" style={{ borderColor: 'var(--c-line)' }}>
        {[
          { label: 'Активные', value: formatNumber(activeDeals) },
          { label: 'Конверсия', value: `${formatNumber(conversion, 1)}%` },
          { label: 'Срок', value: avgDays > 0 ? `${formatNumber(avgDays)} д` : '—' },
        ].map((item, i) => (
          <div key={item.label} className={`px-4 pb-3 pt-3 ${i < 2 ? 'border-r' : ''}`} style={{ borderColor: 'var(--c-line)' }}>
            <div className="font-mono-ui text-[9.5px] uppercase tracking-[0.06em]" style={{ color: 'var(--c-muted-2)' }}>
              {item.label}
            </div>
            <div className="num mt-1.5 text-[22px] font-bold leading-none tracking-[-0.04em]" style={{ color: 'var(--c-ink)' }}>
              {item.value}
            </div>
          </div>
        ))}
      </div>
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

  // ── Deal-card drag state ─────────────────────────────────────────────────
  const dealDraggedId = useRef<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overStatus, setOverStatus] = useState<DealStatus | null>(null)

  function handleDealDragStart(dealId: string, e: React.DragEvent) {
    e.stopPropagation() // prevent block reorder from triggering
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
    e.stopPropagation() // don't let block-level dragOver fire
    e.dataTransfer.dropEffect = 'move'
    setOverStatus(status)
  }

  function handleColumnDragLeave(status: DealStatus) {
    setOverStatus(prev => (prev === status ? null : prev))
  }

  function handleColumnDrop(status: DealStatus, e: React.DragEvent) {
    e.stopPropagation() // prevent block-level drop handler
    const id = dealDraggedId.current
    dealDraggedId.current = null
    setDraggingId(null)
    setOverStatus(null)
    if (id) onMoveDeal(id, status)
  }

  return (
    <div className="comisio-card">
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
        /* Desktop: equal 3-col grid. Mobile: horizontal scroll with snap */
        <div
          className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-3 md:overflow-visible md:pb-0"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          {FUNNEL_COLS.map(col => {
            const allColDeals = activeDeals.filter(d => d.status === col.key)
            const colDeals = allColDeals.slice(0, MAX_CARDS)
            const moreCount = allColDeals.length - MAX_CARDS
            const isOver = overStatus === col.key

            return (
              <div
                key={col.key}
                className={`mk-col shrink-0 flex flex-col${isOver ? ' is-over' : ''}`}
                onDragOver={(e) => handleColumnDragOver(col.key, e)}
                onDragLeave={() => handleColumnDragLeave(col.key)}
                onDrop={(e) => handleColumnDrop(col.key, e)}
              >
                {/* Column header */}
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--c-ink-2)' }}>
                    <span className="h-[5px] w-[5px] rounded-full shrink-0" style={{ background: col.dotColor }} />
                    {col.label}
                  </span>
                  <span
                    className="font-mono-ui text-[10px] rounded-[4px] px-1.5 py-0.5"
                    style={{ color: 'var(--c-muted-2)', background: 'var(--c-surface-2)' }}
                  >
                    {allColDeals.length}
                  </span>
                </div>

                {/* Deal cards — always show drop zone */}
                <div className="flex flex-col gap-1.5 flex-1">
                  {colDeals.length === 0 ? (
                    <div
                      className="flex-1 rounded-[7px] border border-dashed py-5 text-center text-[10.5px]"
                      style={{ borderColor: isOver ? 'var(--c-accent)' : 'var(--c-line)', color: 'var(--c-muted-2)' }}
                    >
                      {isOver ? '↓ Отпустить здесь' : 'Пусто'}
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
                            <div className="mt-0.5 text-[10px] truncate" style={{ color: 'var(--c-muted-2)' }}>
                              {deal.property.address}
                            </div>
                          ) : deal.client?.fullName ? (
                            <div className="mt-0.5 text-[10px] truncate" style={{ color: 'var(--c-muted-2)' }}>
                              {deal.client.fullName}
                            </div>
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
                        <Link
                          to="/app/deals"
                          className="text-center text-[10.5px] font-medium py-1.5 rounded-[7px] transition-colors"
                          style={{ color: 'var(--c-accent)', background: 'var(--c-accent-soft)' }}
                        >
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

// ── Comisio Tasks List ─────────────────────────────────────────────────────
function CTasksList({ tasks, onToggle }: { tasks: Task[]; onToggle: (task: Task) => void }) {
  if (tasks.length === 0) {
    return <CEmpty title="Нет задач на сегодня" text="Задачи с дедлайном появятся здесь." />
  }
  return (
    <div className="space-y-2">
      {tasks.map(task => {
        const overdue = isTaskOverdue(task)
        const done = task.status === 'done'
        return (
          <div key={task.id} className={`c-task${overdue ? ' overdue' : ''}`}>
            <button
              type="button"
              onClick={() => onToggle(task)}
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
              <Link
                to="/app/tasks"
                className={`block text-[12.5px] font-medium leading-snug ${done ? 'line-through' : ''}`}
                style={{ color: done ? 'var(--c-muted-2)' : 'var(--c-ink)' }}
              >
                {task.title}
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {overdue ? (
                  <CBadge variant="hot"><span className="h-[5px] w-[5px] rounded-full bg-current" />Просрочено</CBadge>
                ) : null}
                <span className="font-mono-ui text-[10px]" style={{ color: 'var(--c-muted-2)' }}>
                  {formatTaskDue(task.dueAt)}
                </span>
                {task.client ? (
                  <Link to={`/app/clients/${task.client.id}`} className="text-[11px] font-medium" style={{ color: 'var(--c-accent)' }}>
                    {task.client.fullName}
                  </Link>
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
function ShowingsCard({ showings }: { showings: ExtendedShowing[] }) {
  const todayS = showings.filter(s => isToday(s.scheduledAt))
  const tomS = showings.filter(s => isTomorrow(s.scheduledAt))
  const all = [...todayS, ...tomS].slice(0, 5)
  const subParts: string[] = []
  if (todayS.length > 0) subParts.push(`${todayS.length} сегодня`)
  if (tomS.length > 0) subParts.push(`${tomS.length} завтра`)

  return (
    <div className="comisio-card">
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
        <div className="space-y-2">
          {all.map(showing => {
            const isTodays = isToday(showing.scheduledAt)
            const timeStr = new Date(showing.scheduledAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
            return (
              <Link key={showing.id} to={`/app/deals/${showing.deal.id}`} className="showing-row">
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
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Onboarding Card ────────────────────────────────────────────────────────
function OnboardingCard({ onCreateDeal }: { onCreateDeal: () => void }) {
  const steps: { label: string; sub: string; href?: string; action?: () => void }[] = [
    { label: 'Добавьте клиента', sub: 'Создайте первую карточку контакта', href: '/app/dashboard/clients/new' },
    { label: 'Добавьте объект', sub: 'Недвижимость для аренды или продажи', href: '/app/properties/new' },
    { label: 'Откройте сделку', sub: 'Свяжите клиента, объект и этап', action: onCreateDeal },
    { label: 'Подключите Telegram', sub: 'Получайте уведомления в мессенджере', href: '/app/integrations' },
  ]
  return (
    <div
      className="comisio-card col-span-12"
      style={{ background: 'linear-gradient(135deg, var(--c-accent-soft) 0%, var(--c-surface) 60%)' }}
    >
      <div className="h-[3px] rounded-t-[14px] -mt-5 -mx-[22px] mb-4" style={{ background: 'linear-gradient(90deg, var(--c-accent), #818CF8)' }} />
      <div className="flex items-center gap-3 mb-4">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={{ background: 'var(--c-accent-soft)' }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" style={{ color: 'var(--c-accent)' }} aria-hidden="true">
            <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
          </svg>
        </div>
        <div>
          <h3 className="text-[14px] font-bold leading-tight" style={{ color: 'var(--c-ink)' }}>Добро пожаловать в Comisio</h3>
          <p className="text-[12px]" style={{ color: 'var(--c-muted)' }}>Начните с 4 простых шагов</p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, i) => {
          const inner = (
            <div
              className="flex items-start gap-2.5 rounded-[10px] border p-3 transition-all hover:-translate-y-px hover:shadow-sm"
              style={{ border: '1px solid var(--c-line-strong)', background: 'var(--c-surface)' }}
            >
              <span
                className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono-ui text-[10px] font-bold"
                style={{ background: 'var(--c-accent-soft)', color: 'var(--c-accent)' }}
              >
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
function RecentDealsCard({ deals }: { deals: Deal[] }) {
  const tableStyle = {
    background: 'var(--c-surface)', border: '1px solid var(--c-line)',
    borderRadius: '16px', overflow: 'hidden', boxShadow: 'var(--c-shadow-sm)',
  }
  const headAction = (
    <Link to="/app/deals" className="text-[12px] font-medium whitespace-nowrap" style={{ color: 'var(--c-accent)' }}>
      Все →
    </Link>
  )
  if (deals.length === 0) {
    return (
      <div style={tableStyle} className="p-[22px]">
        <CHead title="Последние сделки" sub="нет обновлений" action={headAction} />
        <CEmpty title="Сделок пока нет" text="Создай первую сделку — она появится здесь." />
      </div>
    )
  }
  return (
    <div style={tableStyle}>
      <div style={{ padding: '20px 22px 0' }}>
        <CHead title="Последние сделки" sub={`обновлено ${timeAgo(deals[0]?.updatedAt ?? new Date().toISOString())}`} action={headAction} />
      </div>
      {/* Mobile */}
      <div className="md:hidden divide-y" style={{ borderColor: 'var(--c-line)' }}>
        {deals.map(deal => (
          <Link key={deal.id} to={`/app/deals/${deal.id}`} className="flex items-center gap-3 px-[22px] py-3">
            <div className="h-7 w-7 shrink-0 rounded-[6px]" style={{ background: 'linear-gradient(135deg, var(--c-surface-2), var(--c-accent-soft))' }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] font-medium" style={{ color: 'var(--c-ink)' }}>
                {deal.title || `${DEAL_TYPE_LABELS[deal.dealType]} · ${deal.client?.fullName ?? 'клиент'}`}
              </div>
              <div className="mt-0.5 text-[11px]" style={{ color: 'var(--c-muted-2)' }}>{deal.client?.fullName ?? '—'}</div>
            </div>
            <div className="shrink-0 text-right">
              <CBadge variant={statusToBadge(deal.status)}>
                <span className="h-[4.5px] w-[4.5px] rounded-full bg-current" />{DEAL_STATUS_LABELS[deal.status]}
              </CBadge>
              <div className="mt-1 font-mono-ui text-[12px] font-semibold" style={{ color: 'var(--c-ink)' }}>{formatMoney(deal.amount)}</div>
            </div>
          </Link>
        ))}
      </div>
      {/* Desktop */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--c-line)', background: 'var(--c-surface-2)' }}>
              {['Объект', 'Клиент', 'Статус', 'Сумма'].map((h, i) => (
                <th key={h} className="px-3 py-[9px] font-mono-ui text-left text-[10px] uppercase tracking-[0.07em]"
                  style={{ color: 'var(--c-muted-2)', textAlign: i === 3 ? 'right' : 'left' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {deals.map((deal, idx) => (
              <tr key={deal.id} style={{ borderBottom: idx < deals.length - 1 ? '1px solid var(--c-line)' : 'none' }}>
                <td className="px-3 py-[11px]">
                  <Link to={`/app/deals/${deal.id}`} className="flex items-center gap-2.5">
                    <div className="h-7 w-7 shrink-0 rounded-[6px]" style={{ background: 'linear-gradient(135deg, var(--c-surface-2), var(--c-accent-soft))' }} />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium" style={{ color: 'var(--c-ink)' }}>
                        {deal.title || `${DEAL_TYPE_LABELS[deal.dealType]} · ${deal.client?.fullName ?? 'клиент'}`}
                      </div>
                      {deal.property?.address ? (
                        <div className="text-[10.5px]" style={{ color: 'var(--c-muted-2)' }}>{deal.property.address}</div>
                      ) : null}
                    </div>
                  </Link>
                </td>
                <td className="px-3 py-[11px] text-[12.5px]" style={{ color: 'var(--c-ink-2)' }}>
                  {deal.client?.fullName ?? '—'}
                </td>
                <td className="px-3 py-[11px]">
                  <CBadge variant={statusToBadge(deal.status)}>
                    <span className="h-[4.5px] w-[4.5px] rounded-full bg-current" />
                    {DEAL_STATUS_LABELS[deal.status]}
                  </CBadge>
                </td>
                <td className="px-3 py-[11px] text-right font-mono-ui text-[12.5px] font-semibold" style={{ color: 'var(--c-ink)' }}>
                  {formatMoney(deal.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t px-[22px] py-3" style={{ borderColor: 'var(--c-line)', background: 'var(--c-surface-2)' }}>
        <span className="font-mono-ui text-[10.5px]" style={{ color: 'var(--c-muted-2)' }}>Показано {deals.length}</span>
        <Link to="/app/deals" className="font-mono-ui text-[11px] font-medium" style={{ color: 'var(--c-accent)' }}>
          Открыть все →
        </Link>
      </div>
    </div>
  )
}

// ── Main Dashboard Page ────────────────────────────────────────────────────
export default function DashboardPage() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [quickViewDeal, setQuickViewDeal] = useState<Deal | null>(null)
  const [blockOrder, setBlockOrder] = useState<BlockId[]>(loadBlockOrder)
  const [dragId, setDragId] = useState<BlockId | null>(null)
  const [dragOverId, setDragOverId] = useState<BlockId | null>(null)

  useEffect(() => { void loadDashboard() }, [])

  async function loadDashboard() {
    setLoading(true); setError('')
    try {
      const [analyticsRes, dealsRes, tasksRes] = await Promise.allSettled([
        analyticsApi.getAll(),
        dealsApi.getAll(),
        tasksApi.getAll(),
      ])
      setAnalytics(analyticsRes.status === 'fulfilled' ? analyticsRes.value.data : emptyAnalytics())
      setDeals(dealsRes.status === 'fulfilled' ? dealsRes.value.data : [])
      setTasks(tasksRes.status === 'fulfilled' ? tasksRes.value : [])
      if (dealsRes.status === 'rejected' && tasksRes.status === 'rejected') {
        setError('Не удалось загрузить сделки и задачи. Попробуйте обновить страницу.')
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить dashboard'))
      setAnalytics(emptyAnalytics()); setDeals([]); setTasks([])
    } finally {
      setLoading(false)
    }
  }

  // ── Derived data ───────────────────────────────────────────────────────
  const recentDeals = useMemo(
    () => [...deals].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 5),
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

  const overdueTasks = tasks.filter(isTaskOverdue)
  const activeTasks = tasks.filter(t => t.status === 'open' || t.status === 'in_progress')
  const todayShowings = upcomingShowings.filter(s => isToday(s.scheduledAt))
  const staleDealsCount = deals.filter(d => !['closed', 'cancelled'].includes(d.status) && daysSinceDate(d.updatedAt) >= 5).length
  const activeDealsCount = deals.filter(d => !['closed', 'cancelled'].includes(d.status)).length
  const pipelineAmount = deals.filter(d => !['closed', 'cancelled'].includes(d.status)).reduce((sum, d) => sum + d.amount, 0)

  // ── Greeting: Russian convention — fullName is "Фамилия Имя", use index 1
  const nameParts = user?.fullName?.trim().split(/\s+/).filter(Boolean) ?? []
  const firstName = nameParts.length >= 2
    ? nameParts[1]
    : (nameParts[0] || user?.email?.split('@')[0] || 'Пользователь')
  const todayDate = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })

  // ── Hero subtitle ────────────────────────────────────────────────────────
  const summaryParts: string[] = []
  if (activeTasks.length > 0) {
    const n = activeTasks.length
    summaryParts.push(`${n} ${n === 1 ? 'задача' : n < 5 ? 'задачи' : 'задач'}`)
  }
  if (todayShowings.length > 0) {
    const n = todayShowings.length
    summaryParts.push(`${n} ${n === 1 ? 'показ' : n < 5 ? 'показа' : 'показов'} сегодня`)
  }
  if (staleDealsCount > 0) summaryParts.push(`${staleDealsCount} сделок без движения`)
  const summaryText = summaryParts.length > 0
    ? 'Сегодня: ' + summaryParts.join(' · ')
    : 'Нет срочных задач'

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
    if (!dragId) return // only handle block-level drags, not deal-card drags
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
        {/* ── Page head ───────────────────────────────────────────── */}
        <div className="mb-4">
          {/* Top row: greeting + actions */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono-ui text-[10px] uppercase tracking-[0.08em]" style={{ color: 'var(--c-muted-2)' }}>
                {todayDate}
              </p>
              <h1 className="mt-0.5 font-display text-[24px] font-bold leading-tight tracking-[-0.03em] sm:text-[28px]"
                style={{ color: 'var(--c-ink)' }}>
                Привет, {firstName}
              </h1>
              <p className="mt-1 text-[12.5px]" style={{ color: 'var(--c-muted)' }}>
                {summaryText}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={loadDashboard}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-[9px] border px-3.5 text-[12.5px] font-medium transition-colors"
                style={{ border: '1px solid var(--c-line-2)', background: 'rgba(255,255,255,0.04)', color: 'var(--c-ink-2)' }}
              >
                <Icon><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></Icon>
                {t('common.refresh')}
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-[9px] px-3.5 text-[12.5px] font-medium text-white transition-all hover:-translate-y-px"
                style={{ background: 'linear-gradient(180deg, var(--c-accent), #6366F1)', boxShadow: '0 4px 14px -4px var(--c-accent-glow), inset 0 1px 0 rgba(255,255,255,0.18)' }}
              >
                <Icon><path d="M12 5v14M5 12h14" /></Icon>
                {t('deals.add')}
              </button>
            </div>
          </div>

          {/* Summary chips — real data only, hidden when empty */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {overdueTasks.length > 0 && (
              <HeroChip tone="rose" dot>Просрочено: {overdueTasks.length}</HeroChip>
            )}
            {activeTasks.length > 0 && (
              <HeroChip tone="neutral">
                {activeTasks.length} {activeTasks.length === 1 ? 'задача' : activeTasks.length < 5 ? 'задачи' : 'задач'}
              </HeroChip>
            )}
            {todayShowings.length > 0 && (
              <HeroChip tone="blue" dot>
                {todayShowings.length} {todayShowings.length === 1 ? 'показ' : todayShowings.length < 5 ? 'показа' : 'показов'} сегодня
              </HeroChip>
            )}
            {activeDealsCount > 0 && (
              <HeroChip tone="neutral">Сделки: {activeDealsCount}</HeroChip>
            )}
            {staleDealsCount > 0 && (
              <HeroChip tone="amber" dot>Без движения: {staleDealsCount}</HeroChip>
            )}
            {pipelineAmount > 0 && (
              <HeroChip tone="neutral">Потенциал: {formatMoney(pipelineAmount)}</HeroChip>
            )}
          </div>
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
            {/* ── Onboarding (fresh account) ─────────────────────── */}
            {deals.length === 0 && tasks.length === 0 && (
              <div className="grid grid-cols-12">
                <OnboardingCard onCreateDeal={() => setCreateOpen(true)} />
              </div>
            )}

            {/* ── Draggable 12-col grid ─────────────────────────── */}
            <div className="grid grid-cols-12 gap-3.5">
              {blockOrder.map(id => {
                const isDragging = dragId === id
                const isOver = dragOverId === id && dragId !== id
                return (
                  <div
                    key={id}
                    className={`relative group ${BLOCK_SPANS[id]} transition-all duration-150 ${isDragging ? 'opacity-40 scale-[0.97]' : ''}`}
                    onDragOver={e => onBlockDragOver(e, id)}
                    onDrop={() => onBlockDrop(id)}
                    style={isOver ? { outline: '2px solid var(--c-accent)', outlineOffset: '4px', borderRadius: '18px' } : undefined}
                  >
                    {/* Drag grip — the ONLY draggable element for block reorder */}
                    <div
                      draggable
                      onDragStart={() => onBlockDragStart(id)}
                      onDragEnd={onBlockDragEnd}
                      className="absolute top-2.5 right-2.5 z-20 cursor-grab rounded-[5px] p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                      style={{ color: 'var(--c-muted-2)', background: 'var(--c-surface)', border: '1px solid var(--c-line)' }}
                      title="Перетащить карточку"
                    >
                      <GripHandle />
                    </div>

                    {/* Block content */}
                    {id === 'ai' && (
                      <AiSummaryCard tasks={tasks} deals={deals} showings={upcomingShowings} />
                    )}
                    {id === 'com' && (
                      <CommissionCard kpi={analytics?.kpi} revenueChart={analytics?.revenueChart ?? []} />
                    )}
                    {id === 'funnel' && (
                      <FunnelMiniKanban deals={deals} onOpenDeal={setQuickViewDeal} onMoveDeal={moveDeal} />
                    )}
                    {id === 'tasks' && (
                      <div className="comisio-card h-full flex flex-col">
                        <CHead
                          title="Задачи на сегодня"
                          sub={`${activeTasks.length} активных · ${overdueTasks.length} просрочено`}
                          action={
                            <Link to="/app/tasks" className="text-[12px] font-medium" style={{ color: 'var(--c-accent)' }}>
                              Все →
                            </Link>
                          }
                        />
                        <CTasksList tasks={todayTasks} onToggle={toggleTask} />
                      </div>
                    )}
                    {id === 'recent' && (
                      <RecentDealsCard deals={recentDeals} />
                    )}
                    {id === 'showings' && (
                      <ShowingsCard showings={upcomingShowings} />
                    )}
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

      {quickViewDeal && (
        <DealQuickView
          deal={quickViewDeal}
          onClose={() => setQuickViewDeal(null)}
        />
      )}
    </div>
  )
}
