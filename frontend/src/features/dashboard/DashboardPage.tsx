import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { analyticsApi } from '@/api/analytics'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { tasksApi } from '@/api/tasks'
import { CreateDealModal } from '@/features/deals/pages/DealsKanbanPage'
import { useAuthStore } from '@/store/authStore'
import type { AnalyticsData } from '@/types/analytics'
import type { Deal, DealStatus } from '@/types/deal'
import type { Task, TaskPriority, TaskStatus } from '@/types/task'

type KpiTone = 'blue' | 'green' | 'amber' | 'rose'

const DEAL_STATUS_LABELS: Record<DealStatus, string> = {
  inquiry: 'Запрос',
  viewing: 'Показ',
  offer: 'Оффер',
  closed: 'Закрыто',
  cancelled: 'Отменено',
}

const DEAL_TYPE_LABELS: Record<Deal['dealType'], string> = {
  purchase: 'Покупка',
  sale: 'Продажа',
  rent: 'Аренда',
  commercial: 'Коммерция',
}

const statusClasses: Record<DealStatus, string> = {
  inquiry: 'bg-slate-100 text-slate-600',
  viewing: 'bg-[#E6ECFF] text-[#2D5BFF]',
  offer: 'bg-amber-100 text-amber-700',
  closed: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-rose-100 text-rose-700',
}

const toneClasses: Record<KpiTone, { icon: string; gradient: string }> = {
  blue: { icon: 'bg-[#E6ECFF] text-[#2D5BFF]', gradient: 'from-[#EEF3FF] to-[#E5EBFF]' },
  green: { icon: 'bg-emerald-100 text-emerald-700', gradient: 'from-emerald-50 to-teal-50' },
  amber: { icon: 'bg-amber-100 text-amber-700', gradient: 'from-amber-50 to-yellow-50' },
  rose: { icon: 'bg-rose-100 text-rose-700', gradient: 'from-rose-50 to-pink-50' },
}

const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Открыта',
  in_progress: 'В работе',
  done: 'Готово',
  cancelled: 'Отменена',
}

const taskStatusClasses: Record<TaskStatus, string> = {
  open: 'bg-[#E6ECFF] text-[#2D5BFF]',
  in_progress: 'bg-amber-100 text-amber-700',
  done: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-slate-100 text-slate-500',
}

const taskPriorityClasses: Record<TaskPriority, string> = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-amber-100 text-amber-700',
  high: 'bg-rose-100 text-rose-700',
}

