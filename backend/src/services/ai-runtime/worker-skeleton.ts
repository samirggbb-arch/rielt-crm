// AI Runtime worker (AI-RUNTIME-WORKER-SKELETON-1 / BL-198c;
//                     real-task dispatch + charge finalizer in WEEKLY-REPORT-RUNNER-1)
//
// Drives the internal job lifecycle over the BL-198b adapter:
//   claimNextAiJob -> createAiJobAttempt -> dispatch(taskType) ->
//   finishAiJobAttempt -> markJobSucceeded (+ charge finalizer) | markJobFailedOrRetrying
//
// HARD LIMITS (enforced by the §7b/§7c/§7d/§7f architecture guard):
//   - NO direct AI provider / EU-gateway / Anthropic / claude.service call here —
//     the provider call lives ONLY inside the injected weekly_report runner.
//   - NO provider HTTP (no outbound fetch) and NO credit-ledger spend/refund in
//     this file; it NEVER sets the charge latch. Charging is delegated to the
//     injected post-success finalizer (billing, BL-198e), which runs only AFTER a
//     job is marked SUCCEEDED and is exactly-once + idempotent.
//   - The worker runs NO business logic itself — weekly_report is routed to the
//     injected runner; with no runner injected the tick is echo-only.
//   - INERT BY DEFAULT — start() is a no-op unless AI_RUNTIME_WORKER_ENABLED.
//   - The poller uses a single gated, stoppable setInterval (clearInterval on
//     stop) with an in-flight guard; no unbounded loops or recursion.
//
// Startup wiring into app.ts is DEFERRED (a later block wires
// maybeStartAiRuntimeWorker() + a shutdown stop hook). Nothing auto-starts here.

import type { AiJobQueueAdapter } from './queue-adapter'
import type { ClaimedAiJob } from './types'
import prisma from '../../utils/prisma'
import { createDbAiJobAdapter } from './db-ai-job-adapter'
import { logger } from '../../utils/logger'
import {
  isAiRuntimeWorkerEnabled,
  getWorkerPollMs,
  getWorkerLeaseMs,
  getWorkerId,
} from './worker-config'
import { WEEKLY_REPORT_TASK_TYPE, weeklyReportRunner, type TaskExecResult, type TaskProviderUsage } from './tasks/weekly-report-runner'
import { aiJobBilling } from './billing'
import { aiRuntimeControl } from './runtime-control.service'

// The only taskType the SKELETON will execute. Real task types (weekly_report,
// lead_parsing, …) are intentionally unsupported here — their execution lands in
// later, owner-gated blocks. The skeleton must never run real business logic.
export const WORKER_SKELETON_ECHO = 'worker_skeleton_echo'
export const SKELETON_SUPPORTED_TASK_TYPES: readonly string[] = [WORKER_SKELETON_ECHO]

export const AI_TASK_UNSUPPORTED = 'AI_TASK_UNSUPPORTED'
const WORKER_TICK_ERROR = 'worker_tick_error'

// ─── Pure no-op task execution ────────────────────────────────────────────────

export type SkeletonExecResult =
  | { ok: true; result: unknown }
  | { ok: false; errorCode: string; retryable: boolean }

/**
 * Pure, no-I/O skeleton "execution". For worker_skeleton_echo it returns
 * SANITIZED metadata only (never raw payload values, never prompts). Any other
 * taskType is unsupported and terminal (no retry) — the skeleton runs no real
 * business logic.
 */
export function executeClaimedAiJobSkeleton(job: Pick<ClaimedAiJob, 'taskType' | 'payload' | 'attemptsCount'>): SkeletonExecResult {
  if (job.taskType !== WORKER_SKELETON_ECHO) {
    return { ok: false, errorCode: AI_TASK_UNSUPPORTED, retryable: false }
  }
  // Echo only safe metadata — top-level key names, never values.
  const payloadKeys = sanitizedPayloadKeys(job.payload)
  return {
    ok: true,
    result: { skeleton: true, echoedTaskType: job.taskType, attemptNo: job.attemptsCount, payloadKeys },
  }
}

