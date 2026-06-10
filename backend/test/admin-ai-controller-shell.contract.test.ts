import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ADMIN-AI-CONTROLLER-SHELL-1 — the centralized "AI Controller" admin shell.
// Source-scan contracts (no live DB/provider): the shell is a thin COMPOSITION
// that REUSES the existing admin AI sections (no duplicated business logic),
// is read-only on open (default Overview tab, no fetch), makes no provider call,
// and does not regress the existing Admin AI Runtime / AI Finance surfaces.

const BACKEND = path.join(__dirname, '..')
const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const readF = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const PAGE = 'src/features/admin/ai-controller/AdminAiControllerPage.tsx'
const OVERVIEW = 'src/features/admin/ai-controller/AdminAiControllerOverview.tsx'
const ADMIN_PAGE = 'src/features/admin/AdminPage.tsx'
const PROVIDER_BANNED = ['anthropic', 'claude', 'AI_GATEWAY', 'api-key', 'x-api-key', 'api\\.anthropic\\.com', 'sk-ant']

// ── Navigation wiring ─────────────────────────────────────────────────────────

test('AdminPage registers the AI Controller section, label, nav item, and render', () => {
  const src = readF(ADMIN_PAGE)
  assert.ok(/'ai-controller'/.test(src), 'Section union includes ai-controller')
  assert.ok(/'ai-controller':\s*'AI Controller'/.test(src), 'sectionLabels maps the AI Controller label')
  assert.ok(/label="AI Controller"\s+onClick=\{\(\)\s*=>\s*setSection\('ai-controller'\)\}/.test(src), 'left-nav item present')
  assert.ok(/section === 'ai-controller' \? <AdminAiControllerPage/.test(src), 'renders AdminAiControllerPage when active')
  assert.ok(/import AdminAiControllerPage from '\.\/ai-controller\/AdminAiControllerPage'/.test(src), 'imports the shell page')
})

test('AdminPage keeps the existing AI Runtime / AI Finance sections (no regression)', () => {
  const src = readF(ADMIN_PAGE)
  assert.ok(/section === 'ai-runtime' \? <AdminAiRuntimeSection/.test(src), 'old AI Runtime section retained')
  assert.ok(/section === 'ai-finance' \? <AdminAiFinanceSection/.test(src), 'old AI Finance section retained')
})

// ── Shell composition: reuse, not duplicate ──────────────────────────────────

test('AI Controller page REUSES existing sections (composition, no duplicated logic)', () => {
  const src = readF(PAGE)
  assert.ok(/import AdminAiRuntimeSection from '\.\.\/AdminAiRuntimeSection'/.test(src), 'reuses AdminAiRuntimeSection')
  assert.ok(/import AdminAiFinanceSection from '\.\.\/AdminAiFinanceSection'/.test(src), 'reuses AdminAiFinanceSection')
  assert.ok(/<AdminAiRuntimeSection\s*\/>/.test(src), 'mounts the reused runtime section')
  assert.ok(/<AdminAiFinanceSection\b/.test(src), 'mounts the reused finance section')
  // It must not re-implement runtime/finance data fetching itself (delegates to
  // the reused sections) — i.e. no admin/AI API calls live in the shell.
  assert.ok(!/adminApi\.|aiApi\.|\bfetch\s*\(/.test(src), 'shell does not duplicate admin AI data fetching')
})

test('AI Controller page is read-only on open (default Overview tab, no fetch/provider)', () => {
  const src = readF(PAGE)
  assert.ok(/useState<ControllerTab>\('overview'\)/.test(src), 'default tab is Overview')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/aiApi\.|adminApi\./.test(src), 'page issues no direct API/provider calls')
  for (const banned of PROVIDER_BANNED) {
    assert.ok(!new RegExp(banned, 'i').test(src), `page must not reference ${banned}`)
  }
  // Tab content mounts only when active (lazy) — runtime/finance fetch on tab open.
  assert.ok(/tab === 'runtime' \? <AdminAiRuntimeSection/.test(src), 'runtime tab mounts lazily')
  assert.ok(/tab === 'finance' \? <AdminAiFinanceSection/.test(src), 'finance tab mounts lazily')
})

test('AI Controller overview is pure presentation — no API/provider, safety language present', () => {
  const src = readF(OVERVIEW)
  assert.ok(!/\bfetch\s*\(/.test(src) && !/aiApi\.|adminApi\./.test(src), 'overview makes no API/provider call')
  for (const banned of PROVIDER_BANNED) {
    assert.ok(!new RegExp(banned, 'i').test(src), `overview must not reference ${banned}`)
  }
  // Safety model copy: hard env upper switch + soft narrows + emergency + read-only.
  assert.ok(/верхний выключатель/.test(src), 'states hard env is the upper switch')
  assert.ok(/только СУЖАЮТ доступ/.test(src), 'states soft controls only narrow')
  assert.ok(/Аварийная остановка/.test(src), 'documents emergency stop')
  assert.ok(/Чтение безопасно/.test(src), 'states reads are safe/read-only')
})

test('AI Controller roadmap cards are placeholders, not fake functionality', () => {
  const src = readF(PAGE)
  assert.ok(/ComingSoonCard/.test(src), 'roadmap uses coming-soon placeholder cards')
  assert.ok(/Model Policies/.test(src) && /Prompt Policies/.test(src) && /Rollout \/ Smoke/.test(src), 'roadmap lists planned sub-sections')
  // Placeholders must not pretend to call APIs.
  assert.ok(!/onClick=\{[^}]*api/i.test(src), 'roadmap cards do not wire to APIs')
})
