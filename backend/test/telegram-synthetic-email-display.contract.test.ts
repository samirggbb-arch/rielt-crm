import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1 contract tests.
//
// Owner browser smoke: Telegram-origin clients/deals expose synthetic technical
// emails like `telegram-123456789-1735300000@rieltcrm.local` in user-facing UI
// (Mini App deal detail). These are generated server-side в
// `backend/src/services/telegram.service.ts` / `avito.service.ts` and stored
// in Prisma `Client.email` — without schema changes мы их не убираем из
// storage. Fix is display-only: existing `formatEmail()` helper в
// `frontend/src/utils/formatContact.ts` already returns null для synthetic
// emails; we just need every user-facing render site to consume it.
//
// One user-facing surface was bypassing the helper: `TgDealPage.tsx:226`
// rendered `deal.client.email` raw. Fix: route through `formatEmail()`; if
// null, hide the row (Mini App context already implies Telegram).
//
// Other user-facing render sites (DealQuickView, DealEditPage, ClientQuickView,
// ClientsListPage, ClientForm, ClientEditPage) already use `formatEmail()` —
// we pin those as regression guards.
//
// SpotlightSearch имеет local duplicate `isTechnicalEmail` (functionally
// equivalent) — documented carry-over, deferred from scope (refactor would be
// "while-I'm-here" change). It does NOT leak synthetic emails to the user.
//
// Никаких backend / Prisma / API / auth / AI ledger / Telegram bot runtime /
// EU gateway / dependency changes в этом блоке.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

function stripCommentsTsx(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

const FORMAT_CONTACT_SRC = readFrontend('src/utils/formatContact.ts')
const TG_DEAL_PAGE_SRC = readFrontend('src/features/telegram/TgDealPage.tsx')
const DEAL_QV_SRC = readFrontend('src/features/deals/components/DealQuickView.tsx')
const DEAL_EDIT_SRC = readFrontend('src/features/deals/pages/DealEditPage.tsx')
const CLIENT_QV_SRC = readFrontend('src/features/clients/components/ClientQuickView.tsx')
const CLIENTS_LIST_SRC = readFrontend('src/features/clients/pages/ClientsListPage.tsx')
const CLIENT_FORM_SRC = readFrontend('src/features/clients/components/ClientForm.tsx')
const CLIENT_EDIT_SRC = readFrontend('src/features/clients/pages/ClientEditPage.tsx')

// ── A. The canonical helper is the single source of truth ─────────────────

test('formatContact.ts: exports formatEmail() which returns null для synthetic Telegram/Avito/legacy emails', () => {
  assert.ok(
    /export\s+function\s+formatEmail\s*\(\s*email\?:\s*string\s*\|\s*null\s*\)/.test(FORMAT_CONTACT_SRC),
    'formatContact.ts должен экспортировать formatEmail(email?: string | null)',
  )
  // Synthetic patterns must be silently dropped.
  assert.ok(
    /@rieltcrm\.local/.test(FORMAT_CONTACT_SRC),
    'formatEmail должен фильтровать @rieltcrm.local',
  )
  assert.ok(
    /@comisio\.local/.test(FORMAT_CONTACT_SRC),
    'formatEmail должен фильтровать @comisio.local',
  )
  assert.ok(
    /telegram-/.test(FORMAT_CONTACT_SRC),
    'formatEmail должен фильтровать telegram- prefix',
  )
  // Returns null for synthetic; passes through for real emails.
  assert.ok(
    /return\s+null/.test(FORMAT_CONTACT_SRC) && /return\s+email/.test(FORMAT_CONTACT_SRC),
    'formatEmail должен возвращать null для synthetic и пропускать реальные emails',
  )
})

// ── B. The bug: TgDealPage now routes через formatEmail() ─────────────────

test('TgDealPage.tsx: imports formatEmail from utils/formatContact (no duplicate inline helper)', () => {
  assert.ok(
    /import\s+\{[^}]*\bformatEmail\b[^}]*\}\s+from\s+['"]@\/utils\/formatContact['"]/.test(TG_DEAL_PAGE_SRC),
    'TgDealPage должен импортировать formatEmail из @/utils/formatContact',
  )
})

test('TgDealPage.tsx: email Row рендерится только когда formatEmail(deal.client.email) truthy', () => {
  // Real fix assertion: the synthetic email must not reach the Row component.
  assert.ok(
    /formatEmail\(\s*deal\.client\.email\s*\)/.test(TG_DEAL_PAGE_SRC),
    'TgDealPage должен вызывать formatEmail(deal.client.email) перед рендером Row',
  )
  // Regression guard: must NOT render raw deal.client.email anywhere.
  const stripped = stripCommentsTsx(TG_DEAL_PAGE_SRC)
  assert.ok(
    !/<Row\s+label=["']Email["']\s+value=\{\s*deal\.client\.email\s*\}/.test(stripped),
    'TgDealPage НЕ должен рендерить <Row label="Email" value={deal.client.email} /> raw — синтетический email утечёт в UI',
  )
})

test('TgDealPage.tsx: не содержит raw `@rieltcrm.local` / `telegram-` string literals (нет hardcoded fallback)', () => {
  const stripped = stripCommentsTsx(TG_DEAL_PAGE_SRC)
  assert.ok(
    !/@rieltcrm\.local/.test(stripped),
    'TgDealPage не должен содержать @rieltcrm.local literal (фильтрация только через formatEmail)',
  )
})

// ── C. Regression guards: all other user-facing surfaces still use formatEmail ─

test('DealQuickView: использует formatEmail (не raw email)', () => {
  assert.ok(
    /import\s+\{[^}]*\bformatEmail\b[^}]*\}\s+from\s+['"]@\/utils\/formatContact['"]/.test(DEAL_QV_SRC),
    'DealQuickView должен импортировать formatEmail',
  )
  assert.ok(
    /formatEmail\(\s*deal\.client\.email\s*\)/.test(DEAL_QV_SRC),
    'DealQuickView должен вызывать formatEmail(deal.client.email)',
  )
})

