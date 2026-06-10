import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e — billing layer tests.
// No live DB and no provider: a fake in-memory prisma + fake ledger fns (DI)
// drive the REAL billing policy. Pricing helpers are pure. A source-scan
// contract pins the no-provider / exactly-once / deferred-integration shape.

import {
  createAiJobBilling,
  isAiJobBillable,
  getAiJobCreditCost,
  AI_RUNTIME_BILLABLE_TASKS,
  type AiJobBillingPrismaLike,
  type AiJobBillingDeps,
} from '../src/services/ai-runtime/billing'
import {
  AiJobBillingBlockedError,
  AiJobInsufficientCreditsError,
  AiJobBillingInvalidStateError,
} from '../src/services/ai-runtime/errors'
import {
  getActionCreditCost,
  AiBlockedError,
  InsufficientCreditsError,
} from '../src/services/ai-credits.service'

// ── pure pricing ────────────────────────────────────────────────────────────

test('pricing: worker_skeleton_echo is non-billable / zero-cost', () => {
  assert.equal(isAiJobBillable('worker_skeleton_echo'), false)
  assert.equal(getAiJobCreditCost('worker_skeleton_echo'), 0)
})

test('pricing: weekly_report is billable, cost aligned with canonical ACTION_CREDIT_COSTS (5)', () => {
  assert.equal(isAiJobBillable('weekly_report'), true)
  assert.equal(getAiJobCreditCost('weekly_report'), 5)
  assert.equal(getAiJobCreditCost('weekly_report'), getActionCreditCost('weekly_report'))
})

test('pricing: unknown taskType defaults to NON-billable (safe — never charged by accident)', () => {
  assert.equal(isAiJobBillable('totally_unknown_task'), false)
  assert.equal(getAiJobCreditCost('totally_unknown_task'), 0)
  assert.deepEqual(Object.keys(AI_RUNTIME_BILLABLE_TASKS).sort(), ['weekly_report', 'worker_skeleton_echo'])
})

// ── DI fakes ─────────────────────────────────────────────────────────────────

interface FakeJob {
  id: string
  userId: string
  taskType: string
  status: string
  chargedLedgerId: string | null
}
interface FakeLedgerRow {
  id: string
  relatedEntityType: string
  relatedEntityId: string
  type: string
}

function makeDeps(opts: {
  jobs: FakeJob[]
  ledger?: FakeLedgerRow[]
  spendLedgerId?: string
  spendThrows?: Error
  checkResult?: { allowed: boolean; reason?: string; balance: number; cost: number }
  forceLatchLost?: { winnerLedgerId: string }
}) {
  const jobs = new Map(opts.jobs.map((j) => [j.id, { ...j }]))
  const ledger = [...(opts.ledger ?? [])]
  const calls = {
    spend: [] as Array<{ userId: string; actionType: string; options: Record<string, unknown> }>,
    check: [] as Array<{ userId: string; actionType: string }>,
    refund: [] as Array<{ userId: string; amount: number; reason: string }>,
    updateMany: 0,
  }
  let latchLostArmed = !!opts.forceLatchLost

  const prisma = {
    aiJob: {
      async findUnique({ where }: { where: { id: string } }) {
        const j = jobs.get(where.id)
        return j ? { ...j } : null
      },
      async updateMany({ where, data }: { where: { id: string; chargedLedgerId: null }; data: { chargedLedgerId: string } }) {
        calls.updateMany++
        const j = jobs.get(where.id)
        if (latchLostArmed && opts.forceLatchLost) {
          // Simulate a concurrent charger that latched first: set the winner's id
          // and report 0 rows matched our `chargedLedgerId: null` guard.
          latchLostArmed = false
          if (j) j.chargedLedgerId = opts.forceLatchLost.winnerLedgerId
          return { count: 0 }
        }
        if (j && j.chargedLedgerId === null) {
          j.chargedLedgerId = data.chargedLedgerId
          return { count: 1 }
        }
        return { count: 0 }
      },
    },
    aiUsageLedger: {
      async findFirst({ where }: { where: { relatedEntityType: string; relatedEntityId: string; type: string } }) {
        const found = ledger.find(
          (r) => r.relatedEntityType === where.relatedEntityType && r.relatedEntityId === where.relatedEntityId && r.type === where.type,
        )
        return found ? { id: found.id } : null
      },
    },
  }

  const deps = {
    prisma: prisma as unknown as AiJobBillingPrismaLike,
    spendAiCredits: (async (userId: string, actionType: string, options: Record<string, unknown> = {}) => {
      calls.spend.push({ userId, actionType, options })
      if (opts.spendThrows) throw opts.spendThrows
      return { ledgerId: opts.spendLedgerId ?? 'L1', creditsSpent: 5, fromMonthly: 5, fromPurchased: 0, balanceAfter: 95 }
    }) as unknown as AiJobBillingDeps['spendAiCredits'],
    checkAiBalance: (async (userId: string, actionType: string) => {
      calls.check.push({ userId, actionType })
      return opts.checkResult ?? { allowed: true, balance: 100, cost: 5 }
    }) as unknown as AiJobBillingDeps['checkAiBalance'],
    refundAiCredits: (async (userId: string, amount: number, reason: string) => {
      calls.refund.push({ userId, amount, reason })
    }) as unknown as AiJobBillingDeps['refundAiCredits'],
  }

  return { billing: createAiJobBilling(deps), calls, jobs }
}

