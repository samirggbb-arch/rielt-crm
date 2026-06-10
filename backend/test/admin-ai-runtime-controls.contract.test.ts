import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ADMIN-AI-RUNTIME-CONTROLS-1 — soft, application-level AI Runtime switches.
// Pure effective-status helpers + DI-fake service/safety (no live DB, no provider)
// + source-scan for: the create-time soft gate, the worker soft-pause gate, the
// admin authz boundary, and the "no provider / no charge / no enqueue / no secret"
// guarantees of the controls path.

import {
  computeEffectiveRuntime,
  computeEffectiveWorker,
  createAiRuntimeControl,
  DEFAULT_RUNTIME_CONTROL,
  createAiRuntimeSafety,
  type RuntimeControlState,
  type ProviderBudgetConfig,
} from '../src/services/ai-runtime'

const BACKEND = path.join(__dirname, '..')
const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const readB = (rel: string) => fs.readFileSync(path.join(BACKEND, rel), 'utf8')
const readF = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

// ── A. Pure effective-status helpers (hard env can only be NARROWED) ──────────

test('effective runtime = hard env AND soft AND not emergency', () => {
  const on = { softRuntimeEnabled: true, emergencyStop: false }
  assert.equal(computeEffectiveRuntime(true, on), true, 'all on → on')
  assert.equal(computeEffectiveRuntime(false, on), false, 'hard env false + soft true → false')
  assert.equal(computeEffectiveRuntime(true, { softRuntimeEnabled: false, emergencyStop: false }), false, 'soft disabled → false')
  assert.equal(computeEffectiveRuntime(true, { softRuntimeEnabled: true, emergencyStop: true }), false, 'emergency stop → false')
})

test('effective worker = hard env AND soft AND not emergency', () => {
  const on = { softWorkerEnabled: true, emergencyStop: false }
  assert.equal(computeEffectiveWorker(true, on), true)
  assert.equal(computeEffectiveWorker(false, on), false, 'hard env worker false + soft true → false')
  assert.equal(computeEffectiveWorker(true, { softWorkerEnabled: false, emergencyStop: false }), false)
  assert.equal(computeEffectiveWorker(true, { softWorkerEnabled: true, emergencyStop: true }), false, 'emergency stop → false')
})

// ── B. runtime-control service (DI-fake prisma; reads never write) ────────────

function fakeControlPrisma(initial: Record<string, unknown> | null = null) {
  const calls: string[] = []
  let row: Record<string, unknown> | null = initial
  return {
    calls,
    get row() { return row },
    aiRuntimeControl: {
      async findUnique() { calls.push('findUnique'); return row as never },
      async upsert(args: { create: Record<string, unknown>; update: Record<string, unknown> }) {
        calls.push('upsert')
        row = { ...(row ?? {}), ...(row ? args.update : args.create), updatedAt: new Date('2026-06-10T12:00:00Z') } as Record<string, unknown>
        return row as never
      },
    },
  }
}

test('getAiRuntimeControl returns safe defaults when no row exists — and NEVER writes', async () => {
  const prisma = fakeControlPrisma(null)
  const svc = createAiRuntimeControl({ prisma: prisma as never, isAiRuntimeEnabled: () => true, isAiRuntimeWorkerEnabled: () => true })
  const state = await svc.getAiRuntimeControl()
  assert.equal(state.softRuntimeEnabled, true)
  assert.equal(state.softWorkerEnabled, true)
  assert.equal(state.emergencyStop, false)
  assert.equal(state.updatedAt, null)
  assert.ok(!prisma.calls.includes('upsert'), 'read must not write a row')
})

test('updateAiRuntimeControl upserts the patch, sanitizes reason, records actor', async () => {
  const prisma = fakeControlPrisma(null)
  const svc = createAiRuntimeControl({ prisma: prisma as never, isAiRuntimeEnabled: () => true, isAiRuntimeWorkerEnabled: () => true })
  const state = await svc.updateAiRuntimeControl({ softRuntimeEnabled: false, reason: '  pause for incident  ' }, 'admin_1')
  assert.equal(prisma.calls.filter((c) => c === 'upsert').length, 1)
  assert.equal(state.softRuntimeEnabled, false)
  assert.equal((prisma.row as Record<string, unknown>).reason, 'pause for incident', 'reason trimmed')
  assert.equal((prisma.row as Record<string, unknown>).updatedByUserId, 'admin_1', 'actor recorded')
})

