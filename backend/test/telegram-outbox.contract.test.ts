import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-OUTBOX-RETRY-1 — source-scan contracts: durable outbound outbox (additive
// model/migration), bot-secret state endpoints (userId server-side, secret-safe),
// bounded backoff retry, transient/permanent classification, due-query semantics.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

test('TelegramOutboxMessage model exists, additive, with retry + idempotency fields', () => {
  const schema = readBack('prisma/schema.prisma')
  const block = schema.match(/model TelegramOutboxMessage \{[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'model present')
  assert.ok(/@@map\("telegram_outbox_messages"\)/.test(block), 'maps to telegram_outbox_messages')
  for (const f of ['status', 'attempts', 'maxAttempts', 'nextAttemptAt', 'sentAt', 'failedAt', 'idempotencyKey', 'payload']) {
    assert.ok(new RegExp(`\\b${f}\\b`).test(block), `has ${f}`)
  }
  assert.ok(/idempotencyKey\s+String\?\s+@unique/.test(block), 'idempotencyKey unique')
  assert.ok(/@@index\(\[status, nextAttemptAt\]\)/.test(block), 'due index')
  assert.ok(!/@relation/.test(block), 'no relation to existing models (additive)')
})

test('outbox migration is additive (CREATE TABLE only)', () => {
  const sql = fs.readFileSync(path.join(REPO, 'backend', 'prisma', 'migrations', '20260611150000_add_telegram_outbox', 'migration.sql'), 'utf8')
  assert.ok(/CREATE TABLE "telegram_outbox_messages"/.test(sql), 'creates the table')
  assert.ok(!/DROP |TRUNCATE|DELETE FROM|ALTER TABLE "(?!telegram_outbox_messages)/.test(sql), 'no destructive ops on existing tables')
})

test('service: server-side userId, idempotent create, secret-safe preview, no provider/ledger', () => {
  const svc = readBack('src/services/telegram-outbox.service.ts')
  assert.ok(/userSettings\.findFirst\(\{ where: \{ telegramChatId: chatId \} \}\)/.test(svc), 'userId resolved from chatId server-side')
  assert.ok(/findUnique\(\{ where: \{ idempotencyKey: input\.idempotencyKey \} \}\)/.test(svc) && /if \(existing\) return/.test(svc), 'idempotent create on key')
  assert.ok(/function sanitizeTextPreview/.test(svc) && /\[A-Za-z0-9_-\]\{30,\}/.test(svc), 'textPreview truncated/redacted')
  for (const banned of ['anthropic', 'claude', 'spendAiCredits', 'aiUsageLedger', 'TELEGRAM_BOT_TOKEN', 'x-telegram-bot-secret']) {
    assert.ok(!new RegExp(banned, 'i').test(svc), `service must not reference ${banned}`)
  }
})

test('service: claim (markSending), sent, bounded retry/backoff, failed, due-query', () => {
  const svc = readBack('src/services/telegram-outbox.service.ts')
  // Claim: only pending/retry_scheduled → sending, attempts++ (so a sent msg is never re-claimed).
  assert.ok(/status: \{ in: \['pending', 'retry_scheduled'\] \}[\s\S]*?status: 'sending', attempts: \{ increment: 1 \}/.test(svc), 'markSending claims pending/retry_scheduled + increments attempts')
  // Sent stores telegramMessageId + sentAt.
  assert.ok(/status: 'sent', sentAt: new Date\(\), telegramMessageId/.test(svc), 'markSent records sentAt + telegramMessageId')
  // Bounded: max attempts → failed; else backoff schedule.
  assert.ok(/attempts >= row\.maxAttempts[\s\S]*?status: 'failed'/.test(svc), 'retry exhausts to failed at maxAttempts')
  assert.ok(/BACKOFF_MS\s*=\s*\[/.test(svc) && /status: 'retry_scheduled', nextAttemptAt/.test(svc), 'bounded backoff schedule')
  // Due query: pending OR retry_scheduled past nextAttemptAt (excludes sent/sending/failed → no resend of sent).
  assert.ok(/status: 'pending' \}[\s\S]*?status: 'retry_scheduled', nextAttemptAt: \{ lte: now \}/.test(svc), 'due = pending or retry_scheduled due')
})

test('outbox endpoints are bot-secret guarded, require chatId, never trust body.userId', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  for (const r of ['/bot/outbox', '/bot/outbox/:id/sending', '/bot/outbox/:id/sent', '/bot/outbox/:id/retry', '/bot/outbox/:id/failed']) {
    assert.ok(new RegExp(`router\\.post\\('${r.replace(/[/:]/g, (m) => '\\' + m)}'`).test(routes), `POST ${r} registered`)
  }
  assert.ok(/router\.get\('\/bot\/outbox\/due',\s*telegramController\.botOutboxDue\)/.test(routes), 'GET /bot/outbox/due registered')
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  for (const fn of ['botCreateOutbox', 'botOutboxSending', 'botOutboxSent', 'botOutboxRetry', 'botOutboxFailed', 'botOutboxDue']) {
    const block = ctrl.match(new RegExp(`export async function ${fn}[\\s\\S]*?\\n}`))?.[0] ?? ''
    assert.ok(block.length > 0 && /hasBotAccess\(req\)/.test(block), `${fn} guarded by hasBotAccess`)
    assert.ok(!/req\.body\.userId|b\.userId/.test(block), `${fn} never trusts body.userId`)
  }
})