// ── preflight ────────────────────────────────────────────────────────────────

test('preflight: non-billable task passes WITHOUT touching balance', async () => {
  const { billing, calls } = makeDeps({ jobs: [] })
  const r = await billing.checkAiJobBillingPreflight({ userId: 'u1', taskType: 'worker_skeleton_echo' })
  assert.equal(r.billable, false)
  assert.equal(r.cost, 0)
  assert.equal(calls.check.length, 0) // never balance-gated
})

test('preflight: billable + sufficient → ok with cost/balance', async () => {
  const { billing } = makeDeps({ jobs: [], checkResult: { allowed: true, balance: 100, cost: 5 } })
  const r = await billing.checkAiJobBillingPreflight({ userId: 'u1', taskType: 'weekly_report' })
  assert.equal(r.billable, true)
  assert.equal(r.cost, 5)
  assert.equal(r.balance, 100)
})

test('preflight: billable + insufficient → AiJobInsufficientCreditsError (402-ready)', async () => {
  const { billing } = makeDeps({ jobs: [], checkResult: { allowed: false, reason: 'insufficient_credits', balance: 2, cost: 5 } })
  await assert.rejects(
    () => billing.checkAiJobBillingPreflight({ userId: 'u1', taskType: 'weekly_report' }),
    AiJobInsufficientCreditsError,
  )
})

test('preflight: billable + ai_blocked → AiJobBillingBlockedError (403-ready)', async () => {
  const { billing } = makeDeps({ jobs: [], checkResult: { allowed: false, reason: 'ai_blocked', balance: 0, cost: 5 } })
  await assert.rejects(
    () => billing.checkAiJobBillingPreflight({ userId: 'u1', taskType: 'weekly_report' }),
    AiJobBillingBlockedError,
  )
})

// ── charge-on-success ──────────────────────────────────────────────────────────

test('charge: non-billable SUCCEEDED job does NOT write ledger and does NOT latch', async () => {
  const { billing, calls, jobs } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'worker_skeleton_echo', status: 'SUCCEEDED', chargedLedgerId: null }],
  })
  const r = await billing.chargeAiJobOnSuccess({ jobId: 'j1' })
  assert.equal(r.status, 'skipped_non_billable')
  assert.equal(calls.spend.length, 0)
  assert.equal(jobs.get('j1')!.chargedLedgerId, null)
})

for (const status of ['QUEUED', 'RUNNING', 'RETRYING', 'FAILED', 'CANCELLED', 'EXPIRED']) {
  test(`charge: billable job in ${status} (not SUCCEEDED) does NOT charge → invalid-state`, async () => {
    const { billing, calls } = makeDeps({
      jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status, chargedLedgerId: null }],
    })
    await assert.rejects(() => billing.chargeAiJobOnSuccess({ jobId: 'j1' }), AiJobBillingInvalidStateError)
    assert.equal(calls.spend.length, 0)
  })
}

test('charge: billable SUCCEEDED job charges exactly once + correlates ledger to ai_job/jobId', async () => {
  const { billing, calls, jobs } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendLedgerId: 'LEDGER_1',
  })
  const r = await billing.chargeAiJobOnSuccess({ jobId: 'j1' })
  assert.equal(r.status, 'charged')
  assert.equal((r as { ledgerId: string }).ledgerId, 'LEDGER_1')
  assert.equal(calls.spend.length, 1)
  assert.equal(calls.spend[0].options.relatedEntityType, 'ai_job')
  assert.equal(calls.spend[0].options.relatedEntityId, 'j1')
  assert.equal(jobs.get('j1')!.chargedLedgerId, 'LEDGER_1') // latched
})

