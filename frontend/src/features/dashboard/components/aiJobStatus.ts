// FRONTEND-STATUS-1 — frontend-safe, presentation-only mapping for AI Runtime
// job status. Pure module: NO API calls, NO provider references, NO secrets.
// It turns the safe backend job DTO (id/status/attempts/errorCode) into honest,
// non-scary Russian UX copy. It never reads provider output, prompts, tokens, or
// the job `result` payload — only the safe enum/status/attempt/error fields.

import type { AiJobStatusValue } from '@/api/ai'

export type AiJobStatusTone = 'queued' | 'running' | 'success' | 'error' | 'cancelled'

export interface AiJobStatusUi {
  /** Short human label (badge text). */
  label: string
  /** One calm sentence describing the state. */
  description: string
  /** Visual tone for the badge / notice. */
  tone: AiJobStatusTone
  /** Whether the widget keeps polling while in this state. */
  polling: boolean
  /** Whether a Generate/Refresh (retry) CTA may be offered in this state. */
  canRetry: boolean
}

// The project's Prisma `AiJobStatus` enum has a SINGLE pre-run state, `QUEUED`
// (there is no separate PENDING/AVAILABLE row state) — so QUEUED is the honest
// label for "queued / pending / available". RETRYING is shown as continued
// processing, not as a scary error.
export const AI_JOB_STATUS_UI: Record<AiJobStatusValue, AiJobStatusUi> = {
  QUEUED: {
    label: 'В очереди',
    description: 'Задача поставлена в очередь — скоро начнём.',
    tone: 'queued',
    polling: true,
    canRetry: false,
  },
  RUNNING: {
    label: 'AI обрабатывает',
    description: 'AI анализирует активность за неделю…',
    tone: 'running',
    polling: true,
    canRetry: false,
  },
  RETRYING: {
    label: 'Повторная попытка',
    description: 'Повторяем обработку — это нормально.',
    tone: 'running',
    polling: true,
    canRetry: false,
  },
  SUCCEEDED: {
    label: 'Готово',
    description: 'Отчёт готов.',
    tone: 'success',
    polling: false,
    canRetry: true,
  },
  FAILED: {
    label: 'Не удалось создать отчёт',
    description: 'Кредиты не списаны — можно попробовать ещё раз.',
    tone: 'error',
    polling: false,
    canRetry: true,
  },
  CANCELLED: {
    label: 'Отменено',
    description: 'Создание отчёта отменено. Кредиты не списаны.',
    tone: 'cancelled',
    polling: false,
    canRetry: true,
  },
  EXPIRED: {
    label: 'Истекло время ожидания',
    description: 'Истекло время ожидания. Кредиты не списаны.',
    tone: 'cancelled',
    polling: false,
    canRetry: true,
  },
}

const FALLBACK_STATUS_UI: AiJobStatusUi = {
  label: 'Обработка',
  description: 'AI обрабатывает запрос…',
  tone: 'running',
  polling: true,
  canRetry: false,
}

/** Safe descriptor for any job status (unknown values degrade to a neutral processing state). */
export function describeAiJobStatus(status: AiJobStatusValue | null | undefined): AiJobStatusUi {
  if (status && status in AI_JOB_STATUS_UI) return AI_JOB_STATUS_UI[status]
  return FALLBACK_STATUS_UI
}

/** True once the job reached a terminal state (UI stops polling). */
export function isTerminalAiJobStatus(status: AiJobStatusValue | null | undefined): boolean {
  return status === 'SUCCEEDED' || status === 'FAILED' || status === 'CANCELLED' || status === 'EXPIRED'
}

/**
 * "Попытка N из M" — shown ONLY when the safe DTO exposes a sensible attempt
 * count (>= 1 and <= max). Returns '' otherwise so the UI simply omits it.
 */
export function formatAttemptText(count?: number | null, max?: number | null): string {
  if (typeof count !== 'number' || typeof max !== 'number') return ''
  if (!Number.isFinite(count) || !Number.isFinite(max)) return ''
  if (count < 1 || max < 1 || count > max) return ''
  return `Попытка ${count} из ${max}`
}

/**
 * Map a SAFE backend error code (from a POST create error `code`, or a terminal
 * job `errorCode`) to non-scary Russian copy. Never surfaces stack traces, raw
 * provider output, prompts, tokens, secrets, or payloads — only the stable code.
 */
export function mapAiJobErrorCopy(code: string | null | undefined): string {
  switch (code) {
    case 'AI_RUNTIME_DISABLED':
      return 'AI временно отключён администратором. Попробуйте позже.'
    case 'INSUFFICIENT_CREDITS':
      return 'Недостаточно кредитов. Пополните баланс, чтобы создать отчёт.'
    case 'AI_BLOCKED':
      return 'AI недоступен для аккаунта. Обратитесь в поддержку.'
    case 'AI_PROVIDER_BUDGET_EXCEEDED':
      return 'AI временно недоступен из-за лимита провайдера. Попробуйте позже. Кредиты не списаны.'
    case 'invalid_provider_output':
      return 'AI вернул ответ в неподходящем формате. Кредиты не списаны.'
    default:
      return 'Не удалось создать отчёт. Кредиты не списаны.'
  }
}