function emptyAnalytics(): AnalyticsData {
  const now = new Date()
  return {
    kpi: {
      totalDeals: 0,
      revenue: 0,
      closed: 0,
      avgDeal: 0,
      conversion: 0,
      avgDays: 0,
      commissionMonth: 0,
      viewingsWeek: 0,
      activeDeals: 0,
      dealsInThinking: 0,
      coldDeals: 0,
    },
    revenueChart: Array.from({ length: 6 }).map((_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
      return { date: d.toLocaleDateString('ru-RU', { month: 'short' }), revenue: 0, deals: 0 }
    }),
    funnel: { inquiry: 0, viewing: 0, offer: 0, closed: 0 },
  }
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
      className="h-4 w-4"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

function formatMoney(value: number) {
  if (value >= 1_000_000) {
    return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value / 1_000_000)} млн ₽`
  }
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

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-xl border border-dashed px-4 py-10 text-center" style={{ borderColor: 'var(--c-line-2)', background: 'var(--c-surface-2)' }}>
      <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</div>
      <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>{text}</p>
    </div>
  )
}

function KpiCard({
  label,
  value,
  helper,
  tone,
  icon,
  onClick,
  cardClassName,
}: {
  label: string
  value: string
  helper: string
  tone: KpiTone
  icon: ReactNode
  onClick?: () => void
  cardClassName?: string
}) {
  return (
    <article
      onClick={onClick}
      className={`kpi-card kpi-card-${tone} rounded-2xl p-3.5 transition-all duration-150 active:scale-[0.97] md:rounded-[14px] md:p-4 ${onClick ? 'cursor-pointer' : ''} ${cardClassName ?? ''}`}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className="font-mono-ui text-[10px] uppercase tracking-[0.07em] text-slate-400 md:text-[10.5px]">{label}</span>
        <span className={`grid h-6 w-6 place-items-center rounded-[7px] border border-black/[0.05] ${toneClasses[tone].icon}`}>{icon}</span>
      </div>
      <div className="num font-display text-[26px] font-bold leading-none md:text-[24px]">{value}</div>
      <div className="mt-2 font-mono-ui text-[10px] text-slate-400 md:text-[10.5px]">{helper}</div>
    </article>
  )
}

function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string
  subtitle: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="comisio-card w-full overflow-hidden">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[14.5px] font-semibold tracking-[-0.01em]" style={{ color: 'var(--text-primary)' }}>{title}</h3>
          <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>{subtitle}</p>
        </div>
        {action ? <div className="shrink-0 pl-2">{action}</div> : null}
      </div>
      {children}
    </section>
  )
}

function RevenueChart({ data }: { data: AnalyticsData['revenueChart'] }) {
  const maxRevenue = Math.max(...data.map((item) => item.revenue), 0)
  if (maxRevenue === 0) {
    return <EmptyState title="Выручки пока нет" text="Закрытые сделки появятся на графике автоматически." />
  }

  return (
    <div className="mt-2 h-[260px]">
      <div className="flex h-[220px] items-end gap-3 border-b border-slate-100 px-2">
        {data.map((point, i) => {
          const height = Math.max(8, Math.round((point.revenue / maxRevenue) * 190))
          return (
            <div key={point.date} className={`flex flex-1 flex-col items-center justify-end gap-2 ${i < data.length - 3 ? 'hidden md:flex' : ''}`}>
              <div className="text-[11px] font-semibold text-slate-500">{formatMoney(point.revenue)}</div>
              <div
                className="w-full max-w-[54px] rounded-t-lg bg-[#2D5BFF]"
                style={{ height }}
                title={`${point.date}: ${formatMoney(point.revenue)} · сделок ${point.deals}`}
              />
            </div>
          )
        })}
      </div>
      <div className="mt-3 flex justify-between px-2 text-[11px] font-medium text-slate-400">
        {data.map((point, i) => (
          <span key={point.date} className={i < data.length - 3 ? 'hidden md:block' : ''}>{point.date}</span>
        ))}
      </div>
    </div>
  )
}

function Funnel({ data }: { data: AnalyticsData['funnel'] }) {
  const steps = [
    { key: 'inquiry', label: 'Запрос', value: data.inquiry, color: 'from-slate-500 to-slate-400' },
    { key: 'viewing', label: 'Показ', value: data.viewing, color: 'from-amber-500 to-amber-400' },
    { key: 'offer', label: 'Оффер', value: data.offer, color: 'from-[#1f43c7] to-[#2D5BFF]' },
    { key: 'closed', label: 'Закрыто', value: data.closed, color: 'from-emerald-700 to-emerald-500' },
  ]
  const max = Math.max(...steps.map((step) => step.value), 0)

  if (max === 0) {
    return <EmptyState title="Воронка пустая" text="Создай первую сделку, и этапы появятся здесь." />
  }

  return (
    <div className="space-y-1 md:space-y-3.5">
      {steps.map((step, i) => {
        const percent = Math.max(4, Math.round((step.value / max) * 100))
        const nextStep = steps[i + 1]
        const conversion = nextStep && step.value > 0
          ? Math.round((nextStep.value / step.value) * 100)
          : null

        return (
          <div key={step.key}>
            <div className="grid grid-cols-[84px_1fr_56px] items-center gap-3 py-1 md:py-0">
              <div className="text-[13px] font-semibold text-slate-700">{step.label}</div>
              <div className="h-7 overflow-hidden rounded-lg bg-[#F4F6FB]">
                <div
                  className={`flex h-full items-center rounded-lg bg-gradient-to-r px-2.5 text-xs font-bold text-white ${step.color}`}
                  style={{ width: `${percent}%` }}
                >
                  {step.value}
                </div>
              </div>
              <div className="text-right font-display text-base font-extrabold">{step.value}</div>
            </div>
            {conversion !== null ? (
              <div className="flex items-center gap-1.5 pl-[84px] pb-1 md:hidden">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3 text-slate-400" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7" /></svg>
                <span className="text-[11px] font-semibold text-slate-400">{conversion}% перешли</span>
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function RecentDealsTable({ deals }: { deals: Deal[] }) {
  if (deals.length === 0) {
    return <EmptyState title="Сделок пока нет" text="Новые сделки появятся в этом списке после создания." />
  }

  return (
    <div className="w-full overflow-hidden rounded-xl border" style={{ borderColor: 'var(--c-line)', background: 'var(--c-surface)' }}>
      {/* ── Mobile card list (< md) ───────────────────────────── */}
      <div className="w-full divide-y divide-slate-100 md:hidden">
        {deals.map((deal) => (
          <Link
            key={deal.id}
            to={`/app/deals/${deal.id}`}
            className="flex w-full min-h-[56px] items-center gap-3 px-4 py-3 active:bg-slate-50"
          >
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#E6ECFF] text-[#2D5BFF]">
              <Icon><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></Icon>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold text-[#0B1020]">
                {deal.title || `${DEAL_TYPE_LABELS[deal.dealType]} · ${deal.client?.fullName ?? 'клиент'}`}
              </div>
              <div className="mt-0.5 truncate text-[12px] text-slate-400">
                {deal.client?.fullName ?? 'Без клиента'}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClasses[deal.status]}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {DEAL_STATUS_LABELS[deal.status]}
              </span>
              <span className="font-display text-[13px] font-bold text-[#0B1020]">
                {formatMoney(deal.amount)}
              </span>
            </div>
          </Link>
        ))}
      </div>

      {/* ── Desktop table (≥ md) ──────────────────────────────── */}
      <div className="hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--c-line)', background: 'var(--c-surface-2)' }}>
                {['Объект', 'Клиент', 'Статус', 'Сумма', 'Обновлено'].map((head) => (
                  <th
                    key={head}
                    className={`px-3.5 py-2.5 text-left font-mono-ui text-[10px] uppercase tracking-[0.07em] text-slate-400 ${
                      head === 'Сумма' ? 'text-right' : ''
                    }`}
                  >
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {deals.map((deal) => (
                <tr key={deal.id} className="border-b border-slate-100 last:border-0 hover:bg-[#FAFBFE]">
                  <td className="px-3.5 py-3">
                    <Link to={`/app/deals/${deal.id}`} className="flex items-center gap-2.5">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#E6ECFF] text-[#2D5BFF]">
                        <Icon><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></Icon>
                      </div>
                      <div>
                        <div className="text-[13px] font-semibold text-[#0B1020]">
                          {deal.title || `${DEAL_TYPE_LABELS[deal.dealType]} · ${deal.client?.fullName ?? 'клиент'}`}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-slate-400">
                          {deal.property?.address ?? 'Объект не указан'}
                        </div>
                      </div>
                    </Link>
                  </td>
                  <td className="px-3.5 py-3 text-slate-700">{deal.client?.fullName ?? 'Без клиента'}</td>
                  <td className="px-3.5 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${statusClasses[deal.status]}`}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {DEAL_STATUS_LABELS[deal.status]}
                    </span>
                  </td>
                  <td className="px-3.5 py-3 text-right font-display text-[13.5px] font-bold text-[#0B1020]">
                    {formatMoney(deal.amount)}
                  </td>
                  <td className="px-3.5 py-3 text-slate-500">{timeAgo(deal.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex w-full items-center justify-between border-t px-3.5 py-3 text-[12px]" style={{ borderColor: 'var(--c-line)', background: 'var(--c-surface-2)', color: 'var(--text-secondary)' }}>
        <span className="shrink-0">Показано {deals.length}</span>
        <Link to="/app/deals" className="shrink-0 font-semibold text-[#2D5BFF]">
          Открыть все сделки
        </Link>
      </div>
    </div>
  )
}

