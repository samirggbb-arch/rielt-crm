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
// Minimum trimmed length (chars) for the plaintext fallback to be considered a
// contentful report (WEEKLY-REPORT-PLAINTEXT-FALLBACK-1).
const MIN_PLAINTEXT_FALLBACK_LEN = 40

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
  // `errorMessage` is an OPTIONAL safe, content-free reason token (e.g.
  // `missing_required_field:summary`) — never raw provider output/prompt/PII.
  | { ok: false; errorCode: string; retryable: boolean; errorMessage?: string }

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
  // ── WEEKLY-REPORT-V2-PROMPT-QUALITY-1 — richer, realtor-specific business
  // fields. All ADDITIVE and backward-compatible: V1 cached reports simply have
  // empty arrays / undefined scalars here, and the frontend renderer falls back
  // to the V1 fields. The legacy `nextActions` is kept (derived from tomorrow+week
  // when the model only returned V2 keys) so old consumers still get actions.
  opportunities: string[]
  followUpNeeded: string[]
  tomorrowActions: string[]
  weekActions: string[]
  /** 0–100 activity/week score derived by the model from the counts; null if not provided. */
  weekScore: number | null
  /** true when the model judged there was not enough data to report. */
  insufficientData: boolean
  /** Short safe note / disclaimer (e.g. when data is insufficient). */
  note: string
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

/** Cap a string array (size + item length); drop non-strings + blanks. */
function safeList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((x) => typeof x === 'string')
    .map((x) => (x as string).trim().slice(0, MAX_LIST_ITEM))
    .filter((x) => x.length > 0)
    .slice(0, MAX_LIST)
}

/** First non-empty safeList among the provided values (V2/V1 key aliases). */
function firstList(...values: unknown[]): string[] {
  for (const v of values) {
    const list = safeList(v)
    if (list.length > 0) return list
  }
  return []
}

/** Clamp an optional 0–100 score; null when absent/invalid (WEEKLY-REPORT-V2). */
function safeScore(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return null
  return Math.max(0, Math.min(100, Math.round(n)))
}

/** Strip a leading BOM (U+FEFF) and trim. */
function stripBom(text: string): string {
  return (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).trim()
}

/**
 * Strip the FIRST markdown code fence wrapper (```json … ``` or ``` … ```) and
 * return its inner body. If there is no fence, returns the input unchanged. Only
 * the fence markers are removed — the content is left for the JSON scanner.
 */
function stripCodeFence(text: string): string {
  const fence = text.match(/```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)```/)
  return fence ? fence[1].trim() : text
}

/**
 * Scan `text` for ALL syntactically-balanced top-level `{...}` spans, in order,
 * respecting JSON string literals + escapes (so braces inside strings don't
 * confuse the matcher). This is what lets the parser skip a preamble that echoes
 * the schema (invalid JSON) and pick the first span that actually parses.
 */
function balancedJsonObjectCandidates(text: string): string[] {
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    const start = text.indexOf('{', i)
    if (start === -1) break
    let depth = 0
    let inString = false
    let escaped = false
    let end = -1
    for (let j = start; j < text.length; j++) {
      const ch = text[j]
      if (inString) {
        if (escaped) escaped = false
        else if (ch === '\\') escaped = true
        else if (ch === '"') inString = false
        continue
      }
      if (ch === '"') inString = true
      else if (ch === '{') depth++
      else if (ch === '}') {
        depth--
        if (depth === 0) { end = j; break }
      }
    }
    if (end === -1) break // unbalanced/truncated tail — no further complete object
    out.push(text.slice(start, end + 1))
    i = end + 1
  }
  return out
}

