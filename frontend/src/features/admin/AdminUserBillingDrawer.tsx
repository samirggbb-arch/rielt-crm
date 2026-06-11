import { useEffect, useState } from 'react'
import { adminApi } from '@/api/admin'
import type { AdminUserBillingResponse, AdminLedgerRow, AdminAuditRow, AdminPlan } from '@/types/admin'
import AdminTelegramLogsSection from './AdminTelegramLogsSection'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type ActionKind =
  | 'grant-plan'
  | 'revoke-plan'
  | 'grant-coins'
  | 'revoke-coins'
  | 'revoke-available'
  | 'set-monthly-limit'
  | 'block-ai'
  | 'unblock-ai'

type ActiveAction = {
  kind: ActionKind
  planTarget?: AdminPlan
  title: string
  needsAmount: boolean        // integer amount field; range is [1, amountMax]
  amountMax: number           // upper bound for needsAmount (5000 for purchased, 10000 for available)
  needsMonthlyLimit: boolean  // monthly limit (0–10000)
  reason: string
  amount: string
  submitting: boolean
  error: string
  info: string                // amber informational message (e.g. actualRevoked=0)
}

interface Props {
  userId: string
  onClose: () => void
  onSuccess: () => void
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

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

function ledgerTypeLabel(type: string, metadata?: Record<string, unknown> | null) {
  if (type === 'monthly_grant' && metadata?.adminAction === 'set_monthly_limit') return 'Лимит изменён'
  if (type === 'refund' && metadata?.adminAction === 'revoke_available_coins') return 'Списание (общий баланс)'
  const labels: Record<string, string> = {
    monthly_grant: 'Месячный лимит',
    topup: 'Пополнение (куплено)',
    refund: 'Возврат / Корректировка',
    usage: 'Использование AI',
  }
  return labels[type] ?? type
}

function auditEventLabel(eventType: string) {
  const labels: Record<string, string> = {
    'admin.plan.assign': 'Назначен тариф',
    'admin.plan.revoke': 'Тариф сброшен',
    'admin.coins.grant': 'Начислены купленные монеты',
    'admin.coins.revoke': 'Отозваны купленные монеты',
    'admin.coins.set_monthly_limit': 'Изменён месячный лимит',
    'admin.comisio_coins.revoke_available': 'Списаны доступные монеты',
    'admin.ai.block': 'AI заблокирован',
    'admin.ai.unblock': 'AI разблокирован',
    'ai.credit.monthly_grant': 'Месячный лимит',
    'ai.credit.topup': 'Пополнение',
    'ai.credit.spend': 'Использование AI',
    'ai.credit.refund': 'Возврат',
  }
  return labels[eventType] ?? eventType
}

function fmt(date: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short' }).format(new Date(date))
}

function fmtFull(date: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(date))
}

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────

