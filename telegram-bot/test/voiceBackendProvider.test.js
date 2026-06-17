'use strict'

// VOICE-AI-USAGE-LEDGER-1 — the bot now routes transcription through the BACKEND (no direct
// OpenAI, no OPENAI_API_KEY needed for normal operation). Tests use a mock crm().

const assert = require('node:assert/strict')
const { test } = require('node:test')
const { transcribeVoiceMessage, createBackendProvider, directOpenAiEnabled } = require('../src/voiceTranscription')

const buf = Buffer.from('fake-ogg')

test('bot uses the backend endpoint when a crm() is provided (NO OPENAI_API_KEY needed)', async () => {
  const calls = []
  const crm = async (path, opts) => {
    calls.push({ path, body: JSON.parse(opts.body) })
    return { ok: true, text: 'позвонить Ивану завтра' }
  }
  // env has NO OPENAI_API_KEY — normal operation must still work via the backend.
  const res = await transcribeVoiceMessage(
    { buffer: buf, mimeType: 'audio/ogg', durationSec: 8, chatId: '555', telegramMessageId: 7 },
    { crm, env: {} },
  )
  assert.equal(res.ok, true)
  assert.equal(res.text, 'позвонить Ивану завтра')
  assert.equal(res.provider, 'backend')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/telegram/bot/transcribe-voice')
  assert.equal(calls[0].body.chatId, '555')
  assert.equal(calls[0].body.durationSec, 8)
  assert.equal(calls[0].body.audioBase64, buf.toString('base64'), 'audio sent as base64')
  assert.ok(!('OPENAI_API_KEY' in calls[0].body), 'no key in the request body')
})

test('backend failure → safe { ok:false, reason } (mapped to friendly reply by the orchestrator)', async () => {
  const crm = async () => ({ ok: false, reason: 'transcription_http_500' })
  const res = await transcribeVoiceMessage({ buffer: buf, chatId: '1' }, { crm, env: {} })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'transcription_http_500')
})

test('createBackendProvider throws on a non-ok backend response (so the orchestrator degrades)', async () => {
  const provider = createBackendProvider(async () => ({ ok: false, reason: 'too_long' }))
  await assert.rejects(() => provider.transcribe({ buffer: buf, chatId: '1' }), (e) => e.message === 'too_long')
})

test('direct OpenAI fallback is DISABLED by default and gated by VOICE_BOT_DIRECT_OPENAI', async () => {
  assert.equal(directOpenAiEnabled({}), false)
  assert.equal(directOpenAiEnabled({ VOICE_BOT_DIRECT_OPENAI: '0' }), false)
  assert.equal(directOpenAiEnabled({ VOICE_BOT_DIRECT_OPENAI: '1' }), true)
  assert.equal(directOpenAiEnabled({ VOICE_BOT_DIRECT_OPENAI: 'true' }), true)
  // With a key present but the flag OFF and no crm → unconfigured (won't silently hit OpenAI).
  const res = await transcribeVoiceMessage({ buffer: buf, chatId: '1' }, { env: { OPENAI_API_KEY: 'sk-x' } })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'provider_unconfigured')
})

test('no CRM write/draft/intent path — only the transcribe endpoint is called', async () => {
  const paths = []
  const crm = async (path) => { paths.push(path); return { ok: true, text: 'ок' } }
  await transcribeVoiceMessage({ buffer: buf, chatId: '1' }, { crm, env: {} })
  assert.deepEqual(paths, ['/telegram/bot/transcribe-voice'])
  assert.ok(!paths.some((p) => /draft|classify-intent|leads|tasks|clients|deals/.test(p)), 'no CRM write/draft/intent endpoint hit')
})