// ── provider cost metadata (AI-PROVIDER-COST-LEDGER-1) ──────────────────────────

test('charge: providerCostUsd is threaded into the single spendAiCredits call (persisted on the ledger row)', async () => {
  const { billing, calls } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendLedgerId: 'LEDGER_1',
  })
  const r = await billing.chargeAiJobOnSuccess({
    jobId: 'j1',
    providerCostUsd: 0.0123,
    providerCostRub: 1.1,
    model: 'claude-x',
    inputTokens: 100,
    outputTokens: 50,
    durationMs: 1234,
  })
  assert.equal(r.status, 'charged')
  assert.equal(calls.spend.length, 1)
  // Infra cost metadata rides the charge-path spend — NOT a second ledger row.
  assert.equal(calls.spend[0].options.providerCostUsd, 0.0123)
  assert.equal(calls.spend[0].options.providerCostRub, 1.1)
  assert.equal(calls.spend[0].options.model, 'claude-x')
  assert.equal(calls.spend[0].options.inputTokens, 100)
  assert.equal(calls.spend[0].options.outputTokens, 50)
})

test('charge: missing providerCostUsd still charges credits (cost stored as null/absent — no break)', async () => {
  const { billing, calls } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendLedgerId: 'LEDGER_1',
  })
  const r = await billing.chargeAiJobOnSuccess({ jobId: 'j1', providerCostUsd: null })
  assert.equal(r.status, 'charged')
  assert.equal(calls.spend.length, 1)
  // null → undefined so SpendOptions persists a null ledger column (not 0).
  assert.equal(calls.spend[0].options.providerCostUsd, undefined)
})

test('charge: already_charged no-op does NOT re-spend, so providerCostUsd is never double-counted', async () => {
  const { billing, calls } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendLedgerId: 'LEDGER_1',
  })
  await billing.chargeAiJobOnSuccess({ jobId: 'j1', providerCostUsd: 0.02 })
  const second = await billing.chargeAiJobOnSuccess({ jobId: 'j1', providerCostUsd: 0.99 })
  assert.equal(second.status, 'already_charged')
  assert.equal(calls.spend.length, 1) // exactly one spend → one provider cost row
  assert.equal(calls.spend[0].options.providerCostUsd, 0.02) // the second cost is ignored
})

test('charge: non-billable echo with providerCostUsd still writes NO ledger row / no cost', async () => {
  const { billing, calls } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'worker_skeleton_echo', status: 'SUCCEEDED', chargedLedgerId: null }],
  })
  const r = await billing.chargeAiJobOnSuccess({ jobId: 'j1', providerCostUsd: 0.5 })
  assert.equal(r.status, 'skipped_non_billable')
  assert.equal(calls.spend.length, 0) // never spends → never persists provider cost for echo
})

test('charge: repeated call does NOT double-charge (idempotent already_charged)', async () => {
  const { billing, calls } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendLedgerId: 'LEDGER_1',
  })
  const first = await billing.chargeAiJobOnSuccess({ jobId: 'j1' })
  const second = await billing.chargeAiJobOnSuccess({ jobId: 'j1' })
  assert.equal(first.status, 'charged')
  assert.equal(second.status, 'already_charged')
  assert.equal(calls.spend.length, 1) // charged exactly once across both calls
})

test('charge: crash-recovery — existing ai_job usage row finalizes latch WITHOUT re-charging', async () => {
  const { billing, calls, jobs } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    ledger: [{ id: 'LEDGER_PRIOR', relatedEntityType: 'ai_job', relatedEntityId: 'j1', type: 'usage' }],
  })
  const r = await billing.chargeAiJobOnSuccess({ jobId: 'j1' })
  assert.equal(r.status, 'already_charged')
  assert.equal((r as { ledgerId: string }).ledgerId, 'LEDGER_PRIOR')
  assert.equal(calls.spend.length, 0) // never re-charged
  assert.equal(jobs.get('j1')!.chargedLedgerId, 'LEDGER_PRIOR') // latch reconciled
})

test('charge: concurrent latch lost → refunds the duplicate so NET charge stays one', async () => {
  const { billing, calls } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendLedgerId: 'LEDGER_MINE',
    forceLatchLost: { winnerLedgerId: 'LEDGER_WINNER' },
  })
  const r = await billing.chargeAiJobOnSuccess({ jobId: 'j1' })
  assert.equal(r.status, 'already_charged')
  assert.equal(calls.spend.length, 1)
  assert.equal(calls.refund.length, 1) // our duplicate spend rolled back
  assert.equal(calls.refund[0].amount, 5)
})

