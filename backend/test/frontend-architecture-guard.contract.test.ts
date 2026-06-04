import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Frontend architecture guard (FRONTEND-ARCHITECTURE-GUARD-1)
//
// Source-scan only. No DB, network, browser, runtime UI behavior, Prisma,
// backend API payloads, auth/security, Telegram runtime, or EU gateway changes.
// These tests pin the Comisio 2.0 frontend guardrails that are cheap and safe
// to verify statically.
// ─────────────────────────────────────────────────────────────────────────────

const REPO_ROOT = path.join(__dirname, '..', '..')
const FRONTEND_SRC = path.join(REPO_ROOT, 'frontend', 'src')
const ARCH_DOC = path.join(REPO_ROOT, 'ai-workspace', 'architecture', 'comisio-frontend-architecture.md')
const ROUTER_SRC = path.join(FRONTEND_SRC, 'router', 'index.tsx')
const VITE_CONFIG = path.join(REPO_ROOT, 'frontend', 'vite.config.ts')

function repoRel(file: string): string {
  return path.relative(REPO_ROOT, file).split(path.sep).join('/')
}

function srcRel(file: string): string {
  return path.relative(FRONTEND_SRC, file).split(path.sep).join('/')
}

function read(file: string): string {
  return fs.readFileSync(file, 'utf8')
}

function readSrc(rel: string): string {
  return read(path.join(FRONTEND_SRC, rel))
}

function walk(dir: string, exts: Set<string>): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(full, exts).forEach((f) => out.push(f))
      continue
    }
    if (entry.isFile() && exts.has(path.extname(entry.name))) out.push(full)
  }
  return out
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function assertRouteLazy(router: string, routePath: string, componentName: string) {
  const routePattern = new RegExp(
    `path:\\s*['"]${escapeRegExp(routePath)}['"][\\s\\S]{0,120}?element:\\s*lazyRoute\\(<${componentName}\\s*/>\\)`,
  )
  assert.match(router, routePattern, `${routePath} should render ${componentName} via lazyRoute`)
}

// ── A. Native browser dialog guard ───────────────────────────────────────────

