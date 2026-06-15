import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — source-scan contracts: the bot updates a
// client ONLY after a confirmed Draft Action, via a bot-secret-guarded
// chatId-resolving endpoint that enforces ownership, touches only SAFE existing
// columns (phone/budget/status) and appends a note for everything else (no schema
// invented, no migration). Parser is deterministic (no provider/LLM/ledger);
// existing flows intact.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')

// ── Backend: minimal bot-secret endpoint, ownership-checked, safe fields ──────

test('backend adds a bot-secret-guarded POST /bot/clients/update route', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/clients\/update',\s*telegramController\.botUpdateClient\)/.test(routes), 'POST /bot/clients/update registered')
})

test('botUpdateClient is secret-guarded, requires chatId+clientId, never trusts req.body.userId, provider/ledger-free', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botUpdateClient[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'botUpdateClient present')
  assert.ok(/hasBotAccess\(req\)/.test(block), 'guarded by hasBotAccess')
  assert.ok(/chatId and clientId are required/.test(block), 'requires chatId + clientId')
  assert.ok(!/req\.body\.userId/.test(block), 'never trusts a userId from the request body')
  for (const banned of ['anthropic', 'claude', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob']) {
    assert.ok(!new RegExp(banned, 'i').test(block), `botUpdateClient must not reference ${banned}`)
  }
})

test('updateClientFromTelegram resolves chatId→userId, enforces ownership, safe fields + note append (no schema change)', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const startIdx = svc.indexOf('export async function updateClientFromTelegram')
  const block = startIdx >= 0 ? svc.slice(startIdx) : ''
  assert.ok(block.length > 0, 'updateClientFromTelegram present')
  assert.ok(/findSettingsByChatId\(input\.chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/clientsService\.getClient\(input\.clientId, settings\.userId\)/.test(block), 'ownership via getClient(userId)')
  assert.ok(/clientsService\.updateClient\(input\.clientId, settings\.userId/.test(block), 'writes via updateClient(userId)')
  // Status allowlist (only the existing ClientStatus enum values).
  assert.ok(/TELEGRAM_CLIENT_STATUSES/.test(block) && /STATUS_INVALID/.test(block), 'status validated against the existing enum')
  // Note append preserves existing notes (reuses appendNote).
  assert.ok(/appendNote\(client\.notes/.test(block), 'noteText appended (preserves prior notes)')
  // Only safe columns touched — no invented fields.
  assert.ok(!/preferences|intent:/.test(block), 'no invented columns (preferences/intent fold into the note)')
})

// ── Bot: deterministic parser + draft-gated write, reuses ambiguity ───────────

test('client-update parser is deterministic — no provider/LLM/network/ledger', () => {
  const src = readBot('src/textToClientUpdate.js')
  assert.ok(/function parseClientUpdateText/.test(src), 'parser present')
  assert.ok(!/\bfetch\s*\(/.test(src), 'parser does no network')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'crm(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `parser must not reference ${banned}`)
  }
})

test('update_client intent writes ONLY via injected crm to /bot/clients/update (after confirm)', () => {
  const src = readBot('src/clientUpdateIntent.js')
  assert.ok(/buildUpdateClientIntent/.test(src), 'intent factory present')
  assert.ok(/deps\.crm\('\/telegram\/bot\/clients\/update'/.test(src), 'executor posts to the bot client-update endpoint')
  assert.ok(/method: 'POST'/.test(src), 'update is a POST')
  assert.ok(/client_unresolved/.test(src) && /no_updates/.test(src), 'executor refuses without client/updates')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/anthropic|claude/i.test(src), 'no direct network/provider in the intent')
})

test('bot wires update_client after task/lead/note/showing, before AI intake', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('update_client', buildUpdateClientIntent\(\)\)/.test(src), 'update_client registered')
  assert.ok(/maybeHandleTextToClientUpdate\(message, chatId, text\)/.test(src), 'client-update detection wired into handleMessage')
  assert.ok(/createDraftAction\(draftStore, draftRegistry, \{[\s\S]*intentType: 'update_client'/.test(src), 'creates an update_client draft (no direct write in the handler)')
  // Anchor on the handler definitions (pipeline order). Match the task handler without its
  // closing paren so AI-CONTEXT-MEMORY-1's optional `context` param doesn't shift the anchor.
  const taskIdx = src.indexOf('maybeHandleTextToTask(message, chatId, text')
  const showIdx = src.indexOf('maybeHandleTextToShowing(message, chatId, text)')
  const updIdx = src.indexOf('maybeHandleTextToClientUpdate(message, chatId, text)')
  const intakeIdx = src.indexOf('await handleIntakeLead(message)')
  assert.ok([taskIdx, showIdx, updIdx, intakeIdx].every((i) => i > 0), 'all handlers wired')
  assert.ok(taskIdx < showIdx && showIdx < updIdx && updIdx < intakeIdx, 'order: task → … → showing → client-update → AI intake')
})

test('client-update resolves a client via search + ambiguity, never silent, no "без привязки"', () => {
  const src = readBot('src/bot.js')
  const block = src.match(/async function maybeHandleTextToClientUpdate[\s\S]*?\n}\n/)?.[0] ?? ''
  assert.ok(block.length > 0, 'maybeHandleTextToClientUpdate present')
  assert.ok(/\/telegram\/bot\/clients\/search/.test(block), 'resolves client via the existing search endpoint')
  assert.ok(/clientStem/.test(block), 'uses the case-stemmed query for substring search')
  assert.ok(/candidates\.length === 0/.test(block), 'no match → clarify (no silent write)')
  assert.ok(/candidates\.length > 1/.test(block) && /allowNone: false/.test(block), 'multiple → reusable ambiguity, must attach')
})

// ── Regression: existing flows intact ─────────────────────────────────────────

test('existing task / lead / note / showing / /lead / AI intake flows remain present', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('create_task', buildCreateTaskIntent\(\)\)/.test(src), 'create_task still registered')
  assert.ok(/draftRegistry\.register\('parse_lead', buildCreateLeadIntent\(\)\)/.test(src), 'parse_lead still registered')
  assert.ok(/draftRegistry\.register\('add_note', buildAddNoteIntent\(\)\)/.test(src), 'add_note still registered')
  assert.ok(/draftRegistry\.register\('create_showing', buildCreateShowingIntent\(\)\)/.test(src), 'create_showing still registered')
  assert.ok(/text === '\/lead'\) return handleLeadStart\(chatId\)/.test(src), '/lead command intact')
  assert.ok(/aiFallback:\s*async \(\) => await handleIntakeLead\(message\)/.test(src), 'AI intake still in the chain (as the single-owner pipeline fallback)')
})
