import assert from 'node:assert/strict'
import { test } from 'node:test'

// AI-RUNTIME-WEEKLY-REPORT-RUNNER-1 — first real async AI task.
// No live DB and NO real provider: a fake requestClaudeJson + fake prisma counts
// + fake insight cache (DI) drive the real runner; a fake adapter + spies drive
// the worker dispatch + charge-on-success wiring. Proves the provider is called
// once on success, the insight is cached, charging happens ONLY after success,
// and failures never charge.

import {
  computeWeeklyReportRange,
  parseWeeklyReportResult,
  parseWeeklyReportProviderOutput,
  extractJsonObjectFromModelOutput,
  buildWeeklyReportPrompt,
  createWeeklyReportRunner,
  WEEKLY_REPORT_TASK_TYPE,
  WEEKLY_REPORT_SCOPE_TYPE,
  type WeeklyReportContext,
} from '../src/services/ai-runtime/tasks/weekly-report-runner'
import { AiTaskInvalidOutputError } from '../src/services/ai-runtime/errors'
import { ProviderUnavailableError } from '../src/services/claude.service'
import { AiProviderBudgetExceededError } from '../src/services/ai-runtime'
import { runOneAiRuntimeTick, WORKER_SKELETON_ECHO } from '../src/services/ai-runtime/worker-skeleton'

// ── pure helpers ─────────────────────────────────────────────────────────────

test('computeWeeklyReportRange defaults to 7 days and bounds rangeDays', () => {
  const now = new Date('2026-06-10T12:00:00Z')
  assert.equal(computeWeeklyReportRange(undefined, now).days, 7)
  assert.equal(computeWeeklyReportRange({ rangeDays: 30 }, now).days, 30)
  assert.equal(computeWeeklyReportRange({ rangeDays: 9999 }, now).days, 92) // capped
  assert.equal(computeWeeklyReportRange({ rangeDays: 0 }, now).days, 1) // floored
  const r = computeWeeklyReportRange({ rangeDays: 7 }, now)
  assert.equal(Math.round((r.end.getTime() - r.start.getTime()) / 86_400_000), 7)
})

test('parseWeeklyReportResult parses valid JSON and sanitizes; throws on invalid/missing summary', () => {
  const ok = parseWeeklyReportResult('prefix {"title":"T","summary":"S","highlights":["a","b"],"risks":[],"nextActions":["c"],"metrics":{"x":1}} suffix')
  assert.equal(ok.title, 'T')
  assert.equal(ok.summary, 'S')
  assert.deepEqual(ok.highlights, ['a', 'b'])
  assert.deepEqual(ok.metrics, { x: 1 })
  assert.throws(() => parseWeeklyReportResult('not json at all'))
  assert.throws(() => parseWeeklyReportResult('{"title":"T"}')) // missing summary
})

// ── OUTPUT-HARDENING-1: tolerant extraction of real LLM wrappers ────────────────

const WR_OK = '{"title":"Неделя","summary":"Итоги недели","highlights":["x"],"risks":[],"nextActions":["y"],"metrics":{"clients":3}}'

test('hardening: fenced ```json output parses and validates', () => {
  const out = parseWeeklyReportProviderOutput('```json\n' + WR_OK + '\n```')
  assert.equal(out.summary, 'Итоги недели')
  assert.deepEqual(out.highlights, ['x'])
})

test('hardening: prose before/after the JSON parses (preamble + trailer)', () => {
  const out = parseWeeklyReportProviderOutput('Вот ваш отчёт: ' + WR_OK + '\nНадеюсь, помог!')
  assert.equal(out.title, 'Неделя')
})

test('hardening: schema-echo preamble (the real smoke failure mode) skips the invalid echo and parses the real object', () => {
  // The model echoes the schema example ("string"/"string[]" — invalid JSON), THEN the real
  // object. The naive first-{/last-} spliced both and failed (this was the staging failure).
  // The scanner skips the unparseable echo and returns the first span that parses.
  const schemaEcho = '{"title":string,"summary":string,"highlights":string[]}'
  const out = parseWeeklyReportProviderOutput('Формат: ' + schemaEcho + ' Отчёт: ' + WR_OK)
  assert.equal(out.summary, 'Итоги недели')
  assert.equal(out.title, 'Неделя')
})

