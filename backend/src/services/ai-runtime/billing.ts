// AI Runtime — billing / ledger integration (AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e)
//
// The ONE sanctioned place in the AI Runtime where credits are charged. It wraps
// the existing atomic `spendAiCredits` (which already does a guarded balance
// decrement + AiUsageLedger insert in a single $transaction and returns the
// ledger row id) and adds the **charge-on-success, exactly-once** policy for
// queued AI jobs:
//
//   - non-billable / zero-cost task  → never writes the ledger, never latches.
//   - job not SUCCEEDED              → never charges (typed invalid-state error).
//   - job already has chargedLedgerId → idempotent no-op (already charged).
//   - billable + SUCCEEDED + unlatched → spendAiCredits(relatedEntityType='ai_job',
//     relatedEntityId=jobId) then latch job.chargedLedgerId via a guarded
//     `updateMany(... chargedLedgerId: null → id)` so two concurrent attempts
//     cannot double-charge (the second sees count 0).
//
// Exactly-once / race safety (the hard requirement is: NEVER double-charge):
//   - Before spending we look for an existing usage row already correlated to
//     the job (crash-recovery / re-run idempotency): if one exists we finalize
//     the latch from it instead of charging again.
//   - After spending, the guarded latch is the authority. If a concurrent
//     charger won the latch first, we refund our duplicate so the NET charge is
//     exactly one. Worst case on a mid-charge process crash is a reconcilable
//     under-charge (never an over-charge) — the usage row stays correlated to
//     the job via relatedEntityId for reconciliation.
//
// Hard boundaries (this block, BL-198e):
//   - NO AI provider / EU-gateway / Anthropic / claude.service call.
//   - NO real task execution, NO weekly_report business logic.
//   - NOT wired into the Job API or the worker (integration deferred — see docs).
//   - Does NOT modify ai-credits.service / AiUsageLedger schema.
//   - `chargedLedgerId` is set ONLY here, nowhere else in the AI Runtime.

import prisma from '../../utils/prisma'
import { logger } from '../../utils/logger'
import {
  spendAiCredits as realSpendAiCredits,
  checkAiBalance as realCheckAiBalance,
  refundAiCredits as realRefundAiCredits,
  getActionCreditCost,
  AiBlockedError,
  InsufficientCreditsError,
} from '../ai-credits.service'
import {
  AiJobNotFoundError,
  AiJobBillingBlockedError,
  AiJobInsufficientCreditsError,
  AiJobBillingInvalidStateError,
} from './errors'

// ─────────────────────────────────────────────────────────────────────────────
// Pricing policy — the single source of AI Runtime task billability.
//
// Billability is an explicit allow-list whose DEFAULT is *false*: an unknown or
// mistyped taskType is never billable, so it can never be charged by accident.
// Cost for a billable task reuses the canonical `ACTION_CREDIT_COSTS`
// (getActionCreditCost) so there is no competing pricing source.
// ─────────────────────────────────────────────────────────────────────────────

export const AI_RUNTIME_BILLABLE_TASKS: Record<string, boolean> = {
  // BL-198d skeleton echo — exercises the lifecycle only; must stay free.
  worker_skeleton_echo: false,
  // Future first real async task — declared billable (cost 5 via ACTION_CREDIT_COSTS)
  // but NOT yet exposed by the Job API allow-list and NOT executed in this block.
  weekly_report: true,
}

/** True only for tasks explicitly marked billable (default false = safe). */
export function isAiJobBillable(taskType: string): boolean {
  return AI_RUNTIME_BILLABLE_TASKS[taskType] === true
}

/** Credit cost for a task: 0 when non-billable, else the canonical ACTION_CREDIT_COSTS value. */
export function getAiJobCreditCost(taskType: string): number {
  if (!isAiJobBillable(taskType)) return 0
  return getActionCreditCost(taskType)
}

// ─────────────────────────────────────────────────────────────────────────────
// Result / dependency types
// ─────────────────────────────────────────────────────────────────────────────

export interface AiJobBillingPreflightResult {
  ok: true
  billable: boolean
  cost: number
  /** Total credits available for a billable task; null for non-billable (not checked). */
  balance: number | null
}

export type AiJobChargeOutcome =
  | { status: 'charged'; ledgerId: string; cost: number }
  | { status: 'already_charged'; ledgerId: string | null; cost: number }
  | { status: 'skipped_non_billable'; taskType: string; cost: 0 }

