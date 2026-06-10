import { useCallback, useEffect, useState } from 'react'
import {
  adminApi,
  type AdminAiJobDetail,
  type AdminAiJobRow,
  type AdminAiJobsFilters,
  type AdminAiQueueHealth,
  type AdminAiRuntimeControls,
  type AdminAiRuntimeControlsPatch,
} from '@/api/admin'
import { getApiErrorMessage } from '@/api/errors'
import { ConfirmDialog } from '@/components/comisio'

// ADMIN-VISIBILITY-1 — admin observability + guarded controls for AI Runtime.
// Page load is READ-ONLY: it fetches queue health + the jobs list and NEVER
// creates a job. Retry/Cancel are explicit clicks gated by ConfirmDialog (the
// app's sanctioned confirm primitive — no native browser dialogs). No provider
// URL/key here; all data comes from the admin read endpoints.

const STATUS_STYLES: Record<string, string> = {
  QUEUED: 'bg-slate-100 text-slate-700',
  RUNNING: 'bg-indigo-100 text-indigo-700',
  RETRYING: 'bg-amber-100 text-amber-700',
  SUCCEEDED: 'bg-emerald-100 text-emerald-700',
  FAILED: 'bg-rose-100 text-rose-700',
  CANCELLED: 'bg-slate-100 text-slate-500',
  EXPIRED: 'bg-slate-100 text-slate-500',
}

type PendingAction = { kind: 'retry' | 'cancel'; id: string } | null
// ADMIN-AI-RUNTIME-CONTROLS-1 — a dangerous soft-control action awaiting confirm.
type ControlsPending = {
  title: string
  description: string
  tone: 'danger' | 'warning'
  confirmLabel: string
  patch: AdminAiRuntimeControlsPatch
} | null

