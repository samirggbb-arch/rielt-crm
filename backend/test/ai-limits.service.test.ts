import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

type AiLimitsService = typeof import('../src/services/ai-limits.service')

class FakeSupabase {
  recentCount = 0
  dailyCount = 0
  plan: string | null = 'pro'
  usageValue: number | string | null = 0
  rpcError: Error | null = null
  rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = []
  private aiLogQueryCount = 0

  from(table: string) {
    const state = { filters: [] as Array<{ column: string; value: unknown }> }
    const chain = {
      select: () => chain,
      eq: (column: string, value: unknown) => {
        state.filters.push({ column, value })
        return chain
      },
      gte: () => {
        if (table !== 'ai_call_logs') throw new Error(`Unexpected gte on ${table}`)
        const count = this.aiLogQueryCount === 0 ? this.recentCount : this.dailyCount
        this.aiLogQueryCount += 1
        return Promise.resolve({ count })
      },
      maybeSingle: () => {
        if (table === 'subscriptions') return Promise.resolve({ data: this.plan ? { plan: this.plan } : null })
        if (table === 'user_ai_usage') return Promise.resolve({ data: { parsing_count: this.usageValue } })
        throw new Error(`Unexpected maybeSingle on ${table}`)
      },
      insert: (payload: Record<string, unknown>) => Promise.resolve({ data: payload, error: null }),
    }
    return chain
  }

  rpc(name: string, args: Record<string, unknown>) {
    this.rpcCalls.push({ name, args })
    return Promise.resolve({ error: this.rpcError })
  }
}

function loadService(fakeSupabase: FakeSupabase | null, configured = true): AiLimitsService {
  const servicePath = require.resolve('../src/services/ai-limits.service')
  const supabasePath = require.resolve('../src/utils/supabase')

  delete require.cache[servicePath]
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      getSupabaseAdmin: () => fakeSupabase,
      isSupabaseConfigured: () => configured,
    },
  } as NodeJS.Module

  return require(servicePath) as AiLimitsService
}

afterEach(() => {
  delete require.cache[require.resolve('../src/services/ai-limits.service')]
  delete require.cache[require.resolve('../src/utils/supabase')]
})

test('shouldWarnLimit warns only when usage reaches 80 percent of a non-zero limit', () => {
  const service = loadService(new FakeSupabase())

  assert.equal(service.shouldWarnLimit(79, 100), false)
  assert.equal(service.shouldWarnLimit(80, 100), true)
  assert.equal(service.shouldWarnLimit(4, 5), true)
  assert.equal(service.shouldWarnLimit(1, 0), false)
})

test('checkAiLimit throws when Supabase is unavailable', async () => {
  const service = loadService(null, false)

  await assert.rejects(() => service.checkAiLimit('user-1', 'parsing'), /SUPABASE_NOT_CONFIGURED/)
})

test('checkAiLimit blocks users with recent AI calls before touching monthly usage', async () => {
  const fakeSupabase = new FakeSupabase()
  fakeSupabase.recentCount = 1
  const service = loadService(fakeSupabase)

  const result = await service.checkAiLimit('user-1', 'parsing')

  assert.deepEqual(result, {
    allowed: false,
    remaining: 0,
    plan: 'starter',
    current: 0,
    limit: 0,
    reason: 'rate_limited',
  })
  assert.equal(fakeSupabase.rpcCalls.length, 0)
})

test('checkAiLimit blocks users over the daily hard limit', async () => {
  const fakeSupabase = new FakeSupabase()
  fakeSupabase.dailyCount = 50
  const service = loadService(fakeSupabase)

  const result = await service.checkAiLimit('user-1', 'parsing')

  assert.deepEqual(result, {
    allowed: false,
    remaining: 0,
    plan: 'starter',
    current: 50,
    limit: 50,
    reason: 'daily_limit',
  })
  assert.equal(fakeSupabase.rpcCalls.length, 0)
})

test('checkAiLimit denies starter parsing usage without incrementing usage', async () => {
  const fakeSupabase = new FakeSupabase()
  fakeSupabase.plan = null
  const service = loadService(fakeSupabase)

  const result = await service.checkAiLimit('user-1', 'parsing')

  assert.deepEqual(result, {
    allowed: false,
    remaining: 0,
    plan: 'starter',
    current: 0,
    limit: 0,
  })
  assert.equal(fakeSupabase.rpcCalls.length, 0)
})

test('checkAiLimit increments usage and returns remaining quota for an allowed pro parsing call', async () => {
  const fakeSupabase = new FakeSupabase()
  fakeSupabase.plan = 'pro'
  fakeSupabase.usageValue = 198
  const service = loadService(fakeSupabase)

  const result = await service.checkAiLimit('user-1', 'parsing')

  assert.deepEqual(result, {
    allowed: true,
    remaining: 1,
    plan: 'pro',
    current: 199,
    limit: 200,
  })
  assert.deepEqual(fakeSupabase.rpcCalls, [
    {
      name: 'increment_ai_usage',
      args: {
        p_user_id: 'user-1',
        p_period: new Date().toISOString().slice(0, 7) + '-01',
        p_type: 'parsing_count',
        p_amount: 1,
      },
    },
  ])
})

test('checkAiLimit propagates increment failures', async () => {
  const fakeSupabase = new FakeSupabase()
  fakeSupabase.rpcError = new Error('rpc failed')
  const service = loadService(fakeSupabase)

  await assert.rejects(() => service.checkAiLimit('user-1', 'parsing'), /rpc failed/)
})
