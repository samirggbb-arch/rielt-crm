// AI Runtime — weekly_report task runner (AI-RUNTIME-WEEKLY-REPORT-RUNNER-1)
//
// The FIRST real async AI task and the ONLY new provider-call carve-out in the
// AI Runtime. It is reached only from the worker dispatch (never from a page
// read, a controller, or on render). Flow:
//   build bounded CRM context (counts only) -> build prompt -> requestClaudeJson
//   (the shared claude.service transport) -> parse/sanitize JSON -> upsert the
//   result into ai_insights (READY). It does NOT charge — charging is the
//   worker's post-success finalizer (chargeAiJobOnSuccess, BL-198e), which runs
//   only after the job is marked SUCCEEDED. On any failure it returns a
//   retryable/terminal result so the worker marks the job failed/retrying and
//   NOTHING is charged.
//
// Privacy: the context + prompt carry AGGREGATE COUNTS only — no client/deal
// names, notes, phones, secrets, or raw CRM rows. The raw prompt is never stored.

import prisma from '../../../utils/prisma'
import { logger } from '../../../utils/logger'
import { requestClaudeJson, ProviderUnavailableError, type ClaudeJsonRequest } from '../../claude.service'
import { aiInsightCache, computeInsightSourceHash, type AiInsightCache } from '../insights'
import { AiTaskInvalidOutputError, AiTaskContextError, AiProviderBudgetExceededError } from '../errors'
import { aiRuntimeSafety } from '../safety'
import type { ClaimedAiJob } from '../types'

export const WEEKLY_REPORT_TASK_TYPE = 'weekly_report'
export const WEEKLY_REPORT_SCOPE_TYPE = 'dashboard'
export const WEEKLY_REPORT_INSIGHT_TYPE = 'weekly_report'

const DEFAULT_RANGE_DAYS = 7
const MAX_RANGE_DAYS = 92
const MAX_TEXT = 2_000
const MAX_LIST = 10
const MAX_LIST_ITEM = 280

/**
 * Provider usage/cost metadata captured from the provider response
 * (AI-PROVIDER-COST-LEDGER-1). INFRASTRUCTURE cost — the worker forwards it to the
 * billing finalizer, which persists it on the AiUsageLedger row. It is NOT the
 * user credit charge (credits stay product pricing). `providerCostUsd` is null
 * when the provider/pricing did not yield a cost.
 */
export interface TaskProviderUsage {
  providerCostUsd: number | null
  providerCostRub: number | null
  model?: string
  inputTokens?: number
  outputTokens?: number
  durationMs?: number
}

/** Worker-facing execution result — same shape the skeleton echo returns. */
export type TaskExecResult =
  | { ok: true; result: unknown; providerUsage?: TaskProviderUsage }
  | { ok: false; errorCode: string; retryable: boolean }

export interface WeeklyReportRange {
  start: Date
  end: Date
  days: number
}

export interface WeeklyReportContext {
  rangeStart: string
  rangeEnd: string
  days: number
  clients: { created: number; updated: number }
  tasks: { created: number; completed: number; overdue: number }
  properties: { created: number; updated: number }
  deals: { created: number; closed: number }
  showings: { scheduled: number }
}

export interface WeeklyReportContent {
  title: string
  summary: string
  highlights: string[]
  risks: string[]
  nextActions: string[]
  metrics: Record<string, unknown>
}

// ─── Pure helpers ───────────────────────────────────────────────────────────────

/** Clamp a number to a safe integer range. */
function clampInt(value: unknown, def: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return def
  return Math.max(min, Math.min(max, Math.trunc(n)))
}

/** Date range for the report: defaults to the last 7 days; honours payload.rangeDays (bounded). */
export function computeWeeklyReportRange(payload: unknown, now: Date = new Date()): WeeklyReportRange {
  const days = clampInt((payload as { rangeDays?: unknown })?.rangeDays, DEFAULT_RANGE_DAYS, 1, MAX_RANGE_DAYS)
  const end = now
  const start = new Date(end.getTime() - days * 86_400_000)
  return { start, end, days }
}

/** Trim + cap a string; non-strings become ''. */
function safeText(value: unknown, cap = MAX_TEXT): string {
  return typeof value === 'string' ? value.trim().slice(0, cap) : ''
}

