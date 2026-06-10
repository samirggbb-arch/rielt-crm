import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AiIcon } from '@/components/comisio'
import { aiApi, WEEKLY_REPORT_COST, type AiJobStatusValue, type DashboardWeeklyReportInsight } from '@/api/ai'
import { getApiErrorCode, getApiErrorMessage } from '@/api/errors'
import { normalizeWeeklyReportContent } from './weeklyReportContent'
import { AiJobProgressNotice } from './AiJobProgressNotice'
import { describeAiJobStatus, mapAiJobErrorCopy } from './aiJobStatus'

// DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1 — the dashboard's first GENUINE AI surface.
// DASHBOARD-AI-WIDGET-POLISH-1 — premium, client-demo-ready visual polish only:
// no backend / provider / billing / polling behaviour changed.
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

// What the AI report will analyse — shown ONLY in the pre-generation empty state
// as a value preview (future intent), never as a claim that analysis happened.
const COVERAGE: { label: string; icon: ReactNode }[] = [
  { label: 'Сделки и воронка', icon: <CoverageIcon><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></CoverageIcon> },
  { label: 'Клиенты и лиды', icon: <CoverageIcon><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /></CoverageIcon> },
  { label: 'Показы', icon: <CoverageIcon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></CoverageIcon> },
  { label: 'Просроченные задачи', icon: <CoverageIcon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></CoverageIcon> },
  { label: 'Риски', icon: <CoverageIcon><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><path d="M12 9v4M12 17h.01" /></CoverageIcon> },
  { label: 'Следующие шаги', icon: <CoverageIcon><path d="M5 12h14M13 6l6 6-6 6" /></CoverageIcon> },
]

function CoverageIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="dash-air-chip-ic" aria-hidden="true">
      {children}
    </svg>
  )
}

function formatWhen(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
}

