import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// CLIENT-CREATE-MODAL-1 contract tests.
//
// Owner browser smoke: tapping "Новый клиент" navigates to /app/dashboard/
// clients/new instead of opening a modal in-place. Three entry points
// affected: ClientsListPage primary button (was <Link>), ClientsListPage
// EmptyState button, FloatingActionButton mobile FAB.
//
// Fix (frontend-only, reuses existing primitives):
//   1. NEW component `CreateClientModal` — wraps existing `ClientForm`
//      (React Hook Form + Zod) in `ModalShell`. Uses `clientsApi.create`
//      with byte-for-byte same `ClientFormData` payload as `ClientNewPage`.
//      No new validation, no new form, no duplicated logic.
//   2. `ClientsListPage` switches primary `<Link>` → button + state; switches
//      EmptyState button to open modal; renders `<CreateClientModal>`. On
//      success bumps existing `reloadKey` to trigger the same refetch
//      `useEffect` the page already uses for filter/page changes — no new
//      refresh wiring.
//   3. `FloatingActionButton` gains `onCreateClient?: () => void` prop
//      mirroring the established `onCreateDeal`/`onCreateTask` pattern.
//      Falls back to `navigate('/app/dashboard/clients/new')` when host
//      doesn't wire the callback (per prompt: "modal-first OR safe
//      fallback").
//   4. `DashboardLayout` intentionally NOT wired to onCreateClient — per
//      prompt's explicit bundle hygiene caution. Main bundle unchanged
//      apart from FAB prop. Modal lives on the lazy ClientsListPage chunk.
//   5. `/app/dashboard/clients/new` route + ClientNewPage preserved as
//      deep-link fallback (the heavy verbose UX still works for direct URL
//      access).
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

const CREATE_CLIENT_MODAL_SRC = readFrontend('src/features/clients/components/CreateClientModal.tsx')
const CLIENT_FORM_SRC = readFrontend('src/features/clients/components/ClientForm.tsx')
const CLIENTS_LIST_SRC = readFrontend('src/features/clients/pages/ClientsListPage.tsx')
const CLIENT_NEW_PAGE_SRC = readFrontend('src/features/clients/pages/ClientNewPage.tsx')
const FAB_SRC = readFrontend('src/components/FloatingActionButton.tsx')
const ROUTER_SRC = readFrontend('src/router/index.tsx')

// ── A. CreateClientModal — new component, ModalShell-based, reuses ClientForm

test('CreateClientModal: новый компонент использует ModalShell + reuses existing ClientForm', () => {
  assert.ok(
    /import\s+\{[^}]*\bModalShell\b[^}]*\}\s+from\s+['"]@\/components\/comisio['"]/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен импортировать ModalShell из @/components/comisio',
  )
  assert.ok(
    /import\s+\{[^}]*\bClientForm\b[^}]*\}\s+from\s+['"]@\/features\/clients\/components\/ClientForm['"]/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен импортировать ClientForm — переиспользует существующий RHF+Zod form',
  )
  assert.ok(
    /<ModalShell\b[\s\S]{0,400}title="Новый клиент"/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен иметь title="Новый клиент" в ModalShell',
  )
  assert.ok(
    /<ClientForm[\s\S]{0,400}onSubmit=\{handleSubmit\}/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен рендерить <ClientForm onSubmit={handleSubmit} ...>',
  )
})

