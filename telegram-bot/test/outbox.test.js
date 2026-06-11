'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-OUTBOX-RETRY-1 — pure error policy + outbox client lifecycle (vs a fake
// durable backend) + bot.js wiring source-scan. No network/secrets.

const { classifyOutboundError, previewOf, buildSendBody } = require('../src/outboxPolicy')
const { createOutboxClient } = require('../src/outboxClient')

// ── Error classification ──────────────────────────────────────────────────────
test('classifyOutboundError: transient = 429 / 5xx / network / unknown', () => {
  assert.equal(classifyOutboundError({ statusCode: 429 }).kind, 'transient')
  assert.equal(classifyOutboundError({ statusCode: 500 }).kind, 'transient')
  assert.equal(classifyOutboundError({ statusCode: 503 }).kind, 'transient')
  assert.equal(classifyOutboundError({ code: 'ECONNRESET' }).kind, 'transient')
  assert.equal(classifyOutboundError({ code: 'UND_ERR_CONNECT_TIMEOUT' }).kind, 'transient')
  assert.equal(classifyOutboundError(new Error('boom')).kind, 'transient') // no status → transient
})

test('classifyOutboundError: permanent = 400 / 401 / 403 / 404', () => {
  assert.deepEqual(classifyOutboundError({ statusCode: 403 }), { kind: 'permanent', code: 'FORBIDDEN' })
  assert.equal(classifyOutboundError({ statusCode: 400 }).kind, 'permanent')
  assert.equal(classifyOutboundError({ statusCode: 401 }).kind, 'permanent')
  assert.equal(classifyOutboundError({ statusCode: 404 }).kind, 'permanent')
})

test('previewOf truncates + redacts; buildSendBody carries no token', () => {
  assert.ok(previewOf('a'.repeat(900)).length <= 400)
  assert.ok(!/AAH-SuperSecretTokenValue1234567890/.test(previewOf('bot1:AAH-SuperSecretTokenValue1234567890')))
  const { method, body } = buildSendBody('55', 'привет', { reply_markup: { inline_keyboard: [] } })
  assert.equal(method, 'sendMessage')
  assert.equal(body.chat_id, '55')
  assert.equal(body.parse_mode, 'HTML')
  assert.ok(!/token|secret/i.test(JSON.stringify(body)))
})

// ── Fake durable backend modeling the outbox lifecycle ────────────────────────
function fakeOutboxBackend() {
  const rows = new Map()
  let n = 0
  let now = 0
  const route = (path, opts = {}) => {
    const method = opts.method || 'GET'
    const body = opts.body ? JSON.parse(opts.body) : {}
    if (path === '/telegram/bot/outbox' && method === 'POST') {
      const id = `o${++n}`
      rows.set(id, { id, chatId: String(body.chatId), messageType: body.messageType, payload: body.payload, status: 'pending', attempts: 0, maxAttempts: 3, nextAttemptAt: null })
      return { id, status: 'pending' }
    }
    const m = path.match(/^\/telegram\/bot\/outbox\/([^/]+)\/(sending|sent|retry|failed)$/)
    if (m && method === 'POST') {
      const r = rows.get(m[1])
      if (!r || r.chatId !== String(body.chatId)) return { ok: false, status: 'unknown' }
      if (m[2] === 'sending') {
        if (r.status !== 'pending' && r.status !== 'retry_scheduled') return { ok: false }
        r.status = 'sending'; r.attempts += 1; r.nextAttemptAt = null; return { ok: true }
      }
      if (m[2] === 'sent') { r.status = 'sent'; return { ok: true, status: 'sent' } }
      if (m[2] === 'retry') {
        if (r.attempts >= r.maxAttempts) { r.status = 'failed'; return { ok: true, status: 'failed' } }
        r.status = 'retry_scheduled'; r.nextAttemptAt = now; return { ok: true, status: 'retry_scheduled' }
      }
      if (m[2] === 'failed') { r.status = 'failed'; return { ok: true, status: 'failed' } }
    }
    if (path.startsWith('/telegram/bot/outbox/due')) {
      const items = [...rows.values()].filter((r) => r.status === 'pending' || (r.status === 'retry_scheduled' && (r.nextAttemptAt ?? 0) <= now))
      return { items: items.map((r) => ({ id: r.id, chatId: r.chatId, messageType: r.messageType, payload: r.payload, status: r.status, attempts: r.attempts, maxAttempts: r.maxAttempts })) }
    }
    throw new Error(`unexpected ${method} ${path}`)
  }
  return { rows, crm: async (p, o) => route(p, o) }
}

