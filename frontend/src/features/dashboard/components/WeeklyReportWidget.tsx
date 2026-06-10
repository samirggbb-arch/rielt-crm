import { useCallback, useEffect, useRef, useState } from 'react'
import { AiIcon } from '@/components/comisio'
import { aiApi, WEEKLY_REPORT_COST, type DashboardWeeklyReportInsight } from '@/api/ai'
import { getApiErrorCode, getApiErrorMessage } from '@/api/errors'
import { normalizeWeeklyReportContent } from './weeklyReportContent'

// DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1 — the dashboard's first GENUINE AI surface.
//
// Contract (enforced here + on the backend):
//   - Page load READS the cached insight only — it NEVER enqueues a job, calls a
//     provider, or charges. Generation is an explicit user click.
//   - Generate/Refresh → POST /api/ai/jobs taskType=weekly_report (gated + billed
//     on SUCCESS only via BL-198e). Polls the job, then re-reads the cache.
//   - A cached read never charges. Failed/cancelled jobs never charge.

const TERMINAL: ReadonlyArray<string> = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED']
const POLL_INTERVAL_MS = 2000
const POLL_FIRST_DELAY_MS = 1200
const MAX_POLLS = 40 // ~80s ceiling — bounded, never polls forever

function formatWhen(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
}

