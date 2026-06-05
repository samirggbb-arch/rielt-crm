import type { Response } from 'express'

// ─────────────────────────────────────────────────────────────────────────────
// Shared error response helper (CONTROLLER-ERROR-ENVELOPE-1 / BL-191)
//
// Goal: provide ONE place that emits the JSON shapes already used by the
// project today, without forcing new fields on existing routes. Helper
// chooses the smallest envelope — bare `{ error }` by default — and only
// adds `code` / `details` when the caller asks. Wire format is preserved
// byte-for-byte for every current caller.
//
// Supported shapes:
//   respondError(res, 500, 'Failed to fetch tasks')
//     → 500 { error: 'Failed to fetch tasks' }
//
//   respondError(res, 400, 'Reset token expired', { code: 'RESET_TOKEN_EXPIRED' })
//     → 400 { error: 'Reset token expired', code: 'RESET_TOKEN_EXPIRED' }
//     (auth-style; not adopted in this block — kept available for the
//     follow-up CONTROLLER-ERROR-ENVELOPE-1B.)
//
//   respondValidationError(res, ['Название обязательно'])
//     → 400 { error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: [...] }
//     (tasks-style validation envelope.)
//
// What this helper deliberately does NOT do:
//   - Does NOT introduce a global error middleware (separate BL-192).
//   - Does NOT change controller try/catch shape.
//   - Does NOT auto-add `code` when the caller omitted it (would alter
//     the wire format on existing routes that currently emit bare
//     `{ error }`).
//   - Does NOT translate / pretty-print messages (caller passes the
//     exact text shipped today).
//
// Adopted so far (BL-191): tasks.controller.ts only. Other controllers
// (clients/deals/properties/auth/telegram/avito) wait for follow-up
// blocks; see comisio-backend-architecture.md Section 13.
// ─────────────────────────────────────────────────────────────────────────────

interface RespondErrorOptions {
  /** Optional machine-readable error code, e.g. 'INVALID_CREDENTIALS'. Omit to keep the bare `{ error }` envelope. */
  code?: string
}

/**
 * Emit a standard error response. By default returns `{ error: message }` —
 * the same bare shape used across most controllers today. Pass `{ code }`
 * to add a machine-readable code (auth-style envelope).
 *
 * Always returns the `Response` so callers can `return respondError(...)`
 * to early-exit a handler, matching the existing `return res.status(...).json(...)` pattern.
 */
export function respondError(
  res: Response,
  status: number,
  message: string,
  opts?: RespondErrorOptions,
): Response {
  if (opts?.code !== undefined) {
    return res.status(status).json({ error: message, code: opts.code })
  }
  return res.status(status).json({ error: message })
}

/**
 * Emit the tasks-style validation envelope. Wire format is byte-for-byte
 * equal to what `schemas.validate()` middleware and the BL-190 controller
 * mapping emit today:
 *
 *   400 { error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: [...] }
 *
 * Caller passes the message array (e.g. the `details` field of a thrown
 * `TaskValidationError`). The literal "Ошибка валидации" and the literal
 * "VALIDATION_ERROR" code are locked in this file so callers cannot drift.
 */
export function respondValidationError(res: Response, details: string[]): Response {
  return res.status(400).json({
    error: 'Ошибка валидации',
    code: 'VALIDATION_ERROR',
    details,
  })
}
