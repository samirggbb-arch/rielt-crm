import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1 — the first user-facing AI surface.
// Source-scan contracts (no live DB/provider, repo convention): the backend
// cached read is provider-free / charge-free / enqueue-free, the generate path
// stays the gated POST /api/ai/jobs, and the frontend widget never generates on
// render, polls bounded, creates one job per click, and labels honestly.

const BACKEND = path.join(__dirname, '..')
const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const readB = (rel: string) => fs.readFileSync(path.join(BACKEND, rel), 'utf8')
const readF = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

// ── Backend: cached read controller ──────────────────────────────────────────

const INSIGHTS_CTRL = 'src/controllers/ai-insights.controller.ts'

test('insight read controller exists and reads via getAiInsightReadState only', () => {
  const src = readB(INSIGHTS_CTRL)
  assert.ok(/getAiInsightReadState\s*\(/.test(src), 'must read via getAiInsightReadState')
  assert.ok(/WEEKLY_REPORT_SCOPE_TYPE/.test(src) && /WEEKLY_REPORT_INSIGHT_TYPE/.test(src), 'scopes the dashboard weekly_report insight')
  assert.ok(/runtimeEnabled/.test(src), 'returns runtimeEnabled so the UI can disable Generate')
})

test('insight read controller NEVER enqueues / charges / calls a provider', () => {
  const src = readB(INSIGHTS_CTRL)
  for (const banned of ['enqueueAiJob', 'createWeeklyReportJob', 'spendAiCredits', 'refundAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess', 'requestClaudeJson', 'markAiInsightGenerating']) {
    assert.ok(!new RegExp(`\\b${banned}\\s*\\(`).test(src), `read path must not call ${banned}()`)
  }
  for (const imp of ['claude.service', 'anthropic', 'openai', 'aiModelRouter', 'aiProviderCost']) {
    assert.ok(!new RegExp(`from\\s+['"][^'"]*${imp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src), `read path must not import ${imp}`)
  }
  assert.ok(!/\bfetch\s*\(/.test(src), 'no provider HTTP')
  // No charge-latch ASSIGNMENT in the read path (the header comment may mention the
  // field when explaining the DTO already strips it).
  assert.ok(!/chargedLedgerId\s*:/.test(src), 'no charge latch set in the read path')
})

test('read route is authed but NOT runtime-gated; generate path stays gated', () => {
  const routes = readB('src/routes/ai.routes.ts')
  assert.ok(/router\.use\(authMiddleware\)/.test(routes), 'AI router requires auth')
  // The cached read line must NOT carry requireAiRuntimeEnabled.
  const readLine = routes.split('\n').find((l) => /insights\/dashboard\/weekly-report/.test(l)) || ''
  assert.ok(readLine.length > 0, 'read route registered')
  assert.ok(!/requireAiRuntimeEnabled/.test(readLine), 'cached read must NOT be runtime-gated (read is always safe)')
  // The generate path (POST /jobs) remains gated.
  assert.ok(/router\.post\(\s*'\/jobs',[^)]*requireAiRuntimeEnabled/.test(routes), 'POST /jobs stays runtime-gated')
})

test('createJob marks the weekly_report insight GENERATING (persistent, no charge)', () => {
  const src = readB('src/controllers/ai-jobs.controller.ts')
  assert.ok(/markAiInsightGenerating\s*\(/.test(src), 'enqueue marks the insight GENERATING')
  assert.ok(/WEEKLY_REPORT_TASK_TYPE/.test(src), 'gated to the weekly_report taskType')
  // still no direct spend/charge in the controller (preflight is a read).
  for (const fn of ['spendAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `controller must not call ${fn}()`)
  }
})

// ── Frontend: widget contract ────────────────────────────────────────────────

const WIDGET = 'src/features/dashboard/components/WeeklyReportWidget.tsx'

test('dashboard mounts the widget and the strip is de-AI\'d', () => {
  const page = readF('src/features/dashboard/DashboardPage.tsx')
  assert.ok(/<WeeklyReportWidget\s*\/>/.test(page), 'dashboard mounts <WeeklyReportWidget />')
  assert.ok(/Сводка · что важно/.test(page) && !/AI · что важно/.test(page), 'command strip relabelled to a non-AI summary')
})

test('widget does NOT generate on render — only reads the cache on mount', () => {
  const src = readF(WIDGET)
  // The mount effect calls the read, not the create.
  assert.ok(/getDashboardWeeklyReport\s*\(/.test(src), 'reads the cached insight')
  // createWeeklyReportJob must only appear inside the click handler, never in useEffect mount.
  const effectBlock = src.match(/useEffect\([\s\S]*?\)\s*\n/)
  assert.ok(effectBlock, 'has a mount effect')
  assert.ok(!/createWeeklyReportJob/.test(effectBlock![0]), 'mount effect must NOT enqueue a job')
  assert.ok(/handleGenerate/.test(src) && /onClick=\{\(\)\s*=>\s*void handleGenerate\(\)\}/.test(src), 'generate is behind an explicit click')
})

test('widget shows the 5-credit cost and the honest empty/failed copy', () => {
  const src = readF(WIDGET)
  assert.ok(/WEEKLY_REPORT_COST/.test(src) && /кредитов/.test(src), 'shows the credit cost')
  assert.ok(/ИИ-отчёт ещё не создан/.test(src), 'MISSING: does not claim AI analysis happened')
  assert.ok(/Кредиты не списаны/.test(src), 'FAILED: states credits were not charged')
  assert.ok(/сгенерировано ИИ/.test(src), 'READY: labels the result as AI-generated (dated)')
  assert.ok(/устаревш/.test(src), 'STALE: warns the cached data may be stale')
})

test('widget disables Generate when the runtime is off but still shows cache (KILL-SWITCH-1)', () => {
  const src = readF(WIDGET)
  assert.ok(/runtimeEnabled\s*===\s*false/.test(src), 'derives a runtime-off flag from the read DTO')
  assert.ok(/disabled=\{isGeneratingView\s*\|\|\s*runtimeOff\}/.test(src), 'Generate is disabled when the runtime is off')
  assert.ok(/временно отключены администратором/.test(src), 'shows the admin-disabled message; cached report stays readable')
})

test('widget polls bounded, creates exactly one job per click, cleans up on unmount', () => {
  const src = readF(WIDGET)
  assert.ok(/MAX_POLLS/.test(src), 'polling is bounded by a max attempts constant')
  assert.ok(!/while\s*\(\s*true\s*\)/.test(src), 'no unbounded poll loop')
  assert.ok(/if\s*\(generating\s*\|\|\s*activeJobIdRef\.current\)\s*return/.test(src), 'guards against duplicate jobs')
  assert.ok(/dash-weekly-\$\{Date\.now\(\)\}/.test(src), 'idempotencyKey is stable per click (Date.now at click), not per render')
  assert.ok(/mountedRef\.current\s*=\s*false/.test(src), 'cleans up on unmount (no setState after unmount)')
})

test('widget references no provider URL / key / gateway', () => {
  const src = readF(WIDGET)
  for (const banned of ['anthropic', 'claude', 'AI_GATEWAY', 'api-key', 'x-api-key', 'api.anthropic.com', 'sk-ant']) {
    assert.ok(!new RegExp(banned, 'i').test(src), `widget must not reference ${banned}`)
  }
})

test('ai api: dashboard read is GET, generate is POST /ai/jobs weekly_report', () => {
  const src = readF('src/api/ai.ts')
  assert.ok(/api\.get<DashboardWeeklyReportInsight>\('\/ai\/insights\/dashboard\/weekly-report'\)/.test(src), 'read is a GET')
  assert.ok(/api\.post<AiJobStatusDto>\('\/ai\/jobs',\s*\{\s*taskType:\s*'weekly_report'/.test(src), 'generate POSTs /ai/jobs weekly_report')
})