test('CreateClientModal: использует clientsApi.create (no new API, no duplicate logic)', () => {
  assert.ok(
    /import\s+\{\s*clientsApi\s*\}\s+from\s+['"]@\/api\/clients['"]/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен импортировать clientsApi из @/api/clients',
  )
  assert.ok(
    /clientsApi\.create\s*\(/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен вызывать clientsApi.create',
  )
  // Email lowercase normalization preserved (matches ClientNewPage:109).
  assert.ok(
    /email:\s*data\.email\.trim\(\)\.toLowerCase\(\)/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен сохранить email.trim().toLowerCase() normalization (matches ClientNewPage behavior)',
  )
})

test('CreateClientModal: контракт onClose/onCreated + saving guard', () => {
  // Pin contract: closes via onClose (disabled while saving — guard against
  // closing mid-request), fires onCreated(client) on success.
  assert.ok(
    /onClose:\s*\(\s*\)\s*=>\s*void/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal Props должен иметь onClose: () => void',
  )
  assert.ok(
    /onCreated:\s*\(\s*client:\s*Client\s*\)\s*=>\s*void/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal Props должен иметь onCreated: (client: Client) => void',
  )
  assert.ok(
    /onClose=\{saving\s*\?\s*\(\s*\)\s*=>\s*\{\s*\}\s*:\s*onClose\}/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен блокировать close во время saving (guard against mid-request close)',
  )
  assert.ok(
    /onCreated\(\s*res\.data\s*\)/.test(CREATE_CLIENT_MODAL_SRC),
    'CreateClientModal должен вызвать onCreated(res.data) после успешного create',
  )
})

// ── B. ClientForm — existing primitive, not modified ──────────────────────

test('ClientForm: не модифицирован в этом блоке (reuses existing RHF + Zod schema)', () => {
  // Pin что existing form keeps its shape — schema, onSubmit signature,
  // serverError prop. Если бы мы touched ClientForm, это сломает ClientEditPage.
  assert.ok(
    /useForm<FormInput,\s*undefined,\s*FormData>/.test(CLIENT_FORM_SRC),
    'ClientForm должен сохранить useForm<FormInput, undefined, FormData> shape',
  )
  assert.ok(
    /onSubmit:\s*\(data:\s*ClientFormData\)\s*=>\s*Promise<void>/.test(CLIENT_FORM_SRC),
    'ClientForm onSubmit prop signature должен оставаться: (data: ClientFormData) => Promise<void>',
  )
  assert.ok(
    /serverError\?:\s*string/.test(CLIENT_FORM_SRC),
    'ClientForm должен сохранить serverError?: string prop',
  )
})

// ── C. ClientsListPage entry points — modal-first ─────────────────────────

test('ClientsListPage: импортирует CreateClientModal + добавил createOpen state', () => {
  assert.ok(
    /import\s+\{[^}]*\bCreateClientModal\b[^}]*\}\s+from\s+['"]@\/features\/clients\/components\/CreateClientModal['"]/.test(CLIENTS_LIST_SRC),
    'ClientsListPage должен импортировать CreateClientModal',
  )
  assert.ok(
    /\[createOpen,\s*setCreateOpen\]\s*=\s*useState\(\s*false\s*\)/.test(CLIENTS_LIST_SRC),
    'ClientsListPage должен иметь createOpen useState (page-level modal state)',
  )
})

test('ClientsListPage: primary "Новый клиент" — это <button> с setCreateOpen(true), НЕ <Link>', () => {
  // Pin что primary action открывает modal, не navigate-ит.
  assert.ok(
    /<button[\s\S]{0,400}onClick=\{\(\)\s*=>\s*setCreateOpen\(\s*true\s*\)\}[\s\S]{0,400}Новый клиент/.test(CLIENTS_LIST_SRC),
    'ClientsListPage primary "Новый клиент" должен быть <button onClick={() => setCreateOpen(true)} ...>',
  )
  // Regression guard: must NOT use <Link to="/app/dashboard/clients/new"> для primary "Новый клиент".
  const stripped = stripTsxComments(CLIENTS_LIST_SRC)
  assert.ok(
    !/<Link\s+to="\/app\/dashboard\/clients\/new"\s+className="dk-primary-btn"/.test(stripped),
    'ClientsListPage primary "Новый клиент" НЕ должен использовать <Link to="/app/dashboard/clients/new" className="dk-primary-btn"> (route hop regression)',
  )
})

test('ClientsListPage: EmptyState "+ Добавить клиента" открывает modal через setCreateOpen', () => {
  assert.ok(
    /<EmptyState[\s\S]{0,500}buttonText="\+ Добавить клиента"[\s\S]{0,300}onButtonClick=\{\(\)\s*=>\s*setCreateOpen\(\s*true\s*\)\}/.test(CLIENTS_LIST_SRC),
    'ClientsListPage EmptyState "+ Добавить клиента" должен вызывать setCreateOpen(true), а не navigate',
  )
})

test('ClientsListPage: рендерит <CreateClientModal> gated на createOpen с reloadKey bump on success', () => {
  // Modal render gated; on success: close + setNotice + bump reloadKey (which
  // triggers the existing fetch useEffect — no new refresh wiring).
  assert.ok(
    /\{createOpen\s*\?\s*\(\s*<CreateClientModal[\s\S]{0,400}onCreated=\{\(\)\s*=>\s*\{[\s\S]{0,200}setCreateOpen\(\s*false\s*\)[\s\S]{0,200}setNotice\(\s*['"]Клиент создан['"]\s*\)[\s\S]{0,200}setReloadKey\(\s*\(k\)\s*=>\s*k\s*\+\s*1\s*\)/.test(CLIENTS_LIST_SRC),
    'ClientsListPage должен рендерить <CreateClientModal> gated и на onCreated: close + setNotice + setReloadKey bump',
  )
})

// ── D. FloatingActionButton — onCreateClient with fallback ────────────────

test('FloatingActionButton: принимает onCreateClient?: () => void prop (mirror of onCreateDeal/onCreateTask)', () => {
  assert.ok(
    /onCreateClient\?:\s*\(\s*\)\s*=>\s*void/.test(FAB_SRC),
    'FloatingActionButton должен принимать onCreateClient?: () => void prop',
  )
  // Carry-over: existing onCreateDeal + onCreateTask preserved (regression guard).
  assert.ok(
    /onCreateDeal\?:\s*\(\s*\)\s*=>\s*void/.test(FAB_SRC),
    'FloatingActionButton должен сохранить onCreateDeal?: () => void (BL-1xx carry-over)',
  )
  assert.ok(
    /onCreateTask\?:\s*\(\s*\)\s*=>\s*void/.test(FAB_SRC),
    'FloatingActionButton должен сохранить onCreateTask?: () => void (BL-181 carry-over)',
  )
})

test('FloatingActionButton: client action использует onCreateClient с /app/dashboard/clients/new fallback', () => {
  assert.ok(
    /onCreateClient\s*\?\s*onCreateClient\(\)\s*:\s*navigate\(\s*['"]\/app\/dashboard\/clients\/new['"]\s*\)/.test(FAB_SRC),
    'FAB client action должен быть `onCreateClient ? onCreateClient() : navigate(/app/dashboard/clients/new)` — deep-link safety',
  )
})

test('FloatingActionButton: task + deal actions БЕЗ изменений (regression guards)', () => {
  assert.ok(
    /onCreateDeal\s*\?\s*onCreateDeal\(\)\s*:\s*navigate\(\s*['"]\/app\/deals\/new['"]\s*\)/.test(FAB_SRC),
    'FAB deal action должен сохранить onCreateDeal ? onCreateDeal() : navigate(/app/deals/new) (regression)',
  )
  assert.ok(
    /onCreateTask\s*\?\s*onCreateTask\(\)\s*:\s*navigate\(\s*['"]\/app\/tasks['"]\s*\)/.test(FAB_SRC),
    'FAB task action должен сохранить onCreateTask ? onCreateTask() : navigate(/app/tasks) (BL-181 regression)',
  )
})

// ── E. Route + page fallback preserved (deep-link safety) ─────────────────

test('Router: /app/dashboard/clients/new route preserved (deep-link fallback)', () => {
  assert.ok(
    /['"]dashboard\/clients\/new['"][\s\S]{0,100}ClientNewPage/.test(ROUTER_SRC) ||
    /ClientNewPage[\s\S]{0,200}path:\s*['"]dashboard\/clients\/new['"]/.test(ROUTER_SRC),
    'Router должен сохранить /app/dashboard/clients/new route → ClientNewPage (deep-link fallback)',
  )
})

test('ClientNewPage: не модифицирован в этом блоке (heavy verbose UX preserved)', () => {
  // Pin что мы не сломали ClientNewPage в пользу новой modal — старая страница
  // остаётся для прямого доступа по URL.
  assert.ok(
    /export\s+default\s+function\s+ClientNewPage/.test(CLIENT_NEW_PAGE_SRC),
    'ClientNewPage должен сохраниться как default export',
  )
  assert.ok(
    /clientsApi\.create\(/.test(CLIENT_NEW_PAGE_SRC),
    'ClientNewPage должен сохранить clientsApi.create вызов (heavy UX flow intact)',
  )
})

// ── F. Discipline — no native dialogs / console / backend touched ─────────

test('CreateClientModal + ClientsListPage + FloatingActionButton: нет native dialogs / console', () => {
  for (const [name, src] of [
    ['CreateClientModal', CREATE_CLIENT_MODAL_SRC],
    ['ClientsListPage', CLIENTS_LIST_SRC],
    ['FloatingActionButton', FAB_SRC],
  ] as const) {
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

test('Backend clients routes / controller не модифицированы (CLIENT-CREATE-MODAL-1 frontend-only)', () => {
  const clientsRoutes = fs.readFileSync(path.join(BACKEND_ROOT, 'src/routes/clients.routes.ts'), 'utf8')
  assert.ok(
    !/CLIENT-CREATE-MODAL-1/.test(clientsRoutes),
    'clients.routes.ts не должен содержать CLIENT-CREATE-MODAL-1 marker (frontend-only fix)',
  )
})
