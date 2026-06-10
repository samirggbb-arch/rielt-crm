import type { AiJobStatusValue } from '@/api/ai'
import { describeAiJobStatus, formatAttemptText } from './aiJobStatus'
import { AiJobStatusBadge } from './AiJobStatusBadge'

// FRONTEND-STATUS-1 — calm, user-facing progress notice for an in-flight AI job.
// Shows: a status badge, a small "created → queued → processing" timeline, an
// optional safe attempt counter ("Попытка N из 3"), a reassuring duration hint,
// and a clear timeout message when bounded polling gives up. Presentation only —
// it never polls, never calls a provider, and never reads the job result payload.

const STEPS = ['Создано', 'В очереди', 'Обработка'] as const

/** Which timeline step is "active" for a given status (created is always done). */
function activeStepIndex(status: AiJobStatusValue): number {
  if (status === 'QUEUED') return 1
  // RUNNING / RETRYING (and any non-terminal fallback) → processing
  return 2
}

export function AiJobProgressNotice({
  status,
  attemptsCount,
  maxAttempts,
  timedOut = false,
}: {
  status: AiJobStatusValue
  attemptsCount?: number | null
  maxAttempts?: number | null
  timedOut?: boolean
}) {
  const ui = describeAiJobStatus(status)
  const attemptText = formatAttemptText(attemptsCount, maxAttempts)
  const active = activeStepIndex(status)

  return (
    <div className="ai-job-progress" role="status" aria-live="polite">
      <div className="ai-job-progress-head">
        <AiJobStatusBadge status={status} />
        {attemptText ? <span className="ai-job-attempt">{attemptText}</span> : null}
      </div>

      <div className="ai-job-steps" aria-hidden="true">
        {STEPS.map((label, i) => (
          <div
            key={label}
            className={`ai-job-step${i < active ? ' is-done' : ''}${i === active ? ' is-active' : ''}`}
          >
            <span className="ai-job-step-dot" />
            <span className="ai-job-step-label">{label}</span>
          </div>
        ))}
      </div>

      {timedOut ? (
        <div className="dash-air-muted">
          Отчёт всё ещё формируется. Обновите страницу чуть позже — кредиты спишутся только при успешной генерации.
        </div>
      ) : (
        <>
          <div className="dash-air-muted">{ui.description}</div>
          <div className="ai-job-hint">Обычно занимает до 10–20 секунд.</div>
        </>
      )}
    </div>
  )
}

export default AiJobProgressNotice