export default function AdminUserBillingDrawer({ userId, onClose, onSuccess }: Props) {
  const [data, setData] = useState<AdminUserBillingResponse | null>(null)
  const [ledger, setLedger] = useState<AdminLedgerRow[]>([])
  const [auditLog, setAuditLog] = useState<AdminAuditRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [action, setAction] = useState<ActiveAction | null>(null)

  async function reload() {
    setLoading(true)
    setLoadError('')
    try {
      const [billingRes, ledgerRes, auditRes] = await Promise.all([
        adminApi.getUserBilling(userId),
        adminApi.getUserLedger(userId, 1, 8),
        adminApi.getUserAuditLog(userId, 1, 5),
      ])
      setData(billingRes.data)
      setLedger(ledgerRes.data.items)
      setAuditLog(auditRes.data.items)
    } catch {
      setLoadError('Не удалось загрузить данные пользователя')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void reload() }, [userId])

  function openAction(
    kind: ActionKind,
    title: string,
    opts: { planTarget?: AdminPlan; needsAmount?: boolean; amountMax?: number; needsMonthlyLimit?: boolean } = {},
  ) {
    setAction({
      kind,
      planTarget: opts.planTarget,
      title,
      needsAmount: opts.needsAmount ?? false,
      amountMax: opts.amountMax ?? 5000,
      needsMonthlyLimit: opts.needsMonthlyLimit ?? false,
      reason: '',
      amount: '',
      submitting: false,
      error: '',
      info: '',
    })
  }

  async function submitAction() {
    if (!action) return

    const reason = action.reason.trim()
    if (reason.length < 10) {
      setAction({ ...action, error: 'Причина должна содержать минимум 10 символов' })
      return
    }

    let amount: number | undefined
    if (action.needsAmount) {
      const parsed = parseInt(action.amount, 10)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > action.amountMax) {
        setAction({ ...action, error: `Количество: целое число от 1 до ${action.amountMax}` })
        return
      }
      amount = parsed
    }

    let monthlyLimit: number | undefined
    if (action.needsMonthlyLimit) {
      const parsed = parseInt(action.amount, 10)
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
        setAction({ ...action, error: 'Лимит: целое число от 0 до 10000' })
        return
      }
      monthlyLimit = parsed
    }

    setAction({ ...action, submitting: true, error: '', info: '' })

    try {
      switch (action.kind) {
        case 'grant-plan':
          await adminApi.grantPlan(userId, action.planTarget!, reason)
          break
        case 'revoke-plan':
          await adminApi.revokePlan(userId, reason)
          break
        case 'grant-coins':
          await adminApi.grantCoins(userId, amount!, reason)
          break
        case 'revoke-coins': {
          const revokeRes = await adminApi.revokeCoins(userId, amount!, reason)
          await reload()
          onSuccess()
          if (revokeRes.data.actualRevoked === 0) {
            setAction({
              ...action,
              submitting: false,
              error: '',
              info: `Покупных монет нет — нечего отзывать. Запрошено: ${revokeRes.data.requestedAmount}, отозвано: 0.`,
            })
            return
          }
          if (revokeRes.data.actualRevoked < revokeRes.data.requestedAmount) {
            setAction({
              ...action,
              submitting: false,
              error: '',
              info: `Отозвано частично: ${revokeRes.data.actualRevoked} из ${revokeRes.data.requestedAmount} (баланс был недостаточен).`,
            })
            return
          }
          setAction(null)
          return
        }
        case 'revoke-available': {
          const availRes = await adminApi.revokeAvailableCoins(userId, amount!, reason)
          await reload()
          onSuccess()
          if (availRes.data.actualRevoked === 0) {
            setAction({ ...action, submitting: false, error: '', info: 'Доступных Coins нет — нечего списывать.' })
            return
          }
          if (availRes.data.actualRevoked < availRes.data.requestedAmount) {
            setAction({
              ...action,
              submitting: false,
              error: '',
              info: `Списано частично: ${availRes.data.actualRevoked} из ${availRes.data.requestedAmount}. Купленные: ${availRes.data.fromPurchased}, месячные: ${availRes.data.fromMonthly}.`,
            })
            return
          }
          setAction(null)
          return
        }
        case 'set-monthly-limit':
          await adminApi.setMonthlyCoinsLimit(userId, monthlyLimit!, reason)
          break
        case 'block-ai':
          await adminApi.blockAi(userId, reason)
          break
        case 'unblock-ai':
          await adminApi.unblockAi(userId, reason)
          break
      }
      setAction(null)
      await reload()
      onSuccess()
    } catch (err: unknown) {
      const resp = (err as { response?: { status?: number; data?: { error?: string } } }).response
      let msg = resp?.data?.error ?? 'Не удалось выполнить действие'
      if (resp?.status === 403) msg = 'Недостаточно прав администратора'
      setAction((prev) => prev ? { ...prev, submitting: false, error: msg } : null)
    }
  }

  const billing = data?.billing ?? null
  const user = data?.user
  const monthlyPct = billing && billing.monthlyCreditsLimit > 0
    ? Math.min(100, Math.round((billing.monthlyCreditsUsed / billing.monthlyCreditsLimit) * 100))
    : 0

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-50 bg-black/20" onClick={onClose} />

      {/* Panel */}
      <div className="fixed inset-y-0 right-0 z-[51] flex w-full max-w-[560px] flex-col bg-white shadow-2xl">

        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-slate-100 px-5 py-4">
          {loading ? (
            <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
          ) : (
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[15px] font-extrabold text-slate-950">
                {user?.fullName ?? '—'}
              </div>
              <div className="truncate text-xs font-medium text-slate-400">{user?.email}</div>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
            aria-label="Закрыть"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4 w-4">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto">
          {loadError ? (
            <div className="p-6 text-sm font-medium text-rose-600">{loadError}</div>
          ) : loading ? (
            <div className="flex h-40 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
            </div>
          ) : (
            <>
              {/* Billing summary */}
              <div className="border-b border-slate-100 p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">Comisio Coins</div>
                  {billing ? (
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${planBadgeClass(billing.plan)}`}>
                      {planLabel(billing.plan)}
                    </span>
                  ) : (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-400">Нет аккаунта</span>
                  )}
                </div>

                {billing ? (
                  <>
                    {/* Monthly bar */}
                    <div className="mb-3">
                      <div className="mb-1.5 flex items-baseline justify-between text-xs font-medium text-slate-500">
                        <span>
                          Месячные: использовано{' '}
                          <b className="text-slate-950">{billing.monthlyCreditsUsed}</b>
                          {' '}из{' '}
                          <b className="text-slate-950">{billing.monthlyCreditsLimit}</b>
                        </span>
                        <span className="text-slate-700 font-semibold">{billing.monthlyCreditsRemaining} ост.</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${monthlyPct > 90 ? 'bg-rose-400' : monthlyPct > 70 ? 'bg-amber-400' : 'bg-[var(--c-accent)]'}`}
                          style={{ width: `${monthlyPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Balance grid: 4 cells */}
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div className="rounded-lg bg-slate-50 px-2 py-2">
                        <div className="font-display text-base font-extrabold text-slate-950">{billing.monthlyCreditsRemaining}</div>
                        <div className="text-[10px] font-semibold text-slate-500 leading-tight">Месячный<br/>остаток</div>
                      </div>
                      <div className="rounded-lg bg-slate-50 px-2 py-2">
                        <div className="font-display text-base font-extrabold text-slate-950">{billing.purchasedCreditsBalance}</div>
                        <div className="text-[10px] font-semibold text-slate-500 leading-tight">Купленные<br/>монеты</div>
                      </div>
                      <div className="rounded-lg bg-emerald-50 px-2 py-2">
                        <div className="font-display text-base font-extrabold text-emerald-700">{billing.totalAvailable}</div>
                        <div className="text-[10px] font-semibold text-emerald-600 leading-tight">Итого<br/>доступно</div>
                      </div>
                      <div className={`rounded-lg px-2 py-2 ${billing.isAiBlocked ? 'bg-rose-50' : 'bg-slate-50'}`}>
                        <div className={`font-display text-[12px] font-extrabold leading-none pt-0.5 ${billing.isAiBlocked ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {billing.isAiBlocked ? '⛔' : '✓'}
                        </div>
                        <div className="mt-1 text-[10px] font-semibold text-slate-500 leading-tight">AI<br/>доступ</div>
                      </div>
                    </div>

                    <div className="mt-2.5 text-[11px] font-medium text-slate-400">
                      Период: {fmtFull(billing.periodStart)} — {fmtFull(billing.periodEnd)}
                    </div>
                  </>
                ) : (
                  <p className="text-sm font-medium text-slate-500">
                    У пользователя нет аккаунта Comisio Coins. Он будет создан автоматически при назначении тарифа.
                  </p>
                )}
              </div>

              {/* Actions */}
              <div className="border-b border-slate-100 p-5">
                <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">Действия</div>

                {/* Plan buttons */}
                <div className="mb-3">
                  <div className="mb-1.5 text-[11px] font-semibold text-slate-500">Тариф</div>
                  <div className="flex flex-wrap gap-2">
                    {(['trial', 'pro', 'business'] as AdminPlan[]).map((plan) => (
                      <button
                        key={plan}
                        type="button"
                        onClick={() => openAction('grant-plan', `Назначить тариф ${planLabel(plan)}`, { planTarget: plan })}
                        className={`rounded-lg border px-3 py-1.5 text-[12px] font-bold transition hover:opacity-80 ${
                          billing?.plan === plan
                            ? `${planBadgeClass(plan)} border-transparent`
                            : 'border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {planLabel(plan)}
                        {billing?.plan === plan && ' ✓'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => openAction('revoke-plan', 'Сбросить тариф (→ Free)')}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-bold text-slate-500 transition hover:border-rose-200 hover:text-rose-600"
                    >
                      Free ↓
                    </button>
                  </div>
                </div>

                {/* Monthly limit */}
                <div className="mb-3">
                  <div className="mb-1.5 text-[11px] font-semibold text-slate-500">Месячный лимит</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openAction('set-monthly-limit', 'Изменить месячный лимит монет', { needsMonthlyLimit: true })}
                      className="rounded-lg border border-[var(--c-accent-soft)] bg-[var(--c-accent-soft)] px-3 py-1.5 text-[12px] font-bold text-[var(--c-accent)] transition hover:opacity-80"
                    >
                      ✎ Изменить месячный лимит
                    </button>
                  </div>
                </div>

                {/* Purchased Coins + AI */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-slate-500">Купленные монеты и AI</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openAction('grant-coins', 'Начислить купленные Coins', { needsAmount: true })}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12px] font-bold text-emerald-700 transition hover:bg-emerald-100"
                    >
                      + Начислить купленные Coins
                    </button>
                    <button
                      type="button"
                      onClick={() => openAction('revoke-coins', 'Отозвать купленные Coins', { needsAmount: true })}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] font-bold text-amber-700 transition hover:bg-amber-100"
                    >
                      − Отозвать купленные Coins
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openAction('revoke-available', 'Списать доступные Coins', { needsAmount: true, amountMax: 10000 })}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[12px] font-bold text-rose-700 transition hover:bg-rose-100"
                    >
                      − Списать доступные Coins
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2">
                    {billing?.isAiBlocked ? (
                      <button
                        type="button"
                        onClick={() => openAction('unblock-ai', 'Разблокировать AI')}
                        className="rounded-lg border border-[var(--c-accent-soft)] bg-[var(--c-accent-soft)] px-3 py-1.5 text-[12px] font-bold text-[var(--c-accent)] transition hover:opacity-80"
                      >
                        ✓ Разблокировать AI
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openAction('block-ai', 'Заблокировать AI')}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[12px] font-bold text-rose-700 transition hover:bg-rose-100"
                      >
                        ⛔ Заблокировать AI
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Ledger */}
              <div className="border-b border-slate-100 p-5">
                <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                  Транзакции монет
                </div>
                {ledger.length === 0 ? (
                  <p className="text-xs font-medium text-slate-400">Нет записей</p>
                ) : (
                  <div className="space-y-1">
                    {ledger.map((row) => (
                      <div key={row.id} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs hover:bg-slate-50">
                        <span className="w-[150px] shrink-0 font-semibold text-slate-700">
                          {ledgerTypeLabel(row.type, row.metadata)}
                        </span>
                        <span className={`w-12 shrink-0 font-display text-sm font-extrabold ${row.creditsDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {row.creditsDelta >= 0 ? '+' : ''}{row.creditsDelta}
                        </span>
                        {row.actionType && <span className="truncate text-slate-400">{row.actionType}</span>}
                        <span className="ml-auto shrink-0 text-slate-400">{fmt(row.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Audit log */}
              <div className="p-5">
                <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                  Журнал действий
                </div>
                {auditLog.length === 0 ? (
                  <p className="text-xs font-medium text-slate-400">Нет записей</p>
                ) : (
                  <div className="space-y-1">
                    {auditLog.map((row) => (
                      <div key={row.id} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs hover:bg-slate-50">
                        <span className="flex-1 truncate font-semibold text-slate-700">{auditEventLabel(row.eventType)}</span>
                        <span className="shrink-0 text-slate-400">{fmt(row.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* TELEGRAM-INBOX-EVENT-LOG-1 — per-user Telegram inbound logs */}
              <AdminTelegramLogsSection userId={userId} />
            </>
          )}
        </div>
      </div>

      {/* Action modal */}
      {action && (
        <div className="fixed inset-0 z-[52] flex items-center justify-center px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="font-display text-[16px] font-extrabold text-slate-950">{action.title}</h2>

            {action.kind === 'set-monthly-limit' && (
              <p className="mt-1 text-[12px] font-medium text-slate-500">
                Текущий лимит: <b>{data?.billing?.monthlyCreditsLimit ?? '—'}</b>. Используется: <b>{data?.billing?.monthlyCreditsUsed ?? '—'}</b>.
                Это не сбрасывает использованные монеты и не меняет тариф.
              </p>
            )}

            {action.kind === 'revoke-coins' && (
              <p className="mt-1 text-[12px] font-medium text-slate-500">
                Отзывает только <b>купленные</b> монеты. Текущий баланс купленных: <b>{data?.billing?.purchasedCreditsBalance ?? '—'}</b>.
                Месячные монеты не затрагиваются.
              </p>
            )}

            {action.kind === 'grant-coins' && (
              <p className="mt-1 text-[12px] font-medium text-slate-500">
                Начисляет <b>купленные</b> монеты — они не сгорают при смене периода.
              </p>
            )}

            {action.kind === 'revoke-available' && (
              <div className="mt-2 space-y-1 text-[12px] font-medium text-slate-500">
                <p>Списывает из общего доступного баланса. Сначала купленные Coins, затем месячный остаток. Лимит тарифа не меняется.</p>
                {data?.billing && (
                  <div className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11.5px] text-slate-600">
                    <div>Купленные: <b>{data.billing.purchasedCreditsBalance}</b></div>
                    <div>Месячный остаток: <b>{data.billing.monthlyCreditsRemaining}</b></div>
                    <div>Итого доступно: <b>{data.billing.totalAvailable}</b></div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 space-y-3">
              {(action.needsAmount || action.needsMonthlyLimit) && (
                <div>
                  <label className="mb-1.5 block text-[12px] font-semibold text-slate-600">
                    {action.needsMonthlyLimit ? 'Новый месячный лимит' : 'Количество монет'}{' '}
                    <span className="text-rose-500">*</span>
                    <span className="ml-1 font-normal text-slate-400">
                      {action.needsMonthlyLimit ? '(0–10000)' : `(1–${action.amountMax})`}
                    </span>
                  </label>
                  <input
                    type="number"
                    min={action.needsMonthlyLimit ? 0 : 1}
                    max={action.needsMonthlyLimit ? 10000 : action.amountMax}
                    value={action.amount}
                    onChange={(e) => setAction({ ...action, amount: e.target.value, error: '', info: '' })}
                    disabled={action.submitting}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold outline-none ring-rose-300 transition focus:border-rose-400 focus:ring-2 disabled:opacity-50"
                    placeholder={action.needsMonthlyLimit ? 'например, 500' : 'например, 100'}
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-[12px] font-semibold text-slate-600">
                  Причина <span className="text-rose-500">*</span>
                  <span className="ml-1 font-normal text-slate-400">(мин. 10 символов)</span>
                </label>
                <textarea
                  rows={3}
                  value={action.reason}
                  onChange={(e) => setAction({ ...action, reason: e.target.value, error: '', info: '' })}
                  disabled={action.submitting}
                  className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none ring-rose-300 transition focus:border-rose-400 focus:ring-2 disabled:opacity-50"
                  placeholder="Укажите причину действия..."
                />
              </div>

              {action.error && (
                <div className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700">
                  {action.error}
                </div>
              )}

              {action.info && (
                <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-700">
                  {action.info}
                </div>
              )}
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setAction(null)}
                disabled={action.submitting}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                {action.info ? 'Закрыть' : 'Отмена'}
              </button>
              {!action.info && (
                <button
                  type="button"
                  onClick={submitAction}
                  disabled={action.submitting}
                  className="flex-1 rounded-xl bg-rose-500 py-2.5 text-[13px] font-semibold text-white transition hover:bg-rose-600 disabled:opacity-50"
                >
                  {action.submitting ? 'Выполняется...' : 'Подтвердить'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
