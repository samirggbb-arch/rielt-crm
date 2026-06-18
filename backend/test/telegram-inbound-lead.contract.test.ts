import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — source-scan contracts: the bot creates a
// lead ONLY after a confirmed Draft Action, REUSING the existing bot-secret-
// guarded /telegram/bot/leads endpoint (no new endpoint, no schema/migration).
// The parser is deterministic (no provider/LLM/tokens/ledger), and the existing
// text-to-task, /lead, and AI-intake flows are not regressed.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')

// ── Bot: deterministic parser, no provider ────────────────────────────────────

test('inbound-lead parser is deterministic — no provider/LLM/network/ledger', () => {
  const src = readBot('src/textToLead.js')
  assert.ok(/function parseLeadText/.test(src), 'parser present')
  assert.ok(!/\bfetch\s*\(/.test(src), 'parser does no network')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'crm(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `parser must not reference ${banned}`)
  }
})

test('parse_lead intent writes ONLY via injected crm to /bot/leads (after confirm), reusing the existing endpoint', () => {
  const src = readBot('src/leadIntent.js')
  assert.ok(/buildCreateLeadIntent/.test(src), 'intent factory present')
  assert.ok(/deps\.crm\('\/telegram\/bot\/leads'/.test(src), 'executor posts to the EXISTING bot leads endpoint')
  assert.ok(/method: 'POST'/.test(src), 'lead create is a POST')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/anthropic|claude/i.test(src), 'no direct network/provider in the intent')
  // Defense in depth: the existing endpoint requires a name + phone.
  assert.ok(/fullName_required/.test(src) && /phone_required/.test(src), 'executor refuses without name/phone')
})

test('bot wires parse_lead into the registry + draft confirm flow, between text-to-task and AI intake', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('parse_lead', buildCreateLeadIntent\(\)\)/.test(src), 'parse_lead registered')
  assert.ok(/maybeHandleTextToLead\(message, chatId, text\)/.test(src), 'inbound-lead detection wired into handleMessage')
  assert.ok(/createDraftAction\(draftStore, draftRegistry, \{[\s\S]*intentType: 'parse_lead'/.test(src), 'creates a parse_lead draft (no direct write in the handler)')
  // Order: text-to-task → inbound-lead → AI intake. Each is checked elsewhere; here we pin the relative order.
  const taskIdx = src.indexOf('maybeHandleTextToTask(message, chatId, text')
  const leadIdx = src.indexOf('maybeHandleTextToLead(message, chatId, text)')
  const intakeIdx = src.indexOf('await handleIntakeLead(message)')
  assert.ok(taskIdx > 0 && leadIdx > 0 && intakeIdx > 0, 'all three handlers wired')
  assert.ok(taskIdx < leadIdx && leadIdx < intakeIdx, 'order: text-to-task → inbound-lead → AI intake')
})