test('isEffectiveRuntime/Worker combine hard env with soft control', async () => {
  // soft all-on, but hard env off → effective off.
  const offEnv = createAiRuntimeControl({ prisma: fakeControlPrisma(null) as never, isAiRuntimeEnabled: () => false, isAiRuntimeWorkerEnabled: () => false })
  assert.equal(await offEnv.isEffectiveRuntimeEnabled(), false, 'hard env off → effective runtime off')
  assert.equal(await offEnv.isEffectiveWorkerEnabled(), false, 'hard env off → effective worker off')

  // hard env on, but soft paused → effective off.
  const pausedRow = { softRuntimeEnabled: false, softWorkerEnabled: false, emergencyStop: false, reason: null, updatedByUserId: null, updatedAt: new Date() }
  const onEnv = createAiRuntimeControl({ prisma: fakeControlPrisma(pausedRow) as never, isAiRuntimeEnabled: () => true, isAiRuntimeWorkerEnabled: () => true })
  assert.equal(await onEnv.isEffectiveRuntimeEnabled(), false, 'soft runtime off → effective off')
  assert.equal(await onEnv.isEffectiveWorkerEnabled(), false, 'soft worker off → effective off')
})

// ── C. safety status merges hard/soft/effective (DI) ──────────────────────────

const BUDGET_OFF: ProviderBudgetConfig = { enabled: false, dailyLimitCents: 0, monthlyLimitCents: 0, failClosed: true }

function makeSafety(hardRuntime: boolean, hardWorker: boolean, soft: Partial<RuntimeControlState>) {
  return createAiRuntimeSafety({
    prisma: { aiUsageLedger: { async aggregate() { return { _sum: { providerCostUsd: null } } } } } as never,
    isAiRuntimeEnabled: () => hardRuntime,
    isAiRuntimeWorkerEnabled: () => hardWorker,
    readConfig: () => BUDGET_OFF,
    checkBillingPreflight: async () => undefined,
    getSoftControl: async () => ({ ...DEFAULT_RUNTIME_CONTROL, ...soft }),
    now: () => new Date('2026-06-10T12:00:00Z'),
  })
}

test('safety status exposes hard/soft/effective + emergencyStop + generatedAt', async () => {
  const status = await makeSafety(true, true, { softRuntimeEnabled: true, softWorkerEnabled: true }).getAiRuntimeSafetyStatus()
  assert.equal(status.hardRuntimeEnabled, true)
  assert.equal(status.hardWorkerEnabled, true)
  assert.equal(status.softRuntimeEnabled, true)
  assert.equal(status.softWorkerEnabled, true)
  assert.equal(status.emergencyStop, false)
  assert.equal(status.effectiveRuntimeEnabled, true)
  assert.equal(status.effectiveWorkerEnabled, true)
  assert.equal(status.runtimeEnabled, true, 'kept alias = hard env')
  assert.ok(typeof status.generatedAt === 'string')
})

test('safety status: hard env off + soft on => effective off', async () => {
  const status = await makeSafety(false, false, { softRuntimeEnabled: true, softWorkerEnabled: true }).getAiRuntimeSafetyStatus()
  assert.equal(status.effectiveRuntimeEnabled, false)
  assert.equal(status.effectiveWorkerEnabled, false)
})

test('safety status: emergency stop disables runtime AND worker effectively', async () => {
  const status = await makeSafety(true, true, { softRuntimeEnabled: true, softWorkerEnabled: true, emergencyStop: true }).getAiRuntimeSafetyStatus()
  assert.equal(status.emergencyStop, true)
  assert.equal(status.effectiveRuntimeEnabled, false)
  assert.equal(status.effectiveWorkerEnabled, false)
})

// ── D. Job creation soft gate (source-scan) ───────────────────────────────────