/** Cap a string array (size + item length); drop non-strings. */
function safeList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((x) => typeof x === 'string').slice(0, MAX_LIST).map((x) => (x as string).trim().slice(0, MAX_LIST_ITEM))
}

/** Extract the first {...} JSON object from raw model text. */
function extractJsonObject(text: string): string {
  const trimmed = text.trim()
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'no JSON object in provider output')
  return trimmed.slice(start, end + 1)
}

/**
 * Parse + sanitize the provider's raw JSON text into the structured weekly
 * report content. Throws AiTaskInvalidOutputError on unparseable/empty output.
 */
export function parseWeeklyReportResult(rawText: string): WeeklyReportContent {
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(extractJsonObject(rawText)) as Record<string, unknown>
  } catch (err) {
    if (err instanceof AiTaskInvalidOutputError) throw err
    throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'provider output was not valid JSON')
  }
  const title = safeText(obj['title'], 200) || 'Еженедельный отчёт'
  const summary = safeText(obj['summary'])
  if (!summary) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'missing summary')
  const metrics = obj['metrics'] && typeof obj['metrics'] === 'object' && !Array.isArray(obj['metrics'])
    ? (obj['metrics'] as Record<string, unknown>)
    : {}
  return {
    title,
    summary,
    highlights: safeList(obj['highlights']),
    risks: safeList(obj['risks']),
    nextActions: safeList(obj['nextActions']),
    metrics,
  }
}

/** Build the (bounded, PII-free) prompt. Counts only — no names/notes/phones. */
export function buildWeeklyReportPrompt(context: WeeklyReportContext): { systemPrompt: string; userPrompt: string } {
  const systemPrompt =
    'Ты — ассистент риелторской CRM. На основе агрегированных числовых метрик за период составь краткий еженедельный отчёт. ' +
    'Верни СТРОГО JSON без markdown по схеме: ' +
    '{"title":string,"summary":string,"highlights":string[],"risks":string[],"nextActions":string[],"metrics":object}. ' +
    'Не придумывай персональные данные клиентов. Пиши по-русски, кратко и по делу.'
  // Only aggregate counts are sent — never raw CRM rows / PII.
  const userPrompt = `Метрики за период ${context.rangeStart}…${context.rangeEnd} (${context.days} дн.):\n${JSON.stringify({
    clients: context.clients,
    tasks: context.tasks,
    properties: context.properties,
    deals: context.deals,
    showings: context.showings,
  })}`
  return { systemPrompt, userPrompt }
}

/** Sanitized insight content + a short summary text for the cache. */
export function toWeeklyReportInsightContent(parsed: WeeklyReportContent, context: WeeklyReportContext): { content: WeeklyReportContent & { range: { start: string; end: string; days: number } }; summaryText: string } {
  return {
    content: { ...parsed, range: { start: context.rangeStart, end: context.rangeEnd, days: context.days } },
    summaryText: parsed.summary.slice(0, 500),
  }
}

// ─── DI dependencies ────────────────────────────────────────────────────────────

/** Narrow Prisma surface the context builder touches (counts only). */
export interface WeeklyReportPrismaLike {
  client: { count(args: { where: Record<string, unknown> }): Promise<number> }
  dealTask: { count(args: { where: Record<string, unknown> }): Promise<number> }
  property: { count(args: { where: Record<string, unknown> }): Promise<number> }
  deal: { count(args: { where: Record<string, unknown> }): Promise<number> }
  dealShowing: { count(args: { where: Record<string, unknown> }): Promise<number> }
}

export interface WeeklyReportRunnerDeps {
  // The cost fields are optional so a test fake may return just { text, model };
  // the real claude.service requestClaudeJson always returns them (computed from
  // model + token usage via the existing provider-cost pricing).
  requestClaudeJson: (req: ClaudeJsonRequest) => Promise<{
    text: string
    model: string
    providerCostUsd?: number
    providerCostRub?: number
    inputTokens?: number
    outputTokens?: number
    durationMs?: number
  }>
  prisma: WeeklyReportPrismaLike
  insightCache: Pick<AiInsightCache, 'upsertAiInsightFromSucceededJob' | 'markAiInsightFailed'>
  /**
   * Provider budget guard (KILL-SWITCH-1). Called IMMEDIATELY before the provider
   * call; throws (AiProviderBudgetExceededError) when the guard is enabled and the
   * spend limit is reached or the spend signal is unknown + fail-closed.
   */
  assertProviderBudgetAvailable: () => Promise<void>
  now?: () => Date
}

