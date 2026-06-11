'use strict'

// TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1 — pure single-owner routing for the
// inbound Telegram text pipeline. Encodes one absolute rule:
//
//   ONE MESSAGE = ONE INTENT OWNER = ONE PRIMARY RESPONSE PATH.
//
// Deterministic handlers run in order. The FIRST that returns true OWNS the
// message and TERMINATES the pipeline — no later deterministic handler runs, and
// the AI fallback NEVER runs for that message. The AI fallback runs ONLY when
// every deterministic handler returned false (i.e. none owned the message).
//
// Handler ownership contract (each `run()` must honour it):
//   true  → handled (draft/clarification/ambiguity/safe-error/intentional consume) → STOP
//   false → not handled, did not respond → continue
//   throw → treated DEFENSIVELY as ownership: a handler that threw may already
//           have sent a Telegram message, so we must NOT also run the AI fallback
//           (that is exactly the double-response bug). The error is reported via
//           onError and the pipeline terminates.
//
// PURE module: no network, no Telegram/CRM/provider call, no env, no side effects
// at import. Fully unit-testable; bot.js injects the real handlers + AI fallback.

/**
 * @param {object} opts
 * @param {Array<{name: string, run: () => Promise<boolean>|boolean}>} opts.deterministic
 * @param {(() => Promise<boolean>|boolean)} [opts.aiFallback]
 * @param {((owner: string, err: unknown) => void)} [opts.onError]
 * @returns {Promise<{handled: boolean, owner: string|null, ai?: boolean, errored?: boolean}>}
 */
async function runTextPipeline({ deterministic = [], aiFallback = null, onError = null } = {}) {
  for (const handler of deterministic) {
    if (!handler || typeof handler.run !== 'function') continue
    let handled
    try {
      handled = await handler.run()
    } catch (err) {
      if (typeof onError === 'function') {
        try { onError(handler.name, err) } catch { /* telemetry must never break routing */ }
      }
      // Defensive single-owner: a thrown handler may already have responded →
      // terminate WITHOUT running the AI fallback (no double response).
      return { handled: true, owner: handler.name, errored: true }
    }
    if (handled) return { handled: true, owner: handler.name }
  }
  // No deterministic handler owned the message → AI fallback is the last resort.
  if (typeof aiFallback === 'function') {
    const aiHandled = await aiFallback()
    return { handled: !!aiHandled, owner: aiHandled ? 'ai_fallback' : null, ai: true }
  }
  return { handled: false, owner: null }
}

module.exports = { runTextPipeline }