test('hardening: already-parsed object input is accepted', () => {
  const obj = JSON.parse(WR_OK)
  const out = parseWeeklyReportProviderOutput(obj)
  assert.equal(out.summary, 'Итоги недели')
})

test('hardening: BOM + leading whitespace parses', () => {
  const out = parseWeeklyReportProviderOutput('﻿\n   ' + WR_OK)
  assert.equal(out.title, 'Неделя')
})

test('hardening: extractor rejects with SAFE reason tokens (no raw content)', () => {
  const cases: Array<[unknown, string]> = [
    ['', 'empty_output'],
    ['no json here at all', 'no_json_object'],
    ['[1,2,3]', 'top_level_array'],
    [['a'], 'top_level_array'],
    [42, 'empty_output'],
  ]
  for (const [input, reason] of cases) {
    try {
      extractJsonObjectFromModelOutput(input)
      assert.fail(`expected throw for ${JSON.stringify(input)}`)
    } catch (err) {
      assert.ok(err instanceof AiTaskInvalidOutputError)
      assert.equal((err as AiTaskInvalidOutputError).reason, reason)
    }
  }
})

test('hardening: invalid JSON object → invalid_json reason', () => {
  try {
    parseWeeklyReportProviderOutput('{ this is not: valid json }')
    assert.fail('expected throw')
  } catch (err) {
    assert.ok(err instanceof AiTaskInvalidOutputError)
    assert.equal((err as AiTaskInvalidOutputError).reason, 'invalid_json')
  }
})

test('hardening: missing summary → missing_required_field:summary reason', () => {
  try {
    parseWeeklyReportProviderOutput('{"title":"T","highlights":[]}')
    assert.fail('expected throw')
  } catch (err) {
    assert.ok(err instanceof AiTaskInvalidOutputError)
    assert.equal((err as AiTaskInvalidOutputError).reason, 'missing_required_field:summary')
  }
})

test('hardening: top-level array → top_level_array reason (object expected)', () => {
  try {
    parseWeeklyReportProviderOutput('[{"summary":"x"}]')
    assert.fail('expected throw')
  } catch (err) {
    assert.ok(err instanceof AiTaskInvalidOutputError)
    assert.equal((err as AiTaskInvalidOutputError).reason, 'top_level_array')
  }
})

// ── PLAINTEXT-FALLBACK-1: contentful plain-text report (no JSON) is accepted ─────

const PLAINTEXT_REPORT =
  'За прошедшую неделю команда добавила пять новых клиентов и закрыла две сделки. ' +
  'Рекомендуется сосредоточиться на показах объектов и обновлении задач.'

test('fallback: contentful plain-text (no JSON object) → summary set, empty detail arrays', () => {
  const out = parseWeeklyReportProviderOutput(PLAINTEXT_REPORT)
  assert.ok(out.summary.startsWith('За прошедшую неделю'))
  assert.deepEqual(out.highlights, [])
  assert.deepEqual(out.risks, [])
  assert.deepEqual(out.nextActions, [])
  assert.equal(out.title, 'Еженедельный отчёт')
})

test('fallback: plain-text wrapped in a markdown fence is accepted (fence stripped)', () => {
  const out = parseWeeklyReportProviderOutput('```\n' + PLAINTEXT_REPORT + '\n```')
  assert.ok(out.summary.startsWith('За прошедшую неделю'))
})

test('fallback: summary is capped to MAX_TEXT (2000) and never carries more', () => {
  const huge = 'Отчёт. ' + 'а'.repeat(5000)
  const out = parseWeeklyReportProviderOutput(huge)
  assert.ok(out.summary.length <= 2000)
})

test('fallback: empty string → empty_output (no charge)', () => {
  assert.throws(() => parseWeeklyReportProviderOutput(''), (e) => e instanceof AiTaskInvalidOutputError && e.reason === 'empty_output')
})

