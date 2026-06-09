// AI Runtime worker SKELETON (AI-RUNTIME-WORKER-SKELETON-1 / BL-198c)
//
// Proves the internal job lifecycle over the BL-198b adapter:
//   claimNextAiJob -> createAiJobAttempt -> (no-op skeleton exec) ->
//   finishAiJobAttempt -> markJobSucceeded | markJobFailedOrRetrying
//
// HARD LIMITS (enforced by the §7b/§7c architecture guard):
//   - NO AI provider / EU-gateway / Anthropic / claude.service calls.
//   - NO provider HTTP (no outbound fetch to any AI provider).
//   - NO credit ledger writes (no spend/refund); NEVER sets chargedLedgerId.
//   - NO weekly_report / lead_parsing / CRM business logic.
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
    const attempt = await adapter.createAiJobAttempt({
      jobId: claimed.id,
      attemptNo: claimed.attemptsCount,
      provider: 'skeleton',
      now: opts.now,
    })

    const exec = executeClaimedAiJobSkeleton(claimed)

    if (exec.ok) {
      await adapter.finishAiJobAttempt({ attemptId: attempt.id, status: 'SUCCEEDED', provider: 'skeleton', now: opts.now })
      await adapter.markJobSucceeded({ jobId: claimed.id, result: exec.result, now: opts.now })
      return { status: 'succeeded', jobId: claimed.id }
    }

    await adapter.finishAiJobAttempt({
      attemptId: attempt.id,
      status: 'FAILED',
      provider: 'skeleton',
      errorCode: exec.errorCode,
      now: opts.now,
    })
    await adapter.markJobFailedOrRetrying({
      jobId: claimed.id,
      errorCode: exec.errorCode,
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
    return runOneAiRuntimeTick(adapter, { lockedBy, leaseMs })
  }

  async function onInterval(): Promise<void> {
    if (inFlight) return // protect against overlapping ticks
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
  if (!singleton) singleton = createAiRuntimeWorker({ adapter: defaultAdapter })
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
