import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// FRONTEND-STATUS-1 — user-facing AI job status UX (source-scan contracts; no
// live DB/provider, repo convention). The dashboard weekly_report widget now
// shows clear queued/processing/terminal status with safe copy, bounded polling,
// no duplicate jobs, no generation on render, and never exposes provider output.

const BACKEND = path.join(__dirname, '..')
const FRONTEND = path.join(BACKEND, '..', 'frontend')
const readF = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const HELPER = 'src/features/dashboard/components/aiJobStatus.ts'
const BADGE = 'src/features/dashboard/components/AiJobStatusBadge.tsx'
const NOTICE = 'src/features/dashboard/components/AiJobProgressNotice.tsx'
const WIDGET = 'src/features/dashboard/components/WeeklyReportWidget.tsx'

const PROVIDER_BANNED = ['anthropic', 'claude', 'AI_GATEWAY', 'api-key', 'x-api-key', 'api\\.anthropic\\.com', 'sk-ant']

// ── Status mapping helper ─────────────────────────────────────────────────────

test('aiJobStatus maps ALL backend AiJobStatus enum values', () => {
  const src = readF(HELPER)
  assert.ok(/export const AI_JOB_STATUS_UI/.test(src), 'exports the status UI map')
  for (const status of ['QUEUED', 'RUNNING', 'RETRYING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED']) {
    assert.ok(new RegExp(`\\b${status}\\s*:`).test(src), `maps ${status}`)
  }
  // Each entry must carry label/description/tone/polling/canRetry.
  for (const field of ['label', 'description', 'tone', 'polling', 'canRetry']) {
    assert.ok(new RegExp(`\\b${field}\\s*:`).test(src), `status entry has ${field}`)
  }
  assert.ok(/export function describeAiJobStatus\b/.test(src), 'exports describeAiJobStatus')
  assert.ok(/export function isTerminalAiJobStatus\b/.test(src), 'exports isTerminalAiJobStatus')
  assert.ok(/export function formatAttemptText\b/.test(src), 'exports formatAttemptText (Попытка N из M)')
})

test('aiJobStatus uses honest Russian labels for each state', () => {
  const src = readF(HELPER)
  assert.ok(/В очереди/.test(src), 'QUEUED → В очереди')
  assert.ok(/AI обрабатывает/.test(src), 'RUNNING → AI обрабатывает')
  assert.ok(/Готово/.test(src), 'SUCCEEDED → Готово')
  assert.ok(/Не удалось создать отчёт/.test(src), 'FAILED → Не удалось создать отчёт')
  assert.ok(/Отменено/.test(src), 'CANCELLED → Отменено')
  assert.ok(/Истекло время ожидания/.test(src), 'EXPIRED → Истекло время ожидания')
  assert.ok(/Попытка \$\{count\} из \$\{max\}/.test(src), 'attempt text is "Попытка N из M"')
})

test('aiJobStatus error mapping covers the required SAFE codes (no raw detail)', () => {
  const src = readF(HELPER)
  assert.ok(/export function mapAiJobErrorCopy\b/.test(src), 'exports mapAiJobErrorCopy')
  assert.ok(/'AI_RUNTIME_DISABLED'/.test(src) && /отключ[её]н администратором/.test(src), 'AI_RUNTIME_DISABLED mapped')
  assert.ok(/'INSUFFICIENT_CREDITS'/.test(src) && /Недостаточно кредитов/.test(src), 'INSUFFICIENT_CREDITS mapped')
  assert.ok(/'AI_BLOCKED'/.test(src) && /недоступен для аккаунта/.test(src), 'AI_BLOCKED mapped')
  assert.ok(/'AI_PROVIDER_BUDGET_EXCEEDED'/.test(src) && /лимита провайдера/.test(src), 'AI_PROVIDER_BUDGET_EXCEEDED mapped')
  assert.ok(/'invalid_provider_output'/.test(src) && /в неподходящем формате/.test(src), 'invalid_provider_output mapped')
  // Default branch must keep the credits-not-charged reassurance.
  assert.ok(/default:/.test(src) && /Кредиты не списаны/.test(src), 'default error copy reassures credits not charged')
})