test('fallback: too-short text → output_too_short (no charge)', () => {
  assert.throws(() => parseWeeklyReportProviderOutput('короткий текст'), (e) => e instanceof AiTaskInvalidOutputError && e.reason === 'output_too_short')
})

test('fallback: HTML error page → html_output (no charge)', () => {
  const html = '<!doctype html><html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>'
  assert.throws(() => parseWeeklyReportProviderOutput(html), (e) => e instanceof AiTaskInvalidOutputError && e.reason === 'html_output')
})

test('fallback: provider/transport error text → provider_error_text (no charge)', () => {
  const err = 'Error: upstream timeout while contacting the model gateway. Please try again later, the service is unavailable.'
  assert.throws(() => parseWeeklyReportProviderOutput(err), (e) => e instanceof AiTaskInvalidOutputError && e.reason === 'provider_error_text')
})

test('fallback: model refusal text → provider_error_text (no charge)', () => {
  const refusal = 'I am unable to process this request as an AI language model, please provide more context about the report.'
  assert.throws(() => parseWeeklyReportProviderOutput(refusal), (e) => e instanceof AiTaskInvalidOutputError && e.reason === 'provider_error_text')
})

test('fallback: secret-bearing text → unsafe_content (never stored)', () => {
  const leaky = 'Отчёт за неделю готов, детали по ключу api_key=sk-ant-abc123 в системе мониторинга команды риелторов.'
  assert.throws(() => parseWeeklyReportProviderOutput(leaky), (e) => e instanceof AiTaskInvalidOutputError && e.reason === 'unsafe_content')
})

test('fallback: JSON path is UNCHANGED — valid JSON never triggers the fallback', () => {
  const out = parseWeeklyReportProviderOutput('{"title":"T","summary":"S настоящий отчёт","highlights":["a"],"risks":[],"nextActions":[],"metrics":{}}')
  assert.equal(out.summary, 'S настоящий отчёт')
  assert.deepEqual(out.highlights, ['a']) // JSON details preserved, not emptied by fallback
})

test('fallback: malformed JSON (has braces) still fails hard — NOT treated as plaintext', () => {
  // Has a brace span that does not parse → invalid_json (the fallback only triggers on no_json_object).
  assert.throws(() => parseWeeklyReportProviderOutput('Отчёт { this : is broken json } и далее по тексту много слов'),
    (e) => e instanceof AiTaskInvalidOutputError && e.reason === 'invalid_json')
})

test('buildWeeklyReportPrompt sends aggregate COUNTS only — no PII tokens', () => {
  const ctx: WeeklyReportContext = {
    rangeStart: '2026-06-03', rangeEnd: '2026-06-10', days: 7,
    clients: { created: 3, updated: 5 }, tasks: { created: 4, completed: 2, overdue: 1 },
    properties: { created: 1, updated: 0 }, deals: { created: 2, closed: 1 }, showings: { scheduled: 6 },
  }
  const { systemPrompt, userPrompt } = buildWeeklyReportPrompt(ctx)
  assert.match(userPrompt, /"created":3/)
  assert.ok(systemPrompt.length > 0)
  for (const pii of ['phone', 'email', 'fullName', 'notes', '@']) {
    assert.ok(!userPrompt.includes(pii), `prompt must not carry ${pii}`)
  }
})

// ── DI runner ────────────────────────────────────────────────────────────────

const VALID_JSON = '{"title":"Неделя","summary":"Итоги","highlights":["x"],"risks":[],"nextActions":["y"],"metrics":{"clients":3}}'

