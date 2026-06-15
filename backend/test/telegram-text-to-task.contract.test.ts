import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-TEXT-TO-TASK-1 — source-scan contracts: the bot creates tasks ONLY
// after a confirmed Draft Action via a bot-secret-guarded chatId-resolving
// endpoint, the parser is deterministic (no provider/LLM/tokens/ledger), and the
// existing flows are not regressed.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')

// ── Backend: additive bot endpoints (no provider / no ledger) ─────────────────

test('backend adds bot-secret-guarded /bot/tasks + /bot/clients/search routes', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/tasks',\s*telegramController\.botCreateTask\)/.test(routes), 'POST /bot/tasks registered')
  assert.ok(/router\.get\('\/bot\/clients\/search',\s*telegramController\.botSearchClients\)/.test(routes), 'GET /bot/clients/search registered')
})

test('bot task/search controllers are bot-secret guarded and provider/ledger-free', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const createBlock = ctrl.match(/export async function botCreateTask[\s\S]*?\n}/)
  const searchBlock = ctrl.match(/export async function botSearchClients[\s\S]*?\n}/)
  assert.ok(createBlock && /hasBotAccess\(req\)/.test(createBlock[0]), 'botCreateTask guarded by hasBotAccess')
  assert.ok(searchBlock && /hasBotAccess\(req\)/.test(searchBlock[0]), 'botSearchClients guarded by hasBotAccess')
  for (const banned of ['anthropic', 'claude', 'requestClaudeJson', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob']) {
    assert.ok(!new RegExp(banned, 'i').test(createBlock![0] + searchBlock![0]), `controllers must not reference ${banned}`)
  }
})

test('task creation service resolves chatId→userId and reuses tasks.service (no schema change)', () => {
  const svc = readBack('src/services/telegram.service.ts')
  assert.ok(/export async function createTaskFromTelegram/.test(svc), 'createTaskFromTelegram present')
  assert.ok(/findSettingsByChatId\(input\.chatId\)/.test(svc), 'resolves chatId→userId server-side')
  assert.ok(/tasksService\.createTask\(settings\.userId/.test(svc), 'reuses existing tasks.service.createTask')
  // Client search returns masked phone only (never the raw phone field).
  assert.ok(/export async function searchClientsForChat/.test(svc), 'searchClientsForChat present')
  assert.ok(/phoneMasked: maskPhoneForDisplay/.test(svc), 'client search returns a masked phone')
  assert.ok(!/phone:\s*c\.phone\b/.test(svc), 'raw client phone is never returned')
})

// AI-TASK-LINK-TO-DEAL-CLIENT-1 — task drafts attach the client's sole active deal.
test('task create threads dealId through bot→controller→service (validated by tasks.service, no schema change)', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const tasksSvc = readBack('src/services/tasks.service.ts')
  const taskIntent = readBot('src/taskIntent.js')
  const bot = readBot('src/bot.js')
  // bot: after a single client match, resolve the sole active deal via the safe search.
  assert.ok(/deals\/search/.test(bot) && /task deal search failed/.test(bot), 'task handler searches /deals/search for the linked client')
  assert.ok(/deals\.length === 1/.test(bot), 'attaches a deal ONLY on a single match (never guesses)')
  assert.ok(/dealId\b/.test(bot), 'task draft payload carries dealId')
  // intent → controller → service thread dealId.
  assert.ok(/dealId: p\.dealId \|\| null/.test(taskIntent), 'confirm write sends dealId')
  assert.ok(/dealId/.test(ctrl.match(/export async function botCreateTask[\s\S]*?\n}/)![0]), 'botCreateTask passes dealId')
  assert.ok(/dealId: input\.dealId \?\? null/.test(svc), 'createTaskFromTelegram forwards dealId')
  // ownership is re-validated server-side (no trust of bot-supplied dealId).
  assert.ok(/if \(dealId\)\s*\{?\s*[\s\S]{0,40}assertDealOwned/.test(tasksSvc), 'tasks.service re-validates deal ownership')
})

// ── Bot: deterministic parser, draft-gated write, no provider ─────────────────

test('text-to-task parser is deterministic — no provider/LLM/network', () => {
  const src = readBot('src/textToTask.js')
  assert.ok(/function parseTextToTask/.test(src), 'parser present')
  assert.ok(!/\bfetch\s*\(/.test(src), 'parser does no network')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'crm(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `parser must not reference ${banned}`)
  }
})

test('create_task intent writes ONLY via injected crm to /bot/tasks (after confirm)', () => {
  const src = readBot('src/taskIntent.js')
  assert.ok(/buildCreateTaskIntent/.test(src), 'intent factory present')
  // The single write is deps.crm('/telegram/bot/tasks', POST) — no direct provider.
  assert.ok(/deps\.crm\('\/telegram\/bot\/tasks'/.test(src), 'executor posts to the bot task endpoint')
  assert.ok(/method: 'POST'/.test(src), 'task create is a POST')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/anthropic|claude/i.test(src), 'no direct network/provider in the intent')
})

test('bot wires create_task into the registry + draft confirm flow; ambiguity never silent-links', () => {
  const src = readBot('src/bot.js')
  assert.ok(/draftRegistry\.register\('create_task', buildCreateTaskIntent\(\)\)/.test(src), 'create_task registered')
  assert.ok(/maybeHandleTextToTask\(message, chatId, text\)/.test(src), 'text-to-task detection wired into handleMessage')
  // Confident single match links; multiple → reusable ambiguity foundation (no silent wrong link).
  assert.ok(/candidates\.length === 1/.test(src), 'links only a single confident match')
  assert.ok(/candidates\.length > 1/.test(src) && /buildAmbiguousLinkingState/.test(src), 'multiple matches → reusable ambiguity flow, never silent')
  assert.ok(/type === 'link'/.test(src), 'reusable link-selection callback branch present')
  // Task creation goes through the draft confirm flow (no direct write in the message handler).
  assert.ok(/createDraftAction\(draftStore, draftRegistry, \{[\s\S]*intentType: 'create_task'/.test(src), 'creates a create_task draft')
})

test('existing /lead client-creation flow is unchanged (still present)', () => {
  const src = readBot('src/bot.js')
  assert.ok(/text === '\/lead'\) return handleLeadStart\(chatId\)/.test(src), '/lead command intact')
  assert.ok(/callback_data: 'lead:create'/.test(src), 'lead create callback intact')
})
