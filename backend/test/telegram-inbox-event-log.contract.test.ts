import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-INBOX-EVENT-LOG-1 — source-scan contracts: durable inbound log
// (additive model/migration), a bot-secret record endpoint that resolves userId
// server-side + sanitizes, and an admin-only per-user read endpoint. No secrets,
// no provider/ledger.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

// ── Model + migration additive ────────────────────────────────────────────────

test('TelegramInboxEvent model exists, additive, append-only', () => {
  const schema = readBack('prisma/schema.prisma')
  const block = schema.match(/model TelegramInboxEvent \{[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'model present')
  assert.ok(/@@map\("telegram_inbox_events"\)/.test(block), 'maps to telegram_inbox_events')
  assert.ok(/@@index\(\[userId, createdAt\]\)/.test(block) && /@@index\(\[draftId\]\)/.test(block), 'useful indexes')
  assert.ok(!/@relation/.test(block) && !/@updatedAt/.test(block), 'append-only, no relation to existing models')
})

test('inbox migration is additive (CREATE TABLE only)', () => {
  const sql = fs.readFileSync(path.join(REPO, 'backend', 'prisma', 'migrations', '20260611140000_add_telegram_inbox_events', 'migration.sql'), 'utf8')
  assert.ok(/CREATE TABLE "telegram_inbox_events"/.test(sql), 'creates the table')
  assert.ok(!/DROP |TRUNCATE|DELETE FROM|ALTER TABLE "(?!telegram_inbox_events)/.test(sql), 'no destructive ops on existing tables')
})

// ── Service: server-side userId, sanitization, strict per-user admin query ─────

test('service resolves userId from chatId server-side + sanitizes preview/error + best-effort', () => {
  const svc = readBack('src/services/telegram-inbox-event.service.ts')
  assert.ok(/function resolveUserIdByChatId/.test(svc) && /userSettings\.findFirst\(\{ where: \{ telegramChatId: chatId \} \}\)/.test(svc), 'userId resolved from chatId server-side')
  assert.ok(/sanitizeTextPreview/.test(svc) && /sanitizeError/.test(svc), 'sanitizers present')
  assert.ok(/bot\\d\+:/.test(svc) && /\[A-Za-z0-9_-\]\{30,\}/.test(svc), 'redacts token-like substrings')
  // record is best-effort: try/catch returning {ok:false}, never throws.
  const rec = svc.slice(svc.indexOf('export async function recordTelegramInboxEvent'), svc.indexOf('export async function listTelegramInboxEventsForUser'))
  assert.ok(/try \{[\s\S]*\} catch/.test(rec) && /return \{ ok: false \}/.test(rec) && !/throw new/.test(rec), 'recording never throws (best-effort)')
})

test('admin list is strictly per-user, paginated, safe projection (no meta/secrets)', () => {
  const svc = readBack('src/services/telegram-inbox-event.service.ts')
  const fn = svc.slice(svc.indexOf('export async function listTelegramInboxEventsForUser'))
  assert.ok(/userId: params\.userId/.test(fn), 'strictly filtered by userId')
  assert.ok(/skip: \(page - 1\) \* limit/.test(fn) && /take: limit/.test(fn), 'paginated')
  assert.ok(!/\bmeta\b/.test(fn.split('items = rows.map')[1] ?? fn), 'meta not exposed in the admin projection')
})

// TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1 — the admin drawer was empty on staging despite
// live activity. The list now ALSO surfaces this user's linked-chat events that were
// stored with userId=null (resolution miss), and returns `telegramLinked` so the UI can
// distinguish "no link" from "no records" — without ever widening to other users.
test('admin list surfaces null-userId events for the user own chat + returns telegramLinked', () => {
  const svc = readBack('src/services/telegram-inbox-event.service.ts')
  const fn = svc.slice(svc.indexOf('export async function listTelegramInboxEventsForUser'))
  // Resolve THIS user's linked chat server-side.
  assert.ok(/userSettings\.findUnique\(\{ where: \{ userId: params\.userId \}/.test(fn), 'resolves the user own linked chatId')
  // Ownership = this user OR unresolved (userId=null) rows from this user own chat only.
  assert.ok(/\{ userId: params\.userId \}/.test(fn), 'matches events owned by this user')
  assert.ok(/\{ chatId: telegramChatId, userId: null \}/.test(fn), 'also matches null-userId events from this user own chat')
  assert.ok(/OR: ownership/.test(fn), 'uses an OR over the scoped ownership list')
  // Linkage flag for the UI empty-state.
  assert.ok(/telegramLinked: telegramChatId != null/.test(fn), 'returns telegramLinked')
})

// ── Endpoints: bot-secret record + admin-guarded read ─────────────────────────

test('bot record endpoint is secret-guarded, requires chatId+eventType, ignores body.userId', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/inbox-events',\s*telegramController\.botRecordInboxEvent\)/.test(routes), 'POST /bot/inbox-events registered')
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botRecordInboxEvent[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(/hasBotAccess\(req\)/.test(block), 'guarded by hasBotAccess')
  assert.ok(/chatId and eventType are required/.test(block), 'requires chatId + eventType')
  assert.ok(!/b\.userId|body\.userId/.test(block), 'never reads userId from the body')
})

test('admin read endpoint is admin-guarded and per-user', () => {
  const routes = readBack('src/routes/admin.routes.ts')
  assert.ok(/router\.get\('\/users\/:id\/telegram-logs',\s*isAdminMiddleware,\s*adminController\.getUserTelegramLogs\)/.test(routes), 'admin route guarded by isAdminMiddleware')
  const ctrl = readBack('src/controllers/admin.controller.ts')
  const block = ctrl.match(/export async function getUserTelegramLogs[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(/userId: req\.params\['id'\]/.test(block), 'filters strictly by the path userId')
})

test('no provider/ledger anywhere in the inbox-event service', () => {
  const svc = readBack('src/services/telegram-inbox-event.service.ts')
  for (const banned of ['anthropic', 'claude', 'spendAiCredits', 'aiUsageLedger', 'enqueueAiJob', 'TELEGRAM_BOT_TOKEN', 'x-telegram-bot-secret']) {
    assert.ok(!new RegExp(banned, 'i').test(svc), `service must not reference ${banned}`)
  }
})