/** `maybeChargeAiJobOnSuccess` adds these non-throwing outcomes. */
export type AiJobMaybeChargeOutcome =
  | AiJobChargeOutcome
  | { status: 'error'; errorCode: string; message: string }

/**
 * Charge input. `jobId` is required; the optional provider-usage fields are
 * INFRASTRUCTURE COST METADATA captured from the provider response
 * (AI-PROVIDER-COST-LEDGER-1) — they are persisted on the AiUsageLedger row but
 * are NOT the user-facing credit charge (credits stay product pricing, e.g.
 * weekly_report = 5). All optional / nullable: a missing/unknown cost is stored
 * as null. They are threaded only into the SINGLE charge-path `spendAiCredits`
 * call, so exactly-once is unaffected and a no-op (already_charged / crash
 * recovery / latch-lost) never rewrites or double-counts the cost.
 */
export interface AiJobChargeInput {
  jobId: string
  providerCostUsd?: number | null
  providerCostRub?: number | null
  model?: string
  inputTokens?: number
  outputTokens?: number
  durationMs?: number
}

/** Minimal job row the billing layer reads — never the full DTO. */
interface AiJobBillingRow {
  id: string
  userId: string
  taskType: string
  status: string
  chargedLedgerId: string | null
}

/** Narrow Prisma surface the billing layer touches (DI-friendly for tests). */
export interface AiJobBillingPrismaLike {
  aiJob: {
    findUnique(args: { where: { id: string } }): Promise<AiJobBillingRow | null>
    updateMany(args: {
      where: { id: string; chargedLedgerId: null }
      data: { chargedLedgerId: string }
    }): Promise<{ count: number }>
  }
  aiUsageLedger: {
    findFirst(args: {
      where: { relatedEntityType: string; relatedEntityId: string; type: string }
    }): Promise<{ id: string } | null>
  }
}

export interface AiJobBillingDeps {
  prisma: AiJobBillingPrismaLike
  spendAiCredits: typeof realSpendAiCredits
  checkAiBalance: typeof realCheckAiBalance
  refundAiCredits: typeof realRefundAiCredits
}

export interface AiJobBilling {
  checkAiJobBillingPreflight(input: { userId: string; taskType: string }): Promise<AiJobBillingPreflightResult>
  chargeAiJobOnSuccess(input: AiJobChargeInput): Promise<AiJobChargeOutcome>
  maybeChargeAiJobOnSuccess(input: AiJobChargeInput): Promise<AiJobMaybeChargeOutcome>
}

const LEDGER_RELATED_ENTITY_TYPE = 'ai_job'

// ─────────────────────────────────────────────────────────────────────────────
// Factory — inject prisma + ledger functions so the policy is unit-testable
// without a live DB. The default instance binds the real shared singletons.
// ─────────────────────────────────────────────────────────────────────────────

