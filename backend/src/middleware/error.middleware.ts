import type { Request, Response, NextFunction } from 'express'
import { logger } from '../utils/logger'
import { respondError } from '../utils/respond-error'

// ─────────────────────────────────────────────────────────────────────────────
// Global error middleware (GLOBAL-ERROR-MIDDLEWARE-1 / BL-192)
//
// Defensive safety net. Formalises the inline catch-all that used to live
// directly inside app.ts (~line 171) as a named, importable, testable
// middleware. Wire format is byte-for-byte the same as before:
//
//   500 { error: 'Внутренняя ошибка сервера' }
//
// What changed vs the inline version:
//   - the function is exported (so tests can target it by name);
//   - a `headersSent` short-circuit was added — if Express has already
//     started sending a response (e.g. a controller wrote headers and
//     then asynchronously threw), we delegate to next(err) instead of
//     calling res.status/json a second time. This prevents
//     "Cannot set headers after they are sent" crashes; it is invisible
//     to clients in the happy path.
//
// What did NOT change:
//   - status code (always 500 here);
//   - response body envelope (still bare `{ error }`);
//   - logger payload (structured winston log with stack);
//   - stack trace stays out of the response body (logs only).
//
// This middleware does NOT do per-controller semantic mapping (e.g.
// TASK_NOT_FOUND → 404). Controllers continue to translate semantic
// errors to HTTP codes themselves. BL-192 is intentionally defensive
// only; BL-193 (ERROR-CATCH-CLEANUP-1) will revisit per-handler
// try/catch removal after the helper has been exercised in prod.
// ─────────────────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorMiddleware(err: Error, req: Request, res: Response, next: NextFunction) {
  logger.error({
    message: err.message,
    stack: err.stack,
    url: req.url,
    method: req.method,
  })

  if (res.headersSent) {
    return next(err)
  }

  // Reuses the BL-191 shared helper. Default branch emits exactly
  // `{ error: message }` — byte-for-byte the same JSON the inline
  // catch-all used to emit.
  respondError(res, 500, 'Внутренняя ошибка сервера')
}