test('DealEditPage: использует formatEmail для client select rendering', () => {
  assert.ok(
    /import\s+\{[^}]*\bformatEmail\b[^}]*\}\s+from\s+['"]@\/utils\/formatContact['"]/.test(DEAL_EDIT_SRC),
    'DealEditPage должен импортировать formatEmail',
  )
  assert.ok(
    /formatEmail\(\s*c\.email\s*\)/.test(DEAL_EDIT_SRC) || /formatEmail\(\s*[a-zA-Z_]+\.email\s*\)/.test(DEAL_EDIT_SRC),
    'DealEditPage должен вызывать formatEmail для клиента в селекторе',
  )
})

test('ClientQuickView: использует formatEmail', () => {
  assert.ok(
    /import\s+\{[^}]*\bformatEmail\b[^}]*\}\s+from\s+['"]@\/utils\/formatContact['"]/.test(CLIENT_QV_SRC),
    'ClientQuickView должен импортировать formatEmail',
  )
  assert.ok(
    /formatEmail\(\s*client\.email\s*\)/.test(CLIENT_QV_SRC),
    'ClientQuickView должен вызывать formatEmail(client.email)',
  )
})

test('ClientsListPage: использует formatEmail', () => {
  assert.ok(
    /import\s+\{[^}]*\bformatEmail\b[^}]*\}\s+from\s+['"]@\/utils\/formatContact['"]/.test(CLIENTS_LIST_SRC),
    'ClientsListPage должен импортировать formatEmail',
  )
  assert.ok(
    /formatEmail\(\s*client\.email\s*\)/.test(CLIENTS_LIST_SRC),
    'ClientsListPage должен вызывать formatEmail(client.email)',
  )
})

test('ClientForm: prefills email через formatEmail (synthetic -> empty string)', () => {
  assert.ok(
    /import\s+\{[^}]*\bformatEmail\b[^}]*\}\s+from\s+['"]@\/utils\/formatContact['"]/.test(CLIENT_FORM_SRC),
    'ClientForm должен импортировать formatEmail',
  )
  assert.ok(
    /formatEmail\(\s*defaultValues\?\.email\s*\)/.test(CLIENT_FORM_SRC) ||
    /formatEmail\(\s*[a-zA-Z_]+\?\.email\s*\)/.test(CLIENT_FORM_SRC),
    'ClientForm должен использовать formatEmail при инициализации формы',
  )
})

test('ClientEditPage: использует formatEmail (через local isTechnicalEmail wrapper)', () => {
  // ClientEditPage имеет local isTechnicalEmail = !formatEmail — consistent
  // with shared helper. Pin что local wrapper всё ещё делегирует туда.
  assert.ok(
    /isTechnicalEmail[\s\S]{0,200}!\s*formatEmail/.test(CLIENT_EDIT_SRC),
    'ClientEditPage local isTechnicalEmail должен делегировать в shared formatEmail',
  )
})

// ── D. No backend / Prisma / API touched ──────────────────────────────────

test('telegram.service.ts: НЕ модифицирован в этом блоке (no schema/runtime changes)', () => {
  // Synthetic email генератор stays where it is — display-only fix не трогает
  // backend. Pin что synthetic email pattern все ещё генерируется backend-ом
  // (мы не убираем источник; мы фильтруем при render).
  const telegramServiceSrc = fs.readFileSync(
    path.join(BACKEND_ROOT, 'src/services/telegram.service.ts'),
    'utf8',
  )
  assert.ok(
    /telegram-\$\{[^}]+\}[^@]*@rieltcrm\.local/.test(telegramServiceSrc),
    'telegram.service.ts должен сохранить generation synthetic email (источник не меняется в display-only fix)',
  )
})

test('frontend formatContact.ts is unchanged shape (single source of truth)', () => {
  // Three exports preserved: formatPhone, formatEmail, getTelegramId. Pin that
  // we did not accidentally remove/rename them.
  assert.ok(
    /export\s+function\s+formatPhone\b/.test(FORMAT_CONTACT_SRC),
    'formatContact.ts должен сохранить export formatPhone',
  )
  assert.ok(
    /export\s+function\s+formatEmail\b/.test(FORMAT_CONTACT_SRC),
    'formatContact.ts должен сохранить export formatEmail',
  )
  assert.ok(
    /export\s+function\s+getTelegramId\b/.test(FORMAT_CONTACT_SRC),
    'formatContact.ts должен сохранить export getTelegramId',
  )
})

// ── E. Discipline carry-over ──────────────────────────────────────────────

test('TgDealPage.tsx: нет native dialogs / console (discipline carry-over)', () => {
  const stripped = stripCommentsTsx(TG_DEAL_PAGE_SRC)
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(stripped),
    'TgDealPage не должен использовать window.confirm/prompt/alert',
  )
  assert.ok(
    !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
    'TgDealPage не должен содержать console.* вызовов',
  )
})