/**
 * Tolerantly extract a single JSON OBJECT from a real LLM response. Accepts:
 *   - an already-parsed object (returned as-is);
 *   - a plain JSON string;
 *   - markdown-fenced JSON (```json … ```);
 *   - prose before/after the JSON ("Here is the report: { … }");
 *   - a schema-echo preamble followed by the real object (skips the unparseable echo);
 *   - leading BOM / extra whitespace.
 * Rejects (with a SAFE, content-free reason): empty output, no JSON object,
 * unparseable JSON, a top-level array, or a non-object JSON value. NEVER returns
 * or logs the raw text.
 */
export function extractJsonObjectFromModelOutput(input: unknown): Record<string, unknown> {
  // Already an object (some transports may pre-parse) — accept objects, reject arrays.
  if (input !== null && typeof input === 'object') {
    if (Array.isArray(input)) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'top_level_array')
    return input as Record<string, unknown>
  }
  if (typeof input !== 'string') throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'empty_output')
  const cleaned = stripCodeFence(stripBom(input))
  if (!cleaned) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'empty_output')

  // 1) Whole-string parse first — the correct place to reject a TOP-LEVEL array
  // (an array embedded after prose is a different, ignorable thing).
  try {
    const whole = JSON.parse(cleaned)
    if (Array.isArray(whole)) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'top_level_array')
    if (whole !== null && typeof whole === 'object') return whole as Record<string, unknown>
    throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'not_an_object')
  } catch (err) {
    if (err instanceof AiTaskInvalidOutputError) throw err
    // Not whole-JSON (prose/fence/preamble wrapper) → fall through to the scanner.
  }

  // 2) Scan for the first balanced {...} span that parses to a plain object.
  const candidates = balancedJsonObjectCandidates(cleaned)
  if (candidates.length === 0) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'no_json_object')
  for (const candidate of candidates) {
    let parsed: unknown
    try { parsed = JSON.parse(candidate) } catch { continue }
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  }
  throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'invalid_json')
}

// ─── Plaintext fallback (WEEKLY-REPORT-PLAINTEXT-FALLBACK-1) ───────────────────────
// A real model sometimes returns a contentful PLAIN-TEXT weekly report instead of
// JSON. Rather than failing (no_json_object), accept the sanitized text as the
// report `summary` — but conservatively: reject empty / too-short / provider-error
// / HTML-error / secret-bearing output. The raw text is NEVER stored or logged
// beyond the sanitized, capped summary.

/** Heuristic: the output is an HTML error page, not a report. */
function looksLikeHtmlOutput(text: string): boolean {
  return /<!doctype\s+html|<html\b|<\/html>|<body\b|<head\b|<title\b/i.test(text)
}

/** Heuristic: the output is a provider/transport error or a model refusal, not a report. */
function looksLikeProviderErrorText(text: string): boolean {
  return (
    /\b(rate[ -]?limit|gateway timeout|bad gateway|service unavailable|internal server error|too many requests|request timed out|upstream (error|timeout))\b/i.test(text) ||
    /\b(unauthorized|forbidden|invalid api key|authentication failed)\b/i.test(text) ||
    /\b(i am unable to|i'm unable to|i cannot (process|complete|help)|i can'?t (process|complete|help)|as an ai language model)\b/i.test(text) ||
    /\bя не могу (обработать|выполнить|помочь|сформировать)\b/i.test(text)
  )
}

/** Heuristic: the output carries secret-like markers — never store it. */
function looksLikeSecretBearing(text: string): boolean {
  return /sk-ant-|-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|\bBearer\s+[A-Za-z0-9._-]{20,}|\bapi[_-]?key\b\s*[:=]/i.test(text)
}

/**
 * Build a weekly_report from a contentful PLAIN-TEXT provider response. Throws
 * AiTaskInvalidOutputError with a SAFE reason token when the text is not an
 * acceptable report (empty_output / output_too_short / provider_error_text /
 * html_output / unsafe_content). The sanitized text becomes `summary`; detail
 * arrays are empty. The raw text is never returned/stored beyond `summary`.
 */