function makeRunnerDeps(opts: { providerText?: string; providerThrows?: Error; budgetThrows?: Error; providerCostUsd?: number; omitCost?: boolean } = {}) {
  const calls = { provider: 0, upsert: [] as Array<Record<string, unknown>>, failed: [] as Array<Record<string, unknown>>, counts: 0, budget: 0 }
  const prisma = {
    client: { count: async () => { calls.counts++; return 3 } },
    dealTask: { count: async () => { calls.counts++; return 4 } },
    property: { count: async () => { calls.counts++; return 1 } },
    deal: { count: async () => { calls.counts++; return 2 } },
    dealShowing: { count: async () => { calls.counts++; return 6 } },
  }
  const requestClaudeJson = async () => {
    calls.provider++
    if (opts.providerThrows) throw opts.providerThrows
    // omitCost mimics a legacy/minimal transport that returns only { text, model }.
    if (opts.omitCost) return { text: opts.providerText ?? VALID_JSON, model: 'test-model' }
    return {
      text: opts.providerText ?? VALID_JSON,
      model: 'test-model',
      providerCostUsd: opts.providerCostUsd ?? 0.0042,
      providerCostRub: 0.4,
      inputTokens: 120,
      outputTokens: 60,
      durationMs: 90,
    }
  }
  const insightCache = {
    upsertAiInsightFromSucceededJob: async (input: Record<string, unknown>) => {
      calls.upsert.push(input)
      return {} as never
    },
    markAiInsightFailed: async (input: Record<string, unknown>) => {
      calls.failed.push(input)
      return {} as never
    },
  }
  const assertProviderBudgetAvailable = async () => {
    calls.budget++
    if (opts.budgetThrows) throw opts.budgetThrows
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const runner = createWeeklyReportRunner({ requestClaudeJson, prisma: prisma as any, insightCache: insightCache as any, assertProviderBudgetAvailable })
  return { runner, calls }
}

const JOB = { id: 'job_1', userId: 'u1', taskType: WEEKLY_REPORT_TASK_TYPE, payload: { rangeDays: 7 } }

test('runner success: provider called once, insight cached (dashboard/weekly_report + jobId), ok result', async () => {
  const { runner, calls } = makeRunnerDeps()
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, true)
  assert.equal(calls.provider, 1)
  assert.equal(calls.upsert.length, 1)
  assert.equal(calls.upsert[0].scopeType, WEEKLY_REPORT_SCOPE_TYPE)
  assert.equal(calls.upsert[0].insightType, 'weekly_report')
  assert.equal(calls.upsert[0].generatedByJobId, 'job_1')
  assert.ok(typeof calls.upsert[0].sourceHash === 'string')
  assert.ok(calls.counts >= 5) // bounded aggregate counts only
  // providerUsage rides the success result so the worker can persist provider cost.
  const usage = (res as { providerUsage?: { providerCostUsd: number | null; model?: string } }).providerUsage
  assert.ok(usage, 'success result carries providerUsage')
  assert.equal(usage!.providerCostUsd, 0.0042)
  assert.equal(usage!.model, 'test-model')
})

test('runner success with a minimal transport (no cost fields) → providerUsage cost is null, still ok', async () => {
  const { runner } = makeRunnerDeps({ omitCost: true })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, true)
  const usage = (res as { providerUsage?: { providerCostUsd: number | null } }).providerUsage
  assert.ok(usage, 'providerUsage present even when the transport omits cost')
  assert.equal(usage!.providerCostUsd, null)
})

test('runner provider failure: retryable, NO insight write (so nothing to charge)', async () => {
  const { runner, calls } = makeRunnerDeps({ providerThrows: new ProviderUnavailableError('down') })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, false)
  assert.equal((res as { errorCode: string }).errorCode, 'provider_unavailable')
  assert.equal((res as { retryable: boolean }).retryable, true)
  assert.equal(calls.upsert.length, 0)
})

test('runner invalid provider output: safe failure, NO insight write, safe errorMessage reason, insight FAILED', async () => {
  // 'totally not json' has no JSON object AND is too short to be a plaintext report
  // → the plaintext fallback rejects it as output_too_short (still safe + uncharged).
  const { runner, calls } = makeRunnerDeps({ providerText: 'totally not json' })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, false)
  assert.equal((res as { errorCode: string }).errorCode, 'invalid_provider_output')
  // Safe, content-free reason token threaded for ops/admin — never raw output.
  assert.equal((res as { errorMessage?: string }).errorMessage, 'output_too_short')
  assert.equal(calls.upsert.length, 0)
  assert.equal(calls.failed.length, 1, 'insight marked FAILED')
  assert.equal(calls.failed[0].errorCode, 'invalid_provider_output')
})