test('inbound-lead auto-draft requires a parsed name AND phone (safe; weaker leads fall through)', () => {
  const src = readBot('src/bot.js')
  const block = src.match(/async function maybeHandleTextToLead[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'maybeHandleTextToLead present')
  assert.ok(/if \(!parsed\.fullName \|\| !parsed\.phone\) return false/.test(block), 'falls through unless name + phone parsed')
})

// AI-LEAD-DEDUPE-1 / AI-FALLBACK-LEAD-DEDUPE-1 — lead create checks for an existing
// client before duplicating, via a SHARED dedupe helper used by BOTH the deterministic
// and AI-fallback lead paths (no copy-paste / no divergent second path).
test('inbound-lead dedupes against existing clients via the shared helper (phone first, then name); multiple → ambiguity, single → attach', () => {
  const src = readBot('src/bot.js')
  // The shared search helper is the single source of the phone-first/name-fallback logic.
  const dedupe = readBot('src/leadDedupe.js')
  assert.ok(/resolveLeadDupeCandidates/.test(dedupe), 'shared resolveLeadDupeCandidates helper present')
  assert.ok(/clients\/search[\s\S]*?phone/.test(dedupe), 'searches existing clients by phone first')
  assert.ok(/clients\/search[\s\S]*?fullName/.test(dedupe), 'falls back to a name search')
  assert.ok(!/anthropic|claude|spendAiCredits|aiUsageLedger/i.test(dedupe), 'dedupe is deterministic (no provider/ledger)')
  // The deterministic handler calls the shared helper + the shared draft builder.
  const leadBlock = src.match(/async function maybeHandleTextToLead[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(/resolveLeadDupeCandidates\(\{[\s\S]*?parsed\.phone[\s\S]*?parsed\.fullName/.test(leadBlock), 'deterministic flow uses the shared dedupe (phone+name)')
  assert.ok(/return sendParseLeadDraft\(message, chatId, parsed, dupeCandidates\)/.test(leadBlock), 'deterministic flow builds the draft via the shared builder')
  // The shared parse_lead draft builder handles single → attach / multiple → ambiguity.
  const builder = src.match(/async function sendParseLeadDraft[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(/candidates\.length === 1/.test(builder), 'single confident match links the existing client (no duplicate)')
  assert.ok(/candidates\.length > 1/.test(builder) && /buildAmbiguousLinkingState/.test(builder), 'multiple matches → reusable ambiguity, never silent duplicate')
  // The AI fallback path runs the SAME dedupe before any new-client write.
  assert.ok(/AI-FALLBACK-LEAD-DEDUPE-1[\s\S]*?resolveLeadDupeCandidates\(\{[\s\S]*?payload\.phone[\s\S]*?payload\.name/.test(src), 'AI fallback uses the same shared dedupe (phone+name) before writing')
  // BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — allow the optional 5th arg added by
  // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 (`{ parserSource: 'ai' }`); the shared-builder contract is unchanged.
  assert.ok(/sendParseLeadDraft\(message, chatId, parsedLead, dupeCandidates(?:,\s*\{[^)]*\})?\)/.test(src), 'AI fallback existing-client match routes into the shared parse_lead draft')
  // Confirmation attaches a follow-up task to the existing client instead of creating a lead.
  const leadIntent = readBot('src/leadIntent.js')
  assert.ok(/if \(p\.clientId\)[\s\S]{0,200}\/telegram\/bot\/tasks/.test(leadIntent), 'existing client → posts /bot/tasks (no duplicate /bot/leads)')
})

// ── Backend: REUSE existing lead path (no new endpoint / no schema change) ─────

test('backend reuses the existing bot-secret-guarded /bot/leads route (no new lead endpoint added)', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/leads',\s*telegramController\.botCreateLead\)/.test(routes), 'POST /bot/leads route present (reused)')
})

test('botCreateLead is bot-secret guarded, resolves userId server-side, and is provider/ledger-free', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botCreateLead[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'botCreateLead present')
  assert.ok(/hasBotAccess\(req\)/.test(block), 'botCreateLead guarded by hasBotAccess')
  assert.ok(!/req\.body\.userId/.test(block), 'never trusts a userId from the request body')
  for (const banned of ['anthropic', 'claude', 'requestClaudeJson', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob']) {
    assert.ok(!new RegExp(banned, 'i').test(block), `botCreateLead must not reference ${banned}`)
  }
})

test('createLeadFromTelegram resolves chatId→userId and reuses clients/deals services (no schema change)', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function createLeadFromTelegram[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(block.length > 0, 'createLeadFromTelegram present')
  assert.ok(/findSettingsByChatId\(input\.chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/clientsService\.createClient\(settings\.userId/.test(block), 'reuses clientsService.createClient with resolved userId')
  assert.ok(/dealsService\.createDeal\(settings\.userId/.test(block), 'reuses dealsService.createDeal with resolved userId')
})

// ── Regression: existing flows intact ─────────────────────────────────────────

test('existing text-to-task, /lead and AI intake flows remain present', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('create_task', buildCreateTaskIntent\(\)\)/.test(src), 'create_task still registered')
  assert.ok(/text === '\/lead'\) return handleLeadStart\(chatId\)/.test(src), '/lead command intact')
  assert.ok(/callback_data: 'lead:create'/.test(src), 'lead create callback intact')
  assert.ok(/aiFallback:\s*async \(\) => await handleIntakeLead\(message\)/.test(src), 'AI intake still in the chain (as the single-owner pipeline fallback)')
})
