'use strict'

// VOICE-MESSAGE-INGESTION-1 — tests for the transcription abstraction. No real OpenAI calls;
// provider/fetch are injected. Asserts the env gate, safe results, and that the API key never
// leaks into results or errors.

const assert = require('node:assert/strict')
const { test } = require('node:test')
const { transcribeVoiceMessage, resolveProvider } = require('../src/voiceTranscription')

const buf = Buffer.from('fake-ogg')

test('unconfigured provider (no OPENAI_API_KEY) degrades safely, never throws', async () => {
  const res = await transcribeVoiceMessage({ buffer: buf }, { env: {} })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'provider_unconfigured')
  assert.equal(res.provider, 'none')
})

test('empty audio returns empty_audio without calling the provider', async () => {
  let called = false
  const provider = { name: 'mock', transcribe: async () => { called = true; return 'x' } }
  const res = await transcribeVoiceMessage({ buffer: Buffer.alloc(0) }, { provider })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'empty_audio')
  assert.equal(called, false)
})

test('injected provider success returns trimmed text + latency', async () => {
  let t = 1000
  const provider = { name: 'mock:test', transcribe: async () => '  привет мир  ' }
  const res = await transcribeVoiceMessage({ buffer: buf }, { provider, now: () => (t += 5) })
  assert.equal(res.ok, true)
  assert.equal(res.text, 'привет мир')
  assert.equal(res.provider, 'mock:test')
  assert.ok(res.latencyMs >= 0)
})

test('empty transcript returns empty_transcript (not ok)', async () => {
  const provider = { name: 'mock', transcribe: async () => '   ' }
  const res = await transcribeVoiceMessage({ buffer: buf }, { provider })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'empty_transcript')
})

test('provider throwing is caught into a safe result (no key leak)', async () => {
  const provider = { name: 'openai:whisper-1', transcribe: async () => { throw new Error('transcription_http_401') } }
  const res = await transcribeVoiceMessage({ buffer: buf }, { provider })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'transcription_http_401')
  assert.ok(!/sk-/.test(JSON.stringify(res)), 'no API key shape in the result')
})

test('resolveProvider builds an OpenAI provider that sends the key in the Authorization header only', async () => {
  let seen = null
  const fetchImpl = async (url, opts) => {
    seen = { url, auth: opts.headers.Authorization, hasBody: !!opts.body }
    return { ok: true, json: async () => ({ text: 'распознано' }) }
  }
  const provider = resolveProvider({ OPENAI_API_KEY: 'sk-test-123', VOICE_TRANSCRIBE_MODEL: 'whisper-1' }, fetchImpl)
  assert.ok(provider, 'provider built when key present')
  assert.equal(provider.name, 'openai:whisper-1')
  const text = await provider.transcribe({ buffer: buf, mimeType: 'audio/ogg', fileName: 'voice.ogg' })
  assert.equal(text, 'распознано')
  assert.equal(seen.auth, 'Bearer sk-test-123', 'key passed via Authorization header')
  assert.ok(seen.hasBody, 'multipart body sent')
  assert.equal(resolveProvider({}, fetchImpl), null, 'no key → no provider (env gate)')
})

test('OpenAI non-2xx surfaces a safe status code, never the key or body', async () => {
  const fetchImpl = async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'rate_limit' } }) })
  const provider = resolveProvider({ OPENAI_API_KEY: 'sk-secret' }, fetchImpl)
  const res = await transcribeVoiceMessage({ buffer: buf }, { provider })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'transcription_http_429_rate_limit')
  assert.ok(!/sk-secret/.test(JSON.stringify(res)), 'key never leaks into the error result')
})
