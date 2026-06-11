import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 — source-scan contracts: an append-only draft
// lifecycle audit trail (additive model/migration), recorded at every lifecycle
// point, best-effort (never breaks exactly-once / the CRM write), secret-safe.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

// ── Model + migration additive ────────────────────────────────────────────────

test('TelegramDraftEvent model exists, append-only, additive (no FK to existing models)', () => {
  const schema = readBack('prisma/schema.prisma')
  const block = schema.match(/model TelegramDraftEvent \{[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'model present')
  assert.ok(/@@map\("telegram_draft_events"\)/.test(block), 'maps to telegram_draft_events')
  assert.ok(/eventType\s+String/.test(block) && /createdAt\s+DateTime\s+@default\(now\(\)\)/.test(block), 'event fields present')
  assert.ok(!/@relation/.test(block) && !/@updatedAt/.test(block), 'append-only, no relation to existing models')
})

test('audit migration is additive — CREATE TABLE only, nothing destructive', () => {
  const sql = fs.readFileSync(path.join(REPO, 'backend', 'prisma', 'migrations', '20260611130000_add_telegram_draft_events', 'migration.sql'), 'utf8')
  assert.ok(/CREATE TABLE "telegram_draft_events"/.test(sql), 'creates the table')
  assert.ok(!/DROP |TRUNCATE|DELETE FROM|ALTER TABLE "(?!telegram_draft_events)/.test(sql), 'no destructive ops on existing tables')
})

// ── Lifecycle events recorded ─────────────────────────────────────────────────

test('service records the full draft lifecycle', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  for (const ev of [
    'draft_created', 'confirm_requested', 'confirm_claimed', 'crm_write_started', 'crm_write_succeeded',
    'crm_write_failed', 'cancel_requested', 'cancelled', 'expired', 'already_processed', 'ownership_rejected', 'not_found',
  ]) {
    assert.ok(new RegExp(`eventType: '${ev}'`).test(svc), `records ${ev}`)
  }
})

test('exactly-once preserved: crm_write_started recorded ONLY after the atomic claim wins', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  const claimIdx = svc.indexOf("data: { status: 'confirmed', confirmedAt")
  const startedIdx = svc.indexOf("eventType: 'crm_write_started'")
  const dispatchIdx = svc.indexOf('dispatchConfirmedDraft(existing)')
  assert.ok(claimIdx > 0 && startedIdx > claimIdx && dispatchIdx > startedIdx, 'claim → crm_write_started → dispatch (winner only)')
  // The lost-race path emits already_processed and does NOT dispatch.
  assert.ok(/claim\.count !== 1[\s\S]*?already_processed[\s\S]*?return/.test(svc), 'lost race → already_processed, no execution')
})

// ── Best-effort + secret safety ───────────────────────────────────────────────

test('audit is best-effort: recordDraftEvent swallows errors (never breaks the flow)', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  const start = svc.indexOf('async function recordDraftEvent')
  const fn = start >= 0 ? svc.slice(start, svc.indexOf('\nexport ', start)) : ''
  assert.ok(fn.length > 0, 'recordDraftEvent present')
  assert.ok(/try \{[\s\S]*prisma\.telegramDraftEvent\.create[\s\S]*\} catch/.test(fn), 'event write is wrapped in try/catch')
  assert.ok(/logger\.warn/.test(fn) && !/throw/.test(fn), 'logs a warning, never throws')
})

test('audit is secret-safe: error messages sanitized; no token/header/full payload stored', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  assert.ok(/function sanitizeMessage/.test(svc), 'sanitizeMessage present')
  assert.ok(/bot\\d\+:\[A-Za-z0-9_-\]\{20,\}/.test(svc) || /bot\\d\+:/.test(svc), 'redacts telegram bot token form')
  assert.ok(/errorMessage: input\.errorMessage \? sanitizeMessage/.test(svc), 'error messages are sanitized before storage')
  // The audit payload must never persist the raw token/secret or the full draft payload.
  assert.ok(!/payload: .*payload/.test(svc.split('recordDraftEvent')[1] ?? ''), 'no full payload stored in events')
  assert.ok(!/TELEGRAM_BOT_TOKEN|x-telegram-bot-secret/i.test(svc), 'no token/secret/header referenced')
})

// ── Bot-reportable event endpoint (allowlisted) ───────────────────────────────

test('bot-reported events are allowlisted (preview_sent) + chatId-scoped, route registered', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  assert.ok(/BOT_REPORTABLE_EVENTS = new Set\(\['preview_sent'\]\)/.test(svc), 'preview_sent allowlist')
  assert.ok(/BOT_REPORTABLE_EVENTS\.has\(eventType\)/.test(svc) && /throw new Error\('UNSUPPORTED_EVENT'\)/.test(svc), 'rejects non-allowlisted event types')
  assert.ok(/findFirst\(\{ where: \{ id: draftId, chatId \} \}\)/.test(svc), 'bot event recording is chatId-scoped')
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/drafts\/:draftId\/events',\s*telegramController\.botRecordDraftEvent\)/.test(routes), 'events route registered')
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botRecordDraftEvent[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(/hasBotAccess\(req\)/.test(block) && /chatId and eventType are required/.test(block) && !/req\.body\.userId/.test(block), 'events endpoint guarded + validated')
})

test('no provider/ledger anywhere in the draft audit/service', () => {
  const svc = readBack('src/services/telegram-draft.service.ts')
  for (const banned of ['anthropic', 'claude', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob']) {
    assert.ok(!new RegExp(banned, 'i').test(svc), `service must not reference ${banned}`)
  }
})