export interface WeeklyReportRunner {
  buildWeeklyReportContext(input: { userId: string; range: WeeklyReportRange }): Promise<WeeklyReportContext>
  runWeeklyReportTask(job: Pick<ClaimedAiJob, 'id' | 'userId' | 'taskType' | 'payload'>): Promise<TaskExecResult>
}

export function createWeeklyReportRunner(deps: WeeklyReportRunnerDeps): WeeklyReportRunner {
  const clock = deps.now ?? (() => new Date())

  /** Bounded CRM aggregate counts for the user over the range — no PII, indexed by userId. */
  async function buildWeeklyReportContext(input: { userId: string; range: WeeklyReportRange }): Promise<WeeklyReportContext> {
    const { userId, range } = input
    const inRange = { gte: range.start, lt: range.end }
    const now = clock()
    const [
      clientsCreated, clientsUpdated,
      tasksCreated, tasksCompleted, tasksOverdue,
      propsCreated, propsUpdated,
      dealsCreated, dealsClosed,
      showings,
    ] = await Promise.all([
      deps.prisma.client.count({ where: { userId, createdAt: inRange } }),
      deps.prisma.client.count({ where: { userId, updatedAt: inRange } }),
      deps.prisma.dealTask.count({ where: { userId, createdAt: inRange } }),
      deps.prisma.dealTask.count({ where: { userId, completedAt: inRange } }),
      deps.prisma.dealTask.count({ where: { userId, completedAt: null, dueDate: { lt: now } } }),
      deps.prisma.property.count({ where: { userId, createdAt: inRange } }),
      deps.prisma.property.count({ where: { userId, updatedAt: inRange } }),
      deps.prisma.deal.count({ where: { userId, createdAt: inRange } }),
      deps.prisma.deal.count({ where: { userId, closedAt: inRange } }),
      deps.prisma.dealShowing.count({ where: { userId, date: inRange } }),
    ])
    return {
      rangeStart: range.start.toISOString().slice(0, 10),
      rangeEnd: range.end.toISOString().slice(0, 10),
      days: range.days,
      clients: { created: clientsCreated, updated: clientsUpdated },
      tasks: { created: tasksCreated, completed: tasksCompleted, overdue: tasksOverdue },
      properties: { created: propsCreated, updated: propsUpdated },
      deals: { created: dealsCreated, closed: dealsClosed },
      showings: { scheduled: showings },
    }
  }

  /**
   * Execute one weekly_report job. Returns a worker-facing result; never charges.
   * On success the insight is cached READY (the worker then marks the job
   * SUCCEEDED and charges exactly once via the billing finalizer).
   */
  /** Best-effort: mark the dashboard insight FAILED so the widget reflects the failure (no charge). */
  async function markInsightFailed(job: Pick<ClaimedAiJob, 'id' | 'userId'>, errorCode: string): Promise<void> {
    try {
      await deps.insightCache.markAiInsightFailed({
        userId: job.userId,
        scopeType: WEEKLY_REPORT_SCOPE_TYPE,
        insightType: WEEKLY_REPORT_INSIGHT_TYPE,
        errorCode,
        generatedByJobId: job.id,
      })
    } catch (err) {
      logger.error('[ai-runtime] weekly_report FAILED-insight mark failed', { jobId: job.id, error: err instanceof Error ? err.message : err })
    }
  }

  async function runWeeklyReportTask(job: Pick<ClaimedAiJob, 'id' | 'userId' | 'taskType' | 'payload'>): Promise<TaskExecResult> {
    // 1) Context (counts only).
    let context: WeeklyReportContext
    try {
      const range = computeWeeklyReportRange(job.payload, clock())
      context = await buildWeeklyReportContext({ userId: job.userId, range })
    } catch (err) {
      logger.error('[ai-runtime] weekly_report context build failed', { jobId: job.id, error: err instanceof Error ? err.message : err })
      await markInsightFailed(job, 'context_build_failed')
      return { ok: false, errorCode: 'context_build_failed', retryable: false }
    }

    // 1b) PROVIDER BUDGET GUARD — immediately before the provider call. A job may
    // have been queued before the budget was exhausted, so the guard sits here
    // (not only in the controller pre-flight). On block: terminal, NO charge, NO
    // insight READY — the dashboard shows FAILED.
    try {
      await deps.assertProviderBudgetAvailable()
    } catch (err) {
      const reason = err instanceof AiProviderBudgetExceededError ? err.reason : 'budget'
      logger.error('[ai-runtime] weekly_report blocked by provider budget guard', { jobId: job.id, reason })
      await markInsightFailed(job, 'AI_PROVIDER_BUDGET_EXCEEDED')
      return { ok: false, errorCode: 'AI_PROVIDER_BUDGET_EXCEEDED', retryable: false }
    }

    // 2) Provider call (the only carve-out — delegated to claude.service).
    let rawText: string
    let providerUsage: TaskProviderUsage
    try {
      const { systemPrompt, userPrompt } = buildWeeklyReportPrompt(context)
      const res = await deps.requestClaudeJson({
        userId: job.userId,
        actionType: WEEKLY_REPORT_TASK_TYPE,
        feature: 'weekly_report',
        systemPrompt,
        userPrompt,
      })
      rawText = res.text
      // Capture provider usage/cost so the worker can thread it into the charge
      // finalizer (AI-PROVIDER-COST-LEDGER-1). Cost is infra metadata, not the
      // user credit charge; null when the provider/pricing yielded none.
      providerUsage = {
        providerCostUsd: res.providerCostUsd ?? null,
        providerCostRub: res.providerCostRub ?? null,
        model: res.model,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        durationMs: res.durationMs,
      }
    } catch (err) {
      const code = err instanceof ProviderUnavailableError ? 'provider_unavailable' : 'provider_error'
      logger.error('[ai-runtime] weekly_report provider call failed', { jobId: job.id, code })
      await markInsightFailed(job, code)
      return { ok: false, errorCode: code, retryable: true }
    }

    // 3) Parse + sanitize (invalid output → retryable, no charge).
    let parsed: WeeklyReportContent
    try {
      parsed = parseWeeklyReportResult(rawText)
    } catch {
      logger.error('[ai-runtime] weekly_report invalid provider output', { jobId: job.id })
      await markInsightFailed(job, 'invalid_provider_output')
      return { ok: false, errorCode: 'invalid_provider_output', retryable: true }
    }

    // 4) Cache the result (READY). This does NOT charge.
    const { content, summaryText } = toWeeklyReportInsightContent(parsed, context)
    const sourceHash = computeInsightSourceHash({
      clients: context.clients, tasks: context.tasks, properties: context.properties,
      deals: context.deals, showings: context.showings, days: context.days,
    })
    try {
      await deps.insightCache.upsertAiInsightFromSucceededJob({
        userId: job.userId,
        scopeType: WEEKLY_REPORT_SCOPE_TYPE,
        insightType: WEEKLY_REPORT_INSIGHT_TYPE,
        sourceHash,
        content,
        summaryText,
        generatedByJobId: job.id,
      })
    } catch (err) {
      logger.error('[ai-runtime] weekly_report insight upsert failed', { jobId: job.id, error: err instanceof Error ? err.message : err })
      return { ok: false, errorCode: 'insight_write_failed', retryable: true }
    }

    // Small, sanitized job result (the full content lives in ai_insights).
    // providerUsage rides along so the worker's post-success finalizer can persist
    // the provider cost on the ledger row — the runner itself never charges.
    return {
      ok: true,
      result: {
        weeklyReport: true,
        scopeType: WEEKLY_REPORT_SCOPE_TYPE,
        insightType: WEEKLY_REPORT_INSIGHT_TYPE,
        range: { start: context.rangeStart, end: context.rangeEnd, days: context.days },
      },
      providerUsage,
    }
  }

  return { buildWeeklyReportContext, runWeeklyReportTask }
}

/** Default runner bound to the shared singletons (used by the production worker). */
export const weeklyReportRunner = createWeeklyReportRunner({
  requestClaudeJson,
  prisma: prisma as unknown as WeeklyReportPrismaLike,
  insightCache: aiInsightCache,
  assertProviderBudgetAvailable: () => aiRuntimeSafety.assertProviderBudgetAvailable(),
})
