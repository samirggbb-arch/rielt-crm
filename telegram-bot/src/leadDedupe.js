'use strict'

// AI-FALLBACK-LEAD-DEDUPE-1 — the SINGLE shared lead-dedupe search used by BOTH the
// deterministic lead flow (maybeHandleTextToLead) and the AI fallback lead flow
// (handleIntakeLead → createLeadDraft), so neither path can create a duplicate client.
//
// Deterministic & local: it only orchestrates the EXISTING bot-secret-guarded
// /telegram/bot/clients/search endpoint via the injected `crm` — cost = 0, NO
// provider/LLM/ledger, NO direct network of its own. Search order mirrors the
// deterministic flow: PHONE first (strongest signal), then NAME. Transport errors
// degrade to "no candidates" (safe → the normal new-lead path), never throwing into
// the caller. A single match → the caller links the existing client (no duplicate);
// several → ambiguity; none → a brand-new lead draft.

async function resolveLeadDupeCandidates({ crm, chatId, phone, fullName }) {
  if (typeof crm !== 'function' || !chatId) return []
  let candidates = []
  try {
    if (phone) {
      const byPhone = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(phone)}`)
      candidates = Array.isArray(byPhone && byPhone.clients) ? byPhone.clients : []
    }
    if (candidates.length === 0 && fullName) {
      const byName = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(fullName)}`)
      candidates = Array.isArray(byName && byName.clients) ? byName.clients : []
    }
  } catch (err) {
    console.error('[telegram-bot] lead dedupe search failed:', err && err.message)
    return []
  }
  return candidates
}

module.exports = { resolveLeadDupeCandidates }
