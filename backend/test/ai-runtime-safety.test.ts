import assert from 'node:assert/strict'
import { test } from 'node:test'

// KILL-SWITCH-1 — AI Runtime safety model: provider budget guard + create gate.
// Pure helpers + DI factory (no DB, no provider).

import {
  readProviderBudgetConfig,
  evaluateProviderBudget,
  createAiRuntimeSafety,
  AiProviderBudgetExceededError,
  type ProviderBudgetConfig,
} from '../src/services/ai-runtime'

const ENABLED: ProviderBudgetConfig = { enabled: true, dailyLimitCents: 1000, monthlyLimitCents: 20000, failClosed: true }

// ── readProviderBudgetConfig ─────────────────────────────────────────────────

test('readProviderBudgetConfig: defaults off, fail-closed by default', () => {
  const c = readProviderBudgetConfig({})
  assert.equal(c.enabled, false)
  assert.equal(c.dailyLimitCents, 0)
  assert.equal(c.monthlyLimitCents, 0)
  assert.equal(c.failClosed, true)
})

test('readProviderBudgetConfig: parses env', () => {
  const c = readProviderBudgetConfig({
    AI_PROVIDER_BUDGET_ENABLED: 'true',
    AI_PROVIDER_DAILY_SPEND_LIMIT_CENTS: '500',
    AI_PROVIDER_MONTHLY_SPEND_LIMIT_CENTS: '10000',
    AI_PROVIDER_FAIL_CLOSED: 'false',
  } as NodeJS.ProcessEnv)
  assert.equal(c.enabled, true)
  assert.equal(c.dailyLimitCents, 500)
  assert.equal(c.monthlyLimitCents, 10000)
  assert.equal(c.failClosed, false)
})

// ── evaluateProviderBudget (pure) ────────────────────────────────────────────

test('evaluate: disabled → always available', () => {
  const r = evaluateProviderBudget({ ...ENABLED, enabled: false }, { dailyCents: 999999, monthlyCents: 999999 })
  assert.equal(r.available, true)
  assert.equal(r.reason, 'disabled')
})

test('evaluate: under limits → ok', () => {
  const r = evaluateProviderBudget(ENABLED, { dailyCents: 100, monthlyCents: 5000 })
  assert.equal(r.available, true)
  assert.equal(r.reason, 'ok')
})

test('evaluate: daily/monthly exceeded → blocked', () => {
  assert.equal(evaluateProviderBudget(ENABLED, { dailyCents: 1000, monthlyCents: 0 }).reason, 'daily_exceeded')
  assert.equal(evaluateProviderBudget(ENABLED, { dailyCents: 0, monthlyCents: 20000 }).reason, 'monthly_exceeded')
  assert.equal(evaluateProviderBudget(ENABLED, { dailyCents: 1000, monthlyCents: 0 }).available, false)
})

test('evaluate: spend unknown → fail-closed blocks, fail-open allows', () => {
  assert.equal(evaluateProviderBudget(ENABLED, { dailyCents: null, monthlyCents: null }).available, false)
  assert.equal(evaluateProviderBudget({ ...ENABLED, failClosed: false }, { dailyCents: null, monthlyCents: null }).available, true)
})

test('evaluate: enabled but no limits set → nothing to enforce → ok', () => {
  const r = evaluateProviderBudget({ enabled: true, dailyLimitCents: 0, monthlyLimitCents: 0, failClosed: true }, { dailyCents: 999999, monthlyCents: 999999 })
  assert.equal(r.available, true)
})

// ── DI factory ────────────────────────────────────────────────────────────────

function makeSafety(opts: { config: ProviderBudgetConfig; spendUsd?: number; aggregateThrows?: boolean; preflightThrows?: Error } = { config: ENABLED }) {
  const calls = { preflight: 0 }
  const prisma = {
    aiUsageLedger: {
      aggregate: async () => {
        if (opts.aggregateThrows) throw new Error('db down')
        return { _sum: { providerCostUsd: opts.spendUsd ?? 0 } }
      },
    },
  }
  const safety = createAiRuntimeSafety({
    prisma: prisma as never,
    isAiRuntimeEnabled: () => true,
    isAiRuntimeWorkerEnabled: () => false,
    readConfig: () => opts.config,
    checkBillingPreflight: async () => { calls.preflight++; if (opts.preflightThrows) throw opts.preflightThrows },
  })
  return { safety, calls }
}

test('getProviderSpendCents: sums providerCostUsd → cents; query error → null', async () => {
  const ok = makeSafety({ config: ENABLED, spendUsd: 1.5 })
  const spend = await ok.safety.getProviderSpendCents()
  assert.equal(spend.dailyCents, 150)
  assert.equal(spend.monthlyCents, 150)
  const bad = makeSafety({ config: ENABLED, aggregateThrows: true })
  const unknown = await bad.safety.getProviderSpendCents()
  assert.equal(unknown.dailyCents, null)
  assert.equal(unknown.monthlyCents, null)
})

test('assertProviderBudgetAvailable: disabled → noop; under limit → ok', async () => {
  const off = makeSafety({ config: { ...ENABLED, enabled: false } })
  await off.safety.assertProviderBudgetAvailable() // resolves
  const under = makeSafety({ config: ENABLED, spendUsd: 1 }) // 100 cents < 1000
  await under.safety.assertProviderBudgetAvailable() // resolves
})

test('assertProviderBudgetAvailable: over daily limit → throws', async () => {
  const over = makeSafety({ config: ENABLED, spendUsd: 50 }) // 5000 cents >= 1000
  await assert.rejects(() => over.safety.assertProviderBudgetAvailable(), AiProviderBudgetExceededError)
})

test('assertProviderBudgetAvailable: spend unknown + fail-closed → throws', async () => {
  const failClosed = makeSafety({ config: ENABLED, aggregateThrows: true })
  await assert.rejects(() => failClosed.safety.assertProviderBudgetAvailable(), AiProviderBudgetExceededError)
  const failOpen = makeSafety({ config: { ...ENABLED, failClosed: false }, aggregateThrows: true })
  await failOpen.safety.assertProviderBudgetAvailable() // resolves
})

test('getAiRuntimeSafetyStatus: shape + gates + budget block', async () => {
  const { safety } = makeSafety({ config: ENABLED, spendUsd: 2 })
  const status = await safety.getAiRuntimeSafetyStatus()
  assert.equal(status.runtimeEnabled, true)
  assert.equal(status.workerEnabled, false)
  assert.equal(status.providerBudget.guardEnabled, true)
  assert.equal(status.providerBudget.dailySpentCents, 200)
  assert.equal(status.providerBudget.dailyLimitCents, 1000)
  assert.equal(status.providerBudget.failClosed, true)
})

test('assertCanCreateAiJob delegates to billing pre-flight (no provider/charge here)', async () => {
  const ok = makeSafety({ config: ENABLED })
  await ok.safety.assertCanCreateAiJob({ userId: 'u1', taskType: 'weekly_report' })
  assert.equal(ok.calls.preflight, 1)
  const blocked = makeSafety({ config: ENABLED, preflightThrows: new Error('blocked') })
  await assert.rejects(() => blocked.safety.assertCanCreateAiJob({ userId: 'u1', taskType: 'weekly_report' }))
})
