'use strict'

// VOICE-MESSAGE-INGESTION-1 — transcription provider abstraction (v1).
//
// The bot otherwise makes NO direct LLM calls — every AI feature runs in the backend behind
// balance/spend (see aiIntentClient.js / telegram-intent.service.ts). Transcription is brand
// new and there is no backend route for it yet, so v1 uses a small, gated, INJECTABLE provider
// here. VOICE-AI-USAGE-LEDGER-1 tracks the debt to move transcription behind the backend +
// usage ledger later (so audio spend is accounted like the rest of AI).
//
// SAFETY: the API key lives only in the Authorization header — it is never logged, never put
// in an error message, and never returned. transcribeVoiceMessage() NEVER throws; it returns a
// safe { ok, ... } result so the caller can degrade to a friendly reply.

const DEFAULT_MODEL = 'whisper-1'
const OPENAI_URL = 'https://api.openai.com/v1/audio/transcriptions'

// Resolve the default provider from env. Returns null when unconfigured (no OPENAI_API_KEY)
// so the caller degrades gracefully instead of throwing or hardcoding a secret.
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
        // Surface only a safe status/code — never the key or response body verbatim.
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

// transcribeVoiceMessage — the abstraction the bot calls. Accepts an injected `provider`
// (tests) or resolves the env provider. Returns a SAFE result, never throws.
//   input: { buffer, mimeType, durationSec, userId, telegramMessageId, fileName }
//   → { ok:true, text, provider, latencyMs } | { ok:false, reason, provider, latencyMs }
async function transcribeVoiceMessage(input, deps = {}) {
  const { buffer, mimeType, durationSec, userId, telegramMessageId, fileName } = input || {}
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now()
  const provider = deps.provider || resolveProvider(deps.env || process.env, deps.fetchImpl)

  if (!provider) return { ok: false, reason: 'provider_unconfigured', provider: 'none', latencyMs: 0 }
  if (!buffer || !buffer.length) return { ok: false, reason: 'empty_audio', provider: provider.name, latencyMs: 0 }

  const start = now()
  try {
    const text = await provider.transcribe({ buffer, mimeType, fileName, durationSec, userId, telegramMessageId })
    const latencyMs = now() - start
    const clean = (text || '').trim()
    if (!clean) return { ok: false, reason: 'empty_transcript', provider: provider.name, latencyMs }
    return { ok: true, text: clean, provider: provider.name, latencyMs }
  } catch (err) {
    return { ok: false, reason: (err && err.message) || 'transcription_error', provider: provider.name, latencyMs: now() - start }
  }
}

module.exports = { transcribeVoiceMessage, resolveProvider, DEFAULT_MODEL, OPENAI_URL }
