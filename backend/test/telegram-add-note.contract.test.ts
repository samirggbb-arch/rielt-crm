import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-ADD-NOTE-1 — source-scan contracts: the bot appends a note ONLY after
// a confirmed Draft Action, via a bot-secret-guarded chatId-resolving endpoint
// that enforces entity ownership and appends to the EXISTING notes field (no new
// model / no migration). Parser is deterministic (no provider/LLM/tokens/ledger),
// and the existing task / lead / /lead flows are not regressed.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')

// ── Backend: minimal bot-secret endpoint, ownership-checked, no provider ───────

test('backend adds a bot-secret-guarded POST /bot/notes route', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/notes',\s*telegramController\.botAddNote\)/.test(routes), 'POST /bot/notes registered')
})

test('botAddNote is secret-guarded, validates input, restricts entityType, never trusts req.body.userId', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botAddNote[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'botAddNote present')
  assert.ok(/hasBotAccess\(req\)/.test(block), 'guarded by hasBotAccess')
  assert.ok(/chatId.*entityType.*entityId.*noteText/.test(block.replace(/\n/g, ' ')), 'reads chatId/entityType/entityId/noteText')
  assert.ok(/entityType !== 'client' && entityType !== 'deal'/.test(block), 'restricts entityType to client|deal')
  assert.ok(!/req\.body\.userId/.test(block), 'never trusts a userId from the request body')
  for (const banned of ['anthropic', 'claude', 'requestClaudeJson', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob']) {
    assert.ok(!new RegExp(banned, 'i').test(block), `botAddNote must not reference ${banned}`)
  }
})

test('addNoteFromTelegram resolves chatId→userId, enforces ownership, appends (no schema change)', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const startIdx = svc.indexOf('export async function addNoteFromTelegram')
  const block = startIdx >= 0 ? svc.slice(startIdx) : ''
  assert.ok(block.length > 0, 'addNoteFromTelegram present')
  assert.ok(/findSettingsByChatId\(input\.chatId\)/.test(block), 'resolves chatId→userId server-side')
  // Ownership: getClient/getDeal filter by userId; updates go through the existing services.
  assert.ok(/clientsService\.getClient\(input\.entityId, settings\.userId\)/.test(block), 'client ownership via getClient(userId)')
  assert.ok(/clientsService\.updateClient\(input\.entityId, settings\.userId/.test(block), 'client note written via updateClient(userId)')
  assert.ok(/dealsService\.getDeal\(input\.entityId, settings\.userId\)/.test(block), 'deal ownership via getDeal(userId)')
  assert.ok(/dealsService\.updateDeal\(input\.entityId, settings\.userId/.test(block), 'deal note written via updateDeal(userId)')
  // appendNote preserves previous content (keeps `prev`, joins with a newline).
  const appendBlock = svc.match(/function appendNote[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(appendBlock.length > 0, 'appendNote present')
  assert.ok(/return prev \?/.test(appendBlock) && /: next/.test(appendBlock), 'appendNote keeps existing notes when present')
  assert.ok(/\\n/.test(appendBlock), 'appendNote joins old + new with a newline')
  // No new Note model / migration referenced.
  assert.ok(!/prisma\.note\b/i.test(block), 'no separate Note model used')
})

// ── Bot: deterministic parser + draft-gated write, reuses ambiguity ───────────

test('note parser is deterministic — no provider/LLM/network/ledger', () => {
  const src = readBot('src/textToNote.js')
  assert.ok(/function parseNoteText/.test(src), 'parser present')
  assert.ok(!/\bfetch\s*\(/.test(src), 'parser does no network')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'crm(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `parser must not reference ${banned}`)
  }
})

test('add_note intent writes ONLY via injected crm to /bot/notes (after confirm)', () => {
  const src = readBot('src/noteIntent.js')
  assert.ok(/buildAddNoteIntent/.test(src), 'intent factory present')
  assert.ok(/deps\.crm\('\/telegram\/bot\/notes'/.test(src), 'executor posts to the bot notes endpoint')
  assert.ok(/method: 'POST'/.test(src), 'note create is a POST')
  assert.ok(/entity_unresolved/.test(src) && /noteText_required/.test(src), 'executor refuses without note/target')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/anthropic|claude/i.test(src), 'no direct network/provider in the intent')
})

test('bot wires add_note into the registry + draft confirm flow, after task/lead, before AI intake', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('add_note', buildAddNoteIntent\(\)\)/.test(src), 'add_note registered')
  assert.ok(/maybeHandleTextToNote\(message, chatId, text\)/.test(src), 'note detection wired into handleMessage')
  assert.ok(/createDraftAction\(draftStore, draftRegistry, \{[\s\S]*intentType: 'add_note'/.test(src), 'creates an add_note draft (no direct write in the handler)')
  const taskIdx = src.indexOf('maybeHandleTextToTask(message, chatId, text)')
  const leadIdx = src.indexOf('maybeHandleTextToLead(message, chatId, text)')
  const noteIdx = src.indexOf('maybeHandleTextToNote(message, chatId, text)')
  const intakeIdx = src.indexOf('await handleIntakeLead(message)')
  assert.ok(taskIdx > 0 && leadIdx > 0 && noteIdx > 0 && intakeIdx > 0, 'all handlers wired')
  assert.ok(taskIdx < leadIdx && leadIdx < noteIdx && noteIdx < intakeIdx, 'order: task → lead → note → AI intake')
})

test('note linking reuses the ambiguity foundation and never silently links (client MVP, no "без привязки")', () => {
  const src = readBot('src/bot.js')
  const block = src.match(/async function maybeHandleTextToNote[\s\S]*?\n}\n/)?.[0] ?? ''
  assert.ok(block.length > 0, 'maybeHandleTextToNote present')
  assert.ok(/candidates\.length === 0/.test(block), 'no match → clarify (no unlinked write)')
  assert.ok(/candidates\.length === 1/.test(block), 'single confident match links')
  assert.ok(/candidates\.length > 1/.test(block) && /buildAmbiguousLinkingState/.test(block), 'multiple → reusable ambiguity, never silent')
  assert.ok(/allowNone: false/.test(block), 'a note must attach to a client (no "Без привязки")')
  assert.ok(/parsed\.entityType !== 'client'/.test(block), 'MVP gates to client notes; property/deal → clarify')
})

// ── Regression: existing flows intact ─────────────────────────────────────────

test('existing text-to-task, inbound-lead, /lead and AI intake flows remain present', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('create_task', buildCreateTaskIntent\(\)\)/.test(src), 'create_task still registered')
  assert.ok(/draftRegistry\.register\('parse_lead', buildCreateLeadIntent\(\)\)/.test(src), 'parse_lead still registered')
  assert.ok(/text === '\/lead'\) return handleLeadStart\(chatId\)/.test(src), '/lead command intact')
  assert.ok(/aiFallback:\s*async \(\) => await handleIntakeLead\(message\)/.test(src), 'AI intake still in the chain (as the single-owner pipeline fallback)')
})