function isToday(dateStr: string) {
  const date = new Date(dateStr)
  const today = new Date()
  return date.getFullYear() === today.getFullYear()
    && date.getMonth() === today.getMonth()
    && date.getDate() === today.getDate()
}

function isTaskOverdue(task: Task) {
  return Boolean(task.dueAt && task.status !== 'done' && task.status !== 'cancelled' && new Date(task.dueAt).getTime() < Date.now())
}

function formatTaskDue(dueAt: string | null) {
  if (!dueAt) return 'Без срока'
  const date = new Date(dueAt)
  const hasTime = !dueAt.includes('T00:00:00')
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
  if (!hasTime) return day
  return `${day}, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
}

function SwipeableRow({ onSwipeRight, children }: { onSwipeRight: () => void; children: ReactNode }) {
  const [offsetX, setOffsetX] = useState(0)
  const startX = useRef(0)
  const active = useRef(false)

  function onTouchStart(e: React.TouchEvent) {
    startX.current = e.touches[0].clientX
    active.current = true
  }

  function onTouchMove(e: React.TouchEvent) {
    if (!active.current) return
    const diff = e.touches[0].clientX - startX.current
    if (diff > 0) setOffsetX(Math.min(diff, 88))
  }

  function onTouchEnd() {
    active.current = false
    if (offsetX > 64) onSwipeRight()
    setOffsetX(0)
  }

  const revealed = offsetX > 32

  return (
    <div className="relative overflow-hidden rounded-xl">
      <div
        className={`absolute inset-0 flex items-center bg-emerald-50 pl-5 transition-opacity duration-150 ${revealed ? 'opacity-100' : 'opacity-0'}`}
        aria-hidden="true"
      >
        <span className="text-[13px] font-bold text-emerald-600">✓ Выполнено</span>
      </div>
      <div
        style={{ transform: `translateX(${offsetX}px)`, transition: offsetX === 0 ? 'transform 0.2s ease' : undefined }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </div>
  )
}

function TasksList({
  tasks,
  onToggle,
}: {
  tasks: Task[]
  onToggle: (task: Task) => void
}) {
  if (tasks.length === 0) {
    return (
      <div className="tasks-empty rounded-xl border border-dashed px-4 py-10 text-center" style={{ borderColor: 'var(--c-line-2)', background: 'var(--c-surface-2)' }}>
        <p className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Нет задач на сегодня</p>
        <Link to="/app/tasks" className="mt-2 inline-flex text-[12.5px] font-semibold text-[#2D5BFF]">+ Создать задачу</Link>
      </div>
    )
  }

  return (
    <div className="w-full overflow-hidden space-y-2">
      {tasks.map((task) => {
        const overdue = isTaskOverdue(task)
        return (
          <SwipeableRow key={task.id} onSwipeRight={() => onToggle(task)}>
            <div className="w-full min-h-[56px] overflow-hidden rounded-xl border border-slate-100 bg-[#FAFBFE] px-3 py-2.5">
              <div className="flex w-full items-center gap-3">
                <button
                  type="button"
                  onClick={() => onToggle(task)}
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${
                    task.status === 'done' ? 'border-emerald-200 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-white text-slate-300 hover:text-[#2D5BFF]'
                  }`}
                  aria-label={task.status === 'done' ? 'Вернуть задачу' : 'Закрыть задачу'}
                >
                  <Icon><path d="M5 12l4 4 10-10" /></Icon>
                </button>
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="flex min-w-0 items-center gap-2">
                    <Link to="/app/tasks" className={`min-w-0 flex-1 truncate text-[13px] font-bold hover:text-[#2D5BFF] ${task.status === 'done' ? 'text-slate-400 line-through' : 'text-[#0B1020]'}`}>
                      {task.title}
                    </Link>
                    {overdue ? <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-rose-600">Просрочено</span> : null}
                  </div>
                  <div className="mt-1 min-w-0 flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${taskStatusClasses[task.status]}`}>{TASK_STATUS_LABELS[task.status]}</span>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${taskPriorityClasses[task.priority]}`}>{formatTaskDue(task.dueAt)}</span>
                  </div>
                  {task.client ? (
                    <Link to={`/app/clients/${task.client.id}`} className="mt-1 inline-flex text-[12px] font-semibold text-[#2D5BFF] hover:underline">
                      {task.client.fullName}
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          </SwipeableRow>
        )
      })}
    </div>
  )
}

