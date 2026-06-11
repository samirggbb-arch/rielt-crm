import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-DRAFT-PERSISTENCE-1 — source-scan contracts: durable Draft Action state
// in Postgres (additive model/migration), bot-secret-guarded lifecycle endpoints,
// EXACTLY-ONCE atomic confirm that dispatches to the existing services, chatId-scoped
// ownership, no provider/ledger, no secrets.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

// ── Model + migration are additive ────────────────────────────────────────────

test('TelegramDraft model exists and is additive (own table, no relation to existing models)', () => {
  const schema = readBack('prisma/schema.prisma')
  const block = schema.match(/model TelegramDraft \{[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'TelegramDraft model present')
  assert.ok(/@@map\("telegram_drafts"\)/.test(block), 'maps to telegram_drafts')
  assert.ok(/status\s+String\s+@default\("pending"\)/.test(block), 'status defaults to pending')
  assert.ok(/payload\s+Json/.test(block), 'payload stored as Json')
  assert.ok(/expiresAt\s+DateTime/.test(block), 'has expiresAt')
  assert.ok(!/@relation/.test(block), 'no relation added to existing models (additive)')
})

test('migration is additive — CREATE TABLE only, no destructive ops on existing tables', () => {
  const dir = path.join(REPO, 'backend', 'prisma', 'migrations', '20260611120000_add_telegram_drafts')
  const sql = fs.readFileSync(path.join(dir, 'migration.sql'), 'utf8')
  assert.ok(/CREATE TABLE "telegram_drafts"/.test(sql), 'creates telegram_drafts')
  assert.ok(!/DROP TABLE|DROP COLUMN|ALTER TABLE "(?!telegram_drafts)|TRUNCATE|DELETE FROM/.test(sql), 'no destructive ops')
  assert.ok(!/ALTER TABLE "clients"|ALTER TABLE "deals"|ALTER TABLE "users"/.test(sql), 'does not alter existing tables')
})

// ── Routes + controllers (bot-secret guarded, chatId-scoped, no body.userId) ───

test('durable draft routes are registered', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/drafts',\s*telegramController\.botCreateDraft\)/.test(routes), 'POST /bot/drafts')
  assert.ok(/router\.get\('\/bot\/drafts\/:draftId',\s*telegramController\.botGetDraft\)/.test(routes), 'GET /bot/drafts/:draftId')
  assert.ok(/router\.post\('\/bot\/drafts\/:draftId\/confirm',\s*telegramController\.botConfirmDraft\)/.test(routes), 'POST confirm')
  assert.ok(/router\.post\('\/bot\/drafts\/:draftId\/cancel',\s*telegramController\.botCancelDraft\)/.test(routes), 'POST cancel')
})

test('draft controllers are bot-secret guarded, require chatId, never trust req.body.userId', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  for (const fn of ['botCreateDraft', 'botGetDraft', 'botConfirmDraft', 'botCancelDraft']) {
    const block = ctrl.match(new RegExp(`export async function ${fn}[\\s\\S]*?\\n}`))?.[0] ?? ''
    assert.ok(block.length > 0, `${fn} present`)
    assert.ok(/hasBotAccess\(req\)/.test(block), `${fn} guarded by hasBotAccess`)
    assert.ok(/chatId/.test(block), `${fn} uses chatId`)
    assert.ok(!/req\.body\.userId/.test(block), `${fn} never trusts req.body.userId`)
  }
})

// ── Service: exactly-once atomic claim + dispatch + ownership + no provider ────

test('draft service: atomic pending→confirmed claim gates exactly-once execution', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  // Atomic claim guarded by status='pending'; a count check decides the winner.
  assert.ok(/updateMany\(\{\s*where:\s*\{ id: draftId, chatId, status: 'pending' \},\s*data:\s*\{ status: 'confirmed'/.test(svc.replace(/\n\s*/g, ' ')), 'atomic pending→confirmed claim')
  assert.ok(/claim\.count !== 1/.test(svc), 'winner decided by claim count (no double execution)')
  // Execute ONLY after winning the claim, via dispatch to existing services.
  assert.ok(/dispatchConfirmedDraft\(existing\)/.test(svc), 'executes via dispatch after the claim')
})

test('draft confirm dispatch REUSES the existing *FromTelegram services (no logic duplication)', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  for (const fn of ['createTaskFromTelegram', 'createLeadFromTelegram', 'addNoteFromTelegram', 'scheduleShowingFromTelegram', 'updateClientFromTelegram']) {
    assert.ok(new RegExp(`telegramService\\.${fn}\\(`).test(svc), `dispatch reuses ${fn}`)
  }
})

test('draft service is chatId-scoped (cross-chat invisible) + expiry-safe + no provider/ledger', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  assert.ok(/findFirst\(\{ where: \{ id: draftId, chatId \} \}\)/.test(svc), 'lookups scoped by id + chatId')
  assert.ok(/expiresAt <= new Date\(\)/.test(svc), 'expired pending drafts rejected')
  assert.ok(/status: 'expired'/.test(svc) && /status: 'cancelled'/.test(svc) && /status: 'failed'/.test(svc), 'expired/cancelled/failed terminal states')
  for (const banned of ['anthropic', 'claude', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob']) {
    assert.ok(!new RegExp(banned, 'i').test(svc), `service must not reference ${banned}`)
  }
})

test('createBotDraft is idempotent (re-create of same id returns existing) + intent allowlist', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  assert.ok(/findUnique\(\{ where: \{ id: input\.draftId \} \}\)/.test(svc) && /if \(existing\) return/.test(svc), 'idempotent create')
  assert.ok(/SUPPORTED_INTENTS\.has\(input\.intent\)/.test(svc), 'intent allowlist enforced')
})

test('mutation-route exceptions documented for the 3 draft POSTs', () => {
  const hard = readBack('test/backend-contract-hardening.contract.test.ts')
  assert.ok(/\/bot\/drafts\['"\]/.test(hard) || /\\\/bot\\\/drafts\['"\]/.test(hard), 'POST /bot/drafts documented')
  assert.ok(/drafts\\\/:draftId\\\/confirm/.test(hard), 'confirm documented')
  assert.ok(/drafts\\\/:draftId\\\/cancel/.test(hard), 'cancel documented')
})