function sanitizedPayloadKeys(payload: unknown): string[] {
  if (Array.isArray(payload)) return ['<array>']
  if (payload && typeof payload === 'object') return Object.keys(payload).slice(0, 50)
  return []
}

// ─── One lifecycle tick ───────────────────────────────────────────────────────

export type TickStatus = 'idle' | 'succeeded' | 'failed' | 'retrying' | 'error'
export interface TickResult {
  status: TickStatus
  jobId?: string
}

type WorkerAdapter = Pick<
  AiJobQueueAdapter,
  'claimNextAiJob' | 'createAiJobAttempt' | 'finishAiJobAttempt' | 'markJobSucceeded' | 'markJobFailedOrRetrying'
>

export interface RunTickOptions {
  lockedBy: string
  leaseMs: number
  now?: Date
  /**
   * Real-task dispatch for weekly_report. When omitted the tick is echo-only —
   * any non-echo taskType is an unsupported terminal failure (skeleton semantics,
   * unchanged from BL-198c).
   */
  runWeeklyReport?: (job: ClaimedAiJob) => Promise<TaskExecResult>
  /**
   * Post-success charge finalizer (billing, BL-198e). When omitted the tick never
   * charges. Called only AFTER markJobSucceeded; best-effort (errors are logged,
   * never rethrown) and idempotent/exactly-once via the billing latch. The optional
   * providerUsage carries infra cost metadata captured by the runner
   * (AI-PROVIDER-COST-LEDGER-1) — the finalizer persists it on the ledger row; it
   * is NOT the user credit charge.
   */
  chargeOnSuccess?: (jobId: string, providerUsage?: TaskProviderUsage) => Promise<unknown>
}

/**
 * Route a claimed job to its executor. worker_skeleton_echo runs the pure
 * skeleton echo. weekly_report runs the INJECTED runner (when provided) — the
 * provider call lives there, never in this file. Any other taskType, or
 * weekly_report with no runner injected, is an unsupported terminal failure.
 */
async function dispatchClaimedAiJob(job: ClaimedAiJob, opts: RunTickOptions): Promise<TaskExecResult> {
  if (job.taskType === WORKER_SKELETON_ECHO) return executeClaimedAiJobSkeleton(job)
  if (job.taskType === WEEKLY_REPORT_TASK_TYPE && opts.runWeeklyReport) {
    return opts.runWeeklyReport(job)
  }
  return { ok: false, errorCode: AI_TASK_UNSUPPORTED, retryable: false }
}

/**
 * Claim at most one job and run it through the skeleton lifecycle. Never throws
 * to the caller — a failed job is handled in-band, and an unexpected error is
 * logged (status-only) so one bad job cannot crash the poller. Jobs left RUNNING
 * by an unexpected crash are reclaimed via lease expiry (claimNextAiJob ignores
 * live leases) — an explicit stale-lease sweep is deferred to a later block.
 */