test('runner success on FENCED + prose provider output (real LLM wrapper) → ok, insight cached, providerUsage threads', async () => {
  const fenced = '```json\n' + VALID_JSON + '\n```'
  const { runner, calls } = makeRunnerDeps({ providerText: 'Вот отчёт:\n' + fenced + '\nГотово.' })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, true)
  assert.equal(calls.provider, 1)
  assert.equal(calls.upsert.length, 1)
  const usage = (res as { providerUsage?: { providerCostUsd: number | null } }).providerUsage
  assert.equal(usage!.providerCostUsd, 0.0042)
})

test('runner invalid output (missing summary) → FAILED with missing_required_field:summary, no charge path', async () => {
  const { runner, calls } = makeRunnerDeps({ providerText: '{"title":"T","highlights":[]}' })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, false)
  assert.equal((res as { errorMessage?: string }).errorMessage, 'missing_required_field:summary')
  assert.equal(calls.upsert.length, 0) // no READY insight → nothing to charge
})

test('runner PLAINTEXT fallback success: contentful prose (no JSON) → ok, insight cached, providerUsage threads (charge path runs)', async () => {
  const plaintext = 'За неделю добавлено пять клиентов, закрыто две сделки; рекомендуется усилить показы объектов и обновить задачи.'
  const { runner, calls } = makeRunnerDeps({ providerText: plaintext })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, true)
  assert.equal(calls.provider, 1)
  assert.equal(calls.upsert.length, 1) // READY insight cached → worker will charge once
  // providerCostUsd still threads on a fallback success.
  const usage = (res as { providerUsage?: { providerCostUsd: number | null } }).providerUsage
  assert.equal(usage!.providerCostUsd, 0.0042)
})

test('runner PLAINTEXT fallback reject (HTML error page) → FAILED, safe reason, no insight, insight FAILED', async () => {
  const html = '<!doctype html><html><head><title>502 Bad Gateway</title></head><body>err</body></html>'
  const { runner, calls } = makeRunnerDeps({ providerText: html })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, false)
  assert.equal((res as { errorCode: string }).errorCode, 'invalid_provider_output')
  assert.equal((res as { errorMessage?: string }).errorMessage, 'html_output')
  assert.equal(calls.upsert.length, 0) // no READY insight → nothing to charge
  assert.equal(calls.failed.length, 1) // insight marked FAILED
})

test('runner provider budget exceeded: blocks BEFORE provider call, no charge, no READY insight, marks FAILED', async () => {
  const { runner, calls } = makeRunnerDeps({ budgetThrows: new AiProviderBudgetExceededError('daily_exceeded') })
  const res = await runner.runWeeklyReportTask(JOB)
  assert.equal(res.ok, false)
  assert.equal((res as { errorCode: string }).errorCode, 'AI_PROVIDER_BUDGET_EXCEEDED')
  assert.equal((res as { retryable: boolean }).retryable, false)
  assert.equal(calls.budget, 1)
  assert.equal(calls.provider, 0, 'provider must NOT be called when budget is exceeded')
  assert.equal(calls.upsert.length, 0, 'no READY insight on budget block')
  assert.equal(calls.failed.length, 1, 'insight marked FAILED so the dashboard reflects it')
  assert.equal(calls.failed[0].errorCode, 'AI_PROVIDER_BUDGET_EXCEEDED')
})

// ── worker dispatch + charge-on-success wiring ───────────────────────────────────

interface FakeJob { id: string; userId: string; taskType: string; payload: unknown; attemptsCount: number }
function makeFakeAdapter(job: FakeJob | null) {
  const calls: string[] = []
  let claimed = false
  return {
    calls,
    async claimNextAiJob() { if (claimed || !job) return null; claimed = true; return job },
    async createAiJobAttempt() { calls.push('createAiJobAttempt'); return { id: 'att_1' } },
    async finishAiJobAttempt() { calls.push('finishAiJobAttempt') },
    async markJobSucceeded() { calls.push('markJobSucceeded') },
    async markJobFailedOrRetrying() { calls.push('markJobFailedOrRetrying') },
  }
}
const TICK = { lockedBy: 'w1', leaseMs: 60_000 }