test('create → markSending → markSent lifecycle', async () => {
  const be = fakeOutboxBackend()
  const c = createOutboxClient(be.crm)
  const rec = await c.create({ chatId: '5', messageType: 'text_message', payload: { method: 'sendMessage', body: {} } })
  assert.equal(rec.status, 'pending')
  assert.equal((await c.markSending(rec.id, '5')).ok, true)
  await c.markSent(rec.id, '5', '999')
  assert.equal(be.rows.get(rec.id).status, 'sent')
})

test('transient → scheduleRetry makes it due again; permanent → failed', async () => {
  const be = fakeOutboxBackend()
  const c = createOutboxClient(be.crm)
  const a = await c.create({ chatId: '5', messageType: 'text_message', payload: {} })
  await c.markSending(a.id, '5')
  await c.scheduleRetry(a.id, '5', { errorCode: 'RATE_LIMIT' })
  assert.equal(be.rows.get(a.id).status, 'retry_scheduled')
  const due = await c.fetchDue(20)
  assert.ok(due.some((d) => d.id === a.id), 'retry_scheduled (due) appears in due list')
  const b = await c.create({ chatId: '5', messageType: 'text_message', payload: {} })
  await c.markFailed(b.id, '5', { errorCode: 'FORBIDDEN' })
  assert.equal(be.rows.get(b.id).status, 'failed')
})

test('worker semantics: sent message is NOT re-sent; bounded attempts → failed', async () => {
  const be = fakeOutboxBackend()
  const c = createOutboxClient(be.crm)
  // A sent message must not appear in due (no resend).
  const sent = await c.create({ chatId: '5', messageType: 'text_message', payload: {} })
  await c.markSending(sent.id, '5'); await c.markSent(sent.id, '5', '1')
  assert.ok(!(await c.fetchDue(20)).some((d) => d.id === sent.id), 'sent excluded from due')
  // Repeated transient failures exhaust maxAttempts (3) → failed.
  const r = await c.create({ chatId: '5', messageType: 'text_message', payload: {} })
  for (let i = 0; i < 5; i++) {
    const claim = await c.markSending(r.id, '5')
    if (!claim.ok) break
    await c.scheduleRetry(r.id, '5', { errorCode: 'NETWORK' })
  }
  assert.equal(be.rows.get(r.id).status, 'failed', 'bounded retries end in failed')
})

test('createOutboxClient requires a crm function', () => {
  assert.throws(() => createOutboxClient(null), /requires a crm function/)
})

// ── bot.js wiring (source-scan) ───────────────────────────────────────────────
test('bot.js routes sends through the outbox + runs a bounded retry worker', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  // The central send() helper goes through the outbox wrapper.
  assert.ok(/async function sendWithOutbox\(/.test(src), 'sendWithOutbox present')
  assert.ok(/async function send\(chatId, text, extra = \{\}\) \{\s*return sendWithOutbox\(chatId, text, extra\)/.test(src), 'send() routes through sendWithOutbox')
  // sendWithOutbox: create → markSending → send → markSent / scheduleRetry|markFailed; fallback on outbox failure.
  assert.ok(/outboxClient\.create\(/.test(src) && /outboxClient\.markSending\(/.test(src) && /outboxClient\.markSent\(/.test(src), 'create→sending→sent')
  assert.ok(/cls\.kind === 'transient'.*scheduleRetry|scheduleRetry[\s\S]*?else[\s\S]*?markFailed/.test(src), 'transient→retry, permanent→failed')
  assert.ok(/sending directly/.test(src), 'falls back to a direct send if the outbox is unavailable (reply never lost)')
  // Retry worker: claim before send, mark sent on success, interval, stop on degrade.
  assert.ok(/async function processOutboxRetries\(/.test(src), 'retry worker present')
  assert.ok(/outboxClient\.fetchDue\(/.test(src) && /outboxClient\.markSending\(id, chatId\)/.test(src), 'worker claims due messages before resending')
  assert.ok(/outboxTimer = setInterval\(\(\) => \{ void processOutboxRetries\(\) \}/.test(src), 'worker runs on an interval')
  assert.ok(/if \(outboxTimer\) \{ clearInterval\(outboxTimer\)/.test(src), 'worker stops when the runtime is duplicate-polling degraded')
})
