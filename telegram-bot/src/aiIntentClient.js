'use strict'

// TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 — thin transport for the draft-only AI intent
// fallback. Calls the backend POST /telegram/bot/classify-intent via the EXISTING crm()
// helper (x-telegram-bot-secret). The bot makes NO direct LLM call — the provider runs
// in the backend behind balance/spend (see telegram-intent.service.ts).
//
// Pure factory: inject crm(); returns classify(chatId, text). Any network/shape error
// degrades to { aiSkipped:false, classification:null } so the caller (runAiIntentFallback)
// asks a safe clarification — never a draft, never a write.

function createIntentClassifier({ crm } = {}) {
  if (typeof crm !== 'function') throw new TypeError('createIntentClassifier requires a crm() function')

  return async function classify(chatId, text) {
    let resp
    try {
      resp = await crm('/telegram/bot/classify-intent', {
        method: 'POST',
        body: JSON.stringify({ chatId, text }),
      })
    } catch {
      return { aiSkipped: false, classification: null }
    }
    if (!resp || typeof resp !== 'object') return { aiSkipped: false, classification: null }
    // Insufficient Comisio Coins → let the caller show the credits message (no draft).
    if (resp.aiSkipped) return { aiSkipped: true, reason: resp.reason || 'insufficient_credits' }
    return { aiSkipped: false, classification: resp.classification ?? null }
  }
}

module.exports = { createIntentClassifier }