test('worker: invalid-output failure forwards the SAFE errorMessage reason to the adapter (no charge)', async () => {
  const failCalls: Array<{ errorCode?: string; errorMessage?: string }> = []
  const adapter = {
    calls: [] as string[],
    _claimed: false,
    async claimNextAiJob() { if (this._claimed) return null; this._claimed = true; return { id: 'jx', userId: 'u1', taskType: WEEKLY_REPORT_TASK_TYPE, payload: {}, attemptsCount: 2 } },
    async createAiJobAttempt() { return { id: 'att_x' } },
    async finishAiJobAttempt(input: { errorCode?: string; errorMessage?: string }) { failCalls.push({ errorCode: input.errorCode, errorMessage: input.errorMessage }) },
    async markJobSucceeded() { /* unused */ },
    async markJobFailedOrRetrying(input: { errorCode?: string; errorMessage?: string }) { failCalls.push({ errorCode: input.errorCode, errorMessage: input.errorMessage }) },
  }
  const charged: string[] = []
  const res = await runOneAiRuntimeTick(adapter as never, {
    ...TICK,
    runWeeklyReport: async () => ({ ok: false, errorCode: 'invalid_provider_output', errorMessage: 'invalid_json', retryable: true }),
    chargeOnSuccess: async (id) => { charged.push(id) },
  })
  assert.equal(res.status, 'retrying')
  assert.equal(charged.length, 0) // no charge on failure
  assert.ok(failCalls.length >= 1)
  for (const c of failCalls) {
    assert.equal(c.errorCode, 'invalid_provider_output')
    assert.equal(c.errorMessage, 'invalid_json') // safe reason token forwarded
  }
})

test('worker: weekly_report success → markJobSucceeded then charge finalizer called once', async () => {
  const adapter = makeFakeAdapter({ id: 'j1', userId: 'u1', taskType: WEEKLY_REPORT_TASK_TYPE, payload: {}, attemptsCount: 0 })
  const charged: string[] = []
  const res = await runOneAiRuntimeTick(adapter as never, {
    ...TICK,
    runWeeklyReport: async () => ({ ok: true, result: { weeklyReport: true } }),
    chargeOnSuccess: async (jobId) => { charged.push(jobId) },
  })
  assert.equal(res.status, 'succeeded')
  assert.ok(adapter.calls.includes('markJobSucceeded'))
  assert.deepEqual(charged, ['j1']) // charged exactly once, after success
})

test('worker: weekly_report success forwards providerUsage (provider cost) to the charge finalizer', async () => {
  const adapter = makeFakeAdapter({ id: 'j1', userId: 'u1', taskType: WEEKLY_REPORT_TASK_TYPE, payload: {}, attemptsCount: 0 })
  const charged: Array<{ jobId: string; usage: unknown }> = []
  const res = await runOneAiRuntimeTick(adapter as never, {
    ...TICK,
    runWeeklyReport: async () => ({
      ok: true,
      result: { weeklyReport: true },
      providerUsage: { providerCostUsd: 0.0071, providerCostRub: 0.6, model: 'claude-x', inputTokens: 10, outputTokens: 5, durationMs: 12 },
    }),
    chargeOnSuccess: async (jobId, usage) => { charged.push({ jobId, usage }) },
  })
  assert.equal(res.status, 'succeeded')
  assert.equal(charged.length, 1)
  assert.equal(charged[0].jobId, 'j1')
  assert.equal((charged[0].usage as { providerCostUsd: number }).providerCostUsd, 0.0071)
})