export function createAiJobBilling(deps: AiJobBillingDeps): AiJobBilling {
  /**
   * Pre-flight check before enqueue/execution. Charges NOTHING. Non-billable
   * tasks pass immediately (never balance-gated). For billable tasks it maps
   * the existing balance/block reasons to typed errors a caller turns into
   * 402 (insufficient) / 403 (blocked).
   */
  async function checkAiJobBillingPreflight(input: {
    userId: string
    taskType: string
  }): Promise<AiJobBillingPreflightResult> {
    if (!isAiJobBillable(input.taskType)) {
      return { ok: true, billable: false, cost: 0, balance: null }
    }
    const check = await deps.checkAiBalance(input.userId, input.taskType)
    if (check.reason === 'ai_blocked') {
      throw new AiJobBillingBlockedError(input.userId)
    }
    if (!check.allowed) {
      // no_account / insufficient_credits → not enough to cover a billable task.
      throw new AiJobInsufficientCreditsError(null, check.cost, check.balance)
    }
    return { ok: true, billable: true, cost: check.cost, balance: check.balance }
  }

  /**
   * Charge exactly once for a SUCCEEDED billable job. See file header for the
   * exactly-once / race-safety reasoning. Throws typed billing errors; never
   * charges a non-billable/zero-cost task.
   */
  async function chargeAiJobOnSuccess(input: AiJobChargeInput): Promise<AiJobChargeOutcome> {
    const job = await deps.prisma.aiJob.findUnique({ where: { id: input.jobId } })
    if (!job) throw new AiJobNotFoundError(input.jobId)

    const cost = getAiJobCreditCost(job.taskType)
    if (!isAiJobBillable(job.taskType) || cost === 0) {
      return { status: 'skipped_non_billable', taskType: job.taskType, cost: 0 }
    }
    if (job.status !== 'SUCCEEDED') {
      throw new AiJobBillingInvalidStateError(job.id, job.status)
    }
    if (job.chargedLedgerId) {
      return { status: 'already_charged', ledgerId: job.chargedLedgerId, cost }
    }

    // Crash-recovery / re-run idempotency: a usage row already correlated to
    // this job means it was charged before the latch finalized — finalize the
    // latch from the authoritative row instead of charging again.
    const existing = await deps.prisma.aiUsageLedger.findFirst({
      where: { relatedEntityType: LEDGER_RELATED_ENTITY_TYPE, relatedEntityId: job.id, type: 'usage' },
    })
    if (existing) {
      await deps.prisma.aiJob.updateMany({
        where: { id: job.id, chargedLedgerId: null },
        data: { chargedLedgerId: existing.id },
      })
      logger.warn('[ai-billing] reconciled chargedLedgerId from an existing usage row', {
        jobId: job.id,
        ledgerId: existing.id,
      })
      return { status: 'already_charged', ledgerId: existing.id, cost }
    }

    // Spend (atomic; decrement + ledger insert in one tx; returns the ledger id).
    let ledgerId: string
    try {
      const spend = await deps.spendAiCredits(job.userId, job.taskType, {
        relatedEntityType: LEDGER_RELATED_ENTITY_TYPE,
        relatedEntityId: job.id,
        callStatus: 'success',
        // Provider usage/cost metadata (AI-PROVIDER-COST-LEDGER-1) — persisted on
        // the ledger row for the budget guard + admin finance; null when unknown.
        // null → undefined so SpendOptions stores it as a null ledger column.
        providerCostUsd: input.providerCostUsd ?? undefined,
        providerCostRub: input.providerCostRub ?? undefined,
        model: input.model,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        durationMs: input.durationMs,
      })
      ledgerId = spend.ledgerId
    } catch (err) {
      if (err instanceof AiBlockedError) throw new AiJobBillingBlockedError(job.userId, job.id)
      if (err instanceof InsufficientCreditsError) {
        throw new AiJobInsufficientCreditsError(job.id, err.cost, err.balance)
      }
      throw err
    }

    // Latch the job to the ledger id — guarded so only the first writer wins.
    const latched = await deps.prisma.aiJob.updateMany({
      where: { id: job.id, chargedLedgerId: null },
      data: { chargedLedgerId: ledgerId },
    })
    if (latched.count === 0) {
      // A concurrent charger latched first → roll back our duplicate spend so
      // the NET charge stays exactly one (never double-charge).
      await deps.refundAiCredits(job.userId, cost, `ai_job:${job.id}:duplicate_charge_rolled_back`)
      const fresh = await deps.prisma.aiJob.findUnique({ where: { id: job.id } })
      logger.warn('[ai-billing] concurrent charge detected; refunded the duplicate', {
        jobId: job.id,
        refundedLedgerId: ledgerId,
      })
      return { status: 'already_charged', ledgerId: fresh?.chargedLedgerId ?? null, cost }
    }

    return { status: 'charged', ledgerId, cost }
  }

  /**
   * Best-effort wrapper for callers (a future worker) that must not crash on a
   * billing failure. Never throws — maps any error to an `error` outcome.
   */
  async function maybeChargeAiJobOnSuccess(input: AiJobChargeInput): Promise<AiJobMaybeChargeOutcome> {
    try {
      return await chargeAiJobOnSuccess(input)
    } catch (err) {
      const errorCode = err instanceof Error ? err.name : 'UnknownBillingError'
      logger.error('[ai-billing] maybeChargeAiJobOnSuccess failed', {
        jobId: input.jobId,
        error: err instanceof Error ? err.message : err,
      })
      return { status: 'error', errorCode, message: err instanceof Error ? err.message : 'charge failed' }
    }
  }

  return { checkAiJobBillingPreflight, chargeAiJobOnSuccess, maybeChargeAiJobOnSuccess }
}

/** Default billing instance bound to the shared Prisma singleton + real ledger service. */
export const aiJobBilling = createAiJobBilling({
  prisma: prisma as unknown as AiJobBillingPrismaLike,
  spendAiCredits: realSpendAiCredits,
  checkAiBalance: realCheckAiBalance,
  refundAiCredits: realRefundAiCredits,
})