test('aiJobStatus helper is pure — no API calls / provider refs', () => {
  const src = readF(HELPER)
  assert.ok(!/\bfetch\s*\(/.test(src), 'no fetch')
  assert.ok(!/from\s+['"]@\/api\//.test(src) || /type\s+\{[^}]*AiJobStatusValue/.test(src), 'only type imports from api')
  for (const banned of PROVIDER_BANNED) {
    assert.ok(!new RegExp(banned, 'i').test(src), `helper must not reference ${banned}`)
  }
})

// ── Reusable components ───────────────────────────────────────────────────────

test('AiJobStatusBadge + AiJobProgressNotice exist and are presentation-only', () => {
  const badge = readF(BADGE)
  const notice = readF(NOTICE)
  assert.ok(/export function AiJobStatusBadge\b/.test(badge), 'AiJobStatusBadge exported')
  assert.ok(/export function AiJobProgressNotice\b/.test(notice), 'AiJobProgressNotice exported')
  // Neither calls an API nor polls.
  for (const [name, src] of [['badge', badge], ['notice', notice]] as const) {
    assert.ok(!/\bfetch\s*\(/.test(src), `${name} must not fetch`)
    assert.ok(!/aiApi\./.test(src), `${name} must not call aiApi`)
    assert.ok(!/setTimeout|setInterval/.test(src), `${name} must not poll`)
    assert.ok(!/\.result\b/.test(src), `${name} must not read the job result payload (provider output)`)
    for (const banned of PROVIDER_BANNED) {
      assert.ok(!new RegExp(banned, 'i').test(src), `${name} must not reference ${banned}`)
    }
  }
})

test('AiJobProgressNotice shows timeline, attempt text, calm duration + timeout copy', () => {
  const src = readF(NOTICE)
  assert.ok(/Создано/.test(src) && /В очереди/.test(src) && /Обработка/.test(src), 'created → queued → processing timeline')
  assert.ok(/formatAttemptText/.test(src), 'renders safe attempt counter')
  assert.ok(/Обычно занимает до 10–20 секунд/.test(src), 'reassuring duration copy')
  assert.ok(/timedOut/.test(src) && /всё ещё формируется/.test(src), 'timeout copy when bounded polling gives up')
})

// ── Widget integration ────────────────────────────────────────────────────────

test('widget integrates the status notice + safe error mapping', () => {
  const src = readF(WIDGET)
  assert.ok(/import\s+\{\s*AiJobProgressNotice\s*\}/.test(src), 'imports AiJobProgressNotice')
  assert.ok(/mapAiJobErrorCopy/.test(src), 'imports/uses mapAiJobErrorCopy')
  assert.ok(/<AiJobProgressNotice\b/.test(src), 'renders the progress notice in the generating view')
  // Terminal non-success maps the SAFE job errorCode (not a raw string/stack).
  assert.ok(/setError\(mapAiJobErrorCopy\(job\.errorCode\)\)/.test(src), 'terminal failure maps the safe errorCode')
  // Create error prefers the stable backend code.
  assert.ok(/mapAiJobErrorCopy\(code\)/.test(src), 'create error maps the stable backend code')
})

test('widget tracks live status + attempts + timeout without breaking polling bounds', () => {
  const src = readF(WIDGET)
  assert.ok(/setJobStatus\(job\.status\)/.test(src), 'captures live job status during polling')
  assert.ok(/setJobAttempts\(/.test(src) && /attemptsCount/.test(src) && /maxAttempts/.test(src), 'captures safe attempt counts')
  assert.ok(/setTimedOut\(true\)/.test(src), 'flags timeout when MAX_POLLS reached')
  assert.ok(/MAX_POLLS/.test(src) && !/while\s*\(\s*true\s*\)/.test(src), 'bounded polling preserved')
  assert.ok(/if\s*\(generating\s*\|\|\s*activeJobIdRef\.current\)\s*return/.test(src), 'no duplicate jobs on re-click/re-render')
  assert.ok(/mountedRef\.current\s*=\s*false/.test(src), 'cleans up on unmount')
})

test('widget still reads-only on mount, never reads job result, succeeds → refetch', () => {
  const src = readF(WIDGET)
  // No POST on render (create only inside the click handler).
  const effectBlock = src.match(/useEffect\([\s\S]*?\)\s*\n/)
  assert.ok(effectBlock && !/createWeeklyReportJob/.test(effectBlock[0]), 'mount effect must NOT enqueue a job')
  assert.ok(/getDashboardWeeklyReport\s*\(/.test(src), 'mount reads the cached insight')
  // SUCCEEDED branch refetches the cached insight (the report comes from cache, NOT job.result).
  assert.ok(/job\.status === 'SUCCEEDED'[\s\S]{0,160}fetchInsight\(\)/.test(src), 'SUCCEEDED refetches the cached insight')
  assert.ok(!/job\.result\b/.test(src), 'widget never reads job.result (no provider output exposure)')
  // No raw JSON / provider refs.
  assert.ok(!/JSON\.stringify/.test(src), 'never JSON.stringifies content')
  for (const banned of PROVIDER_BANNED) {
    assert.ok(!new RegExp(banned, 'i').test(src), `widget must not reference ${banned}`)
  }
})

// ── API DTO surface ───────────────────────────────────────────────────────────

test('frontend AiJobStatusDto exposes safe attempt integers but NOT the result payload', () => {
  const src = readF('src/api/ai.ts')
  assert.ok(/attemptsCount\?:\s*number/.test(src), 'attemptsCount is a safe optional integer')
  assert.ok(/maxAttempts\?:\s*number/.test(src), 'maxAttempts is a safe optional integer')
  // The DTO must not pull in the provider result payload.
  const dtoBlock = src.match(/export interface AiJobStatusDto[\s\S]*?\n\}/)
  assert.ok(dtoBlock, 'AiJobStatusDto present')
  assert.ok(!/\bresult\b/.test(dtoBlock![0]), 'AiJobStatusDto must not expose the job result payload')
})