test('worker: weekly_report failure → markJobFailedOrRetrying and charge finalizer NEVER called', async () => {
  const adapter = makeFakeAdapter({ id: 'j2', userId: 'u1', taskType: WEEKLY_REPORT_TASK_TYPE, payload: {}, attemptsCount: 0 })
  const charged: string[] = []
  const res = await runOneAiRuntimeTick(adapter as never, {
    ...TICK,
    runWeeklyReport: async () => ({ ok: false, errorCode: 'provider_unavailable', retryable: true }),
    chargeOnSuccess: async (jobId) => { charged.push(jobId) },
  })
  assert.equal(res.status, 'retrying')
  assert.ok(adapter.calls.includes('markJobFailedOrRetrying'))
  assert.ok(!adapter.calls.includes('markJobSucceeded'))
  assert.equal(charged.length, 0) // no charge on failure
})

test('worker: weekly_report with NO runner injected stays unsupported (never succeeds, never charges)', async () => {
  const adapter = makeFakeAdapter({ id: 'j3', userId: 'u1', taskType: WEEKLY_REPORT_TASK_TYPE, payload: {}, attemptsCount: 0 })
  const charged: string[] = []
  const res = await runOneAiRuntimeTick(adapter as never, { ...TICK, chargeOnSuccess: async (id) => { charged.push(id) } })
  assert.equal(res.status, 'failed')
  assert.ok(!adapter.calls.includes('markJobSucceeded'))
  assert.equal(charged.length, 0)
})

test('worker: echo unchanged — succeeds; charge finalizer invoked with NO provider cost (billing skips non-billable)', async () => {
  const adapter = makeFakeAdapter({ id: 'j4', userId: 'u1', taskType: WORKER_SKELETON_ECHO, payload: { a: 1 }, attemptsCount: 0 })
  const charged: Array<{ id: string; usage: unknown }> = []
  const res = await runOneAiRuntimeTick(adapter as never, { ...TICK, chargeOnSuccess: async (id, usage) => { charged.push({ id, usage }) } })
  assert.equal(res.status, 'succeeded')
  assert.equal(charged.length, 1)
  assert.equal(charged[0].id, 'j4') // finalizer called; real billing no-ops for non-billable echo
  assert.equal(charged[0].usage, undefined) // echo carries no provider cost
})

// ── WEEKLY-REPORT-V2-PROMPT-QUALITY-1 — richer business structure (backward-compatible) ──

test('V2: parses the richer business fields (opportunities/followUp/tomorrow/week/score/note)', () => {
  const v2 = JSON.stringify({
    title: 'Неделя', summary: 'Итог: 1 сделка закрыта, 2 в работе.',
    weekScore: 72,
    highlights: ['2 сделки созданы'], risks: ['1 задача просрочена'],
    opportunities: ['6 показов — дожать до офферов'],
    followUpNeeded: ['5 клиентов без обновления'],
    tomorrowActions: ['Закрыть просроченную задачу'], weekActions: ['Прозвонить тёплых клиентов'],
    metrics: { deals: 2 }, insufficientData: false, note: '',
  })
  const out = parseWeeklyReportProviderOutput(v2)
  assert.equal(out.weekScore, 72)
  assert.deepEqual(out.opportunities, ['6 показов — дожать до офферов'])
  assert.deepEqual(out.followUpNeeded, ['5 клиентов без обновления'])
  assert.deepEqual(out.tomorrowActions, ['Закрыть просроченную задачу'])
  assert.deepEqual(out.weekActions, ['Прозвонить тёплых клиентов'])
  // Legacy nextActions is derived from tomorrow+week when the model omits it.
  assert.deepEqual(out.nextActions, ['Закрыть просроченную задачу', 'Прозвонить тёплых клиентов'])
  assert.equal(out.insufficientData, false)
})

test('V2: tolerates aliases (keyFindings→highlights, forgottenClients→followUp, activityScore→weekScore)', () => {
  const aliased = JSON.stringify({
    title: 'T', summary: 'S настоящий отчёт',
    keyFindings: ['важное'], forgottenClients: ['3 клиента'], activityScore: 40,
  })
  const out = parseWeeklyReportProviderOutput(aliased)
  assert.deepEqual(out.highlights, ['важное'])
  assert.deepEqual(out.followUpNeeded, ['3 клиента'])
  assert.equal(out.weekScore, 40)
})

