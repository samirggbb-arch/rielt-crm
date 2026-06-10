// AI Runtime — public surface (AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b)
//
// Storage-agnostic AI job queue adapter over ai_jobs / ai_job_attempts.
// Adapter-only: no worker loop, no AI provider calls, no credit-ledger writes
// (those are later, owner-gated blocks BL-198c..e). `lead_parsing` stays
// synchronous and does NOT use this surface yet — there are no callers.

import prisma from '../../utils/prisma'
import { createDbAiJobAdapter } from './db-ai-job-adapter'

export type { AiJobQueueAdapter } from './queue-adapter'
export * from './types'
export * from './errors'
export {
  JOB_TRANSITIONS,
  canTransition,
  isTerminal,
  OPEN_STATUSES,
  TERMINAL_STATUSES,
  CLAIMABLE_STATUSES,
  CANCELLABLE_STATUSES,
  CLAIM_ORDER_BY,
  DEFAULT_RETRY_POLICY,
  RETRYABLE_ERROR_CODES,
  isRetryableErrorCode,
  computeBackoffMs,
  nextRunAfter,
  shouldRetry,
  deriveInputHash,
  deriveIdempotencyKey,
  canonicalJson,
  toJobStatusDto,
} from './policy'
export { createDbAiJobAdapter } from './db-ai-job-adapter'

// ── Worker config + skeleton (BL-198c) — inert by default, no provider/ledger ──
export {
  isAiRuntimeEnabled,
  isAiRuntimeWorkerEnabled,
  getWorkerPollMs,
  getWorkerLeaseMs,
  getWorkerId,
  getMaxConcurrency,
} from './worker-config'
export {
  WORKER_SKELETON_ECHO,
  SKELETON_SUPPORTED_TASK_TYPES,
  AI_TASK_UNSUPPORTED,
  executeClaimedAiJobSkeleton,
  runOneAiRuntimeTick,
  createAiRuntimeWorker,
  startAiRuntimeWorker,
  stopAiRuntimeWorker,
  maybeStartAiRuntimeWorker,
  type AiRuntimeWorker,
  type TickResult,
} from './worker-skeleton'

/** Default DB-backed adapter bound to the shared Prisma singleton. */
export const aiJobQueue = createDbAiJobAdapter(prisma)

// ── Billing / ledger integration (BL-198e) — the sole AI Runtime charge site ──
// Charge-on-success, exactly-once via the chargedLedgerId latch. Not wired into
// the Job API or worker yet (integration deferred to the first real task block).
export {
  AI_RUNTIME_BILLABLE_TASKS,
  isAiJobBillable,
  getAiJobCreditCost,
  createAiJobBilling,
  aiJobBilling,
  type AiJobBilling,
  type AiJobBillingDeps,
  type AiJobBillingPrismaLike,
  type AiJobBillingPreflightResult,
  type AiJobChargeInput,
  type AiJobChargeOutcome,
  type AiJobMaybeChargeOutcome,
} from './billing'

// ── AI Insights cache (BL-198k) — lazy/explicit/cached; read never charges ──────
// Page read returns a derived MISSING/READY/STALE/GENERATING/FAILED state without
// enqueuing a job, calling a provider, or charging. Generate/Refresh + API/worker
// wiring are later blocks. Placeholder/system DTOs are isAiGenerated: false.
export {
  AI_INSIGHT_SCOPE_TYPES,
  AI_INSIGHT_TYPES,
  isValidInsightScopeType,
  isValidInsightType,
  normalizeScopeId,
  computeInsightSourceHash,
  isInsightFresh,
  deriveReadState,
  toAiInsightDto,
  buildPlaceholderInsightDto,
  buildSystemHintInsightDto,
  createAiInsightCache,
  aiInsightCache,
  type AiInsightScopeType,
  type AiInsightType,
  type AiInsightReadState,
  type AiInsightSourceLabel,
  type AiInsightRow,
  type AiInsightDto,
  type AiInsightCache,
  type AiInsightCacheDeps,
  type AiInsightPrismaLike,
} from './insights'

// ── weekly_report runner (AI-RUNTIME-WEEKLY-REPORT-RUNNER-1) — first real task ──
// The ONLY AI Runtime provider-call carve-out (delegates to claude.service). The
// worker dispatches weekly_report here; on success it caches the insight; the
// worker then charges exactly-once. Not auto-started (boot wiring still deferred).
export {
  WEEKLY_REPORT_TASK_TYPE,
  WEEKLY_REPORT_SCOPE_TYPE,
  WEEKLY_REPORT_INSIGHT_TYPE,
  computeWeeklyReportRange,
  buildWeeklyReportPrompt,
  extractJsonObjectFromModelOutput,
  parseWeeklyReportProviderOutput,
  buildWeeklyReportPlaintextFallback,
  parseWeeklyReportResult,
  toWeeklyReportInsightContent,
  createWeeklyReportRunner,
  weeklyReportRunner,
  type WeeklyReportRunner,
  type WeeklyReportRunnerDeps,
  type WeeklyReportContext,
  type WeeklyReportContent,
  type WeeklyReportPrismaLike,
  type TaskExecResult,
  type TaskProviderUsage,
} from './tasks/weekly-report-runner'

// ── Safety model (KILL-SWITCH-1) — kill switches + provider budget guard ───────
// Central runtime safety decisions: gates, create-time pre-flight, the provider
// budget guard (used immediately before the provider call in the runner), and the
// admin safety status. No provider call / no charge / no ledger write here.
export {
  readProviderBudgetConfig,
  evaluateProviderBudget,
  createAiRuntimeSafety,
  aiRuntimeSafety,
  type ProviderBudgetConfig,
  type ProviderBudgetEvaluation,
  type ProviderSpend,
  type AiRuntimeSafetyDeps,
  type AiRuntimeSafetyStatus,
} from './safety'

// ── Soft admin controls (ADMIN-AI-RUNTIME-CONTROLS-1) — a second-layer switch ──
// ON TOP of the hard env gates. Admin can only NARROW (never widen) the runtime.
// effectiveRuntime = hardEnv && softRuntime && !emergencyStop; same for worker.
// No provider call / no charge / no ledger write / no secret here.
export {
  RUNTIME_CONTROL_ID,
  DEFAULT_RUNTIME_CONTROL,
  computeEffectiveRuntime,
  computeEffectiveWorker,
  createAiRuntimeControl,
  aiRuntimeControl,
  type RuntimeControlState,
  type RuntimeControlPatch,
  type RuntimeControlDeps,
  type RuntimeControlPrismaLike,
  type AiRuntimeControl,
} from './runtime-control.service'