export function buildWeeklyReportPlaintextFallback(raw: unknown): WeeklyReportContent {
  if (typeof raw !== 'string') throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'empty_output')
  const text = stripCodeFence(stripBom(raw)).trim()
  if (!text) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'empty_output')
  if (looksLikeHtmlOutput(text)) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'html_output')
  if (looksLikeProviderErrorText(text)) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'provider_error_text')
  if (looksLikeSecretBearing(text)) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'unsafe_content')
  if (text.length < MIN_PLAINTEXT_FALLBACK_LEN) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'output_too_short')
  // Contentful = enough real letters/digits, not just punctuation/markdown noise.
  const alnum = (text.match(/[\p{L}\p{N}]/gu) || []).length
  if (alnum < MIN_PLAINTEXT_FALLBACK_LEN) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'output_too_short')
  return {
    title: 'Еженедельный отчёт',
    summary: safeText(text, MAX_TEXT),
    highlights: [],
    risks: [],
    nextActions: [],
    metrics: {},
    opportunities: [],
    followUpNeeded: [],
    tomorrowActions: [],
    weekActions: [],
    weekScore: null,
    insufficientData: false,
    note: '',
  }
}

/**
 * Extract + strictly validate + safely normalize a weekly_report provider
 * response into structured content. Throws AiTaskInvalidOutputError (with a safe
 * reason) when the required `summary` is absent. Optional arrays default to [],
 * strings are trimmed/capped, array lengths are capped — total schema mismatch is
 * never silently accepted.
 *
 * Plaintext fallback: when the provider returns NO JSON object at all (the model
 * answered in prose), accept a contentful plain-text report as the `summary`
 * instead of failing. Any OTHER JSON failure (invalid_json / top_level_array /
 * not_an_object / missing_required_field) is still a hard, uncharged failure.
 */
export function parseWeeklyReportProviderOutput(raw: unknown): WeeklyReportContent {
  let obj: Record<string, unknown>
  try {
    obj = extractJsonObjectFromModelOutput(raw)
  } catch (err) {
    if (err instanceof AiTaskInvalidOutputError && err.reason === 'no_json_object') {
      return buildWeeklyReportPlaintextFallback(raw) // throws a safe reason if not acceptable
    }
    throw err
  }
  const title = safeText(obj['title'], 200) || 'Еженедельный отчёт'
  const summary = safeText(obj['summary'])
  if (!summary) throw new AiTaskInvalidOutputError(WEEKLY_REPORT_TASK_TYPE, 'missing_required_field:summary')
  const metrics = obj['metrics'] && typeof obj['metrics'] === 'object' && !Array.isArray(obj['metrics'])
    ? (obj['metrics'] as Record<string, unknown>)
    : {}
  // V2 (WEEKLY-REPORT-V2-PROMPT-QUALITY-1): accept the richer business keys while
  // staying fully back-compatible with V1 (highlights/risks/nextActions). Aliases
  // are tolerated (keyFindings → highlights, forgottenClients → followUpNeeded).
  const highlights = firstList(obj['highlights'], obj['keyFindings'])
  const tomorrowActions = safeList(obj['tomorrowActions'])
  const weekActions = safeList(obj['weekActions'])
  // Keep the legacy `nextActions` populated: prefer the model's own value, else
  // derive it from the V2 action lists so old consumers/renderers still get items.
  const nextActions = firstList(obj['nextActions'], [...tomorrowActions, ...weekActions])
  return {
    title,
    summary,
    highlights,
    risks: safeList(obj['risks']),
    nextActions,
    metrics,
    opportunities: safeList(obj['opportunities']),
    followUpNeeded: firstList(obj['followUpNeeded'], obj['forgottenClients']),
    tomorrowActions,
    weekActions,
    weekScore: safeScore(obj['weekScore'] ?? obj['activityScore']),
    insufficientData: obj['insufficientData'] === true,
    note: safeText(obj['note'] ?? obj['disclaimer'], MAX_LIST_ITEM),
  }
}