export default function DashboardPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    void loadDashboard()
  }, [])

  async function loadDashboard() {
    setLoading(true)
    setError('')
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
      setAnalytics(emptyAnalytics())
      setDeals([])
      setTasks([])
    } finally {
      setLoading(false)
    }
  }

  const recentDeals = useMemo(
    () => [...deals].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 6),
    [deals],
  )
  const todayTasks = useMemo(
    () => tasks
      .filter((task) => task.title && task.title.trim().length > 2)
      .filter((task) => task.status !== 'cancelled' && task.status !== 'done' && (!task.dueAt || isToday(task.dueAt) || isTaskOverdue(task)))
      .sort((a, b) => {
        if (!a.dueAt && !b.dueAt) return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        if (!a.dueAt) return 1
        if (!b.dueAt) return -1
        return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
      })
      .slice(0, 3),
    [tasks],
  )
  const activeTasks = tasks.filter((task) => task.status === 'open' || task.status === 'in_progress').length
  const overdueTasks = tasks.filter(isTaskOverdue).length
  const displayName = user?.fullName?.trim() || user?.email?.split('@')[0] || 'Пользователь'
  const today = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
  const kpi = analytics?.kpi

  const kpis = [
    {
      label: 'Комиссия месяца',
      value: formatMoney(kpi?.commissionMonth ?? 0),
      helper: 'по закрытым сделкам',
      tone: 'blue' as const,
      icon: <Icon><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></Icon>,
      onClick: () => navigate('/app/deals'),
    },
    {
      label: 'Показы недели',
      value: formatNumber(kpi?.viewingsWeek ?? 0),
      helper: 'запланировано с понедельника',
      tone: 'green' as const,
      icon: <Icon><path d="M12 2v20M16 6H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H8" /></Icon>,
      onClick: () => navigate('/app/calendar'),
    },
    {
      label: 'Активные сделки',
      value: formatNumber(kpi?.activeDeals ?? 0),
      helper: 'без закрытых и отказов',
      tone: 'green' as const,
      icon: <Icon><path d="M5 12l5 5 9-10" /></Icon>,
      onClick: () => navigate('/app/deals'),
    },
    {
      label: 'Думают',
      value: formatNumber(kpi?.dealsInThinking ?? 0),
      helper: 'нужен follow-up',
      tone: 'amber' as const,
      icon: <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></Icon>,
      onClick: () => navigate('/app/deals'),
    },
    {
      label: 'Застряли',
      value: formatNumber(kpi?.coldDeals ?? 0),
      helper: 'без движения 5+ дней',
      tone: 'blue' as const,
      icon: <Icon><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></Icon>,
      onClick: () => navigate('/app/deals'),
    },
    {
      label: 'Средний чек',
      value: formatMoney(kpi?.avgDeal ?? 0),
      helper: 'по закрытым сделкам',
      tone: 'rose' as const,
      icon: <Icon><path d="M3 7l9 6 9-6M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7M3 7l9-4 9 4" /></Icon>,
      onClick: () => navigate('/app/deals'),
    },
  ].filter((item) => item.label !== 'Средний чек' || (kpi?.avgDeal ?? 0) > 0)

  async function toggleTask(task: Task) {
    try {
      const nextStatus = task.status === 'done' ? 'open' : 'done'
      const updated = await tasksApi.updateStatus(task.id, nextStatus)
      setTasks((prev) => prev.map((item) => (item.id === task.id ? updated : item)))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось обновить задачу'))
    }
  }

  return (
    <div className="overflow-x-hidden px-4 py-5 md:px-6 md:py-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono-ui text-[10.5px] uppercase tracking-[0.07em] text-slate-400">{today}</p>
          <h1 className="mt-1 font-display text-[24px] font-bold leading-tight tracking-[-0.025em] sm:text-[28px]">
            Привет, {displayName.split(' ')[0]}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium transition-colors"
            style={{ borderColor: 'var(--c-line-2)', background: 'var(--c-surface)', color: 'var(--text-secondary)' }}
          >
            <Icon><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></Icon>
            {t('common.refresh')}
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2D5BFF] px-3 text-[12px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(45,91,255,0.55)]"
          >
            <Icon><path d="M12 5v14M5 12h14" /></Icon>
            {t('deals.add')}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">
          {error}
          <button type="button" onClick={loadDashboard} className="ml-3 underline">Повторить</button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border py-20 text-center text-sm font-semibold" style={{ borderColor: 'var(--c-line)', background: 'var(--c-surface)', color: 'var(--text-tertiary)' }}>
          {t('dashboard.loadingData')}
        </div>
      ) : (
        <>
          <section className="mb-5 grid grid-cols-2 gap-2 md:mb-4 md:gap-3.5 xl:grid-cols-6">
            {kpis.map((item, i) => (
              <KpiCard
                key={item.label}
                {...item}
                cardClassName={kpis.length % 2 !== 0 && i === kpis.length - 1 ? 'col-span-2 md:col-span-1' : undefined}
              />
            ))}
          </section>

          <div className="mb-5 grid gap-5 md:mb-4 md:gap-3.5 xl:grid-cols-[1.6fr_1fr]">
            <Panel title="Комиссия" subtitle="Последние 6 месяцев: сумма и число закрытых сделок">
              <RevenueChart data={analytics?.revenueChart ?? []} />
            </Panel>

            <Panel
              title="Воронка сделок"
              subtitle="Запрос -> Показ -> Оффер -> Закрыто"
              action={<Link to="/app/deals" className="text-[12.5px] font-semibold text-[#2D5BFF]">К сделкам</Link>}
            >
              <Funnel data={analytics?.funnel ?? { inquiry: 0, viewing: 0, offer: 0, closed: 0 }} />
            </Panel>
          </div>

          <div className="dashboard-overflow-guard grid gap-5 md:gap-3.5 xl:grid-cols-[1fr_1.4fr]">
            <Panel
              title="Задачи на сегодня"
              subtitle={`${activeTasks} активных · ${overdueTasks} просрочено`}
              action={<Link to="/app/tasks" className="text-[12.5px] font-semibold text-[#2D5BFF]">Все задачи</Link>}
            >
              <TasksList tasks={todayTasks} onToggle={toggleTask} />
            </Panel>

            <Panel
              title="Последние сделки"
              subtitle={deals.length > 0 ? 'Последние обновления из базы' : 'Данных нет'}
              action={<Link to="/app/deals" className="text-[12.5px] font-semibold text-[#2D5BFF]">К сделкам</Link>}
            >
              <RecentDealsTable deals={recentDeals} />
            </Panel>
          </div>
        </>
      )}

      {createOpen && (
        <CreateDealModal
          onClose={() => setCreateOpen(false)}
          onCreated={(deal) => {
            setCreateOpen(false)
            setDeals((prev) => [deal, ...prev])
            void loadDashboard()
          }}
        />
      )}
    </div>
  )
}
