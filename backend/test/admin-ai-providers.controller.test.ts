import assert from 'node:assert/strict'
import { test } from 'node:test'
import { updateProvider, testProvider, testVoiceCapability } from '../src/controllers/admin-ai-providers.controller'

// ADMIN-AI-PROVIDER-CONTROL-1 — admin controller never accepts/returns keys; validates input;
// reports capability explicitly. (Routes sit behind isAdminMiddleware; that's tested elsewhere.)

function mock(body: unknown, params: Record<string, string> = {}) {
  const out: { code: number; body: unknown } = { code: 200, body: null }
  const res = {
    status(c: number) { out.code = c; return res },
    json(b: unknown) { out.body = b; return res },
  }
  return { req: { body, params, userId: 'admin-1' } as never, res: res as never, out }
}

test('updateProvider rejects key-like fields (defence in depth)', async () => {
  for (const bad of [{ apiKey: 'sk-x' }, { secret: 'x' }, { token: 'x' }, { key: 'x' }]) {
    const m = mock(bad, { useCase: 'voice_transcription' })
    await updateProvider(m.req, m.res)
    assert.equal(m.out.code, 400)
    assert.ok(String((m.out.body as { error?: string }).error).includes('env'), 'tells admin keys live in env')
  }
})

test('updateProvider rejects unknown useCase and invalid provider', async () => {
  const a = mock({ provider: 'openai' }, { useCase: 'nope' })
  await updateProvider(a.req, a.res)
  assert.equal(a.out.code, 400)
  const b = mock({ provider: 'not-a-provider' }, { useCase: 'voice_transcription' })
  await updateProvider(b.req, b.res)
  assert.equal(b.out.code, 400)
})

test('testVoiceCapability: anthropic explicitly NOT supported; openai supported', async () => {
  const a = mock({ provider: 'anthropic' })
  await testVoiceCapability(a.req, a.res)
  assert.equal((a.out.body as { supportsVoice: boolean }).supportsVoice, false)
  assert.ok(/не поддерживает/.test((a.out.body as { message: string }).message))
  const o = mock({ provider: 'openai' })
  await testVoiceCapability(o.req, o.res)
  assert.equal((o.out.body as { supportsVoice: boolean }).supportsVoice, true)
})

test('testProvider never returns a key — only status + capability', async () => {
  const prev = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'sk-secret-test'
  const m = mock({ provider: 'openai' })
  await testProvider(m.req, m.res)
  assert.equal((m.out.body as { keyStatus: string }).keyStatus, 'configured')
  assert.ok(!/sk-secret-test/.test(JSON.stringify(m.out.body)), 'key never in the response')
  if (prev === undefined) delete process.env.OPENAI_API_KEY
  else process.env.OPENAI_API_KEY = prev
})