/**
 * Back-compat wrapper (kept for existing callers/tests) — delegates to the
 * tolerant `parseWeeklyReportProviderOutput`.
 */
export function parseWeeklyReportResult(rawText: string): WeeklyReportContent {
  return parseWeeklyReportProviderOutput(rawText)
}

/**
 * Build the (bounded, PII-free) weekly_report prompt — WEEKLY-REPORT-V2-PROMPT-QUALITY-1.
 *
 * The provider receives ONLY aggregate COUNTS (no client/deal names, notes,
 * phones, prices, or raw rows), so it physically cannot name a client — the
 * prompt makes that explicit and forbids inventing data. The report is framed
 * as a realtor's action-oriented weekly digest answering: where am I losing
 * deals, who did I forget, what should I do tomorrow, where is the money.
 *
 * Output stays a single JSON object. The schema is a SUPERSET of V1
 * (title/summary/highlights/risks/nextActions/metrics still present), so the
 * V1 parser/renderer and old cached reports remain valid.
 */
export function buildWeeklyReportPrompt(context: WeeklyReportContext): { systemPrompt: string; userPrompt: string } {
  const systemPrompt =
    'Ты — ассистент риелтора в CRM. По агрегированным ЧИСЛОВЫМ метрикам за период составь краткий, ' +
    'практичный еженедельный отчёт, который отвечает риелтору на вопросы: где теряются сделки, ' +
    'кого забыли (нет follow-up), что просрочено, где деньги и что сделать завтра с наибольшим эффектом. ' +
    'ВЕРНИ ТОЛЬКО ОДИН JSON-ОБЪЕКТ и НИЧЕГО больше: без markdown, без ``` код-блоков, без текста до или после JSON. ' +
    'Точная схема верхнего уровня: ' +
    '{"title":string,"summary":string,"weekScore":number,"highlights":string[],"risks":string[],' +
    '"opportunities":string[],"followUpNeeded":string[],"tomorrowActions":string[],"weekActions":string[],' +
    '"metrics":object,"insufficientData":boolean,"note":string}. ' +
    'Правила: title и summary — непустые строки (summary: 1–2 предложения — итог недели и где деньги/риск). ' +
    'highlights/risks/opportunities/followUpNeeded/tomorrowActions/weekActions — ВСЕГДА массивы строк (пустой [], если нечего сказать); ' +
    'каждый пункт — короткое конкретное действие или наблюдение, без «воды» и мотивационных фраз. ' +
    'weekScore — целое 0–100 (оценка активности недели по метрикам); metrics — объект с числами. ' +
    'tomorrowActions — 1–5 действий с наибольшим эффектом на завтра; weekActions — план на неделю. ' +
    'Используй ТОЛЬКО предоставленные числа. НЕ придумывай клиентов, объекты, цены, задачи или события и НЕ называй имён ' +
    '(в данных их нет — пиши на основе чисел, например «N клиентов без обновления — проверьте их»). ' +
    'Если данных почти нет (все метрики около нуля) — поставь insufficientData=true, кратко объясни в note и не выдумывай выводы. ' +
    'Пиши по-русски, кратко и по делу.'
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

    // 3) Tolerant extract + strict validate (invalid output → retryable, no charge).
    // Only the SAFE reason token is logged/returned — never the raw provider output.
    let parsed: WeeklyReportContent
    try {
      parsed = parseWeeklyReportProviderOutput(rawText)
    } catch (err) {
      const reason = err instanceof AiTaskInvalidOutputError ? err.reason : 'invalid_provider_output'
      logger.error('[ai-runtime] weekly_report invalid provider output', { jobId: job.id, reason })
      await markInsightFailed(job, 'invalid_provider_output')
      return { ok: false, errorCode: 'invalid_provider_output', errorMessage: reason, retryable: true }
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