const JOBS_CTRL = 'src/controllers/ai-jobs.controller.ts'

test('createJob rejects with AI_RUNTIME_ADMIN_DISABLED before preflight/enqueue when soft-disabled', () => {
  const src = readB(JOBS_CTRL)
  assert.ok(/getAiRuntimeControl\(\)/.test(src), 'reads the soft control')
  assert.ok(/AI_RUNTIME_ADMIN_DISABLED/.test(src), 'uses the soft-disabled error code')
  // The soft gate must come BEFORE billing preflight and before enqueue.
  const gateIdx = src.indexOf('AI_RUNTIME_ADMIN_DISABLED')
  const preflightIdx = src.indexOf('checkAiJobBillingPreflight')
  const enqueueIdx = src.indexOf('enqueueAiJob')
  assert.ok(gateIdx > 0 && gateIdx < preflightIdx, 'soft gate precedes billing preflight')
  assert.ok(gateIdx < enqueueIdx, 'soft gate precedes enqueue')
})

// ── E. Worker soft-pause gate (source-scan) ───────────────────────────────────

const WORKER = 'src/services/ai-runtime/worker-skeleton.ts'

test('worker checks shouldProcess BEFORE claiming a job (soft pause stops processing)', () => {
  const src = readB(WORKER)
  assert.ok(/shouldProcess/.test(src), 'worker supports a shouldProcess gate')
  // onInterval must consult shouldProcess and return before tick()/claim.
  const onInterval = src.match(/async function onInterval[\s\S]*?\n  }/)
  assert.ok(onInterval, 'onInterval present')
  assert.ok(/options\.shouldProcess/.test(onInterval![0]), 'onInterval consults options.shouldProcess')
  assert.ok(/if\s*\(!proceed\)\s*return/.test(onInterval![0]), 'skips the tick when paused')
  // The default singleton wires the soft gate to the effective worker status.
  assert.ok(/shouldProcess:\s*\(\)\s*=>\s*aiRuntimeControl\.isEffectiveWorkerEnabled\(\)/.test(src), 'singleton wires effective worker gate')
})

// ── F. Admin endpoints: authz + no provider/charge/enqueue (source-scan) ──────

const ROUTES = 'src/routes/admin.routes.ts'
const ADMIN_CTRL = 'src/controllers/admin-ai.controller.ts'

test('runtime-controls routes are admin-only (GET + PATCH behind isAdminMiddleware)', () => {
  const routes = readB(ROUTES)
  const get = routes.split('\n').find((l) => /\/ai\/runtime-controls/.test(l) && /router\.get/.test(l)) || ''
  const patch = routes.split('\n').find((l) => /\/ai\/runtime-controls/.test(l) && /router\.patch/.test(l)) || ''
  assert.ok(/isAdminMiddleware/.test(get), 'GET runtime-controls behind isAdminMiddleware')
  assert.ok(/isAdminMiddleware/.test(patch), 'PATCH runtime-controls behind isAdminMiddleware')
})

