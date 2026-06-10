import prisma from '../../utils/prisma'
import { isAiRuntimeEnabled, isAiRuntimeWorkerEnabled } from './worker-config'
import { aiJobBilling } from './billing'
import { AiProviderBudgetExceededError } from './errors'
import {
  aiRuntimeControl,
  computeEffectiveRuntime,
  computeEffectiveWorker,
  DEFAULT_RUNTIME_CONTROL,
  type RuntimeControlState,
} from './runtime-control.service'

// ─────────────────────────────────────────────────────────────────────────────
// AI Runtime SAFETY model (KILL-SWITCH-1)
//
// One place for the runtime safety decisions:
//   - runtime / worker kill switches (re-exported from worker-config);
//   - create-time gate (assertCanCreateAiJob → billing pre-flight: user AI-block
//     + credits, BL-198e — NO charge, NO provider);
//   - a PROVIDER BUDGET GUARD that sits immediately before a real provider call
//     (in the weekly_report runner) and fails closed when the spend limit is
//     reached or the spend signal is unknown;
//   - getAiRuntimeSafetyStatus() for admin visibility.
//
// This module makes NO provider call, NO charge, and writes NO ledger row — the
// budget guard only READS aggregate provider cost from ai_usage_ledger. No env
// secret is read or logged (only the budget flags/limits).
// ─────────────────────────────────────────────────────────────────────────────

export { isAiRuntimeEnabled, isAiRuntimeWorkerEnabled }

// ── Env config (provider budget) ─────────────────────────────────────────────

function truthy(value: string | undefined): boolean {
  return ['true', '1', 'yes', 'on'].includes((value ?? '').trim().toLowerCase())
}
function intOrZero(value: string | undefined): number {
  const n = Number((value ?? '').trim())
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0
}

export interface ProviderBudgetConfig {
  enabled: boolean
  /** 0 = no daily limit. */
  dailyLimitCents: number
  /** 0 = no monthly limit. */
  monthlyLimitCents: number
  /** When the spend signal is unknown (query error), block (true) or allow (false). Default true. */
  failClosed: boolean
}

export function readProviderBudgetConfig(env: NodeJS.ProcessEnv = process.env): ProviderBudgetConfig {
  return {
    enabled: truthy(env.AI_PROVIDER_BUDGET_ENABLED),
    dailyLimitCents: intOrZero(env.AI_PROVIDER_DAILY_SPEND_LIMIT_CENTS),
    monthlyLimitCents: intOrZero(env.AI_PROVIDER_MONTHLY_SPEND_LIMIT_CENTS),
    failClosed: env.AI_PROVIDER_FAIL_CLOSED === undefined ? true : truthy(env.AI_PROVIDER_FAIL_CLOSED),
  }
}

export interface ProviderSpend {
  /** null = unknown (e.g. the spend query failed). */
  dailyCents: number | null
  monthlyCents: number | null
}

export interface ProviderBudgetEvaluation {
  available: boolean
  reason: 'disabled' | 'ok' | 'daily_exceeded' | 'monthly_exceeded' | 'spend_unknown'
  dailyCents: number | null
  monthlyCents: number | null
}

/** PURE: decide whether a provider call is allowed given config + observed spend. */
export function evaluateProviderBudget(config: ProviderBudgetConfig, spend: ProviderSpend): ProviderBudgetEvaluation {
  const base = { dailyCents: spend.dailyCents, monthlyCents: spend.monthlyCents }
  if (!config.enabled) return { available: true, reason: 'disabled', ...base }
  if (spend.dailyCents === null || spend.monthlyCents === null) {
    // Unknown spend → fail-closed blocks, fail-open allows.
    return { available: !config.failClosed, reason: 'spend_unknown', ...base }
  }
  if (config.dailyLimitCents > 0 && spend.dailyCents >= config.dailyLimitCents) {
    return { available: false, reason: 'daily_exceeded', ...base }
  }
  if (config.monthlyLimitCents > 0 && spend.monthlyCents >= config.monthlyLimitCents) {
    return { available: false, reason: 'monthly_exceeded', ...base }
  }
  return { available: true, reason: 'ok', ...base }
}

// ── DI factory ────────────────────────────────────────────────────────────────

export interface SafetyPrismaLike {
  aiUsageLedger: {
    aggregate(args: { _sum: { providerCostUsd: true }; where: Record<string, unknown> }): Promise<{ _sum: { providerCostUsd: unknown } }>
  }
}

export interface AiRuntimeSafetyDeps {
  prisma: SafetyPrismaLike
  isAiRuntimeEnabled: () => boolean
  isAiRuntimeWorkerEnabled: () => boolean
  readConfig: () => ProviderBudgetConfig
  /** Billing pre-flight (BL-198e): user AI-block + credits. Throws on block/insufficient. */
  checkBillingPreflight: (input: { userId: string; taskType: string }) => Promise<unknown>
  /** SOFT admin control state (ADMIN-AI-RUNTIME-CONTROLS-1). Defaults to all-on if absent. */
  getSoftControl?: () => Promise<RuntimeControlState>
  now?: () => Date
}