test('charge: maps AiBlockedError → AiJobBillingBlockedError, InsufficientCreditsError → AiJobInsufficientCreditsError', async () => {
  const blocked = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendThrows: new AiBlockedError('u1'),
  })
  await assert.rejects(() => blocked.billing.chargeAiJobOnSuccess({ jobId: 'j1' }), AiJobBillingBlockedError)

  const broke = makeDeps({
    jobs: [{ id: 'j2', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendThrows: new InsufficientCreditsError(2, 5),
  })
  await assert.rejects(() => broke.billing.chargeAiJobOnSuccess({ jobId: 'j2' }), AiJobInsufficientCreditsError)
})

// ── maybeCharge (never throws) ─────────────────────────────────────────────────

test('maybeCharge: never throws — invalid state returns an error outcome', async () => {
  const { billing } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'RUNNING', chargedLedgerId: null }],
  })
  const r = await billing.maybeChargeAiJobOnSuccess({ jobId: 'j1' })
  assert.equal(r.status, 'error')
  assert.equal((r as { errorCode: string }).errorCode, 'AiJobBillingInvalidStateError')
})

test('maybeCharge: success path returns charged', async () => {
  const { billing } = makeDeps({
    jobs: [{ id: 'j1', userId: 'u1', taskType: 'weekly_report', status: 'SUCCEEDED', chargedLedgerId: null }],
    spendLedgerId: 'LEDGER_1',
  })
  const r = await billing.maybeChargeAiJobOnSuccess({ jobId: 'j1' })
  assert.equal(r.status, 'charged')
})

// ── source-scan contract ────────────────────────────────────────────────────────

const BILLING_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'ai-runtime', 'billing.ts'), 'utf8')

test('contract: billing charges via spendAiCredits, latches guarded on chargedLedgerId:null, no provider', () => {
  assert.ok(/spendAiCredits\s*\(/.test(BILLING_SRC))
  assert.ok(/chargedLedgerId:\s*null/.test(BILLING_SRC), 'guarded exactly-once latch')
  assert.ok(/relatedEntityType/.test(BILLING_SRC) && /ai_job/.test(BILLING_SRC))
  assert.ok(!/\bfetch\s*\(/.test(BILLING_SRC), 'no provider HTTP')
  assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(BILLING_SRC), 'no EU gateway')
})

test('contract: charge path threads providerCostUsd into spendAiCredits (AI-PROVIDER-COST-LEDGER-1)', () => {
  // The provider cost must be passed THROUGH the existing single spend call, not
  // via a new ledger-write site (exactly-once preserved).
  assert.ok(/providerCostUsd/.test(BILLING_SRC), 'billing must thread providerCostUsd')
  // Target the real call site (deps.spendAiCredits) — not the header comment.
  const spendCall = BILLING_SRC.match(/deps\.spendAiCredits\([\s\S]*?\n\s*\}\)/)
  assert.ok(spendCall && /providerCostUsd/.test(spendCall[0]), 'providerCostUsd must be inside the spendAiCredits options')
  // No new ledger create/update sites — only the existing spend writes.
  for (const banned of ['aiUsageLedger.create', 'aiUsageLedger.update', 'updateLedgerProviderUsage']) {
    assert.ok(!new RegExp(banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(BILLING_SRC), `billing must not ${banned} — cost rides the single spend`)
  }
})

test('contract: only the worker calls the billing finalizer; controller/routes never charge', () => {
  const SRC = path.join(__dirname, '..', 'src')
  // Controller + routes: NEVER charge (they may only pre-flight, which is a balance read).
  for (const rel of ['controllers/ai-jobs.controller.ts', 'routes/ai.routes.ts']) {
    const src = fs.readFileSync(path.join(SRC, rel), 'utf8')
    for (const fn of ['chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess', 'spendAiCredits', 'refundAiCredits']) {
      assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `${rel} must not call ${fn}() — charging is the worker's post-success finalizer`)
    }
  }
  // Worker (WEEKLY-REPORT-RUNNER-1): may invoke maybeChargeAiJobOnSuccess after
  // success, but must NEVER spend/refund directly (billing owns the ledger write).
  const worker = fs.readFileSync(path.join(SRC, 'services/ai-runtime/worker-skeleton.ts'), 'utf8')
  assert.ok(/\bmaybeChargeAiJobOnSuccess\s*\(/.test(worker), 'worker now charges on success via the billing finalizer')
  for (const fn of ['spendAiCredits', 'refundAiCredits']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(worker), `worker must not call ${fn}() directly`)
  }
})
