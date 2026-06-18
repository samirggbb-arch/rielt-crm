import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveAiModelForUseCase, providerKeyStatus } from '../src/services/aiProviderConfig.service'

// MODEL-ROUTER-2 — live text routing resolves admin config (env fallback) and gates
// disabled/unsupported/key-missing BEFORE any provider call. Fake prisma; no DB, no network.

function fakePrisma(rows: Record<string, unknown>[] = []) {
  return {
    aiProviderConfig: {
      findUnique: async ({ where }: { where: { useCase: string } }) => rows.find((r) => r['useCase'] === where.useCase) ?? null,
      findMany: async () => rows,
    },
  } as never
}

function withEnv(env: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const prev: Record<string, string | undefined> = {}
  for (const k of Object.keys(env)) { prev[k] = process.env[k]; if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k] }
  const restore = () => { for (const k of Object.keys(prev)) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k] } }
  return Promise.resolve(fn()).finally(restore)
}

const GATEWAY = { AI_GATEWAY_URL: 'https://gw', AI_GATEWAY_SHARED_SECRET: 's', ANTHROPIC_API_KEY: undefined, OPENAI_API_KEY: undefined, CLAUDE_PARSING_MODEL: undefined }

test('admin-selected model overrides env (lead_parse → admin model)', () =>
  withEnv(GATEWAY, async () => {
    const r = await resolveAiModelForUseCase('lead_parse', { prisma: fakePrisma([{ useCase: 'lead_parse', provider: 'anthropic', model: 'claude-haiku-4-5-20251001', enabled: true }]) })
    assert.equal(r.ok, true)
    if (r.ok) { assert.equal(r.provider, 'anthropic'); assert.equal(r.model, 'claude-haiku-4-5-20251001') }
  }))

test('no DB config → env fallback (CLAUDE_PARSING_MODEL), provider anthropic', () =>
  withEnv({ ...GATEWAY, CLAUDE_PARSING_MODEL: 'claude-sonnet-4-6' }, async () => {
    const r = await resolveAiModelForUseCase('lead_parse', { actionType: 'lead_parsing', prisma: fakePrisma([]) })
    assert.equal(r.ok, true)
    if (r.ok) { assert.equal(r.provider, 'anthropic'); assert.equal(r.model, 'claude-sonnet-4-6') }
  }))

test('disabled config → provider_disabled, no model (no provider call)', () =>
  withEnv(GATEWAY, async () => {
    const r = await resolveAiModelForUseCase('lead_parse', { prisma: fakePrisma([{ useCase: 'lead_parse', provider: 'anthropic', enabled: false }]) })
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'provider_disabled')
  }))

test('openai for text → provider_unsupported (kept for future, not faked)', () =>
  withEnv({ ...GATEWAY, OPENAI_API_KEY: 'sk-x' }, async () => {
    const r = await resolveAiModelForUseCase('lead_parse', { prisma: fakePrisma([{ useCase: 'lead_parse', provider: 'openai', enabled: true }]) })
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'provider_unsupported')
  }))

test('anthropic with NO gateway and NO direct key → provider_key_missing', () =>
  withEnv({ AI_GATEWAY_URL: undefined, AI_GATEWAY_SHARED_SECRET: undefined, ANTHROPIC_API_KEY: undefined }, async () => {
    const r = await resolveAiModelForUseCase('lead_parse', { prisma: fakePrisma([{ useCase: 'lead_parse', provider: 'anthropic', enabled: true }]) })
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'provider_key_missing')
  }))

test('anthropic key status counts the EU gateway (not only a direct key)', () =>
  withEnv({ AI_GATEWAY_URL: 'https://gw', AI_GATEWAY_SHARED_SECRET: 's', ANTHROPIC_API_KEY: undefined }, async () => {
    assert.equal(providerKeyStatus('anthropic'), 'configured', 'gateway alone configures anthropic text')
    const r = await resolveAiModelForUseCase('lead_parse', { prisma: fakePrisma([{ useCase: 'lead_parse', provider: 'anthropic', enabled: true }]) })
    assert.equal(r.ok, true)
  }))

test('task_parse / message_reply also resolve through admin config', () =>
  withEnv(GATEWAY, async () => {
    for (const uc of ['task_parse', 'message_reply'] as const) {
      const r = await resolveAiModelForUseCase(uc, { prisma: fakePrisma([{ useCase: uc, provider: 'anthropic', model: 'claude-sonnet-4-6', enabled: true }]) })
      assert.equal(r.ok, true)
      if (r.ok) assert.equal(r.model, 'claude-sonnet-4-6')
    }
  }))