test('frontend/src product code has no native confirm/prompt calls', () => {
  const offenders: string[] = []
  const dialogPattern = /\b(?:window\s*\.\s*)?(?:confirm|prompt)\s*\(/

  for (const file of walk(FRONTEND_SRC, new Set(['.ts', '.tsx']))) {
    const source = stripComments(read(file))
    if (dialogPattern.test(source)) offenders.push(repoRel(file))
  }

  assert.deepEqual(offenders, [], 'Use ConfirmDialog or ModalShell instead of native confirm/prompt')
})

test('frontend/src product code has no alert() calls', () => {
  const offenders: string[] = []
  const alertPattern = /\balert\s*\(/

  for (const file of walk(FRONTEND_SRC, new Set(['.ts', '.tsx']))) {
    const source = stripComments(read(file))
    if (alertPattern.test(source)) offenders.push(repoRel(file))
  }

  assert.deepEqual(offenders, [], 'Use NoticeBanner/toast/form errors instead of alert()')
})

// ── B. Comisio modal primitives exist ────────────────────────────────────────

test('ConfirmDialog primitive exists and is built on ModalShell', () => {
  const file = path.join(FRONTEND_SRC, 'components/comisio/modal/ConfirmDialog.tsx')
  const barrel = readSrc('components/comisio/index.ts')
  const src = read(file)

  assert.ok(fs.existsSync(file), 'ConfirmDialog.tsx should exist')
  assert.match(src, /import\s+\{\s*ModalShell\s*\}\s+from ['"]\.\/ModalShell['"]/)
  assert.match(src, /export function ConfirmDialog/)
  assert.match(barrel, /ConfirmDialog/)
})

test('ModalShell primitive exists and owns the modal system behavior', () => {
  const file = path.join(FRONTEND_SRC, 'components/comisio/modal/ModalShell.tsx')
  const barrel = readSrc('components/comisio/index.ts')
  const src = read(file)

  assert.ok(fs.existsSync(file), 'ModalShell.tsx should exist')
  assert.match(src, /createPortal\(overlay,\s*document\.body\)/)
  assert.match(src, /role="dialog"/)
  assert.match(src, /aria-modal="true"/)
  assert.match(src, /modalStack/)
  assert.match(src, /isTopmost/)
  assert.match(barrel, /ModalShell/)
})

// ── C. QuickView presence guard ──────────────────────────────────────────────

test('all five modal-first QuickView components exist', () => {
  const quickViews = [
    'features/deals/components/DealQuickView.tsx',
    'features/clients/components/ClientQuickView.tsx',
    'features/properties/components/PropertyQuickView.tsx',
    'features/tasks/components/TaskQuickView.tsx',
    'features/deals/components/ShowingQuickView.tsx',
  ]

  for (const rel of quickViews) {
    const file = path.join(FRONTEND_SRC, rel)
    const src = read(file)
    assert.ok(fs.existsSync(file), `${rel} should exist`)
    assert.match(src, /export default function \w+QuickView/, `${rel} should export a QuickView component`)
    assert.match(src, /<ModalShell\b/, `${rel} should render through ModalShell`)
  }
})

test('main list, dashboard, and calendar surfaces reference QuickViews', () => {
  const clients = readSrc('features/clients/pages/ClientsListPage.tsx')
  assert.match(clients, /import ClientQuickView from ['"]@\/features\/clients\/components\/ClientQuickView['"]/)
  assert.match(clients, /setQuickViewClient\(client\)/)
  assert.match(clients, /<ClientQuickView\b/)

  const deals = readSrc('features/deals/pages/DealsKanbanPage.tsx')
  assert.match(deals, /import DealQuickView from ['"]@\/features\/deals\/components\/DealQuickView['"]/)
  assert.match(deals, /setQuickViewDeal\(deal\)/)
  assert.match(deals, /<DealQuickView\b/)

  const properties = readSrc('features/properties/pages/PropertiesListPage.tsx')
  assert.match(properties, /import PropertyQuickView from ['"]@\/features\/properties\/components\/PropertyQuickView['"]/)
  assert.match(properties, /setSelectedProperty\(property\)/)
  assert.match(properties, /<PropertyQuickView\b/)

  const tasks = readSrc('features/tasks/pages/TasksPage.tsx')
  assert.match(tasks, /import TaskQuickView from ['"]@\/features\/tasks\/components\/TaskQuickView['"]/)
  assert.match(tasks, /setQuickViewTask/)
  assert.match(tasks, /<TaskQuickView\b/)

  const calendar = readSrc('features/calendar/CalendarPage.tsx')
  assert.match(calendar, /import DealQuickView from ['"]@\/features\/deals\/components\/DealQuickView['"]/)
  assert.match(calendar, /import ShowingQuickView from ['"]@\/features\/deals\/components\/ShowingQuickView['"]/)
  assert.match(calendar, /import TaskQuickView from ['"]@\/features\/tasks\/components\/TaskQuickView['"]/)
  assert.match(calendar, /setQuickViewShowing/)
  assert.match(calendar, /<ShowingQuickView\b/)

  const dashboard = readSrc('features/dashboard/DashboardPage.tsx')
  assert.match(dashboard, /DealQuickView/)
  assert.match(dashboard, /ShowingQuickView/)
  assert.match(dashboard, /ClientQuickView/)
  assert.match(dashboard, /TaskQuickView/)
})

// ── D. Token color guard ────────────────────────────────────────────────────

function isAllowedLegacyBlueHex(rel: string, line: string): boolean {
  // SVG artwork exception documented in comisio-frontend-architecture.md §7.
  return rel === 'features/landing/LandingPage.tsx' &&
    /(?:stopColor|stroke|fill)=["']#2D5BFF["']/.test(line)
}

test('active frontend source does not reintroduce #2D5BFF outside documented allowlist', () => {
  const offenders: string[] = []

  for (const file of walk(FRONTEND_SRC, new Set(['.ts', '.tsx', '.css']))) {
    const rel = srcRel(file)
    stripComments(read(file)).split('\n').forEach((line, index) => {
      if (!line.includes('#2D5BFF')) return
      if (isAllowedLegacyBlueHex(rel, line)) return
      offenders.push(`${repoRel(file)}:${index + 1}: ${line.trim()}`)
    })
  }

  assert.deepEqual(offenders, [], 'Use var(--c-accent) / var(--accent), not #2D5BFF')
})

function isAllowedRawBlueTailwind(rel: string, line: string): boolean {
  // Dark-mode compatibility coercion for pre-existing Tailwind utility output,
  // not a new brand action class.
  return rel === 'styles/base.css' && /\[data-theme="dark"\]\s+\.bg-blue-50/.test(line)
}

test('active app feature surfaces avoid raw blue Tailwind brand-action classes', () => {
  const offenders: string[] = []
  const rawBluePattern = /\b(?:bg|text|border|ring)(?:-[a-z]+)?-blue-\d{2,3}\b/

  for (const file of walk(FRONTEND_SRC, new Set(['.ts', '.tsx', '.css']))) {
    const rel = srcRel(file)
    stripComments(read(file)).split('\n').forEach((line, index) => {
      if (!rawBluePattern.test(line)) return
      if (isAllowedRawBlueTailwind(rel, line)) return
      offenders.push(`${repoRel(file)}:${index + 1}: ${line.trim()}`)
    })
  }

  assert.deepEqual(
    offenders,
    [],
    'Use var(--c-accent), var(--c-accent-soft), StatusBadge, or feature token classes instead of raw blue Tailwind brand UI',
  )
})

// ── E. Lazy route / performance guard ───────────────────────────────────────

test('router/index.tsx keeps React.lazy plus lazyRoute pattern', () => {
  const router = read(ROUTER_SRC)

  assert.match(router, /import\s+\{[^}]*\blazy\b[^}]*\}\s+from ['"]react['"]/)
  assert.match(router, /function\s+lazyRoute\(element:\s*React\.ReactNode\)/)
  assert.match(router, /<Suspense fallback=\{<RouteFallback \/>\}>/)
  assert.match(router, /const DashboardPage = lazy\(\(\) => import\(['"]@\/features\/dashboard\/DashboardPage['"]\)\)/)
})

test('key /app and /tg routes stay lazy-loaded', () => {
  const router = read(ROUTER_SRC)

  for (const [routePath, componentName] of [
    ['dashboard', 'DashboardPage'],
    ['deals', 'DealsKanbanPage'],
    ['deals/new', 'DealNewPage'],
    ['deals/:id', 'DealEditPage'],
    ['dashboard/clients', 'ClientsListPage'],
    ['dashboard/clients/new', 'ClientNewPage'],
    ['clients/:id', 'ClientEditPage'],
    ['properties', 'PropertiesListPage'],
    ['properties/new', 'PropertyNewPage'],
    ['properties/:id', 'PropertyEditPage'],
    ['calendar', 'CalendarPage'],
    ['tasks', 'TasksPage'],
    ['integrations', 'IntegrationsPage'],
    ['settings', 'SettingsPage'],
  ] as const) {
    assertRouteLazy(router, routePath, componentName)
  }

  assertRouteLazy(router, 'auth', 'TgAuthPage')
  assertRouteLazy(router, 'not-linked', 'TgNotLinkedPage')
  assertRouteLazy(router, 'dashboard', 'TgDashboardPage')
  assertRouteLazy(router, 'deals/:id', 'TgDealPage')
  assertRouteLazy(router, 'clients/:id', 'TgClientPage')
  assert.match(router, /path:\s*['"]\/tg['"][\s\S]{0,80}?element:\s*lazyRoute\(<TelegramLayout\s*\/>\)/)
})

test('vite config keeps PERF-2 manualChunks vendor split', () => {
  const src = read(VITE_CONFIG)

  assert.match(src, /manualChunks\(id\)/)
  assert.match(src, /react-router-dom/)
  assert.match(src, /react-router\//)
  assert.match(src, /react-dom/)
  assert.match(src, /return ['"]react-vendor['"]/)
  assert.match(src, /react-hook-form/)
  assert.match(src, /zod/)
  assert.match(src, /return ['"]forms-vendor['"]/)
  assert.match(src, /i18next/)
  assert.match(src, /return ['"]i18n-vendor['"]/)
})

// ── F. CSS namespace guard ──────────────────────────────────────────────────

test('feature CSS files keep representative Comisio namespaces', () => {
  const expected = new Map<string, string[]>([
    ['features/clients/clients.css', ['.cl-page', '.cqv-avatar', '.ce-page', '.cn-page']],
    ['features/deals/deals.css', ['.dk-page', '.de-page', '.dn-page']],
    ['features/properties/properties.css', ['.pr-page', '.pe-page', '.pn-page', '.pqv-hero']],
    ['features/tasks/tasks.css', ['.tk-page', '.tk-row']],
    ['features/calendar/calendar.css', ['.cal-page', '.cal-shell', '.cal-event']],
    ['features/telegram/telegram.css', ['.tg-primary-btn', '.tg-accent-square', '.tg-spinner']],
    ['features/settings/settings.css', ['.st-page', '.st-card']],
    ['features/integrations/integrations.css', ['.in-page', '.in-card']],
  ])

  for (const [rel, selectors] of expected) {
    const css = readSrc(rel)
    for (const selector of selectors) {
      assert.match(css, new RegExp(`${escapeRegExp(selector)}\\b`), `${rel} should contain ${selector}`)
    }
  }
})

// ── G. Regression docs guard ────────────────────────────────────────────────

test('frontend architecture doc exists and references core guard topics', () => {
  const doc = read(ARCH_DOC)

  assert.match(doc, /modal-first/i)
  assert.match(doc, /ConfirmDialog/)
  assert.match(doc, /token-based colors/i)
  assert.match(doc, /lazy routes/i)
  assert.match(doc, /while-I.?m-here/i)
  assert.match(doc, /FRONTEND-ARCHITECTURE-GUARD-1/)
})