function List({ title, items }: { title: string; items?: string[] }) {
  if (!items || items.length === 0) return null
  return (
    <div className="dash-air-block">
      <div className="dash-air-block-title">{title}</div>
      <ul className="dash-air-list">
        {items.slice(0, 12).map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    </div>
  )
}

function Metrics({ items }: { items: { label: string; value: string }[] }) {
  if (!items.length) return null
  return (
    <div className="dash-air-metrics">
      {items.map((m, i) => (
        <span key={i} className="dash-air-badge">
          <span className="dash-air-badge-label">{m.label}</span>
          <span className="dash-air-badge-value">{m.value}</span>
        </span>
      ))}
    </div>
  )
}

export function WeeklyReportWidget() {
  const [insight, setInsight] = useState<DashboardWeeklyReportInsight | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const activeJobIdRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  const fetchInsight = useCallback(async () => {
    try {
      const data = await aiApi.getDashboardWeeklyReport()
      if (mountedRef.current) setInsight(data)
    } catch (err) {
      if (mountedRef.current) setError(getApiErrorMessage(err, 'Не удалось загрузить AI-отчёт'))
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [])

  // READ-ONLY on mount — never generates / enqueues / charges.
  useEffect(() => {
    mountedRef.current = true
    void fetchInsight()
    return () => {
      mountedRef.current = false
      activeJobIdRef.current = null
    }
  }, [fetchInsight])

  const pollJob = useCallback(
    (jobId: string) => {
      let attempts = 0
      const tick = async () => {
        if (!mountedRef.current || activeJobIdRef.current !== jobId) return
        attempts += 1
        try {
          const job = await aiApi.getAiJob(jobId)
          if (!mountedRef.current || activeJobIdRef.current !== jobId) return
          if (TERMINAL.includes(job.status)) {
            activeJobIdRef.current = null
            setGenerating(false)
            if (job.status === 'SUCCEEDED') {
              await fetchInsight()
            } else {
              setError('Не удалось создать отчёт. Кредиты не списаны.')
              await fetchInsight()
            }
            return
          }
        } catch {
          // transient network/poll error — keep trying until the bound below
        }
        if (attempts >= MAX_POLLS) {
          activeJobIdRef.current = null
          setGenerating(false)
          await fetchInsight() // pick up persistent GENERATING/READY state
          return
        }
        window.setTimeout(() => void tick(), POLL_INTERVAL_MS)
      }
      window.setTimeout(() => void tick(), POLL_FIRST_DELAY_MS)
    },
    [fetchInsight],
  )

  const handleGenerate = useCallback(async () => {
    if (generating || activeJobIdRef.current) return // no duplicate jobs on re-click/re-render
    setError(null)
    setGenerating(true)
    const idempotencyKey = `dash-weekly-${Date.now()}` // stable per click, not per render
    try {
      const job = await aiApi.createWeeklyReportJob(idempotencyKey)
      activeJobIdRef.current = job.id
      pollJob(job.id)
    } catch (err) {
      setGenerating(false)
      const code = getApiErrorCode(err)
      if (code === 'INSUFFICIENT_CREDITS') {
        setError('Недостаточно Comisio Coins. Пополните баланс, чтобы создать отчёт.')
      } else if (code === 'AI_BLOCKED') {
        setError('AI-функции заблокированы для аккаунта. Обратитесь в поддержку.')
      } else if (code === 'AI_RUNTIME_DISABLED') {
        setError('AI-отчёты временно недоступны. Попробуйте позже.')
      } else {
        setError(getApiErrorMessage(err, 'Не удалось создать отчёт. Кредиты не списаны.'))
      }
    }
  }, [generating, pollJob])

  const isGeneratingView = generating || insight?.state === 'GENERATING' || insight?.isGenerating === true
  const runtimeOff = insight?.runtimeEnabled === false
  // Normalize object | JSON-string | plain-text content into clean sections — the
  // user must never see raw JSON braces for a parseable report.
  const report = normalizeWeeklyReportContent(insight?.content ?? null, insight?.summaryText ?? null)
  const state = insight?.state ?? 'MISSING'

  const generateLabel = (state === 'READY' || state === 'STALE')
    ? `Обновить отчёт — ${WEEKLY_REPORT_COST} кредитов`
    : `Сгенерировать отчёт — ${WEEKLY_REPORT_COST} кредитов`

  const generateBtn = (
    <button
      type="button"
      className="dash-air-btn"
      onClick={() => void handleGenerate()}
      disabled={isGeneratingView || runtimeOff}
      title={runtimeOff ? 'AI-отчёты временно отключены' : undefined}
    >
      {generateLabel}
    </button>
  )

  return (
    <section className="dash-air-card" aria-label="AI-отчёт за неделю">
      <header className="dash-air-head">
        <span className="dash-air-mark" aria-hidden="true"><AiIcon /></span>
        <div className="dash-air-title">
          <strong>AI · Отчёт за неделю</strong>
          {insight?.isAiGenerated && insight.generatedAt ? (
            <span className="dash-air-meta">сгенерировано ИИ · {formatWhen(insight.generatedAt)}</span>
          ) : null}
        </div>
      </header>

      {/* KILL-SWITCH-1: runtime disabled — cached report still shows, Generate disabled. */}
      {runtimeOff ? <div className="dash-air-stale">AI-отчёты временно отключены администратором. Кэшированный отчёт доступен только для чтения.</div> : null}

      {error ? <div className="dash-air-error" role="alert">{error}</div> : null}

      {loading ? (
        <div className="dash-air-body dash-air-muted">Загрузка…</div>
      ) : isGeneratingView ? (
        <div className="dash-air-body">
          <div className="dash-air-muted">Отчёт создаётся… это занимает несколько секунд.</div>
        </div>
      ) : state === 'FAILED' ? (
        <div className="dash-air-body">
          <div className="dash-air-muted">Не удалось создать отчёт. Кредиты не списаны.</div>
          <div className="dash-air-actions">{generateBtn}</div>
        </div>
      ) : (state === 'READY' || state === 'STALE') && report ? (
        <div className="dash-air-body">
          {state === 'STALE' ? (
            <div className="dash-air-stale">Данные изменились — отчёт может быть устаревшим.</div>
          ) : null}
          {report.title ? <div className="dash-air-report-title">{report.title}</div> : null}
          {report.summary ? <p className="dash-air-summary">{report.summary}</p> : null}
          <List title="Что важно" items={report.highlights} />
          <List title="Риски" items={report.risks} />
          <List title="Что сделать дальше" items={report.nextActions} />
          <Metrics items={report.metrics} />
          {report.summary && !report.hasStructuredSections ? (
            <div className="dash-air-note">Детальные пункты появятся после следующего обновления отчёта.</div>
          ) : null}
          <div className="dash-air-actions">{generateBtn}</div>
        </div>
      ) : (
        // MISSING / INVALIDATED — explicitly NOT an AI claim; nothing was analysed yet.
        <div className="dash-air-body">
          <div className="dash-air-muted">ИИ-отчёт ещё не создан.</div>
          <div className="dash-air-actions">{generateBtn}</div>
          {runtimeOff ? <div className="dash-air-note">AI-отчёты временно отключены администратором.</div> : null}
        </div>
      )}
    </section>
  )
}

export default WeeklyReportWidget
