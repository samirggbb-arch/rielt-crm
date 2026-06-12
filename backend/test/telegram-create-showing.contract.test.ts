import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-CREATE-SHOWING-1 — source-scan contracts: the bot creates a showing
// ONLY after a confirmed Draft Action, REUSING the existing bot-secret-guarded
// /bot/showings write path (deal-centric) and a minimal new read-only deal search.
// Parser is deterministic (no provider/LLM/tokens/ledger); existing flows intact.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')

// ── Backend: reuse the existing write path + minimal read-only deal search ─────

test('backend reuses POST /bot/showings (write) and adds read-only GET /bot/deals/search', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/showings',\s*telegramController\.botScheduleShowing\)/.test(routes), 'existing POST /bot/showings reused')
  assert.ok(/router\.get\('\/bot\/deals\/search',\s*telegramController\.botSearchDeals\)/.test(routes), 'GET /bot/deals/search registered')
})

test('botSearchDeals is secret-guarded, requires chatId, never trusts req.body.userId, provider/ledger-free', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botSearchDeals[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'botSearchDeals present')
  assert.ok(/hasBotAccess\(req\)/.test(block), 'guarded by hasBotAccess')
  assert.ok(/chatId is required/.test(block), 'requires chatId')
  assert.ok(!/req\.body\.userId/.test(block), 'never trusts a userId from the request body')
  for (const banned of ['anthropic', 'claude', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob']) {
    assert.ok(!new RegExp(banned, 'i').test(block), `botSearchDeals must not reference ${banned}`)
  }
})

test('searchDealsForChat resolves chatId→userId, scopes to active rent deals (safe showing targets)', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const startIdx = svc.indexOf('export async function searchDealsForChat')
  const block = startIdx >= 0 ? svc.slice(startIdx, svc.indexOf('export ', startIdx + 30)) : ''
  assert.ok(block.length > 0, 'searchDealsForChat present')
  assert.ok(/findSettingsByChatId\(chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/dealsService\.listDeals\(settings\.userId\)/.test(block), 'userId-scoped via listDeals')
  assert.ok(/dealType === 'rent'/.test(block), 'scoped to rent deals (schedule_showing advances the rent stage)')
  assert.ok(!/anthropic|claude|spendAiCredits|aiUsageLedger/i.test(block), 'no provider/ledger')
})

test('scheduleShowingFromTelegram (existing write) stays deal-centric + ownership-checked, unchanged', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function scheduleShowingFromTelegram[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(/findSettingsByChatId\(input\.chatId\)/.test(block), 'resolves chatId→userId')
  assert.ok(/dealsService\.performRentAction\(input\.dealId, settings\.userId/.test(block), 'writes via performRentAction(dealId, userId) — ownership enforced')
})

// ── Bot: deterministic parser + draft-gated write, reuses ambiguity ───────────

test('showing parser is deterministic — no provider/LLM/network/ledger', () => {
  const src = readBot('src/textToShowing.js')
  assert.ok(/function parseShowingText/.test(src), 'parser present')
  assert.ok(!/\bfetch\s*\(/.test(src), 'parser does no network')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'crm(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `parser must not reference ${banned}`)
  }
})

test('create_showing intent writes ONLY via injected crm to /bot/showings (after confirm)', () => {
  const src = readBot('src/showingIntent.js')
  assert.ok(/buildCreateShowingIntent/.test(src), 'intent factory present')
  assert.ok(/deps\.crm\('\/telegram\/bot\/showings'/.test(src), 'executor posts to the existing bot showings endpoint')
  assert.ok(/method: 'POST'/.test(src), 'showing create is a POST')
  assert.ok(/deal_unresolved/.test(src) && /datetime_required/.test(src), 'executor refuses without deal/date-time')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/anthropic|claude/i.test(src), 'no direct network/provider in the intent')
})

test('bot wires create_showing after task/lead/note, before AI intake', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('create_showing', buildCreateShowingIntent\(\)\)/.test(src), 'create_showing registered')
  assert.ok(/maybeHandleTextToShowing\(message, chatId, text\)/.test(src), 'showing detection wired into handleMessage')
  assert.ok(/createDraftAction\(draftStore, draftRegistry, \{[\s\S]*intentType: 'create_showing'/.test(src), 'creates a create_showing draft (no direct write in the handler)')
  const taskIdx = src.indexOf('maybeHandleTextToTask(message, chatId, text)')
  const leadIdx = src.indexOf('maybeHandleTextToLead(message, chatId, text)')
  const noteIdx = src.indexOf('maybeHandleTextToNote(message, chatId, text)')
  const showIdx = src.indexOf('maybeHandleTextToShowing(message, chatId, text)')
  const intakeIdx = src.indexOf('await handleIntakeLead(message)')
  assert.ok([taskIdx, leadIdx, noteIdx, showIdx, intakeIdx].every((i) => i > 0), 'all handlers wired')
  assert.ok(taskIdx < leadIdx && leadIdx < noteIdx && noteIdx < showIdx && showIdx < intakeIdx, 'order: task → lead → note → showing → AI intake')
})

test('showing linking resolves a DEAL via search + ambiguity, never silent, no "без привязки"', () => {
  const src = readBot('src/bot.js')
  // Slice to the next handler so nested `}` never truncates the block.
  const start = src.indexOf('async function maybeHandleTextToShowing')
  const block = src.slice(start, src.indexOf('async function maybeHandleTextToClientUpdate'))
  assert.ok(block.length > 0, 'maybeHandleTextToShowing present')
  assert.ok(/\/telegram\/bot\/deals\/search/.test(block), 'resolves the deal via deal search')
  assert.ok(/candidates\.length === 0/.test(block), 'no match → clarify (no silent write)')
  assert.ok(/candidates\.length === 1/.test(block), 'single match links')
  assert.ok(/candidates\.length > 1/.test(block) && /entityType: 'deal'/.test(block), 'multiple → reusable deal ambiguity')
  assert.ok(/allowNone: false/.test(block), 'a showing must attach to a deal')
  // TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1 — specific clarifications (not a generic fail);
  // missing date/time with a resolved deal reuses the showing-date pending flow.
  assert.ok(/SHOWING_CLIENT_CLARIFY_TEXT/.test(block), 'missing client → specific client clarify')
  assert.ok(/if \(!parsed\.dueAt\)/.test(block) && /SHOWING_DATETIME_CLARIFY_TEXT/.test(block), 'missing date/time → specific clarify')
  assert.ok(/showingStates\.set\(chatId, \{ dealId:/.test(block), 'missing date/time + single deal → showing-date pending flow')
  assert.ok(!/Не разобрал показ/.test(src), 'generic "Не разобрал показ" removed')
})

// ── Regression: existing flows intact ─────────────────────────────────────────

test('existing task / lead / note / /lead / AI intake flows remain present', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('create_task', buildCreateTaskIntent\(\)\)/.test(src), 'create_task still registered')
  assert.ok(/draftRegistry\.register\('parse_lead', buildCreateLeadIntent\(\)\)/.test(src), 'parse_lead still registered')
  assert.ok(/draftRegistry\.register\('add_note', buildAddNoteIntent\(\)\)/.test(src), 'add_note still registered')
  assert.ok(/text === '\/lead'\) return handleLeadStart\(chatId\)/.test(src), '/lead command intact')
  assert.ok(/aiFallback:\s*async \(\) => await handleIntakeLead\(message\)/.test(src), 'AI intake still in the chain (as the single-owner pipeline fallback)')
})
