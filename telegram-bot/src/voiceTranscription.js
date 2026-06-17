'use strict'

// VOICE-MESSAGE-INGESTION-1 / VOICE-AI-USAGE-LEDGER-1 — transcription provider abstraction.
//
// NORMAL operation: the bot sends the downloaded audio to the BACKEND
// (POST /telegram/bot/transcribe-voice via the existing crm() helper), which owns the provider
// key AND records usage in ai_usage_ledger (visible in admin AI finance). The bot makes NO
// direct LLM call and needs NO OPENAI_API_KEY.
//
// DEV/TEST-ONLY fallback: a direct OpenAI Whisper path, DISABLED by default — only used when
// VOICE_BOT_DIRECT_OPENAI is explicitly truthy AND OPENAI_API_KEY is set. It does NOT record
// usage, so it must never be used in staging/prod.
//
// SAFETY: keys live only in the Authorization header — never logged, never returned.
// transcribeVoiceMessage() NEVER throws; it returns a safe { ok, ... } result.

const DEFAULT_MODEL = 'whisper-1'
const OPENAI_URL = 'https://api.openai.com/v1/audio/transcriptions'

function directOpenAiEnabled(env) {
  const v = String((env && env.VOICE_BOT_DIRECT_OPENAI) || '').toLowerCase()
  return v === '1' || v === 'true' || v === 'yes'
}

// PREFERRED — backend-routed transcription via crm(). The backend records the ledger row.
function createBackendProvider(crm) {
  return {
    name: 'backend',
    async transcribe({ buffer, mimeType, durationSec, chatId, telegramMessageId }) {
      const resp = await crm('/telegram/bot/transcribe-voice', {
        method: 'POST',
        body: JSON.stringify({
          chatId,
          audioBase64: buffer.toString('base64'),
          mimeType: mimeType || 'audio/ogg',
          durationSec,
          telegramMessageId,
        }),
      })
      if (resp && resp.ok && typeof resp.text === 'string') return resp.text
      throw new Error((resp && resp.reason) || 'backend_transcription_failed')
    },
  }
}

// DEV/TEST-ONLY — direct OpenAI Whisper. No usage recording; gated off by default.
function resolveProvider(env = process.env, fetchImpl) {
  const apiKey = env.OPENAI_API_KEY
  if (!apiKey) return null
  const model = env.VOICE_TRANSCRIBE_MODEL || DEFAULT_MODEL
  const doFetch = fetchImpl || fetch
  return {
    name: `openai:${model}`,
    async transcribe({ buffer, mimeType, fileName }) {
      const form = new FormData()
      const blob = new Blob([buffer], { type: mimeType || 'audio/ogg' })
      form.append('file', blob, fileName || 'voice.ogg')
      form.append('model', model)
      const res = await doFetch(OPENAI_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` }, // key only here; never logged
        body: form,
      })
      if (!res.ok) {
        let code = ''
        try { const j = await res.json(); code = (j && j.error && j.error.code) || '' } catch { /* ignore */ }
        const err = new Error(`transcription_http_${res.status}${code ? '_' + code : ''}`)
        err.statusCode = res.status
        throw err
      }
      const data = await res.json()
      return typeof data.text === 'string' ? data.text : ''
    },
  }
}

// transcribeVoiceMessage — resolution order:
//   1. an injected provider (tests)
//   2. backend provider when a crm() function is provided (NORMAL operation)
//   3. direct OpenAI ONLY if VOICE_BOT_DIRECT_OPENAI is enabled (dev/test)
// Returns a SAFE result, never throws.
async function transcribeVoiceMessage(input, deps = {}) {
  const { buffer } = input || {}
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now()
  const env = deps.env || process.env

  let provider = deps.provider
  if (!provider && typeof deps.crm === 'function') provider = createBackendProvider(deps.crm)
  if (!provider && directOpenAiEnabled(env)) provider = resolveProvider(env, deps.fetchImpl)

  if (!provider) return { ok: false, reason: 'provider_unconfigured', provider: 'none', latencyMs: 0 }
  if (!buffer || !buffer.length) return { ok: false, reason: 'empty_audio', provider: provider.name, latencyMs: 0 }

  const start = now()
  try {
    const text = await provider.transcribe(input)
    const latencyMs = now() - start
    const clean = (text || '').trim()
    if (!clean) return { ok: false, reason: 'empty_transcript', provider: provider.name, latencyMs }
    return { ok: true, text: clean, provider: provider.name, latencyMs }
  } catch (err) {
    return { ok: false, reason: (err && err.message) || 'transcription_error', provider: provider.name, latencyMs: now() - start }
  }
}

module.exports = { transcribeVoiceMessage, resolveProvider, createBackendProvider, directOpenAiEnabled, DEFAULT_MODEL, OPENAI_URL }