function fmtDate(v: string | null) {
  return v ? new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(v)) : '—'
}
function fmtDur(ms: number | null) {
  if (ms == null) return '—'
  return ms >= 1000 ? (ms / 1000).toFixed(1) + ' с' : ms + ' мс'
}
function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status] ?? 'bg-slate-100 text-slate-600'}`}>{status}</span>
}
function HealthCard({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${warn && value > 0 ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-xl font-semibold ${warn && value > 0 ? 'text-rose-600' : 'text-slate-900'}`}>{value}</div>
    </div>
  )
}
function SafetyBadge({ label, on, offText }: { label: string; on: boolean; offText?: string }) {
  return (
    <span className={`rounded px-2 py-0.5 font-medium ${on ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
      {label}: {on ? 'вкл' : (offText ?? 'выкл')}
    </span>
  )
}

export default function AdminAiRuntimeSection() {
  const [health, setHealth] = useState<AdminAiQueueHealth | null>(null)
  const [rows, setRows] = useState<AdminAiJobRow[]>([])
  const [total, setTotal] = useState(0)
  const [filters, setFilters] = useState<AdminAiJobsFilters>({ page: 1, pageSize: 25 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<AdminAiJobDetail | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [pending, setPending] = useState<PendingAction>(null)
  // Soft controls (ADMIN-AI-RUNTIME-CONTROLS-1).
  const [controls, setControls] = useState<AdminAiRuntimeControls | null>(null)
  const [controlsBusy, setControlsBusy] = useState(false)
  const [controlsPending, setControlsPending] = useState<ControlsPending>(null)

  // READ-ONLY load — fetches health + jobs + soft controls; never creates a job.
  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [h, j, c] = await Promise.all([adminApi.aiQueueHealth(), adminApi.aiJobs(filters), adminApi.aiRuntimeControls()])
      setHealth(h.data)
      setRows(j.data.jobs)
      setTotal(j.data.total)
      setControls(c.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить AI Runtime'))
    } finally {
      setLoading(false)
    }
  }, [filters])

  // Explicit confirmed soft-control change. Triggered only from ConfirmDialog —
  // NEVER on render. PATCH does not enqueue/charge/call a provider.
  const runControlsPending = useCallback(async () => {
    if (!controlsPending) return
    const { patch } = controlsPending
    setControlsPending(null)
    setControlsBusy(true)
    try {
      const res = await adminApi.updateAiRuntimeControls(patch)
      setControls(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось изменить контроль AI Runtime'))
    } finally {
      setControlsBusy(false)
    }
  }, [controlsPending])

  useEffect(() => {
    void load()
  }, [load])

  const openDetail = useCallback(async (id: string) => {
    try {
      const res = await adminApi.aiJobDetail(id)
      setDetail(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить задачу'))
    }
  }, [])

  // Explicit confirmed action (retry/cancel). Triggered only from ConfirmDialog.
  const runPending = useCallback(async () => {
    if (!pending) return
    const { kind, id } = pending
    setPending(null)
    setActionBusy(true)
    try {
      if (kind === 'retry') await adminApi.retryAiJob(id)
      else await adminApi.cancelAiJob(id)
      await load()
      if (detail?.id === id) await openDetail(id)
    } catch (err) {
      setError(getApiErrorMessage(err, kind === 'retry' ? 'Не удалось перезапустить задачу' : 'Не удалось отменить задачу'))
    } finally {
      setActionBusy(false)
    }
  }, [pending, load, detail, openDetail])

  const setFilter = (patch: Partial<AdminAiJobsFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }))

  return (
    <div className="space-y-4">
      {health && !health.runtimeEnabled ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
          AI Runtime выключен (AI_RUNTIME_ENABLED=false). Историю можно смотреть; новые задачи не выполняются.
        </div>
      ) : null}

      {/* Safety status badges (KILL-SWITCH-1) */}
      {health ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <SafetyBadge label="Runtime" on={health.runtimeEnabled} />
          <SafetyBadge label="Worker" on={health.workerEnabled} />
          {health.providerBudget.guardEnabled ? (
            <SafetyBadge label="Provider budget" on={health.providerBudget.available} offText={`превышен (${health.providerBudget.reason})`} />
          ) : (
            <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-500">Provider budget guard: выкл</span>
          )}
          {health.providerBudget.guardEnabled && health.providerBudget.failClosed ? (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-500">fail-closed</span>
          ) : null}
          {health.providerBudget.guardEnabled && health.providerBudget.dailyLimitCents != null ? (
            <span className="text-slate-500">день: {(health.providerBudget.dailySpentCents ?? 0)}/{health.providerBudget.dailyLimitCents}¢</span>
          ) : null}
          {health.providerBudget.guardEnabled && health.providerBudget.monthlyLimitCents != null ? (
            <span className="text-slate-500">месяц: {(health.providerBudget.monthlySpentCents ?? 0)}/{health.providerBudget.monthlyLimitCents}¢</span>
          ) : null}
        </div>
      ) : null}

      {/* ── Safety controls (ADMIN-AI-RUNTIME-CONTROLS-1) — SOFT switches ──────── */}
      {controls ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Управление AI Runtime (soft)</h3>
            <span className="text-xs text-slate-400">обновлено: {fmtDate(controls.control.updatedAt)}</span>
          </div>
          <p className="mb-3 text-xs text-slate-500">
            Env/Coolify остаётся верхним hard-выключателем. Admin-переключатели только сужают доступ и не могут включить AI, если hard env выключен.
          </p>

          {/* Hard env gates — read-only */}
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-slate-500">Hard env (read-only):</span>
            <SafetyBadge label="AI_RUNTIME_ENABLED" on={controls.hardRuntimeEnabled} />
            <SafetyBadge label="AI_RUNTIME_WORKER_ENABLED" on={controls.hardWorkerEnabled} />
            <span className="font-medium text-slate-500">Эффективно:</span>
            <SafetyBadge label="Создание" on={controls.effectiveRuntimeEnabled} offText="нет" />
            <SafetyBadge label="Обработка" on={controls.effectiveWorkerEnabled} offText="пауза" />
          </div>

          {/* Warnings */}
          {!controls.hardRuntimeEnabled ? (
            <div className="mb-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Hard-выключатель в инфраструктуре ВЫКЛ (AI_RUNTIME_ENABLED=false) — admin-переключатель не может включить AI.
            </div>
          ) : null}
          {controls.hardWorkerEnabled && !controls.effectiveWorkerEnabled ? (
            <div className="mb-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Воркер на паузе — задачи будут вставать в очередь, но не обрабатываться.
            </div>
          ) : null}
          {controls.emergencyStop ? (
            <div className="mb-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              Активна аварийная остановка{controls.control.reason ? `: ${controls.control.reason}` : ''}. Создание и обработка AI приостановлены.
            </div>
          ) : null}

          {/* Soft toggles + emergency stop */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              disabled={controlsBusy}
              onClick={() => setControlsPending(controls.softRuntimeEnabled
                ? { title: 'Отключить создание AI-задач?', description: 'Soft-стоп: новые AI-задачи не будут создаваться. Кэшированные отчёты и история остаются доступны. Списаний и вызовов провайдера не будет.', tone: 'danger', confirmLabel: 'Отключить', patch: { softRuntimeEnabled: false } }
                : { title: 'Включить создание AI-задач?', description: 'Снять soft-стоп на создание AI-задач. Сработает только если hard env AI_RUNTIME_ENABLED=true.', tone: 'warning', confirmLabel: 'Включить', patch: { softRuntimeEnabled: true } })}
            >
              {controls.softRuntimeEnabled ? 'Отключить создание (soft)' : 'Включить создание (soft)'}
            </button>

            <button
              type="button"
              className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              disabled={controlsBusy}
              onClick={() => setControlsPending(controls.softWorkerEnabled
                ? { title: 'Поставить воркер на паузу?', description: 'Soft-пауза: воркер перестанет брать задачи. Уже стоящие в очереди задачи останутся в очереди. Вызовов провайдера не будет.', tone: 'danger', confirmLabel: 'Пауза', patch: { softWorkerEnabled: false } }
                : { title: 'Возобновить обработку?', description: 'Снять soft-паузу воркера. Сработает только если hard env AI_RUNTIME_WORKER_ENABLED=true.', tone: 'warning', confirmLabel: 'Возобновить', patch: { softWorkerEnabled: true } })}
            >
              {controls.softWorkerEnabled ? 'Пауза воркера (soft)' : 'Возобновить воркер (soft)'}
            </button>

            {controls.emergencyStop ? (
              <button
                type="button"
                className="rounded bg-slate-800 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                disabled={controlsBusy}
                onClick={() => setControlsPending({ title: 'Снять аварийную остановку?', description: 'Soft-переключатели вернутся в действие. Итоговый эффект зависит от hard env и soft-переключателей.', tone: 'warning', confirmLabel: 'Снять стоп', patch: { emergencyStop: false } })}
              >
                Снять аварийную остановку
              </button>
            ) : (
              <button
                type="button"
                className="rounded bg-rose-600 px-3 py-1 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                disabled={controlsBusy}
                onClick={() => setControlsPending({ title: 'Аварийная остановка AI Runtime?', description: 'Создание AI-задач будет приостановлено И воркер перестанет обрабатывать задачи. Уже стоящие в очереди задачи останутся в очереди. Списаний и вызовов провайдера не будет.', tone: 'danger', confirmLabel: 'Аварийно остановить', patch: { emergencyStop: true } })}
              >
                Аварийная остановка
              </button>
            )}
          </div>
        </div>
      ) : null}

      {health ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <HealthCard label="Очередь (QUEUED)" value={health.countsByStatus.QUEUED ?? 0} />
          <HealthCard label="Выполняется" value={health.countsByStatus.RUNNING ?? 0} />
          <HealthCard label="Успешно" value={health.countsByStatus.SUCCEEDED ?? 0} />
          <HealthCard label="Ошибки" value={health.countsByStatus.FAILED ?? 0} warn />
          <HealthCard label="Зависшие" value={health.stuckCount} warn />
          <HealthCard label="С оплатой" value={health.chargedCount} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded border border-slate-300 px-2 py-1 text-sm" value={filters.status ?? ''} onChange={(e) => setFilter({ status: e.target.value || undefined })}>
          <option value="">Все статусы</option>
          {['QUEUED', 'RUNNING', 'RETRYING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className="rounded border border-slate-300 px-2 py-1 text-sm" placeholder="taskType" value={filters.taskType ?? ''} onChange={(e) => setFilter({ taskType: e.target.value || undefined })} />
        <input className="rounded border border-slate-300 px-2 py-1 text-sm" placeholder="userId" value={filters.userId ?? ''} onChange={(e) => setFilter({ userId: e.target.value || undefined })} />
        <label className="flex items-center gap-1 text-sm text-slate-600"><input type="checkbox" checked={!!filters.failedOnly} onChange={(e) => setFilter({ failedOnly: e.target.checked || undefined })} /> только ошибки</label>
        <label className="flex items-center gap-1 text-sm text-slate-600"><input type="checkbox" checked={!!filters.stuckOnly} onChange={(e) => setFilter({ stuckOnly: e.target.checked || undefined })} /> только зависшие</label>
        <label className="flex items-center gap-1 text-sm text-slate-600"><input type="checkbox" checked={filters.hasCharge === true} onChange={(e) => setFilter({ hasCharge: e.target.checked ? true : undefined })} /> с оплатой</label>
        <button type="button" className="rounded bg-slate-900 px-3 py-1 text-sm text-white hover:bg-slate-700" onClick={() => void load()} disabled={loading}>Обновить</button>
      </div>

      {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div> : null}

      {loading ? (
        <div className="py-8 text-center text-slate-400">Загрузка…</div>
      ) : rows.length === 0 ? (
        <div className="py-8 text-center text-slate-400">Задач не найдено.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Статус</th><th className="px-3 py-2">Тип</th><th className="px-3 py-2">User</th>
                <th className="px-3 py-2">Попытки</th><th className="px-3 py-2">Создана</th><th className="px-3 py-2">Длит.</th>
                <th className="px-3 py-2">Оплата</th><th className="px-3 py-2">Инсайт</th><th className="px-3 py-2">Действия</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => (
                <tr key={j.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-2"><StatusBadge status={j.status} />{j.isStuck ? <span className="ml-1 text-xs text-rose-600">завис</span> : null}</td>
                  <td className="px-3 py-2">{j.taskType}</td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-500">{j.userId.slice(0, 8)}</td>
                  <td className="px-3 py-2">{j.attemptsCount}/{j.maxAttempts}</td>
                  <td className="px-3 py-2 text-slate-500">{fmtDate(j.createdAt)}</td>
                  <td className="px-3 py-2 text-slate-500">{fmtDur(j.durationMs)}</td>
                  <td className="px-3 py-2">{j.hasCharge ? <span className="text-emerald-600">✓</span> : '—'}</td>
                  <td className="px-3 py-2">{j.hasInsight ? <span className="text-indigo-600">✓</span> : '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <button type="button" className="text-indigo-600 hover:underline" onClick={() => void openDetail(j.id)}>Детали</button>
                    {j.canRetry ? <button type="button" className="ml-2 text-amber-600 hover:underline disabled:opacity-50" disabled={actionBusy} onClick={() => setPending({ kind: 'retry', id: j.id })}>Перезапуск</button> : null}
                    {j.canCancel ? <button type="button" className="ml-2 text-rose-600 hover:underline disabled:opacity-50" disabled={actionBusy} onClick={() => setPending({ kind: 'cancel', id: j.id })}>Отмена</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="text-xs text-slate-400">Всего: {total}</div>

      {detail ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setDetail(null)}>
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Задача · {detail.taskType}</h3>
              <button type="button" className="text-slate-400 hover:text-slate-700" onClick={() => setDetail(null)}>✕</button>
            </div>
            <div className="space-y-1 text-sm">
              <div><StatusBadge status={detail.status} /> {detail.isStuck ? <span className="text-xs text-rose-600">завис</span> : null}</div>
              <div className="text-slate-500">id: <span className="font-mono text-xs">{detail.id}</span></div>
              <div className="text-slate-500">user: <span className="font-mono text-xs">{detail.userId}</span></div>
              <div className="text-slate-500">создана: {fmtDate(detail.createdAt)} · длит.: {fmtDur(detail.durationMs)}</div>
              <div className="text-slate-500">попытки: {detail.attemptsCount}/{detail.maxAttempts}</div>
              {detail.lastErrorCode ? <div className="text-rose-600">ошибка: {detail.lastErrorCode} — {detail.lastErrorMessage}</div> : null}
            </div>

            {detail.billing ? (
              <div className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-800">
                Списано {detail.billing.creditsCharged} кред. · ledger {detail.billing.ledgerIdShort} · {fmtDate(detail.billing.chargedAt)}
              </div>
            ) : <div className="mt-3 text-sm text-slate-400">Списаний нет.</div>}

            {detail.insight ? (
              <div className="mt-2 rounded border border-indigo-200 bg-indigo-50 p-2 text-sm text-indigo-800">
                Инсайт {detail.insight.insightIdShort} · {detail.insight.status} · {fmtDate(detail.insight.generatedAt)}
              </div>
            ) : null}

            <div className="mt-4">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Попытки</div>
              {detail.attempts.length === 0 ? <div className="text-sm text-slate-400">Нет попыток.</div> : (
                <ul className="space-y-1 text-sm">
                  {detail.attempts.map((a) => (
                    <li key={a.attemptNo} className="rounded border border-slate-100 p-2">
                      #{a.attemptNo} · {a.status} · {a.provider ?? '—'} · {fmtDate(a.startedAt)}→{fmtDate(a.finishedAt)}
                      {a.totalTokens != null ? ` · ${a.totalTokens} ток.` : ''}
                      {a.errorCode ? <div className="text-rose-600">{a.errorCode} — {a.errorMessage}</div> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-4 flex gap-2">
              {detail.canRetry ? <button type="button" className="rounded bg-amber-500 px-3 py-1 text-sm text-white disabled:opacity-50" disabled={actionBusy} onClick={() => setPending({ kind: 'retry', id: detail.id })}>Перезапустить</button> : null}
              {detail.canCancel ? <button type="button" className="rounded bg-rose-500 px-3 py-1 text-sm text-white disabled:opacity-50" disabled={actionBusy} onClick={() => setPending({ kind: 'cancel', id: detail.id })}>Отменить</button> : null}
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === 'retry' ? 'Перезапустить задачу?' : 'Отменить задачу?'}
        description={pending?.kind === 'retry'
          ? 'Задача вернётся в очередь. Кредиты спишутся только при успешном завершении.'
          : 'Будет запрошена отмена. Выполняющаяся задача остановится на границе попытки.'}
        tone={pending?.kind === 'cancel' ? 'danger' : 'warning'}
        confirmLabel={pending?.kind === 'retry' ? 'Перезапустить' : 'Отменить задачу'}
        onConfirm={() => void runPending()}
        onCancel={() => setPending(null)}
      />

      {/* Confirm for SOFT control changes (enable/disable runtime, pause/resume worker, emergency stop). */}
      <ConfirmDialog
        open={controlsPending !== null}
        title={controlsPending?.title ?? ''}
        description={controlsPending?.description ?? ''}
        tone={controlsPending?.tone ?? 'warning'}
        confirmLabel={controlsPending?.confirmLabel ?? 'Подтвердить'}
        onConfirm={() => void runControlsPending()}
        onCancel={() => setControlsPending(null)}
      />
    </div>
  )
}
