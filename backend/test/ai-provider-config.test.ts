import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PROVIDER_CAPABILITIES,
  providerSupports,
  providerSupportsUseCase,
  providerKeyStatus,
  requiredCapability,
  envDefaultConfig,
  mergeConfig,
  getAiProviderConfig,
  listProviderConfigs,
  updateProviderConfig,
  recordProviderOutcome,
  AI_USE_CASES,
} from '../src/services/aiProviderConfig.service'

// ADMIN-AI-PROVIDER-CONTROL-1 — capability map, key-status (no secrets), env-fallback resolution,
// and DB CRUD with an injected fake prisma (no real DB).

test('capability map: openai does voice+text; anthropic/eu_gateway are TEXT-ONLY; disabled none', () => {
  assert.deepEqual(PROVIDER_CAPABILITIES.openai, ['voice_transcription', 'text_generation'])
  assert.deepEqual(PROVIDER_CAPABILITIES.anthropic, ['text_generation'])
  assert.deepEqual(PROVIDER_CAPABILITIES.eu_gateway, ['text_generation'])
  assert.deepEqual(PROVIDER_CAPABILITIES.disabled, [])
  assert.equal(providerSupports('openai', 'voice_transcription'), true)
  assert.equal(providerSupports('anthropic', 'voice_transcription'), false, 'anthropic cannot transcribe voice')
  assert.equal(providerSupports('eu_gateway', 'voice_transcription'), false, 'gateway cannot transcribe voice')
  assert.equal(providerSupportsUseCase('anthropic', 'voice_transcription'), false)
  assert.equal(providerSupportsUseCase('anthropic', 'lead_parse'), true)
  assert.equal(requiredCapability('voice_transcription'), 'voice_transcription')
  assert.equal(requiredCapability('lead_parse'), 'text_generation')
})

test('providerKeyStatus reports configured/missing — NEVER the key value', () => {
  const prev = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'sk-super-secret-value'
  const status = providerKeyStatus('openai')
  assert.equal(status, 'configured')
  assert.ok(!/sk-super-secret-value/.test(String(status)), 'status never contains the key')
  delete process.env.OPENAI_API_KEY
  assert.equal(providerKeyStatus('openai'), 'missing')
  assert.equal(providerKeyStatus('disabled'), 'n/a')
  if (prev === undefined) delete process.env.OPENAI_API_KEY
  else process.env.OPENAI_API_KEY = prev
})

test('env defaults: voice → openai/whisper-1 with limits; text → anthropic/parsing model', () => {
  const v = envDefaultConfig('voice_transcription')
  assert.equal(v.provider, 'openai')
  assert.equal(v.model, 'whisper-1')
  assert.equal(v.maxDurationSec, 60)
  assert.equal(v.source, 'env_default')
  const t = envDefaultConfig('lead_parse')
  assert.equal(t.provider, 'anthropic')
  assert.ok(t.model && t.model.startsWith('claude'))
})

test('mergeConfig: DB row overrides env defaults where set', () => {
  const merged = mergeConfig('voice_transcription', { provider: 'disabled', enabled: false, model: 'whisper-large' })
  assert.equal(merged.provider, 'disabled')
  assert.equal(merged.enabled, false)
  assert.equal(merged.model, 'whisper-large')
  assert.equal(merged.source, 'db')
  // unset fields fall back to env defaults
  assert.equal(merged.maxDurationSec, 60)
})

function fakePrisma(over: { rows?: Record<string, unknown>[]; throwOnRead?: boolean } = {}) {
  const rows = over.rows ?? []
  const upserts: Record<string, unknown>[] = []
  const updates: Record<string, unknown>[] = []
  return {
    upserts,
    updates,
    prisma: {
      aiProviderConfig: {
        findUnique: async ({ where }: { where: { useCase: string } }) => {
          if (over.throwOnRead) throw new Error('db down')
          return rows.find((r) => r['useCase'] === where.useCase) ?? null
        },
        findMany: async () => { if (over.throwOnRead) throw new Error('db down'); return rows },
        upsert: async ({ where, update, create }: { where: { useCase: string }; update: Record<string, unknown>; create: Record<string, unknown> }) => {
          const existing = rows.find((r) => r['useCase'] === where.useCase)
          const row = existing ? { ...existing, ...update } : { useCase: where.useCase, ...create }
          upserts.push(row)
          return row
        },
        updateMany: async ({ data }: { data: Record<string, unknown> }) => { updates.push(data); return { count: 1 } },
      },
    } as never,
  }
}

test('getAiProviderConfig: DB row resolved; missing row → env default; DB error → env fallback (never throws)', async () => {
  const fp = fakePrisma({ rows: [{ useCase: 'voice_transcription', provider: 'disabled', enabled: false }] })
  const cfg = await getAiProviderConfig('voice_transcription', { prisma: fp.prisma })
  assert.equal(cfg.provider, 'disabled')
  assert.equal(cfg.enabled, false)
  const missing = await getAiProviderConfig('lead_parse', { prisma: fp.prisma })
  assert.equal(missing.provider, 'anthropic') // env default
  // DB error → env fallback, no throw
  const errFp = fakePrisma({ throwOnRead: true })
  const fb = await getAiProviderConfig('voice_transcription', { prisma: errFp.prisma })
  assert.equal(fb.provider, 'openai')
  assert.equal(fb.source, 'env_default')
})

test('listProviderConfigs: one view per useCase with keyStatus + capability, NO secrets', async () => {
  const prev = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'sk-secret'
  const fp = fakePrisma({ rows: [{ useCase: 'voice_transcription', provider: 'anthropic' }] })
  const list = await listProviderConfigs({ prisma: fp.prisma })
  assert.equal(list.length, AI_USE_CASES.length)
  const voice = list.find((v) => v.useCase === 'voice_transcription')!
  assert.equal(voice.provider, 'anthropic')
  assert.equal(voice.capabilitySupported, false, 'anthropic not capable of voice')
  assert.ok(!/sk-secret/.test(JSON.stringify(list)), 'no API key anywhere in the list')
  if (prev === undefined) delete process.env.OPENAI_API_KEY
  else process.env.OPENAI_API_KEY = prev
})

test('updateProviderConfig upserts the selection (no keys) and recordProviderOutcome never throws', async () => {
  const fp = fakePrisma()
  const updated = await updateProviderConfig('voice_transcription', { provider: 'openai', model: 'whisper-1', maxDurationSec: 90 }, 'admin-1', { prisma: fp.prisma })
  assert.equal(updated.provider, 'openai')
  assert.equal(updated.maxDurationSec, 90)
  assert.equal(fp.upserts.length, 1)
  assert.ok(!JSON.stringify(fp.upserts[0]).includes('apiKey'), 'no key stored')
  // outcome recorder swallows errors
  await recordProviderOutcome('voice_transcription', { ok: true }, { prisma: fp.prisma })
  assert.equal(fp.updates.length, 1)
})
