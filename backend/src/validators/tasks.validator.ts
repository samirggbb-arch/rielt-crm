import type { z } from 'zod'
import { CreateTaskSchema, UpdateTaskSchema } from './schemas'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks request validators (TASKS-VALIDATOR-EXTRACT-1 / BL-190)
//
// Before BL-190 task validation lived as route-level `validate(Schema)`
// middleware in `routes/tasks.routes.ts`. This file moves validation to a
// dedicated, testable, controller-callable helper following the pattern
// established by `clients.validator.ts` / `deals.validator.ts` /
// `properties.validator.ts`.
//
// The wire-format error envelope is preserved BYTE-FOR-BYTE relative to
// the previous `schemas.validate()` middleware:
//
//   HTTP 400 {
//     error:   'Ошибка валидации',
//     code:    'VALIDATION_ERROR',
//     details: <Zod issue messages>,
//   }
//
// The controller catches `TaskValidationError` and emits exactly that
// envelope. The validator returns the Zod-normalized payload on success
// (trimmed title, default priority='medium', etc.) so the service receives
// the same shape it used to receive after the middleware mutated req.body.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Thrown by `validateCreateTaskBody` / `validateUpdateTaskBody` when the
 * incoming body fails Zod parsing. Carries the original issue messages so
 * the controller can emit the same `details` array the middleware used to
 * emit. Recognised by `instanceof TaskValidationError` in the controller.
 */
export class TaskValidationError extends Error {
  public readonly details: string[]

  constructor(details: string[]) {
    super('VALIDATION_ERROR')
    this.name = 'TaskValidationError'
    this.details = details
  }
}

export type CreateTaskBody = z.infer<typeof CreateTaskSchema>
export type UpdateTaskBody = z.infer<typeof UpdateTaskSchema>

function extractMessages(error: z.ZodError): string[] {
  return error.issues.map((issue) => issue.message)
}

/**
 * Parse + normalise a POST /api/tasks body. Re-uses `CreateTaskSchema`
 * from `schemas.ts`; produces the same data shape Zod's `.safeParse`
 * produced under the route-level middleware (trimmed title, default
 * priority='medium', etc.). Throws `TaskValidationError` on failure.
 */
export function validateCreateTaskBody(body: unknown): CreateTaskBody {
  const result = CreateTaskSchema.safeParse(body)
  if (!result.success) {
    throw new TaskValidationError(extractMessages(result.error))
  }
  return result.data
}

/**
 * Parse + normalise a PATCH /api/tasks/:id body. Re-uses
 * `UpdateTaskSchema`. Identical envelope and shape semantics to the
 * previous middleware. Throws `TaskValidationError` on failure.
 */
export function validateUpdateTaskBody(body: unknown): UpdateTaskBody {
  const result = UpdateTaskSchema.safeParse(body)
  if (!result.success) {
    throw new TaskValidationError(extractMessages(result.error))
  }
  return result.data
}
