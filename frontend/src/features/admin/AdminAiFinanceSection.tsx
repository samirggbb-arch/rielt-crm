import { useEffect, useState } from 'react'
import { adminApi } from '@/api/admin'
import type { AiFinanceFilters, AiFinanceSummary, AiFinanceUsageRow } from '@/types/admin'

// ─────────────────────────────────────────────────────────────────────────────
// Formatters
// ─────────────────────────────────────────────────────────────────────────────

function fmtRub(v: number) {
  return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) + ' ₽'
}
function fmtUsd(v: number) {
  return '$' + new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(v)
}
function fmtNum(v: number) {
  return new Intl.NumberFormat('ru-RU').format(v)
}
function fmtPercent(v: number) {
  return v.toFixed(1) + '%'
}
function fmtMs(v: number) {
  return v >= 1000 ? (v / 1000).toFixed(1) + ' с' : v + ' мс'
}
function fmtDate(v: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(v))
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th className="border-b border-slate-100 px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-400 whitespace-nowrap">
      {children}
    </th>
  )
}

function Td({ children, mono, className }: { children?: React.ReactNode; mono?: boolean; className?: string }) {
  return (
    <td className={`border-b border-slate-100 px-3 py-2.5 text-[12.5px] ${mono ? 'font-mono' : ''} text-slate-700 ${className ?? ''}`}>
      {children ?? <span className="text-slate-300">—</span>}
    </td>
  )
}

function LegacyCell() {
  return (
    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
      нет данных
    </span>
  )
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return <LegacyCell />
  const cls =
    status === 'success' ? 'bg-emerald-100 text-emerald-700' :
    status === 'fallback' ? 'bg-amber-100 text-amber-700' :
    'bg-rose-100 text-rose-700'
  const labels: Record<string, string> = { success: 'успех', fallback: 'fallback', error: 'ошибка' }
  return <span className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold ${cls}`}>{labels[status] ?? status}</span>
}

interface KpiCardProps {
  label: string
  value: string
  sub?: string
  tone: 'blue' | 'violet' | 'green' | 'amber' | 'rose'
  icon: React.ReactNode
}

function KpiCard({ label, value, sub, tone, icon }: KpiCardProps) {
  const tones = {
    blue:   'bg-[var(--c-accent-soft)] text-[var(--c-accent)]',
    violet: 'bg-violet-50 text-violet-600',
    green:  'bg-emerald-50 text-emerald-600',
    amber:  'bg-amber-50 text-amber-700',
    rose:   'bg-rose-50 text-rose-600',
  }
  return (
    <div className="rounded-[14px] border border-slate-100 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-400 leading-tight">{label}</div>
        <div className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${tones[tone]}`}>{icon}</div>
      </div>
      <div className="font-display text-[19px] font-extrabold leading-none tracking-normal text-[#0B1020]">{value}</div>
      {sub ? <div className="mt-1.5 text-[11px] font-medium text-slate-400">{sub}</div> : null}
    </div>
  )
}

