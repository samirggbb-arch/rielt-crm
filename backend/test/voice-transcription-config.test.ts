import assert from 'node:assert/strict'
import { test } from 'node:test'
import { transcribeVoiceForTelegram } from '../src/services/voiceTranscription.service'
import type { ResolvedProviderConfig } from '../src/services/aiProviderConfig.service'

// ADMIN-AI-PROVIDER-CONTROL-1 — voice transcription honours the admin provider config:
// disabled / non-voice-capable providers are rejected with a clear reason and NO provider call.

const audio = Buffer.from('fake-ogg')

function cfg(over: Partial<ResolvedProviderConfig>): ResolvedProviderConfig {
  return {
    useCase: 'voice_transcription',
    provider: 'openai',
    model: 'whisper-1',
    enabled: true,
    fallbackProvider: null,
    pricePerMinuteUsd: 0.006,
    priceInputPer1MUsd: null,
    priceOutputPer1MUsd: null,
    usdRubRate: 90,
    maxDurationSec: 60,
    maxBytes: 20 * 1024 * 1024,
    source: 'db',
    ...over,
  }
}

function deps(over: { config: ResolvedProviderConfig; transcribe?: unknown }) {
  let called = false
  const outcomes: { ok: boolean; errorClass?: string }[] = []
  return {
    called: () => called,
    outcomes,
    deps: {
      config: over.config,
      resolveUserId: async () => 'u1',
      recordUsage: async () => 'ledger_x',
      recordOutcome: async (_uc: string, o: { ok: boolean; errorClass?: string }) => { outcomes.push(o) },
      computeCost: () => ({ costUsd: 0.0006, costRub: 0.054, isEstimated: false }),
      transcribe: (over.transcribe as never) ?? (async () => { called = true; return { text: 'привет', model: 'whisper-1' } }),
    } as never,
  }
}

test('provider disabled → reason provider_disabled, NO transcription call', async () => {
  const h = deps({ config: cfg({ enabled: false }) })
  const res = await transcribeVoiceForTelegram({ chatId: '1', audioBuffer: audio, durationSec: 5 }, h.deps)
  assert.equal(res.ok, false)
  if (!res.ok) assert.equal(res.reason, 'provider_disabled')
  assert.equal(h.called(), false, 'no provider call when disabled')
  assert.ok(h.outcomes.some((o) => !o.ok && o.errorClass === 'provider_disabled'))
})

test('anthropic for voice → provider_unsupported_for_voice, NO transcription call', async () => {
  const h = deps({ config: cfg({ provider: 'anthropic' }) })
  const res = await transcribeVoiceForTelegram({ chatId: '1', audioBuffer: audio, durationSec: 5 }, h.deps)
  assert.equal(res.ok, false)
  if (!res.ok) assert.equal(res.reason, 'provider_unsupported_for_voice')
  assert.equal(h.called(), false, 'never calls a provider that cannot transcribe')
})

test('openai enabled → transcribes and returns text + records success outcome', async () => {
  const h = deps({ config: cfg({ provider: 'openai' }) })
  const res = await transcribeVoiceForTelegram({ chatId: '1', audioBuffer: audio, durationSec: 5 }, h.deps)
  assert.equal(res.ok, true)
  if (res.ok) {
    assert.equal(res.text, 'привет')
    assert.equal(res.provider, 'openai')
  }
  assert.equal(h.called(), true)
  assert.ok(h.outcomes.some((o) => o.ok))
})