function List({ title, items, tone }: { title: string; items?: string[]; tone?: 'risk' | 'action' }) {
  if (!items || items.length === 0) return null
  return (
    <div className={`dash-air-block${tone ? ` dash-air-block-${tone}` : ''}`}>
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
  // FRONTEND-STATUS-1: live, user-facing status of the active job (presentation only).
  const [jobStatus, setJobStatus] = useState<AiJobStatusValue | null>(null)
  const [jobAttempts, setJobAttempts] = useState<{ count: number; max: number } | null>(null)
  const [timedOut, setTimedOut] = useState(false)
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
          // Surface live status (queued vs processing) + safe attempt counter.
          setJobStatus(job.status)
          if (typeof job.attemptsCount === 'number' && typeof job.maxAttempts === 'number') {
            setJobAttempts({ count: job.attemptsCount, max: job.maxAttempts })
          }
          if (TERMINAL.includes(job.status)) {
            activeJobIdRef.current = null
            setGenerating(false)
            if (job.status === 'SUCCEEDED') {
              setJobStatus(null) // clear so a fresh READY view isn't treated as a finished job
              await fetchInsight()
            } else {
              // Map the SAFE terminal code (e.g. invalid_provider_output,
              // AI_PROVIDER_BUDGET_EXCEEDED) — never raw provider output.
              setError(mapAiJobErrorCopy(job.errorCode))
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
          setTimedOut(true) // bounded polling gave up — show calm timeout copy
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
    setTimedOut(false)
    setJobAttempts(null)
    setJobStatus('QUEUED') // optimistic — real status arrives on the first poll
    setGenerating(true)
    const idempotencyKey = `dash-weekly-${Date.now()}` // stable per click, not per render
    try {
      const job = await aiApi.createWeeklyReportJob(idempotencyKey)
      activeJobIdRef.current = job.id
      setJobStatus(job.status)
      if (typeof job.attemptsCount === 'number' && typeof job.maxAttempts === 'number') {
        setJobAttempts({ count: job.attemptsCount, max: job.maxAttempts })
      }
      pollJob(job.id)
    } catch (err) {
      setGenerating(false)
      setJobStatus(null)
      // Prefer the stable backend `code`; fall back to a safe generic message.
      const code = getApiErrorCode(err)
      setError(code ? mapAiJobErrorCopy(code) : getApiErrorMessage(err, 'Не удалось создать отчёт. Кредиты не списаны.'))
    }
  }, [generating, pollJob])

  // A terminal non-success job (FAILED/CANCELLED/EXPIRED) ends the generating
  // view immediately, even if the cached insight hasn't flipped to FAILED yet.
  const jobEndedNonSuccess = jobStatus === 'FAILED' || jobStatus === 'CANCELLED' || jobStatus === 'EXPIRED'
  const isGeneratingView =
    !jobEndedNonSuccess && (generating || insight?.state === 'GENERATING' || insight?.isGenerating === true)
  const runtimeOff = insight?.runtimeEnabled === false
  // Normalize object | JSON-string | plain-text content into clean sections — the
  // user must never see raw JSON braces for a parseable report.
  const report = normalizeWeeklyReportContent(insight?.content ?? null, insight?.summaryText ?? null)
  const state = insight?.state ?? 'MISSING'
  const isReady = (state === 'READY' || state === 'STALE') && !!report
  // Dedicated failed card only when there is no readable report to fall back to
  // (a failed *refresh* over an existing report keeps showing the report + a banner).
  const showFailed = (jobEndedNonSuccess || state === 'FAILED') && !isReady
  const failTitle = jobEndedNonSuccess ? describeAiJobStatus(jobStatus).label : 'Не удалось создать отчёт'

  // CTA copy is state-aware: a strong value-led label before first generation, a
  // calm "refresh" once a report exists, a recovery label after a failure.
  const generateLabel = isReady
    ? `Обновить отчёт — ${WEEKLY_REPORT_COST} кредитов`
    : state === 'FAILED'
      ? `Попробовать снова — ${WEEKLY_REPORT_COST} кредитов`
      : `Получить AI-анализ недели — ${WEEKLY_REPORT_COST} кредитов`

  const generateBtn = (
    <button
      type="button"
      className="dash-air-btn"
      onClick={() => void handleGenerate()}
      disabled={isGeneratingView || runtimeOff}
      title={runtimeOff ? 'AI-отчёты временно отключены' : undefined}
    >
      <AiIcon className="dash-air-btn-ic" />
      {generateLabel}
    </button>
  )

  return (
    <section className={`dash-air-card${runtimeOff ? ' is-off' : ''}`} aria-label="AI-отчёт за неделю">
      <header className="dash-air-head">
        <span className="dash-air-mark" aria-hidden="true"><AiIcon /></span>
        <div className="dash-air-title">
          <div className="dash-air-title-row">
            <strong>Отчёт за неделю</strong>
            <span className="dash-air-pill">AI</span>
          </div>
          {insight?.isAiGenerated && insight.generatedAt ? (
            <span className="dash-air-meta">сгенерировано ИИ · {formatWhen(insight.generatedAt)}</span>
          ) : (
            <span className="dash-air-meta">AI-сводка по активности вашей CRM</span>
          )}
        </div>
      </header>

      {/* KILL-SWITCH-1: runtime disabled — cached report still shows, Generate disabled. */}
      {runtimeOff ? <div className="dash-air-soft">AI-отчёты временно отключены администратором. Сохранённый отчёт доступен для чтения.</div> : null}

      {error ? <div className="dash-air-error" role="alert">{error}</div> : null}

      {loading ? (
        <div className="dash-air-body">
          <div className="dash-air-skeleton" aria-hidden="true">
            <span className="dash-air-skel-line w-3/4" />
            <span className="dash-air-skel-line w-full" />
            <span className="dash-air-skel-line w-2/3" />
          </div>
        </div>
      ) : isGeneratingView ? (
        <div className="dash-air-body">
          <div className="dash-air-generating">
            <span className="dash-air-spinner" aria-hidden="true" />
            <div className="dash-air-gen-copy">
              <div className="dash-air-gen-title">AI формирует отчёт…</div>
              <AiJobProgressNotice
                status={jobStatus ?? 'QUEUED'}
                attemptsCount={jobAttempts?.count}
                maxAttempts={jobAttempts?.max}
                timedOut={timedOut}
              />
            </div>
          </div>
          <div className="dash-air-skeleton" aria-hidden="true">
            <span className="dash-air-skel-line w-full" />
            <span className="dash-air-skel-line w-5/6" />
            <span className="dash-air-skel-line w-2/3" />
          </div>
        </div>
      ) : showFailed ? (
        <div className="dash-air-body">
          <div className="dash-air-failed">
            <span className="dash-air-fail-ic" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" />
              </svg>
            </span>
            <div className="dash-air-fail-copy">
              <div className="dash-air-fail-title">{failTitle}</div>
              <div className="dash-air-muted">Кредиты не списаны — можно попробовать ещё раз.</div>
            </div>
          </div>
          <div className="dash-air-actions">{generateBtn}</div>
        </div>
      ) : isReady ? (
        <div className="dash-air-body">
          {state === 'STALE' ? (
            <div className="dash-air-stale">Данные изменились — отчёт может быть устаревшим. Обновите, чтобы пересчитать.</div>
          ) : null}
          {report.title ? <div className="dash-air-report-title">{report.title}</div> : null}
          {report.summary ? (
            <div className="dash-air-summary-card">
              <span className="dash-air-summary-tag">Итог недели</span>
              <p className="dash-air-summary">{report.summary}</p>
            </div>
          ) : null}
          {/* WEEKLY-REPORT-V2: week score chip (reuses the metric-badge styling). */}
          {report.weekScore !== null ? (
            <div className="dash-air-metrics">
              <span className="dash-air-badge">
                <span className="dash-air-badge-label">Оценка недели</span>
                <span className="dash-air-badge-value">{report.weekScore}/100</span>
              </span>
            </div>
          ) : null}
          {report.insufficientData && report.note ? (
            <div className="dash-air-note">{report.note}</div>
          ) : null}
          <List title="Что важно" items={report.highlights} />
          <List title="Главные риски" items={report.risks} tone="risk" />
          <List title="Возможности" items={report.opportunities} tone="action" />
          <List title="Кого не забыть" items={report.followUpNeeded} tone="action" />
          <List title="Что сделать завтра" items={report.tomorrowActions} tone="action" />
          <List title="План на неделю" items={report.weekActions} tone="action" />
          {/* Legacy V1 fallback: only when the V2 action lists are absent (old cached reports). */}
          {report.tomorrowActions.length === 0 && report.weekActions.length === 0 ? (
            <List title="Что сделать дальше" items={report.nextActions} tone="action" />
          ) : null}
          <Metrics items={report.metrics} />
          {report.summary && !report.hasStructuredSections ? (
            <div className="dash-air-note">Детальные пункты появятся после следующего обновления отчёта.</div>
          ) : null}
          <div className="dash-air-actions">{generateBtn}</div>
        </div>
      ) : (
        // MISSING / INVALIDATED — explicitly NOT an AI claim; nothing was analysed yet.
        // Persuasive pre-generation state: describes (in future tense) what the
        // report WILL cover, drawn from the user's own CRM activity.
        <div className="dash-air-body">
          <div className="dash-air-empty">
            <div className="dash-air-empty-head">
              <strong>ИИ-отчёт ещё не создан</strong>
              <span className="dash-air-muted">
                AI проанализирует активность вашей CRM за неделю и соберёт сводку с рисками и следующими шагами.
              </span>
            </div>
            <div className="dash-air-coverage">
              {COVERAGE.map((c) => (
                <span key={c.label} className="dash-air-chip">
                  {c.icon}
                  {c.label}
                </span>
              ))}
            </div>
          </div>
          <div className="dash-air-actions">{generateBtn}</div>
          <div className="dash-air-cost-hint">
            {runtimeOff
              ? 'AI-отчёты сейчас на паузе администратором.'
              : `${WEEKLY_REPORT_COST} кредитов списываются только при успешной генерации.`}
          </div>
        </div>
      )}
    </section>
  )
}

export default WeeklyReportWidget
