import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recordVoiceTranscriptionUsage, getActionCreditCost } from '../src/services/ai-credits.service'
import { computeVoiceTranscriptionCost } from '../src/services/aiProviderCost.service'

// VOICE-AI-USAGE-LEDGER-1 — the recorder + cost calculator. No real DB: a fake prisma captures
// the row that would be written so we can assert shape, safety, and resilience.

function fakePrisma(over: { account?: unknown; throwOnCreate?: boolean } = {}) {
  const created: Record<string, unknown>[] = []
  return {
    created,
    prisma: {
      aiCreditAccount: { findUnique: async () => (over.account ?? { id: 'acct_1' }) },
      aiUsageLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          if (over.throwOnCreate) throw new Error('db down')
          created.push(data)
          return { id: 'ledger_1' }
        },
      },
    } as never,
  }
}

test('records a SUCCESS voice row as type=usage / actionType=voice_transcription (visible in admin)', async () => {
  const fp = fakePrisma()
  const id = await recordVoiceTranscriptionUsage(
    {
      userId: 'u1',
      callStatus: 'success',
      provider: 'openai',
      model: 'whisper-1',
      durationMs: 1234,
      audioBytes: 5000,
      transcriptChars: 42,
      providerCostUsd: 0.0006,
      providerCostRub: 0.054,
      telegramMessageId: 99,
    },
    { prisma: fp.prisma },
  )
  assert.equal(id, 'ledger_1')
  const row = fp.created[0]
  assert.equal(row.type, 'usage', 'type=usage so admin buildWhere includes it')
  assert.equal(row.actionType, 'voice_transcription')
  assert.equal(row.callStatus, 'success')
  assert.equal(row.relatedEntityType, 'telegram_voice')
  assert.equal(row.relatedEntityId, '99')
  assert.equal(row.accountId, 'acct_1')
  assert.equal(row.inputTokens, 5000, 'audio bytes as input-size proxy')
  assert.equal(row.outputTokens, 42, 'transcript LENGTH as output-size proxy')
  assert.equal(Number(row.creditsDelta), -getActionCreditCost('voice_transcription'))
  assert.ok(row.providerCostUsd != null && row.providerCostRub != null, 'provider cost recorded')
})

test('records a FAILED voice row with 0 credits + error class', async () => {
  const fp = fakePrisma()
  await recordVoiceTranscriptionUsage(
    { userId: 'u1', callStatus: 'error', provider: 'openai', model: 'whisper-1', durationMs: 50, errorClass: 'transcription_http_429' },
    { prisma: fp.prisma },
  )
  const row = fp.created[0]
  assert.equal(row.callStatus, 'error')
  assert.equal(Number(row.creditsDelta), 0, 'no credits charged on failure')
  assert.equal((row.metadata as { errorClass?: string }).errorClass, 'transcription_http_429')
})

test('NEVER stores the raw transcript or audio — only sizes/length', async () => {
  const fp = fakePrisma()
  await recordVoiceTranscriptionUsage(
    { userId: 'u1', callStatus: 'success', transcriptChars: 10, audioBytes: 100 },
    { prisma: fp.prisma },
  )
  const blob = JSON.stringify(fp.created[0])
  assert.ok(!/transcript["']?:\s*["'][^"']/.test(blob), 'no transcript field with content')
  // only numeric proxies present
  assert.equal(fp.created[0].outputTokens, 10)
})

test('recorder NEVER throws — a DB error returns null without breaking the caller', async () => {
  const fp = fakePrisma({ throwOnCreate: true })
  const id = await recordVoiceTranscriptionUsage({ userId: 'u1', callStatus: 'success' }, { prisma: fp.prisma })
  assert.equal(id, null)
})

test('computeVoiceTranscriptionCost: duration → cost via whisper $/min + AI_USD_RUB_RATE', () => {
  const prev = process.env.AI_USD_RUB_RATE
  process.env.AI_USD_RUB_RATE = '100'
  // 60s @ $0.006/min = $0.006 → 0.6 RUB at rate 100
  const c = computeVoiceTranscriptionCost(60, 'whisper-1')
  assert.ok(Math.abs(c.costUsd - 0.006) < 1e-9)
  assert.ok(Math.abs(c.costRub - 0.6) < 1e-9)
  assert.equal(c.isEstimated, false)
  // unknown model with no env override → estimated
  const e = computeVoiceTranscriptionCost(30, 'some-other-model')
  assert.equal(e.isEstimated, true)
  // zero/invalid duration → zero cost, no throw
  assert.equal(computeVoiceTranscriptionCost(0).costUsd, 0)
  assert.equal(computeVoiceTranscriptionCost(-5).costUsd, 0)
  if (prev === undefined) delete process.env.AI_USD_RUB_RATE
  else process.env.AI_USD_RUB_RATE = prev
})
