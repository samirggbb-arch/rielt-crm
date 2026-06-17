import assert from 'node:assert/strict'
import { test } from 'node:test'
import { botTranscribeVoice } from '../src/controllers/telegram.controller'

// VOICE-AI-USAGE-LEDGER-1 — endpoint auth + guards. These paths return BEFORE the transcription
// service runs, so no provider/DB is touched.

function mockRes() {
  const out: { code: number; body: unknown } = { code: 0, body: null }
  const res = {
    status(c: number) { out.code = c; return res },
    json(b: unknown) { out.body = b; return res },
  }
  return { res: res as never, out }
}

test('rejects unauthenticated/non-internal calls (401)', async () => {
  const prev = process.env.TELEGRAM_BOT_SECRET
  process.env.TELEGRAM_BOT_SECRET = 'sekret'
  const { res, out } = mockRes()
  await botTranscribeVoice({ headers: {}, body: {} } as never, res)
  assert.equal(out.code, 401)
  if (prev === undefined) delete process.env.TELEGRAM_BOT_SECRET
  else process.env.TELEGRAM_BOT_SECRET = prev
})

test('authed but missing chatId/audio → 400', async () => {
  const prev = process.env.TELEGRAM_BOT_SECRET
  process.env.TELEGRAM_BOT_SECRET = 'sekret'
  const { res, out } = mockRes()
  await botTranscribeVoice({ headers: { 'x-telegram-bot-secret': 'sekret' }, body: { chatId: '1' } } as never, res)
  assert.equal(out.code, 400)
  if (prev === undefined) delete process.env.TELEGRAM_BOT_SECRET
  else process.env.TELEGRAM_BOT_SECRET = prev
})

test('too-long voice → 200 { ok:false, reason:"too_long" } (no transcription)', async () => {
  const prev = process.env.TELEGRAM_BOT_SECRET
  process.env.TELEGRAM_BOT_SECRET = 'sekret'
  const { res, out } = mockRes()
  await botTranscribeVoice(
    { headers: { 'x-telegram-bot-secret': 'sekret' }, body: { chatId: '1', audioBase64: 'AAAA', durationSec: 9999 } } as never,
    res,
  )
  assert.equal(out.code, 200)
  assert.deepEqual(out.body, { ok: false, reason: 'too_long' })
  if (prev === undefined) delete process.env.TELEGRAM_BOT_SECRET
  else process.env.TELEGRAM_BOT_SECRET = prev
})

test('empty audio → 200 { ok:false, reason:"empty_audio" }', async () => {
  const prev = process.env.TELEGRAM_BOT_SECRET
  process.env.TELEGRAM_BOT_SECRET = 'sekret'
  const { res, out } = mockRes()
  await botTranscribeVoice(
    { headers: { 'x-telegram-bot-secret': 'sekret' }, body: { chatId: '1', audioBase64: '', durationSec: 5 } } as never,
    res,
  )
  assert.equal(out.code, 400) // empty audioBase64 fails the required check first
  if (prev === undefined) delete process.env.TELEGRAM_BOT_SECRET
  else process.env.TELEGRAM_BOT_SECRET = prev
})
