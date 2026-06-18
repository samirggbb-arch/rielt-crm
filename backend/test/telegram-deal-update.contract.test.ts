import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// AI-DEAL-UPDATE-FLOW-1 — source-scan contracts: the bot updates an EXISTING deal
// ONLY after a confirmed Draft Action, via a bot-secret-guarded chatId-resolving
// endpoint that enforces ownership and touches ONLY the safe whitelist (budget
// column / appended note / validated rent reject). Parser/handler are deterministic
// (no provider/LLM/ledger). It sits before update_client in the single-owner pipeline
// and never claims the update_client-owned markers (передумал / больше не).

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')

// ── Backend: narrow bot-secret endpoint, ownership-checked, safe whitelist ──────

test('backend adds a bot-secret-guarded POST /bot/deals/update route', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/deals\/update',\s*telegramController\.botUpdateDeal\)/.test(routes), 'POST /bot/deals/update registered')
})

test('botUpdateDeal is secret-guarded, requires chatId+dealId+one op, never trusts req.body.userId', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botUpdateDeal[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'botUpdateDeal present')
  assert.ok(/hasBotAccess\(req\)/.test(block), 'guarded by hasBotAccess')
  assert.ok(/chatId and dealId are required/.test(block), 'requires chatId + dealId')
  assert.ok(/one of budget, noteAppend or refuse is required/.test(block), 'requires at least one safe op')
  assert.ok(!/req\.body\.userId/.test(block), 'never trusts a userId from the request body')
  assert.ok(!/\bfetch\s*\(/.test(block) && !/anthropic|claude|spendAiCredits/i.test(block), 'no provider/ledger in the controller')
})

test('updateDealFromTelegram resolves chatId→userId, enforces ownership via dealsService, touches ONLY the whitelist', () => {
  const svc = readBack('src/services/telegram.service.ts')
  // Anchor on \n}\n (true function end) — the param object literal has its own `}) {`.
  const block = svc.match(/export async function updateDealFromTelegram[\s\S]*?\n}\n/)?.[0] ?? ''
  assert.ok(block.length > 0, 'updateDealFromTelegram present')
  assert.ok(/findSettingsByChatId\(input\.chatId\)/.test(block), 'resolves chatId→userId server-side (never trusts request)')
  // Refusal → validated rent reject; budget/note → updateDeal — all go through dealsService (fetchDeal ownership).
  assert.ok(/dealsService\.performRentAction\([^)]*action: 'reject'/s.test(block) || /action: 'reject'/.test(block), 'refusal uses the validated rent reject')
  assert.ok(/dealsService\.updateDeal\(/.test(block), 'budget/note go through ownership-checked updateDeal')
  // Whitelist: only amount (budget) + notes touched — never stage/status/commission/probability/title directly.
  assert.ok(/updates\.amount\s*=/.test(block), 'budget maps to the amount column')
  assert.ok(/updates\.notes\s*=\s*appendNote/.test(block), 'note is APPENDED (never overwrites)')
  assert.ok(!/updates\.(commissionPercent|probability|title|clientId|propertyId|pipelineStage|status)\s*=/.test(block), 'no unsafe fields touched')
  assert.ok(/no_deal_updates/.test(block), 'throws when nothing safe to apply')
  assert.ok(!/\bfetch\s*\(/.test(block) && !/anthropic|claude|spendAiCredits/i.test(block), 'no provider/ledger in the service fn')
})

// ── Bot: confirm-gated executor + deterministic, non-overlapping detection ──────

test('deal_update intent writes ONLY via injected crm to /bot/deals/update (after confirm)', () => {
  const src = readBot('src/dealUpdateIntent.js')
  assert.ok(/buildDealUpdateIntent/.test(src), 'intent factory present')
  assert.ok(/deps\.crm\('\/telegram\/bot\/deals\/update'/.test(src), 'executor posts to the bot deal-update endpoint')
  assert.ok(/method: 'POST'/.test(src), 'update is a POST')
  assert.ok(/deal_unresolved/.test(src) && /no_updates/.test(src), 'executor refuses without a deal/updates')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/anthropic|claude/i.test(src), 'no direct network/provider in the intent')
})

test('bot registers deal_update and wires it BEFORE update_client in the single-owner pipeline', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('deal_update', buildDealUpdateIntent\(\)\)/.test(src), 'deal_update registered')
  assert.ok(/maybeHandleTextToDealUpdate\(message, chatId, text\)/.test(src), 'deal-update detection wired into the pipeline')
  assert.ok(/createDraftAction\(draftStore, draftRegistry, \{[\s\S]*intentType: 'deal_update'/.test(src), 'creates a deal_update draft (no direct write in the handler)')
  // BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — anchor on the pipeline `name:` so the ordering
  // contract survives the LEAD-DOMINANT-CLIENT-LOOKUP-BYPASS-1 `guarded(() => …)` wrapping of the
  // note/showing/deal_update/update_client handlers (the actual ordering is unchanged).
  const dealIdx = src.indexOf("name: 'deal_update'")
  const updIdx = src.indexOf("name: 'update_client'")
  const showIdx = src.indexOf("name: 'showing'")
  assert.ok(dealIdx > 0 && updIdx > 0 && showIdx > 0, 'all three wired in the pipeline')
  assert.ok(showIdx < dealIdx && dealIdx < updIdx, 'order: showing → deal_update → update_client (deal-refusal wins over client-update)')
})

test('deal-update handler resolves client + sole active deal via existing search, never writes directly', () => {
  const src = readBot('src/bot.js')
  const block = src.match(/async function maybeHandleTextToDealUpdate[\s\S]*?\n}\n/)?.[0] ?? ''
  assert.ok(block.length > 0, 'maybeHandleTextToDealUpdate present')
  assert.ok(/\/telegram\/bot\/clients\/search/.test(block), 'resolves client via the existing search endpoint')
  assert.ok(/\/telegram\/bot\/deals\/search/.test(block), 'resolves deal via the existing search endpoint')
  assert.ok(/Несколько клиентов/.test(block), 'multiple clients → clarify (no silent pick)')
  assert.ok(/entityType: 'deal'[\s\S]*allowNone: false/.test(block), 'multiple deals → reusable ambiguity, must attach')
  assert.ok(/нет активной сделки/.test(block), 'no active deal → clarify (no write)')
  assert.ok(!/\/telegram\/bot\/deals\/update/.test(block), 'the handler NEVER writes — only the confirmed executor does')
})

test('deal-update parser is deterministic and does NOT claim update_client markers (передумал / больше не)', () => {
  const src = readBot('src/textToDealUpdate.js')
  // Strip // comments — the overlap note legitimately MENTIONS those markers; what matters
  // is the executable trigger regexes never key off передумал / больше не.
  const code = src.replace(/^\s*\/\/.*$/gm, '')
  assert.ok(!/\bfetch\s*\(/.test(code) && !/anthropic|claude|spendAiCredits|aiUsageLedger/i.test(code), 'parser is pure (no provider/ledger)')
  assert.ok(!/передума/.test(code), 'does not trigger on передумал (owned by update_client)')
  assert.ok(!/больше\s+не/.test(code), 'does not trigger on «больше не» (owned by update_client)')
  assert.ok(/REFUSAL_RE/.test(code) && /BUDGET_VERB_RE/.test(code), 'uses explicit refusal + budget-verb signals')
})