test('V2: weekScore is clamped to 0–100 (or null when not a number)', () => {
  const mk = (score: unknown) => parseWeeklyReportProviderOutput(JSON.stringify({ title: 'T', summary: 'достаточно длинный текст итога недели', weekScore: score }))
  assert.equal(mk(150).weekScore, 100)
  assert.equal(mk(-5).weekScore, 0)
  assert.equal(mk(73.6).weekScore, 74)
  assert.equal(mk('не число').weekScore, null)
  assert.equal(mk(undefined).weekScore, null)
})

test('V2: insufficient-data response is accepted (flag + note, empty lists)', () => {
  const out = parseWeeklyReportProviderOutput(JSON.stringify({
    title: 'Мало данных', summary: 'За неделю активности почти не было.',
    insufficientData: true, note: 'Недостаточно данных для выводов.',
    highlights: [], risks: [], opportunities: [], followUpNeeded: [], tomorrowActions: [], weekActions: [], metrics: {},
  }))
  assert.equal(out.insufficientData, true)
  assert.equal(out.note, 'Недостаточно данных для выводов.')
  assert.deepEqual(out.tomorrowActions, [])
})

test('V1 BACK-COMPAT: old structured report still parses; V2 fields default empty/null', () => {
  const v1 = '{"title":"Неделя","summary":"Итоги","highlights":["x"],"risks":[],"nextActions":["y"],"metrics":{"clients":3}}'
  const out = parseWeeklyReportProviderOutput(v1)
  assert.deepEqual(out.highlights, ['x'])
  assert.deepEqual(out.nextActions, ['y']) // model's own nextActions preserved (not overwritten by derivation)
  assert.deepEqual(out.opportunities, [])
  assert.deepEqual(out.followUpNeeded, [])
  assert.deepEqual(out.tomorrowActions, [])
  assert.deepEqual(out.weekActions, [])
  assert.equal(out.weekScore, null)
  assert.equal(out.insufficientData, false)
})

test('V2: plaintext fallback still works and yields empty V2 arrays', () => {
  const text = 'Итоги недели: закрыта одна сделка, две в работе, одна задача просрочена — стоит дожать клиентов.'
  const out = parseWeeklyReportProviderOutput(text)
  assert.ok(out.summary.includes('Итоги недели'))
  assert.deepEqual(out.highlights, [])
  assert.deepEqual(out.opportunities, [])
  assert.deepEqual(out.tomorrowActions, [])
  assert.equal(out.weekScore, null)
})

test('V2 prompt: instructs realtor-specific, JSON-only, no-invention, action-oriented; counts only (no PII)', () => {
  const ctx: WeeklyReportContext = {
    rangeStart: '2026-06-03', rangeEnd: '2026-06-10', days: 7,
    clients: { created: 3, updated: 5 }, tasks: { created: 4, completed: 2, overdue: 1 },
    properties: { created: 1, updated: 0 }, deals: { created: 2, closed: 1 }, showings: { scheduled: 6 },
  }
  const { systemPrompt, userPrompt } = buildWeeklyReportPrompt(ctx)
  assert.match(userPrompt, /"created":3/)
  for (const pii of ['phone', 'email', 'fullName', 'notes', '@']) {
    assert.ok(!userPrompt.includes(pii), `prompt must not carry ${pii}`)
  }
  // V2 schema keys + safety rules present in the system prompt.
  for (const key of ['tomorrowActions', 'weekActions', 'opportunities', 'followUpNeeded', 'weekScore', 'insufficientData']) {
    assert.ok(systemPrompt.includes(key), `system prompt declares ${key}`)
  }
  assert.match(systemPrompt, /НЕ придумывай/)
  assert.match(systemPrompt, /ТОЛЬКО ОДИН JSON-ОБЪЕКТ/)
  assert.match(systemPrompt, /Используй ТОЛЬКО предоставленные числа/)
})