export async function runOneAiRuntimeTick(adapter: WorkerAdapter, opts: RunTickOptions): Promise<TickResult> {
  let claimed: ClaimedAiJob | null
  try {
    claimed = await adapter.claimNextAiJob({ lockedBy: opts.lockedBy, leaseMs: opts.leaseMs, now: opts.now })
  } catch (err) {
    logger.error('[ai-runtime] claim failed', err)
    return { status: 'error' }
  }
  if (!claimed) return { status: 'idle' }

  try {
    const providerLabel = claimed.taskType === WORKER_SKELETON_ECHO ? 'skeleton' : claimed.taskType
    const attempt = await adapter.createAiJobAttempt({
      jobId: claimed.id,
      attemptNo: claimed.attemptsCount,
      provider: providerLabel,
      now: opts.now,
    })

    const exec = await dispatchClaimedAiJob(claimed, opts)

    if (exec.ok) {
      await adapter.finishAiJobAttempt({ attemptId: attempt.id, status: 'SUCCEEDED', provider: providerLabel, now: opts.now })
      await adapter.markJobSucceeded({ jobId: claimed.id, result: exec.result, now: opts.now })
      // Charge-on-success, exactly-once via the billing latch — ONLY after the job
      // is SUCCEEDED. Non-billable tasks (echo) are skipped by billing. Best-effort:
      // a charge failure is logged and never crashes the tick (billing is idempotent
      // so a later attempt reconciles).
      if (opts.chargeOnSuccess) {
        try {
          // Forward provider usage/cost (when the runner captured it) so billing
          // persists it on the ledger row. Echo carries none → non-billable no-op.
          await opts.chargeOnSuccess(claimed.id, exec.providerUsage)
        } catch (chargeErr) {
          logger.error('[ai-runtime] post-success charge finalizer failed', chargeErr)
        }
      }
      return { status: 'succeeded', jobId: claimed.id }
    }

    // `errorMessage` is an optional SAFE reason token (e.g. `missing_required_field:summary`)
    // — never raw provider output/prompt/PII; the adapter + admin DTO truncate it.
    await adapter.finishAiJobAttempt({
      attemptId: attempt.id,
      status: 'FAILED',
      provider: providerLabel,
      errorCode: exec.errorCode,
      errorMessage: exec.errorMessage,
      now: opts.now,
    })
    await adapter.markJobFailedOrRetrying({
      jobId: claimed.id,
      errorCode: exec.errorCode,
      errorMessage: exec.errorMessage,
      retryable: exec.retryable,
      now: opts.now,
    })
    return { status: exec.retryable ? 'retrying' : 'failed', jobId: claimed.id }
  } catch (err) {
    // Best-effort: mark the claimed job retryable so it is not stuck; if even
    // this fails, the lease expiry reclaims it. Never rethrow.
    logger.error('[ai-runtime] tick execution failed', err)
    try {
      await adapter.markJobFailedOrRetrying({ jobId: claimed.id, errorCode: WORKER_TICK_ERROR, retryable: true, now: opts.now })
    } catch (markErr) {
      logger.error('[ai-runtime] failed to mark job after tick error', markErr)
    }
    return { status: 'error', jobId: claimed.id }
  }
}

// ─── Stoppable poller ─────────────────────────────────────────────────────────

export interface CreateWorkerOptions {
  adapter: WorkerAdapter
  lockedBy?: string
  pollMs?: number
  leaseMs?: number
  /** Overrides the env gate. Defaults to isAiRuntimeWorkerEnabled(). */
  enabled?: boolean
  /** Injectable log sink (defaults to the app logger). */
  log?: (msg: string) => void
  /** Real weekly_report dispatch. Omitted → echo-only tick (no real task). */
  runWeeklyReport?: (job: ClaimedAiJob) => Promise<TaskExecResult>
  /** Post-success charge finalizer (receives provider cost metadata). Omitted → tick never charges. */
  chargeOnSuccess?: (jobId: string, providerUsage?: TaskProviderUsage) => Promise<unknown>
  /**
   * ADMIN-AI-RUNTIME-CONTROLS-1 — soft per-tick gate, checked BEFORE claiming a
   * job. Returns false → the tick skips (no claim, no provider call); queued jobs
   * stay queued. Omitted → always process (back-compat). The hard env worker gate
   * is still enforced at start(); this adds a live soft pause without a restart.
   */
  shouldProcess?: () => boolean | Promise<boolean>
}

export interface AiRuntimeWorker {
  start(): void
  stop(): void
  tick(): Promise<TickResult>
  isRunning(): boolean
}

