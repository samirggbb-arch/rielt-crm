import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { analyticsApi } from '@/api/analytics'
import { dealsApi } from '@/api/deals'
import { tasksApi } from '@/api/tasks'
import { aiApi, COIN_SPEND_ORDER_COPY, type CoinsBalance } from '@/api/ai'
import { useAuthStore } from '@/store/authStore'
import type { AnalyticsData } from '@/types/analytics'
import type { Deal, DealStage } from '@/types/deal'
import type { Task } from '@/types/task'

// ── Constants ──────────────────────────────────────────────────────────────────

const INACTIVE_STAGES = new Set<DealStage>(['closed', 'cancelled', 'move_in', 'rejected'])

const STAGE_LABELS: Record<string, string> = {
  new_lead: 'Новый лид',
  call: 'Созвон',
  viewing: 'Показ',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселён',
  inquiry: 'Запрос',
  offer: 'Предложение',
  closed: 'Закрыта',
  cancelled: 'Отменена',
  rejected: 'Отказ',
}

// ── Local helpers ─────────────────────────────────────────────────────────────

function formatMoney(value: number) {
  if (value >= 1_000_000) {
    return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value / 1_000_000)} млн ₽`
  }
  return `${new Intl.NumberFormat('ru-RU').format(value)} ₽`
}

function isToday(dateStr: string) {
  const d = new Date(dateStr)
  const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}

function isTaskOverdue(task: Task) {
  return Boolean(task.dueAt && task.status !== 'done' && task.status !== 'cancelled' && new Date(task.dueAt).getTime() < Date.now())
}

function formatDueLabel(dueAt: string | null): string {
  if (!dueAt) return ''
  const date = new Date(dueAt)
  if (date.getTime() < Date.now()) {
    const days = Math.floor((Date.now() - date.getTime()) / 86_400_000)
    return days === 0 ? 'сегодня' : `просрочено ${days} дн.`
  }
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

// ── Micro-components ──────────────────────────────────────────────────────────

function ChevronRight() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-auto h-4 w-4 shrink-0 opacity-35" aria-hidden="true">
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border px-4 pb-3 pt-4" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)' }}>
      <div className="mb-2.5 text-[11px] font-extrabold uppercase tracking-widest" style={{ color: 'var(--text-tertiary)' }}>
        {title}
      </div>
      {children}
    </div>
  )
}

function EmptyRow({ text }: { text: string }) {
  return (
    <div className="py-3 text-center text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
      {text}
    </div>
  )
}

function Skeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl" style={{ background: 'var(--bg-secondary)' }} />
      ))}
    </div>
  )
}

const LOGO_SVG = (
  <svg viewBox="0 0 32 32" fill="none" className="h-6 w-6" aria-hidden="true">
    <rect x="4" y="8" width="11" height="16" rx="2" fill="white" fillOpacity="0.9" />
    <rect x="17" y="8" width="11" height="9" rx="2" fill="white" fillOpacity="0.55" />
    <rect x="17" y="19" width="11" height="5" rx="2" fill="white" fillOpacity="0.55" />
  </svg>
)

// ── Main component ────────────────────────────────────────────────────────────

export default function TgDashboardPage() {
  const user = useAuthStore((s) => s.user)
  const [loading, setLoading] = useState(true)
  const [allFailed, setAllFailed] = useState(false)
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [coins, setCoins] = useState<CoinsBalance | null>(null)

  async function load() {
    setLoading(true)
    setAllFailed(false)
    const [analyticsRes, dealsRes, tasksRes, coinsRes] = await Promise.allSettled([
      analyticsApi.getAll(),
      dealsApi.getAll(),
      tasksApi.getAll(),
      aiApi.getBalance(),
    ])
    setAnalytics(analyticsRes.status === 'fulfilled' ? analyticsRes.value.data : null)
    setDeals(dealsRes.status === 'fulfilled' ? dealsRes.value.data : [])
    setTasks(tasksRes.status === 'fulfilled' ? tasksRes.value : [])
    setCoins(coinsRes.status === 'fulfilled' ? coinsRes.value : null)
    if (analyticsRes.status === 'rejected' && dealsRes.status === 'rejected' && tasksRes.status === 'rejected') {
      setAllFailed(true)
    }
    setLoading(false)
  }

  useEffect(() => { void load() }, [])

  // ── Derived data ────────────────────────────────────────────────────────────

  const { activeList, activeTotal } = useMemo(() => {
    const all = deals
      .filter((d) => !INACTIVE_STAGES.has(d.pipelineStage))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    return { activeList: all.slice(0, 4), activeTotal: all.length }
  }, [deals])

  const todayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.title.trim().length > 0 && t.status !== 'done' && t.status !== 'cancelled')
        .filter((t) => !t.dueAt || isToday(t.dueAt) || isTaskOverdue(t))
        .sort((a, b) => {
          if (!a.dueAt && !b.dueAt) return 0
          if (!a.dueAt) return 1
          if (!b.dueAt) return -1
          return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
        })
        .slice(0, 4),
    [tasks],
  )

  const todayShowings = useMemo(
    () =>
      deals.flatMap((d) =>
        d.showings
          .filter((s) => s.result === 'planned' && isToday(s.scheduledAt))
          .map((s) => ({
            showingId: s.id,
            dealId: d.id,
            scheduledAt: s.scheduledAt,
            clientName: d.client?.fullName ?? d.title,
            address: d.property?.address ?? null,
          })),
      ),
    [deals],
  )

  const kpi = analytics?.kpi
  const displayName = user?.fullName?.trim() || user?.email?.split('@')[0] || 'риэлтор'
  const todayStr = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })

  // ── Header (shared across all states) ──────────────────────────────────────

  const header = (
    <div className="mb-6 flex items-center gap-3">
      <div className="tg-accent-square tg-accent-square-md shrink-0" aria-hidden="true">
        {LOGO_SVG}
      </div>
      <div>
        <h1 className="font-display text-[20px] font-extrabold leading-none tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Привет, {displayName}!
        </h1>
        <p className="mt-0.5 text-[12px] capitalize" style={{ color: 'var(--text-secondary)' }}>
          {todayStr}
        </p>
      </div>
    </div>
  )

  // ── Loading ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col px-4 pb-8 pt-10">
        {header}
        <Skeleton />
      </div>
    )
  }

  // ── All-failed error ────────────────────────────────────────────────────────

  if (allFailed) {
    return (
      <div className="flex min-h-dvh flex-col px-4 pb-8 pt-10">
        {header}
        <div className="rounded-2xl border px-4 py-5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)' }}>
          <p className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>Нет соединения</p>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Не удалось загрузить данные. Проверьте соединение и попробуйте снова.
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="tg-primary-btn tg-primary-btn-sm mt-4"
          >
            Повторить
          </button>
        </div>
        <Link to="/tg/auth" className="mt-4 block text-center text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          Войти заново
        </Link>
      </div>
    )
  }

  // ── Main dashboard ──────────────────────────────────────────────────────────

  return (
    <div className="flex min-h-dvh flex-col px-4 pb-8 pt-10">
      {header}

      {/* Stats row */}
      {kpi && (
        <div className="mb-5 grid grid-cols-3 gap-2">
          {[
            { label: 'Сделок', value: String(kpi.activeDeals) },
            { label: 'Показов/нед.', value: String(kpi.viewingsWeek) },
            { label: 'Комиссия', value: kpi.commissionMonth > 0 ? formatMoney(kpi.commissionMonth) : '—' },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="rounded-xl px-2 py-3 text-center"
              style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-default)' }}
            >
              <div className="truncate text-[14px] font-extrabold leading-none" style={{ color: 'var(--text-primary)' }}>
                {value}
              </div>
              <div className="mt-1 text-[10px] leading-3" style={{ color: 'var(--text-tertiary)' }}>
                {label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Comisio Coins card */}
      {coins !== null && (
        <div
          className="mb-5 rounded-xl px-4 py-3"
          style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-default)' }}
        >
          <div className="mb-1 text-[10px] font-extrabold uppercase tracking-widest" style={{ color: 'var(--text-tertiary)' }}>
            Comisio Coins
          </div>
          {coins.isAiBlocked ? (
            <div className="text-[13px] font-semibold" style={{ color: '#ef4444' }}>
              AI временно отключён
            </div>
          ) : (
            <>
            <div className="flex items-end justify-between">
              {/* AI-CREDITS-BALANCE-VISIBILITY-1 — total as the headline (so a debit is always
                  visible), with the monthly used/remaining + purchased breakdown beneath. */}
              <div>
                <div className="text-[20px] font-extrabold leading-none" style={{ color: 'var(--text-primary)' }}>
                  {coins.totalAvailable}
                  <span className="text-[13px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
                    {' '}всего доступно
                  </span>
                </div>
                <div className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Месячные · использовано {coins.monthlyUsed} из {coins.monthlyLimit}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Осталось месячных: {coins.monthlyRemaining}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Купленные: {coins.purchasedBalance}
                </div>
              </div>
              {coins.resetInDays > 0 && (
                <div className="text-right text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  Обновятся<br />через {coins.resetInDays} дн.
                </div>
              )}
            </div>
            <div className="mt-2 text-[10.5px] leading-snug" style={{ color: 'var(--text-tertiary)' }}>
              {COIN_SPEND_ORDER_COPY}
            </div>
            </>
          )}
        </div>
      )}

      <div className="space-y-3">

        {/* Today section */}
        <Section title="🔥 Сегодня">
          {todayTasks.length === 0 && todayShowings.length === 0 ? (
            <EmptyRow text="Нет задач на сегодня ✅" />
          ) : (
            <div className="space-y-1">
              {todayTasks.map((task) => {
                const overdue = isTaskOverdue(task)
                return (
                  <div key={task.id} className="flex items-start gap-2.5 py-1.5">
                    <span className="mt-0.5 shrink-0 text-[13px]" aria-hidden="true">
                      {overdue ? '⚠️' : '☐'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-[13px] font-medium leading-snug"
                        style={{ color: overdue ? '#ef4444' : 'var(--text-primary)' }}
                      >
                        {task.title}
                      </div>
                      {task.dueAt && (
                        <div className="text-[11px]" style={{ color: overdue ? '#ef4444' : 'var(--text-tertiary)' }}>
                          {formatDueLabel(task.dueAt)}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
              {todayShowings.map(({ showingId, dealId, scheduledAt, clientName, address }) => (
                <Link
                  key={showingId}
                  to={`/tg/deals/${dealId}`}
                  className="flex items-start gap-2.5 py-1.5 transition-opacity active:opacity-70"
                >
                  <span className="mt-0.5 shrink-0 text-[13px]" aria-hidden="true">🏠</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                      Показ — {clientName}
                    </div>
                    {address && (
                      <div className="truncate text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                        {address}
                      </div>
                    )}
                    <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {new Date(scheduledAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                  <ChevronRight />
                </Link>
              ))}
            </div>
          )}
        </Section>

        {/* Active deals section */}
        <Section title={`🏘 Активные сделки${activeTotal > 0 ? ` (${activeTotal})` : ''}`}>
          {activeList.length === 0 ? (
            <EmptyRow text="Нет активных сделок" />
          ) : (
            <div className="space-y-1">
              {activeList.map((deal) => (
                <Link
                  key={deal.id}
                  to={`/tg/deals/${deal.id}`}
                  className="flex items-center gap-2 py-1.5 transition-opacity active:opacity-70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                      {deal.client?.fullName ?? deal.title}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {STAGE_LABELS[deal.pipelineStage] ?? deal.pipelineStage}
                    </div>
                  </div>
                  {deal.amount > 0 && (
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      {formatMoney(deal.amount)}
                    </span>
                  )}
                  <ChevronRight />
                </Link>
              ))}
              {activeTotal > 4 && (
                <Link to="/app/deals" className="mt-1 block pt-1 text-center text-[12px] font-semibold" style={{ color: 'var(--accent)' }}>
                  Все сделки →
                </Link>
              )}
            </div>
          )}
        </Section>

        {/* Quick actions */}
        <div className="space-y-2 pt-1">
          <ActionLink
            to="/app/dashboard/clients/new"
            emoji="➕"
            label="Добавить клиента"
            description="Новый лид в воронку"
          />
          <ActionLink
            to="/app/dashboard"
            emoji="🌐"
            label="Полная версия Comisio"
            description="Все инструменты риэлтора"
          />
        </div>

      </div>
    </div>
  )
}

// ── Action card link (reused from TG-APP-2 shell) ─────────────────────────────

function ActionLink({ to, emoji, label, description }: { to: string; emoji: string; label: string; description: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-4 rounded-2xl border px-4 py-4 transition-opacity active:opacity-70"
      style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)', minHeight: 64 }}
    >
      <span className="text-2xl" aria-hidden="true">{emoji}</span>
      <div className="min-w-0">
        <div className="text-[15px] font-semibold leading-snug">{label}</div>
        <div className="mt-0.5 text-[12px] leading-4" style={{ color: 'var(--text-secondary)' }}>{description}</div>
      </div>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-auto h-4 w-4 shrink-0 opacity-40" aria-hidden="true">
        <path d="m9 18 6-6-6-6" />
      </svg>
    </Link>
  )
}