function toCents(sum: unknown): number {
  // providerCostUsd is a Prisma Decimal (USD). Convert to integer cents.
  const usd = sum == null ? 0 : Number(sum)
  return Number.isFinite(usd) ? Math.round(usd * 100) : 0
}

export function createAiRuntimeSafety(deps: AiRuntimeSafetyDeps) {
  const clock = deps.now ?? (() => new Date())

  /** Window provider spend in cents from ai_usage_ledger.providerCostUsd. null on query error. */
  async function getProviderSpendCents(): Promise<ProviderSpend> {
    const now = clock()
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    try {
      const [day, month] = await Promise.all([
        deps.prisma.aiUsageLedger.aggregate({ _sum: { providerCostUsd: true }, where: { type: 'usage', createdAt: { gte: dayStart } } }),
        deps.prisma.aiUsageLedger.aggregate({ _sum: { providerCostUsd: true }, where: { type: 'usage', createdAt: { gte: monthStart } } }),
      ])
      return { dailyCents: toCents(day._sum.providerCostUsd), monthlyCents: toCents(month._sum.providerCostUsd) }
    } catch {
      return { dailyCents: null, monthlyCents: null }
    }
  }

  /** Throws AiProviderBudgetExceededError when the guard is enabled and the budget is unavailable. */
  async function assertProviderBudgetAvailable(): Promise<void> {
    const config = deps.readConfig()
    if (!config.enabled) return
    const evaluation = evaluateProviderBudget(config, await getProviderSpendCents())
    if (!evaluation.available) throw new AiProviderBudgetExceededError(evaluation.reason)
  }

  /** Central create-time gate: billing pre-flight (user AI-block 403 + credits 402). No charge, no provider. */
  async function assertCanCreateAiJob(input: { userId: string; taskType: string }): Promise<void> {
    await deps.checkBillingPreflight(input)
  }

  /** Admin safety snapshot. No secrets — only flags/limits + observed spend. */
  async function getAiRuntimeSafetyStatus() {
    const config = deps.readConfig()
    const spend = config.enabled ? await getProviderSpendCents() : { dailyCents: null, monthlyCents: null }
    const evaluation = evaluateProviderBudget(config, spend)
    // Hard env gates (Coolify/infra) — the upper switch the admin can never widen.
    const hardRuntimeEnabled = deps.isAiRuntimeEnabled()
    const hardWorkerEnabled = deps.isAiRuntimeWorkerEnabled()
    // Soft admin switches (ADMIN-AI-RUNTIME-CONTROLS-1) — can only narrow.
    const soft = deps.getSoftControl ? await deps.getSoftControl() : DEFAULT_RUNTIME_CONTROL
    return {
      // Kept for backward compatibility — these mean the HARD env gates.
      runtimeEnabled: hardRuntimeEnabled,
      workerEnabled: hardWorkerEnabled,
      // Hard env gates (explicit names).
      hardRuntimeEnabled,
      hardWorkerEnabled,
      // Soft admin switches.
      softRuntimeEnabled: soft.softRuntimeEnabled,
      softWorkerEnabled: soft.softWorkerEnabled,
      emergencyStop: soft.emergencyStop,
      // Effective decision = hard env AND soft admin AND not emergency-stopped.
      effectiveRuntimeEnabled: computeEffectiveRuntime(hardRuntimeEnabled, soft),
      effectiveWorkerEnabled: computeEffectiveWorker(hardWorkerEnabled, soft),
      providerBudget: {
        guardEnabled: config.enabled,
        available: evaluation.available,
        reason: evaluation.reason,
        failClosed: config.failClosed,
        dailyLimitCents: config.dailyLimitCents || null,
        monthlyLimitCents: config.monthlyLimitCents || null,
        dailySpentCents: spend.dailyCents,
        monthlySpentCents: spend.monthlyCents,
      },
      generatedAt: clock().toISOString(),
    }
  }

  return { getProviderSpendCents, assertProviderBudgetAvailable, assertCanCreateAiJob, getAiRuntimeSafetyStatus }
}

/** Default safety instance bound to the shared singletons. */
export const aiRuntimeSafety = createAiRuntimeSafety({
  prisma: prisma as unknown as SafetyPrismaLike,
  isAiRuntimeEnabled,
  isAiRuntimeWorkerEnabled,
  readConfig: () => readProviderBudgetConfig(),
  checkBillingPreflight: (input) => aiJobBilling.checkAiJobBillingPreflight(input),
  getSoftControl: () => aiRuntimeControl.getAiRuntimeControl(),
})

export type AiRuntimeSafetyStatus = Awaited<ReturnType<ReturnType<typeof createAiRuntimeSafety>['getAiRuntimeSafetyStatus']>>