test('admin controls controller audits writes and never calls provider/charge/enqueue', () => {
  const src = readB(ADMIN_CTRL)
  assert.ok(/getRuntimeControls/.test(src) && /updateRuntimeControls/.test(src), 'exposes get + update handlers')
  assert.ok(/auditLog\(/.test(src), 'writes an audit record on update')
  assert.ok(/ai_runtime_controls_updated/.test(src), 'audits with a stable event type')
  for (const banned of ['anthropic', 'claude.service', 'requestClaudeJson', 'enqueueAiJob', 'spendAiCredits', 'chargeAiJobOnSuccess']) {
    assert.ok(!new RegExp(banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(src), `controls controller must not reference ${banned}`)
  }
})

// ── G. Architecture guard: control service is provider/charge/ledger-free ─────

const CONTROL = 'src/services/ai-runtime/runtime-control.service.ts'

test('runtime-control service makes no provider call / no charge / no ledger write', () => {
  const src = readB(CONTROL)
  assert.ok(!/\bfetch\s*\(/.test(src), 'no provider HTTP')
  for (const banned of ['anthropic', 'claude', 'aiUsageLedger', 'spendAiCredits', 'enqueueAiJob', 'requestClaudeJson']) {
    assert.ok(!new RegExp(banned, 'i').test(src), `control service must not reference ${banned}`)
  }
  // Only touches its own table.
  assert.ok(/aiRuntimeControl\./.test(src), 'reads/writes only ai_runtime_control')
})

// ── H. Cached insight read is NOT soft-gated (reads always work) ──────────────

test('insight read controller is independent of the soft runtime gate', () => {
  const src = readB('src/controllers/ai-insights.controller.ts')
  assert.ok(!/AI_RUNTIME_ADMIN_DISABLED/.test(src), 'cached read never returns the soft-disabled code')
  assert.ok(!/getAiRuntimeControl/.test(src), 'cached read does not consult the soft gate (reads stay free)')
})

// ── I. No secrets in the controls DTO (source-scan) ───────────────────────────

test('controls response exposes only flags/limits/spend/meta — no secrets', () => {
  const src = readB(ADMIN_CTRL)
  const builder = src.match(/function buildControlsResponse[\s\S]*?\n}/)
  assert.ok(builder, 'buildControlsResponse present')
  for (const banned of ['apiKey', 'token', 'secret', 'authorization', 'prompt', 'payload']) {
    assert.ok(!new RegExp(banned, 'i').test(builder![0]), `controls DTO must not include ${banned}`)
  }
})

// ── J. Frontend controls panel (source-scan) ──────────────────────────────────

const SECTION = 'src/features/admin/AdminAiRuntimeSection.tsx'

test('admin section renders hard-env badges + soft toggles + emergency stop', () => {
  const src = readF(SECTION)
  assert.ok(/hardRuntimeEnabled/.test(src) && /hardWorkerEnabled/.test(src), 'shows read-only hard env gates')
  assert.ok(/effectiveRuntimeEnabled/.test(src) && /effectiveWorkerEnabled/.test(src), 'shows effective status')
  assert.ok(/softRuntimeEnabled/.test(src) && /softWorkerEnabled/.test(src), 'soft toggles present')
  assert.ok(/emergencyStop/.test(src) && /Аварийная остановка/.test(src), 'emergency stop control present')
})

test('admin section warns about the hard switch + keeps the owner copy', () => {
  const src = readF(SECTION)
  assert.ok(/Hard-выключатель в инфраструктуре ВЫКЛ/.test(src), 'hard-env-off warning present')
  assert.ok(/Воркер на паузе/.test(src), 'worker-paused warning present')
  assert.ok(/Env\/Coolify остаётся верхним hard-выключателем/.test(src), 'owner warning copy present')
})

test('admin section: dangerous control actions require ConfirmDialog; no job creation on render', () => {
  const src = readF(SECTION)
  assert.ok(/controlsPending/.test(src) && /ConfirmDialog/.test(src), 'soft control changes go through ConfirmDialog')
  assert.ok(/runControlsPending/.test(src), 'confirmed action handler present')
  // Read-only on render: the controls PATCH is only called from the confirmed handler.
  assert.ok(/updateAiRuntimeControls\(patch\)/.test(src), 'PATCH only with a prepared patch')
  assert.ok(!/createWeeklyReportJob|\/ai\/jobs'/.test(src), 'admin section never creates an AI job')
  for (const banned of ['anthropic', 'sk-ant', 'api-key', 'x-api-key', 'api.anthropic.com']) {
    assert.ok(!new RegExp(banned, 'i').test(src), `admin section must not reference ${banned}`)
  }
})

test('admin api exposes runtime-controls read + patch', () => {
  const src = readF('src/api/admin.ts')
  assert.ok(/aiRuntimeControls:\s*\(\)\s*=>\s*api\.get<AdminAiRuntimeControls>\('\/admin\/ai\/runtime-controls'\)/.test(src), 'GET method present')
  assert.ok(/updateAiRuntimeControls:[\s\S]*api\.patch<AdminAiRuntimeControls>\('\/admin\/ai\/runtime-controls'/.test(src), 'PATCH method present')
})
