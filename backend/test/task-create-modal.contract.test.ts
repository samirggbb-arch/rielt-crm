import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// TASK-CREATE-MODAL-1 contract tests.
//
// Owner browser/mobile smoke: tapping "Новая задача" from the mobile
// FloatingActionButton navigates to /app/tasks (route hop) instead of opening
// the existing ModalShell-based modal in-place. This breaks the modal-first
// CRM UX for a frequent action.
//
// Diagnosis: TasksPage's page-level "Новая задача" button already opens the
// `CreateTaskPanel` (ModalShell-based modal — title "Новая задача", subtitle
// "Появится в задачах, календаре и на дашборде"). The FAB lacked the equivalent
// callback that `onCreateDeal` already has — it just navigated.
//
// Fix (frontend-only, mirrors the proven `onCreateDeal` pattern):
//   1. `FloatingActionButton` gains `onCreateTask?: () => void` callback.
//      Task action: `onCreateTask ? onCreateTask() : navigate('/app/tasks')`
//      — same shape as deal action. /app/tasks fallback preserved for
//      deep-link safety when host doesn't wire the callback.
//   2. `DashboardLayout` adds host state (createTaskOpen, taskModalClients,
//      taskModalSaving), lazy-fetches clients on first open via existing
//      `clientsApi`, wires `onCreateTask={openCreateTaskModal}` to the FAB,
//      and renders `<CreateTaskPanel>` when open. On success: dispatches
//      `tasks-changed` event (TasksPage already listens for refresh).
//
// Reuses everything:
//   - existing `CreateTaskPanel` (already ModalShell-based, modal-first);
//   - existing `tasksApi.create` (no payload change);
//   - existing `showToast` error helper;
//   - existing `tasks-changed` window event (TasksPage already listens);
//   - existing `clientsApi.getAll({ limit: 100, sortBy: 'fullName', ... })`
//     pattern (same call shape as TasksPage).
//
// No backend / Prisma / API contract / payload / auth / AI ledger /
// Telegram bot runtime / EU gateway / dependency changes.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

function stripTsxComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

const FAB_SRC = readFrontend('src/components/FloatingActionButton.tsx')
const DASH_LAYOUT_SRC = readFrontend('src/components/layout/DashboardLayout.tsx')
const TASKS_PAGE_SRC = readFrontend('src/features/tasks/pages/TasksPage.tsx')
const CREATE_TASK_PANEL_SRC = readFrontend('src/features/tasks/components/CreateTaskPanel.tsx')

// ── A. CreateTaskPanel is already a ModalShell — pin invariant ─────────────

test('CreateTaskPanel: уже использует ModalShell (modal-first primitive)', () => {
  assert.ok(
    /import\s+\{[^}]*\bModalShell\b[^}]*\}\s+from\s+['"]@\/components\/comisio['"]/.test(CREATE_TASK_PANEL_SRC),
    'CreateTaskPanel должен импортировать ModalShell из @/components/comisio',
  )
  assert.ok(
    /<ModalShell\b/.test(CREATE_TASK_PANEL_SRC),
    'CreateTaskPanel должен рендерить <ModalShell>',
  )
  assert.ok(
    /title="Новая задача"/.test(CREATE_TASK_PANEL_SRC),
    'CreateTaskPanel должен иметь title="Новая задача" (modal title visible)',
  )
})

// ── B. FloatingActionButton — onCreateTask callback added ─────────────────

test('FloatingActionButton: принимает `onCreateTask` prop (mirror of `onCreateDeal`)', () => {
  // The prop must be present in the function signature.
  assert.ok(
    /onCreateTask\?:\s*\(\s*\)\s*=>\s*void/.test(FAB_SRC),
    'FloatingActionButton должен принимать onCreateTask?: () => void prop',
  )
  // The existing onCreateDeal pattern must also remain (regression guard).
  assert.ok(
    /onCreateDeal\?:\s*\(\s*\)\s*=>\s*void/.test(FAB_SRC),
    'FloatingActionButton должен сохранить onCreateDeal?: () => void prop (carry-over)',
  )
})

