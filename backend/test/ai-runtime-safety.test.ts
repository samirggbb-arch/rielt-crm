import assert from 'node:assert/strict'
import { test } from 'node:test'

// KILL-SWITCH-1 — AI Runtime safety model: provider budget guard + create gate.
// Pure helpers + DI factory (no DB, no provider).

import {
  readProviderBudgetConfig,
  evaluateProviderBudget,
  createAiRuntimeSafety,
  createAiJobBilling,
  AiProviderBudgetExceededError,
  type ProviderBudgetConfig,
  type AiJobBillingPrismaLike,
  type AiJobBillingDeps,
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

// ── AI-PROVIDER-COST-LEDGER-1: charged weekly_report provider cost feeds the guard ─
// Proves the loop closes end-to-end with the REAL billing policy: a charged
// weekly_report writes providerCostUsd to the shared ledger, and the budget guard
// then sums it and blocks the next provider call (dollar-accurate, no schema change).

interface LedgerRow { id: string; relatedEntityType: string; relatedEntityId: string; type: string; providerCostUsd: number | null }

function makeWiredBillingAndSafety(config: ProviderBudgetConfig) {
  const ledger: LedgerRow[] = []
  const jobs = new Map<string, { id: string; userId: string; taskType: string; status: string; chargedLedgerId: string | null }>()
  let seq = 0

  const billingPrisma = {
    aiJob: {
      async findUnique({ where }: { where: { id: string } }) { const j = jobs.get(where.id); return j ? { ...j } : null },
      async updateMany({ where, data }: { where: { id: string; chargedLedgerId: null }; data: { chargedLedgerId: string } }) {
        const j = jobs.get(where.id)
        if (j && j.chargedLedgerId === null) { j.chargedLedgerId = data.chargedLedgerId; return { count: 1 } }
        return { count: 0 }
      },
    },
    aiUsageLedger: {
      async findFirst({ where }: { where: { relatedEntityType: string; relatedEntityId: string; type: string } }) {
        const f = ledger.find((r) => r.relatedEntityType === where.relatedEntityType && r.relatedEntityId === where.relatedEntityId && r.type === where.type)
        return f ? { id: f.id } : null
      },
    },
  }
  // Mirrors the real spendAiCredits: writes a type='usage' row carrying providerCostUsd.
  const billing = createAiJobBilling({
    prisma: billingPrisma as unknown as AiJobBillingPrismaLike,
    spendAiCredits: (async (_userId: string, _actionType: string, options: Record<string, unknown> = {}) => {
      const id = `L${++seq}`
      ledger.push({ id, relatedEntityType: String(options.relatedEntityType), relatedEntityId: String(options.relatedEntityId), type: 'usage', providerCostUsd: (options.providerCostUsd as number) ?? null })
      return { ledgerId: id, creditsSpent: 5, fromMonthly: 5, fromPurchased: 0, balanceAfter: 95 }
    }) as unknown as AiJobBillingDeps['spendAiCredits'],
    checkAiBalance: (async () => ({ allowed: true, balance: 100, cost: 5 })) as unknown as AiJobBillingDeps['checkAiBalance'],
    refundAiCredits: (async () => undefined) as unknown as AiJobBillingDeps['refundAiCredits'],
  })

  const safety = createAiRuntimeSafety({
    prisma: { aiUsageLedger: { aggregate: async ({ where }: { where: Record<string, unknown> }) => {
      // Sum providerCostUsd over usage rows (the window filter is satisfied in-memory).
      void where
      const sum = ledger.filter((r) => r.type === 'usage').reduce((acc, r) => acc + (r.providerCostUsd ?? 0), 0)
      return { _sum: { providerCostUsd: sum } }
    } } } as never,
    isAiRuntimeEnabled: () => true,
    isAiRuntimeWorkerEnabled: () => true,
    readConfig: () => config,
    checkBillingPreflight: async () => undefined,
  })

  return { billing, safety, jobs }
}

test('guard is dollar-accurate: a charged weekly_report contributes providerCostUsd and then blocks the next call', async () => {
  // Daily limit = 1000 cents ($10). One charged job at $6 stays under; a second at $6 trips it.
  const config: ProviderBudgetConfig = { enabled: true, dailyLimitCents: 1000, monthlyLimitCents: 100000, failClosed: true }
  const { billing, safety, jobs } = makeWiredBillingAndSafety(config)

  // Before any spend, the guard is available.
  await safety.assertProviderBudgetAvailable()

  // Charge job #1 with $6 provider cost → ledger row written.
  jobs.set('j1', { id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null })
  const r1 = await billing.chargeAiJobOnSuccess({ jobId: 'j1', providerCostUsd: 6 })
  assert.equal(r1.status, 'charged')
  // $6 (600 cents) < $10 limit → still available.
  await safety.assertProviderBudgetAvailable()
  assert.equal((await safety.getProviderSpendCents()).dailyCents, 600)

  // Charge job #2 with another $6 → cumulative $12 ≥ $10 → guard now blocks.
  jobs.set('j2', { id: 'j2', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null })
  await billing.chargeAiJobOnSuccess({ jobId: 'j2', providerCostUsd: 6 })
  assert.equal((await safety.getProviderSpendCents()).dailyCents, 1200)
  await assert.rejects(() => safety.assertProviderBudgetAvailable(), AiProviderBudgetExceededError)
})
