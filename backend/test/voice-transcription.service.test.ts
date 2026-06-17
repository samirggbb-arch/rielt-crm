import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  transcribeVoiceForTelegram,
  transcribeAudioOpenAI,
  TranscriptionUnconfiguredError,
} from '../src/services/voiceTranscription.service'

// VOICE-AI-USAGE-LEDGER-1 — backend transcription orchestrator + provider. All deps injected;
// no real OpenAI call, no real DB.

const audio = Buffer.from('fake-ogg-bytes')

function harness(over: {
  transcribe?: unknown
  userId?: string | null
} = {}) {
  const recorded: Record<string, unknown>[] = []
  const deps = {
    transcribe: (over.transcribe as never) ?? (async () => ({ text: 'позвонить Ивану', model: 'whisper-1' })),
    resolveUserId: async () => (over.userId === undefined ? 'u1' : over.userId),
    recordUsage: async (u: Record<string, unknown>) => {
      recorded.push(u)
      return 'ledger_x'
    },
    computeCost: () => ({ costUsd: 0.0006, costRub: 0.054, isEstimated: false }),
    now: (() => {
      let t = 1000
      return () => (t += 10)
    })(),
  }
  return { deps, recorded }
}

test('success → returns text preview + records a SUCCESS usage row (length only)', async () => {
  const { deps, recorded } = harness()
  const res = await transcribeVoiceForTelegram(
    { chatId: '555', audioBuffer: audio, durationSec: 8, telegramMessageId: 7 },
    deps as never,
  )
  assert.equal(res.ok, true)
  if (res.ok) assert.equal(res.text, 'позвонить Ивану')
  assert.equal(recorded.length, 1)
  assert.equal(recorded[0].callStatus, 'success')
  assert.equal(recorded[0].transcriptChars, 'позвонить Ивану'.length, 'records LENGTH, not content')
  assert.ok(!JSON.stringify(recorded[0]).includes('позвонить Ивану'), 'transcript content never in the usage row')
  assert.equal(recorded[0].userId, 'u1')
})

test('provider failure → records a FAILED usage row + returns safe reason', async () => {
  const { deps, recorded } = harness({ transcribe: async () => { throw new Error('transcription_http_500') } })
  const res = await transcribeVoiceForTelegram({ chatId: '555', audioBuffer: audio, durationSec: 5 }, deps as never)
  assert.equal(res.ok, false)
  if (!res.ok) assert.equal(res.reason, 'transcription_http_500')
  assert.equal(recorded[0].callStatus, 'error')
  assert.equal(recorded[0].errorClass, 'transcription_http_500')
})

test('empty transcript → failure + error row', async () => {
  const { deps, recorded } = harness({ transcribe: async () => ({ text: '   ', model: 'whisper-1' }) })
  const res = await transcribeVoiceForTelegram({ chatId: '555', audioBuffer: audio }, deps as never)
  assert.equal(res.ok, false)
  if (!res.ok) assert.equal(res.reason, 'empty_transcript')
  assert.equal(recorded[0].callStatus, 'error')
  assert.equal(recorded[0].errorClass, 'empty_transcript')
})

test('unlinked chat (no app user) → still transcribes preview, but records NO ledger row', async () => {
  const { deps, recorded } = harness({ userId: null })
  const res = await transcribeVoiceForTelegram({ chatId: 'unlinked', audioBuffer: audio, durationSec: 3 }, deps as never)
  assert.equal(res.ok, true)
  if (res.ok) {
    assert.equal(res.text, 'позвонить Ивану')
    assert.equal(res.billed, false)
  }
  assert.equal(recorded.length, 0, 'no billing row without a linked user')
})

test('transcribeAudioOpenAI: unconfigured (no key) throws TranscriptionUnconfiguredError', async () => {
  await assert.rejects(
    () => transcribeAudioOpenAI({ buffer: audio }, { apiKey: undefined }),
    (e: Error) => e instanceof TranscriptionUnconfiguredError,
  )
})

test('transcribeAudioOpenAI: injected fetch success returns text; key only in Authorization header', async () => {
  let seenAuth = ''
  const fetchImpl = (async (_url: string, opts: { headers: Record<string, string> }) => {
    seenAuth = opts.headers.Authorization
    return { ok: true, json: async () => ({ text: 'распознано' }) }
  }) as unknown as typeof fetch
  const r = await transcribeAudioOpenAI({ buffer: audio, mimeType: 'audio/ogg' }, { apiKey: 'sk-test', model: 'whisper-1', fetchImpl })
  assert.equal(r.text, 'распознано')
  assert.equal(r.model, 'whisper-1')
  assert.equal(seenAuth, 'Bearer sk-test')
})

test('transcribeAudioOpenAI: non-2xx throws a safe status code (no key/body leak)', async () => {
  const fetchImpl = (async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'rate_limit' } }) })) as unknown as typeof fetch
  await assert.rejects(
    () => transcribeAudioOpenAI({ buffer: audio }, { apiKey: 'sk-secret', fetchImpl }),
    (e: Error) => e.message === 'transcription_http_429_rate_limit' && !/sk-secret/.test(e.message),
  )
})