test('FloatingActionButton: task action использует onCreateTask с /app/tasks fallback', () => {
  // Exactly mirrors the deal action shape: `onCreateTask ? onCreateTask() : navigate('/app/tasks')`.
  assert.ok(
    /onCreateTask\s*\?\s*onCreateTask\(\)\s*:\s*navigate\(\s*['"]\/app\/tasks['"]\s*\)/.test(FAB_SRC),
    'FAB task action должен вызывать onCreateTask() если задано, иначе navigate(/app/tasks) — deep-link fallback',
  )
  // Regression guard: the previous unconditional navigate must NOT remain.
  const stripped = stripTsxComments(FAB_SRC)
  // Task action line should contain `setOpen(false)` and the conditional.
  // The exact previous form was `() => { navigate('/app/tasks'); setOpen(false) }`.
  // After fix it includes the ternary on the same line.
  const taskActionMatch = stripped.match(/label:\s*['"]Новая задача['"][\s\S]{0,400}onClick:\s*\(\s*\)\s*=>\s*\{[^}]+\}/)
  assert.ok(taskActionMatch, 'Could not extract task action block from FAB source')
  assert.ok(
    /onCreateTask\s*\?\s*onCreateTask\(\)/.test(taskActionMatch![0]),
    'Task action должен включать onCreateTask ternary inside the onClick handler',
  )
})

test('FloatingActionButton: deal action остаётся без изменений (onCreateDeal pattern preserved)', () => {
  assert.ok(
    /onCreateDeal\s*\?\s*onCreateDeal\(\)\s*:\s*navigate\(\s*['"]\/app\/deals\/new['"]\s*\)/.test(FAB_SRC),
    'FAB deal action должен сохранить onCreateDeal ? onCreateDeal() : navigate(/app/deals/new) (regression guard)',
  )
})

// ── C. DashboardLayout wires CreateTaskPanel modal ─────────────────────────

test('DashboardLayout: импортирует CreateTaskPanel + clientsApi (host wiring)', () => {
  assert.ok(
    /import\s+\{[^}]*\bCreateTaskPanel\b[^}]*\}\s+from\s+['"]@\/features\/tasks\/components\/CreateTaskPanel['"]/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен импортировать CreateTaskPanel из @/features/tasks/components/CreateTaskPanel',
  )
  assert.ok(
    /import\s+\{\s*clientsApi\s*\}\s+from\s+['"]@\/api\/clients['"]/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен импортировать clientsApi (lazy-fetch для select)',
  )
  // TASK-CREATE-MODAL-DASHBOARD-PARITY-1 (fb4bc57): the host modal no longer toasts on
  // error — CreateTaskPanel owns the lifecycle (createTaskFromHostModal re-throws), so
  // DashboardLayout no longer imports showToast for it, and wires onCreate directly.
  assert.ok(
    !/import\s+\{\s*showToast\s*\}\s+from\s+['"]@\/store\/toastStore['"]/.test(DASH_LAYOUT_SRC),
    'DashboardLayout больше не должен импортировать showToast (panel owns inline error after parity fix)',
  )
  assert.ok(
    /onCreate=\{createTaskFromHostModal\}/.test(DASH_LAYOUT_SRC),
    'host modal должен передавать onCreate={createTaskFromHostModal} (no void wrapper — promise propagates to panel)',
  )
})

test('DashboardLayout: host state mirrors createDealOpen pattern (createTaskOpen + clients + saving)', () => {
  assert.ok(
    /\[createTaskOpen,\s*setCreateTaskOpen\]\s*=\s*useState\(\s*false\s*\)/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен иметь createTaskOpen useState (mirrors createDealOpen)',
  )
  assert.ok(
    /\[taskModalClients,\s*setTaskModalClients\]\s*=\s*useState<Client\[\]>\(\s*\[\]\s*\)/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен иметь taskModalClients useState<Client[]>([]) cache',
  )
  assert.ok(
    /\[taskModalSaving,\s*setTaskModalSaving\]\s*=\s*useState\(\s*false\s*\)/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен иметь taskModalSaving useState (loading state pass-through to panel)',
  )
})

test('DashboardLayout: lazy-fetches clients only on first open (caches across opens)', () => {
  // Pattern: openCreateTaskModal() sets open=true and calls clientsApi only if cache is empty.
  assert.ok(
    /openCreateTaskModal[\s\S]{0,300}setCreateTaskOpen\(\s*true\s*\)[\s\S]{0,400}taskModalClients\.length\s*===\s*0[\s\S]{0,400}clientsApi\.getAll/.test(DASH_LAYOUT_SRC),
    'DashboardLayout openCreateTaskModal должен lazy-fetch clients только если cache empty',
  )
})

test('DashboardLayout: createTaskFromHostModal использует тот же tasksApi.create payload что TasksPage (no API contract change)', () => {
  // Pin the exact payload shape so any future agent doesn't drift away from
  // TasksPage's contract.
  assert.ok(
    /tasksApi\.create\(\s*\{[\s\S]{0,400}title:\s*data\.title[\s\S]{0,200}description:\s*data\.description[\s\S]{0,200}priority:\s*data\.priority[\s\S]{0,200}dueAt[\s\S]{0,200}clientId:\s*data\.clientId\s*\|\|\s*null/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен вызывать tasksApi.create с тем же payload shape что TasksPage (title/description/priority/dueAt/clientId|| null)',
  )
})

test('DashboardLayout: dispatches `tasks-changed` event после successful create (TasksPage refresh path)', () => {
  assert.ok(
    /window\.dispatchEvent\(\s*new\s+Event\(\s*['"]tasks-changed['"]\s*\)\s*\)/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен dispatch `tasks-changed` event после create (TasksPage listens — existing wiring)',
  )
})

test('DashboardLayout: FAB получает onCreateTask + onCreateDeal обе callbacks', () => {
  // Pin both callbacks are wired to FAB — no regression on existing deal flow.
  assert.ok(
    /<FloatingActionButton[\s\S]{0,400}onCreateDeal=\{\(\)\s*=>\s*setCreateDealOpen\(\s*true\s*\)\}[\s\S]{0,400}onCreateTask=\{\(\)\s*=>\s*void\s+openCreateTaskModal\(\)\}/.test(DASH_LAYOUT_SRC) ||
    /<FloatingActionButton[\s\S]{0,400}onCreateTask=\{\(\)\s*=>\s*void\s+openCreateTaskModal\(\)\}[\s\S]{0,400}onCreateDeal=\{\(\)\s*=>\s*setCreateDealOpen\(\s*true\s*\)\}/.test(DASH_LAYOUT_SRC),
    'FloatingActionButton должен получать onCreateDeal + onCreateTask обе callbacks',
  )
})

test('DashboardLayout: рендерит CreateTaskPanel gated на createTaskOpen', () => {
  assert.ok(
    /\{createTaskOpen\s*&&\s*\(\s*<CreateTaskPanel[\s\S]{0,400}clients=\{taskModalClients\}[\s\S]{0,200}saving=\{taskModalSaving\}/.test(DASH_LAYOUT_SRC),
    'DashboardLayout должен рендерить <CreateTaskPanel> с clients/saving props когда createTaskOpen',
  )
})

// ── D. Carry-over regression guards — primary entry points still modal ─────

test('TasksPage: primary "Новая задача" button continues to open <CreateTaskPanel> (unchanged)', () => {
  assert.ok(
    /onClick=\{\(\)\s*=>\s*setCreateOpen\(\s*true\s*\)\}[\s\S]{0,200}Новая задача/.test(TASKS_PAGE_SRC),
    'TasksPage primary "Новая задача" button должна сохранить setCreateOpen(true) wiring (regression guard)',
  )
  assert.ok(
    /<CreateTaskPanel[\s\S]{0,400}clients=\{clients\}/.test(TASKS_PAGE_SRC),
    'TasksPage должна сохранить <CreateTaskPanel clients={clients} ...> render (regression guard)',
  )
})

test('TasksPage: tasks-changed listener сохранён (refresh-after-host-modal-create wiring)', () => {
  assert.ok(
    /window\.addEventListener\(\s*['"]tasks-changed['"]/.test(TASKS_PAGE_SRC),
    'TasksPage должна сохранить window.addEventListener("tasks-changed", ...) (the event host modal dispatches)',
  )
})

// ── E. Discipline — no native dialogs / console in touched files ──────────

test('FloatingActionButton + DashboardLayout: нет native dialogs / console в touched code paths', () => {
  for (const [name, src] of [['FloatingActionButton', FAB_SRC], ['DashboardLayout', DASH_LAYOUT_SRC]] as const) {
    const stripped = stripTsxComments(src)
    assert.ok(
      !/window\.(confirm|prompt|alert)\s*\(/.test(stripped),
      `${name} не должен использовать window.confirm/prompt/alert`,
    )
    assert.ok(
      !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
      `${name} не должен содержать console.* вызовов`,
    )
  }
})

// ── F. No backend file modifications (display-only frontend fix) ──────────

test('Backend tasks routes / controller не модифицированы (TASK-CREATE-MODAL-1 is frontend-only)', () => {
  const tasksRoutes = fs.readFileSync(path.join(BACKEND_ROOT, 'src/routes/tasks.routes.ts'), 'utf8')
  const tasksController = fs.readFileSync(path.join(BACKEND_ROOT, 'src/controllers/tasks.controller.ts'), 'utf8')
  // Smoke check that no reference to this fix's name leaks into backend files.
  assert.ok(
    !/TASK-CREATE-MODAL-1/.test(tasksRoutes),
    'tasks.routes.ts не должен содержать TASK-CREATE-MODAL-1 marker (frontend-only fix)',
  )
  assert.ok(
    !/TASK-CREATE-MODAL-1/.test(tasksController),
    'tasks.controller.ts не должен содержать TASK-CREATE-MODAL-1 marker (frontend-only fix)',
  )
})