function Svg({ d, className = 'h-3.5 w-3.5' }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={d} />
    </svg>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// User cell — shows name/email with click-to-open billing drawer
// ─────────────────────────────────────────────────────────────────────────────

function UserCell({
  row,
  onOpenUser,
}: {
  row: AiFinanceUsageRow
  onOpenUser?: (userId: string) => void
}) {
  const display = row.userName ?? row.userEmail ?? null
  const sub = row.userName && row.userEmail ? row.userEmail : null
  const shortId = row.userId.slice(0, 8) + '…'

  const inner = (
    <div className="min-w-0">
      {display ? (
        <>
          <div className="truncate text-[12px] font-semibold text-slate-800 max-w-[150px]">{display}</div>
          {sub ? <div className="truncate text-[10.5px] text-slate-400 max-w-[150px]">{sub}</div> : null}
        </>
      ) : (
        <div className="font-mono text-[11px] text-slate-400">{shortId}</div>
      )}
    </div>
  )

  if (onOpenUser) {
    return (
      <button
        type="button"
        onClick={() => onOpenUser(row.userId)}
        className="flex items-center gap-1 text-left hover:underline focus:outline-none"
        title="Открыть карточку пользователя"
      >
        {inner}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          className="h-3 w-3 shrink-0 text-slate-300" aria-hidden>
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
        </svg>
      </button>
    )
  }

  return inner
}

// ─────────────────────────────────────────────────────────────────────────────
// Props
// ─────────────────────────────────────────────────────────────────────────────

interface Props {
  onOpenUser?: (userId: string) => void
}

// ─────────────────────────────────────────────────────────────────────────────
// Main section
// ─────────────────────────────────────────────────────────────────────────────

export default function AdminAiFinanceSection({ onOpenUser }: Props) {
  const [filters, setFilters] = useState<AiFinanceFilters>({})
  const [summary, setSummary] = useState<AiFinanceSummary | null>(null)
  const [rows, setRows] = useState<AiFinanceUsageRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [tableLoading, setTableLoading] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [error, setError] = useState('')

  function loadSummary(f: AiFinanceFilters) {
    setSummaryLoading(true)
    adminApi.getAiFinanceSummary(f)
      .then(({ data }) => { setSummary(data); setError('') })
      .catch(() => setError('Не удалось загрузить сводку'))
      .finally(() => setSummaryLoading(false))
  }

  function loadTable(f: AiFinanceFilters, p: number) {
    setTableLoading(true)
    adminApi.getAiFinanceUsage({ ...f, page: p, pageSize: 50 })
      .then(({ data }) => {
        setRows(data.items)
        setTotal(data.total)
        setTotalPages(data.totalPages)
      })
      .catch(() => { /* toast via interceptor */ })
      .finally(() => setTableLoading(false))
  }

  useEffect(() => {
    loadSummary(filters)
    loadTable(filters, 1)
    setPage(1)
  }, [])

  function applyFilters() {
    loadSummary(filters)
    loadTable(filters, 1)
    setPage(1)
  }

  function resetFilters() {
    const empty: AiFinanceFilters = {}
    setFilters(empty)
    loadSummary(empty)
    loadTable(empty, 1)
    setPage(1)
  }

  function handlePageChange(next: number) {
    setPage(next)
    loadTable(filters, next)
  }

  async function handleExport() {
    setExportLoading(true)
    try {
      await adminApi.exportAiFinanceCsv(filters)
    } finally {
      setExportLoading(false)
    }
  }

  const marginColor = summary && summary.grossMarginPercent >= 0 ? 'text-emerald-600' : 'text-rose-600'

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold">AI Финансы</h1>
          <p className="mt-1 max-w-xl text-[12.5px] font-medium leading-5 text-slate-400">
            Расход рассчитывается по токенам провайдера из AiUsageLedger.
            {summary
              ? ` Выручка оценочная: Coin × ${summary.coinSellPriceRub} ₽ / Coin (цена Coin для расчёта маржи).`
              : ' Выручка оценочная (цена Coin задаётся в AI_COIN_SELL_PRICE_RUB).'}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={exportLoading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[12.5px] font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900 disabled:opacity-50"
          >
            <Svg d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
            {exportLoading ? 'Экспорт...' : 'Скачать CSV'}
          </button>
          <p className="text-[10.5px] text-slate-400">CSV не содержит тексты запросов и API-ключи.</p>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</div>
      ) : null}

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-[12px] border border-slate-100 bg-white px-4 py-3.5">
        <div className="flex flex-col gap-1">
          <label className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-400">С даты</label>
          <input
            type="date"
            value={filters.from ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value || undefined }))}
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-[12.5px] text-slate-700 focus:border-rose-300 focus:outline-none"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-400">По дату</label>
          <input
            type="date"
            value={filters.to ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value || undefined }))}
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-[12.5px] text-slate-700 focus:border-rose-300 focus:outline-none"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-400">Статус</label>
          <select
            value={filters.status ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value || undefined }))}
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-[12.5px] text-slate-700 focus:border-rose-300 focus:outline-none"
          >
            <option value="">Все</option>
            <option value="success">Успешные</option>
            <option value="fallback">Fallback</option>
            <option value="error">Ошибки</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-400">Модель</label>
          <select
            value={filters.model ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, model: e.target.value || undefined }))}
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-[12.5px] text-slate-700 focus:border-rose-300 focus:outline-none"
          >
            <option value="">Все</option>
            <option value="claude-sonnet-4-6">Sonnet 4.6</option>
            <option value="claude-haiku-4-5-20251001">Haiku 4.5</option>
            <option value="claude-opus-4-7">Opus 4.7</option>
            <option value="local-fallback">local-fallback</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-400">
            Пользователь (ID)
          </label>
          <input
            type="text"
            placeholder="user ID…"
            value={filters.userId ?? ''}
            onChange={(e) => setFilters((f) => ({ ...f, userId: e.target.value || undefined }))}
            className="h-8 w-44 rounded-lg border border-slate-200 px-2.5 text-[12px] font-mono text-slate-700 focus:border-rose-300 focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={applyFilters}
            className="h-8 rounded-lg bg-rose-500 px-4 text-[12.5px] font-semibold text-white hover:bg-rose-600"
          >
            Применить
          </button>
          <button
            type="button"
            onClick={resetFilters}
            className="h-8 rounded-lg border border-slate-200 px-3 text-[12.5px] font-semibold text-slate-500 hover:border-slate-300"
          >
            Сброс
          </button>
        </div>
      </div>

      {/* KPI cards — 7 cards */}
      {summaryLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-[14px] bg-slate-100" />
          ))}
        </div>
      ) : summary ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          <KpiCard
            label="Запросов"
            value={fmtNum(summary.totalRequests)}
            sub={`✓ ${summary.successCount} · fb ${summary.fallbackCount}`}
            tone="blue"
            icon={<Svg d="M13 10V3L4 14h7v7l9-11h-7z" />}
          />
          <KpiCard
            label="Расход ₽"
            value={fmtRub(summary.totalProviderCostRub)}
            sub={`${fmtNum(summary.totalInputTokens + summary.totalOutputTokens)} токенов`}
            tone="rose"
            icon={<Svg d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />}
          />
          <KpiCard
            label="Расход $"
            value={fmtUsd(summary.totalProviderCostUsd)}
            sub={`вх. ${fmtNum(summary.totalInputTokens)} / исх. ${fmtNum(summary.totalOutputTokens)}`}
            tone="amber"
            icon={<Svg d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />}
          />
          <KpiCard
            label="Списано Coins"
            value={fmtNum(summary.totalCoinsCharged)}
            sub={`≈ ${fmtRub(summary.estimatedRevenueRubFromCoins)} выручка`}
            tone="violet"
            icon={<Svg d="M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10zm0-14v4l3 3" />}
          />
          <KpiCard
            label="Средн. цена AI-лида"
            value={fmtRub(summary.avgCostRubPerSuccess)}
            sub="на успешный запрос"
            tone="rose"
            icon={<Svg d="M22 12h-4l-3 9L9 3l-3 9H2" />}
          />
          <KpiCard
            label="Средняя задержка"
            value={fmtMs(summary.avgDurationMs)}
            tone="blue"
            icon={<Svg d="M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10zm0-14v4l3 3" />}
          />
          <KpiCard
            label="Валовая маржа"
            value={fmtPercent(summary.grossMarginPercent)}
            sub={fmtRub(summary.grossMarginRub)}
            tone={summary.grossMarginPercent >= 0 ? 'green' : 'rose'}
            icon={<Svg d="M22 12h-4l-3 9L9 3l-3 9H2" />}
          />
        </div>
      ) : null}

      {/* Stats row */}
      {summary ? (
        <div className="rounded-[10px] border border-slate-100 bg-white px-4 py-2.5">
          <div className="flex flex-wrap gap-6 text-[12px] font-medium text-slate-500">
            <span>Вх. токены: <b className="font-bold text-slate-800">{fmtNum(summary.totalInputTokens)}</b></span>
            <span>Исх. токены: <b className="font-bold text-slate-800">{fmtNum(summary.totalOutputTokens)}</b></span>
            <span>Fallback: <b className="font-bold text-slate-800">{summary.fallbackCount}</b></span>
            <span>Ошибки: <b className="font-bold text-amber-700">{summary.errorCount}</b></span>
            <span>Валовая маржа ₽: <b className={`font-bold ${marginColor}`}>{fmtRub(summary.grossMarginRub)}</b></span>
          </div>
        </div>
      ) : null}

      {/* Usage table */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[12.5px] font-medium text-slate-400">
            {total > 0 ? `${fmtNum(total)} записей · страница ${page} / ${totalPages}` : 'Нет данных'}
          </p>
        </div>

        <div className="overflow-x-auto overflow-hidden rounded-[14px] border border-slate-100 bg-white">
          {tableLoading ? (
            <div className="flex h-40 items-center justify-center">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <Th>Дата</Th>
                  <Th>Пользователь</Th>
                  <Th>Действие</Th>
                  <Th>Модель</Th>
                  <Th>Вх. токены</Th>
                  <Th>Исх. токены</Th>
                  <Th>Стоим. $</Th>
                  <Th>Стоим. ₽</Th>
                  <Th>Coins</Th>
                  <Th>Задержка</Th>
                  <Th>Статус</Th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-sm text-slate-400">
                      Нет данных за выбранный период
                    </td>
                  </tr>
                ) : rows.map((row) => {
                  const isLegacy = row.callStatus == null
                  return (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <Td>{fmtDate(row.createdAt)}</Td>
                      <td className="border-b border-slate-100 px-3 py-2.5">
                        <UserCell row={row} onOpenUser={onOpenUser} />
                      </td>
                      <Td>{row.actionLabel ?? row.actionType ?? null}</Td>
                      <Td>
                        {row.model ? (
                          <span className="block max-w-[130px] truncate text-[11.5px] font-mono">
                            {row.model.replace('claude-', '')}
                          </span>
                        ) : null}
                      </Td>
                      <Td mono>
                        {isLegacy ? <LegacyCell /> : row.inputTokens != null ? fmtNum(row.inputTokens) : null}
                      </Td>
                      <Td mono>
                        {isLegacy ? <LegacyCell /> : row.outputTokens != null ? fmtNum(row.outputTokens) : null}
                      </Td>
                      <Td mono>
                        {isLegacy ? <LegacyCell /> : row.providerCostUsd != null ? fmtUsd(row.providerCostUsd) : null}
                      </Td>
                      <Td mono>
                        {isLegacy ? <LegacyCell /> : row.providerCostRub != null ? fmtRub(row.providerCostRub) : null}
                      </Td>
                      <Td mono>{Math.abs(row.creditsDelta)}</Td>
                      <Td mono>
                        {isLegacy ? <LegacyCell /> : row.durationMs != null ? fmtMs(row.durationMs) : null}
                      </Td>
                      <td className="border-b border-slate-100 px-3 py-2.5">
                        <StatusBadge status={row.callStatus} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => handlePageChange(page - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-300 disabled:opacity-40"
            >
              ← Назад
            </button>
            <span className="text-xs text-slate-500">{page} / {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => handlePageChange(page + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-300 disabled:opacity-40"
            >
              Вперёд →
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