export function createAiRuntimeWorker(options: CreateWorkerOptions): AiRuntimeWorker {
  const adapter = options.adapter
  const lockedBy = options.lockedBy ?? getWorkerId()
  const pollMs = options.pollMs ?? getWorkerPollMs()
  const leaseMs = options.leaseMs ?? getWorkerLeaseMs()
  const enabled = options.enabled ?? isAiRuntimeWorkerEnabled()
  const log = options.log ?? ((msg: string) => logger.info(msg))

  let timer: ReturnType<typeof setInterval> | null = null
  let inFlight = false

  function tick(): Promise<TickResult> {
    return runOneAiRuntimeTick(adapter, {
      lockedBy,
      leaseMs,
      runWeeklyReport: options.runWeeklyReport,
      chargeOnSuccess: options.chargeOnSuccess,
    })
  }

  async function onInterval(): Promise<void> {
    if (inFlight) return // protect against overlapping ticks
    // SOFT admin pause (ADMIN-AI-RUNTIME-CONTROLS-1): skip the whole tick — no
    // claim, no provider call — when the effective worker is paused/emergency-
    // stopped. Queued jobs stay queued; processing resumes when unpaused (no
    // restart needed). A failed gate check fails CLOSED (skip the tick).
    if (options.shouldProcess) {
      let proceed = false
      try {
        proceed = await options.shouldProcess()
      } catch (err) {
        logger.error('[ai-runtime] worker shouldProcess check failed — skipping tick', err)
        proceed = false
      }
      if (!proceed) return
    }
    inFlight = true
    try {
      await tick()
    } catch (err) {
      logger.error('[ai-runtime] worker tick error', err)
    } finally {
      inFlight = false
    }
  }

  function start(): void {
    if (!enabled) {
      log('[ai-runtime] worker disabled — not polling (set AI_RUNTIME_ENABLED + AI_RUNTIME_WORKER_ENABLED to enable)')
      return
    }
    if (timer) return // already running
    timer = setInterval(() => { void onInterval() }, pollMs)
    // Do not keep the process alive solely for polling.
    if (typeof timer.unref === 'function') timer.unref()
    log(`[ai-runtime] worker enabled — polling every ${pollMs}ms as ${lockedBy}`)
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  function isRunning(): boolean {
    return timer != null
  }

  return { start, stop, tick, isRunning }
}

// ─── Module singleton over the real adapter (NOT auto-wired into boot) ─────────

const defaultAdapter = createDbAiJobAdapter(prisma)
let singleton: AiRuntimeWorker | null = null

export function startAiRuntimeWorker(): AiRuntimeWorker {
  if (!singleton) {
    singleton = createAiRuntimeWorker({
      adapter: defaultAdapter,
      // Production dispatch: the real weekly_report runner (provider call lives
      // inside it) + the charge-on-success finalizer. Still inert unless the env
      // switches are set; boot wiring into app.ts remains deferred.
      runWeeklyReport: (job) => weeklyReportRunner.runWeeklyReportTask(job),
      chargeOnSuccess: (jobId, providerUsage) => aiJobBilling.maybeChargeAiJobOnSuccess({
        jobId,
        // Infra cost metadata persisted on the ledger (AI-PROVIDER-COST-LEDGER-1);
        // null/absent when the runner captured no cost. Not the credit charge.
        providerCostUsd: providerUsage?.providerCostUsd ?? null,
        providerCostRub: providerUsage?.providerCostRub ?? null,
        model: providerUsage?.model,
        inputTokens: providerUsage?.inputTokens,
        outputTokens: providerUsage?.outputTokens,
        durationMs: providerUsage?.durationMs,
      }),
      // ADMIN-AI-RUNTIME-CONTROLS-1: live soft pause — the worker skips claiming
      // when an admin paused the worker / hit emergency stop (no restart needed).
      shouldProcess: () => aiRuntimeControl.isEffectiveWorkerEnabled(),
    })
  }
  singleton.start()
  return singleton
}

export function stopAiRuntimeWorker(): void {
  singleton?.stop()
}

/**
 * Gate + start. Safe to call from a future app.ts boot hook: it logs the
 * disabled state and does nothing unless the env switches are explicitly set.
 * (Boot wiring is intentionally deferred to a later block.)
 */
export function maybeStartAiRuntimeWorker(): AiRuntimeWorker | null {
  if (!isAiRuntimeWorkerEnabled()) {
    logger.info('[ai-runtime] worker disabled by default (AI_RUNTIME_ENABLED / AI_RUNTIME_WORKER_ENABLED not set)')
    return null
  }
  return startAiRuntimeWorker()
}
