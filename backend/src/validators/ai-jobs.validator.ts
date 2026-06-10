import { z } from 'zod'

// ─────────────────────────────────────────────────────────────────────────────
// AI job API request validators (AI-RUNTIME-JOB-API-1 / BL-198d)
//
// Validates the thin authenticated /api/ai/jobs surface that sits over the
// BL-198b queue adapter. Follows the established validator pattern
// (`tasks.validator.ts` / `clients.validator.ts`): a dedicated typed error
// carrying Zod issue messages, and `validate*` helpers the controller calls
// directly. The controller catches `AiJobApiValidationError` and emits the
// project's standard validation envelope via `respondValidationError`:
//
//   HTTP 400 { error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: [...] }
//
// Scope guards enforced here (NOT business logic):
//   - taskType is an extremely small allow-list. For BL-198d ONLY
//     `worker_skeleton_echo` is accepted; `weekly_report` and every other
//     value is rejected as a validation error. weekly_report business logic
//     is a later, owner-gated block.
//   - payload is bounded (max 16 KB serialized) so the API never stores an
//     enormous blob / raw prompt. No provider calls happen here.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Allow-list of task types the public create endpoint accepts. `worker_skeleton_echo`
 * is the non-billable lifecycle task; `weekly_report` (AI-RUNTIME-WEEKLY-REPORT-RUNNER-1)
 * is the first real, billable (5-credit) async task — enabled here but still
 * AI_RUNTIME_ENABLED-gated, explicit-only (no page-load path enqueues it), and
 * billing-preflighted in the controller before enqueue. Both literals mirror the
 * runtime constants (asserted in the contract test so they cannot drift).
 */
export const ALLOWED_AI_JOB_TASK_TYPES = ['worker_skeleton_echo', 'weekly_report'] as const

/** Closed set of job statuses accepted as a list filter (mirrors AiJobStatus). */
export const AI_JOB_STATUS_FILTERS = [
  'QUEUED',
  'RUNNING',
  'RETRYING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
] as const

/** Hard ceiling on serialized payload size — prevents enormous blobs / raw prompts. */
export const MAX_AI_JOB_PAYLOAD_BYTES = 16 * 1024

function withinPayloadSize(value: unknown): boolean {
  try {
    return Buffer.byteLength(JSON.stringify(value ?? null), 'utf8') <= MAX_AI_JOB_PAYLOAD_BYTES
  } catch {
    // Non-serializable payload (cycles, BigInt, …) is rejected as too-large/invalid.
    return false
  }
}

/**
 * Thrown by the `validate*` helpers when the request fails Zod parsing.
 * Carries the original issue messages so the controller can emit the same
 * `details` array the project's validation envelope uses. Recognised by
 * `instanceof AiJobApiValidationError` in the controller.
 */
export class AiJobApiValidationError extends Error {
  public readonly details: string[]

  constructor(details: string[]) {
    super('VALIDATION_ERROR')
    this.name = 'AiJobApiValidationError'
    this.details = details
  }
}

function extractMessages(error: z.ZodError): string[] {
  return error.issues.map((issue) => issue.message)
}

// ── POST /api/ai/jobs body ───────────────────────────────────────────────────

export const CreateAiJobSchema = z.object({
  // Allow-list of exactly one taskType in BL-198d. An unknown/weekly_report
  // value fails here with Zod's enum message (carried into `details`).
  taskType: z.enum(ALLOWED_AI_JOB_TASK_TYPES),
  payload: z
    .unknown()
    .refine(withinPayloadSize, { message: 'Слишком большой payload AI-задачи (макс. 16 КБ)' })
    .optional(),
  idempotencyKey: z.string().min(8, 'idempotencyKey слишком короткий').max(200).optional(),
  priority: z.number().int('priority должен быть целым').min(-100).max(100).optional(),
  runAfter: z.string().datetime('runAfter должен быть ISO-датой').optional(),
})

export type CreateAiJobBody = z.infer<typeof CreateAiJobSchema>

/**
 * Parse + normalise a POST /api/ai/jobs body. Rejects unknown taskTypes
 * (only `worker_skeleton_echo` for BL-198d) and oversized payloads. Throws
 * `AiJobApiValidationError` on failure.
 */
export function validateCreateAiJobBody(body: unknown): CreateAiJobBody {
  const result = CreateAiJobSchema.safeParse(body)
  if (!result.success) {
    throw new AiJobApiValidationError(extractMessages(result.error))
  }
  return result.data
}

// ── GET /api/ai/jobs query ───────────────────────────────────────────────────

export const ListAiJobsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(AI_JOB_STATUS_FILTERS).optional(),
  taskType: z.string().max(64).optional(),
  beforeId: z.string().max(64).optional(),
})

export type ListAiJobsQuery = z.infer<typeof ListAiJobsQuerySchema>

/**
 * Parse + normalise the GET /api/ai/jobs query string. `limit` is coerced
 * from its string form and bounded [1,100]. Throws `AiJobApiValidationError`
 * on failure.
 */
export function validateListAiJobsQuery(query: unknown): ListAiJobsQuery {
  const result = ListAiJobsQuerySchema.safeParse(query)
  if (!result.success) {
    throw new AiJobApiValidationError(extractMessages(result.error))
  }
  return result.data
}
