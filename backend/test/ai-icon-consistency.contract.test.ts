import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AI-ICON-CONSISTENCY-1 contract tests.
//
// Owner browser UI smoke: AI icon was visually inconsistent across CRM
// surfaces — InsightBanner used a filled 5-point star, AICommandStrip
// used a stroke-based lightning bolt polygon, AdminPage AI Finance nav
// used a heart-rate/pulse polyline. AiCoinExplain's 🪙 is intentionally
// distinct (Coin currency, not AI agent).
//
// Fix: introduce one shared primitive `AiIcon` in `@/components/comisio`
// rendering the canonical filled 5-point star SVG. Replace inline SVGs in
// the three affected surfaces with `<AiIcon />`. Container chrome
// (.dk-ai-mark rotating circle, .ai-cs-dot squircle, AdminNavItem box) is
// preserved — only the icon path is unified.
//
// Strict scope: no backend / Prisma / API / payload / auth / AI ledger /
// Telegram bot runtime / EU gateway / dependency / data mutation changes.
// AiCoinExplain (🪙 coin symbol) intentionally left untouched.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

function fileExists(rel: string): boolean {
  return fs.existsSync(path.join(REPO_ROOT, 'frontend', rel))
}

function stripTsxComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

const CANONICAL_STAR_PATH =
  'M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z'

// ── A. Shared primitive exists + exports canonical star path ──────────────

test('AiIcon primitive exists at components/comisio/AiIcon.tsx', () => {
  assert.ok(
    fileExists('src/components/comisio/AiIcon.tsx'),
    'frontend/src/components/comisio/AiIcon.tsx должен существовать (AI-ICON-CONSISTENCY-1 shared primitive)',
  )
})

test('AiIcon renders canonical filled 5-point star path with currentColor', () => {
  const src = readFrontend('src/components/comisio/AiIcon.tsx')
  assert.ok(
    /export\s+function\s+AiIcon\b/.test(src),
    'AiIcon должен экспортироваться как named function',
  )
  assert.ok(
    src.includes(CANONICAL_STAR_PATH),
    'AiIcon должен содержать canonical 5-point star path (унификация с InsightBanner)',
  )
  assert.ok(
    /fill="currentColor"/.test(src),
    'AiIcon должен использовать fill="currentColor" (token discipline — цвет каскадится от родителя)',
  )
  assert.ok(
    /viewBox="0 0 24 24"/.test(src),
    'AiIcon должен использовать viewBox="0 0 24 24" (consistent with existing icons)',
  )
})

test('AiIcon supports decorative (aria-hidden) и labelled (role=img + title) usage', () => {
  const src = readFrontend('src/components/comisio/AiIcon.tsx')
  assert.ok(
    /aria-hidden/.test(src),
    'AiIcon должен поддерживать aria-hidden для decorative usage',
  )
  assert.ok(
    /role:\s*'img'|role="img"/.test(src) && /aria-label/.test(src),
    'AiIcon должен поддерживать role="img" + aria-label через `title` prop',
  )
})

test('comisio barrel re-exports AiIcon', () => {
  const barrel = readFrontend('src/components/comisio/index.ts')
  assert.ok(
    /export\s*\{\s*AiIcon\s*\}\s*from\s*'\.\/AiIcon'/.test(barrel),
    'components/comisio/index.ts должен re-export AiIcon (single source of truth для AI визуала)',
  )
})

// ── B. InsightBanner uses AiIcon (no inline SVG path) ─────────────────────

test('InsightBanner импортирует AiIcon и не содержит inline star SVG path', () => {
  const src = readFrontend('src/components/comisio/InsightBanner.tsx')
  assert.ok(
    /import\s*\{\s*AiIcon\s*\}\s*from\s*'\.\/AiIcon'/.test(src),
    'InsightBanner.tsx должен импортировать AiIcon из локального ./AiIcon',
  )
  assert.ok(
    /<AiIcon\s*\/>/.test(src),
    'InsightBanner.tsx должен рендерить <AiIcon /> внутри .dk-ai-mark span',
  )
  assert.ok(
    !src.includes(CANONICAL_STAR_PATH),
    'InsightBanner.tsx больше не должен содержать inline canonical star path — он должен жить только в AiIcon.tsx',
  )
})

test('InsightBanner сохраняет .dk-ai-mark / .dk-ai-text / .dk-ai-pills контейнерную разметку', () => {
  const src = readFrontend('src/components/comisio/InsightBanner.tsx')
  assert.ok(
    /className=\{`dk-ai-banner/.test(src),
    'InsightBanner.tsx должен сохранить .dk-ai-banner wrapper class (template literal с optional className suffix)',
  )
  assert.ok(
    /className="dk-ai-mark"\s+aria-hidden="true"/.test(src),
    'InsightBanner.tsx должен сохранить .dk-ai-mark span с aria-hidden',
  )
  assert.ok(
    /className="dk-ai-text"/.test(src) && /className="dk-ai-pills"/.test(src),
    'InsightBanner.tsx должен сохранить .dk-ai-text + .dk-ai-pills slots',
  )
})

// ── C. Dashboard "Сводка" strip is FULLY de-AI'd (no AiIcon, neutral glyph) ──
// DASHBOARD-AI-WIDGET-POLISH-1: the command strip is a NON-AI, locally-computed
// "what matters" summary. It was already relabelled "Сводка · что важно"; the
// polish step removed the last AI implication — the decorative AiIcon star was
// replaced with a neutral overview glyph (and the now-unused AiIcon import
// dropped from DashboardPage). The single genuine AI surface is the clearly
// labelled, AI-generated + dated <WeeklyReportWidget />.

test('DashboardPage "Сводка" strip больше НЕ использует AiIcon (fully de-AI\'d)', () => {
  const src = readFrontend('src/features/dashboard/DashboardPage.tsx')
  assert.ok(
    !/import\s*\{\s*AiIcon\s*\}\s*from\s*'@\/components\/comisio'/.test(src),
    'DashboardPage.tsx больше не должен импортировать AiIcon (strip de-AI\'d)',
  )
  // Capture .ai-cs-dot block to verify the decorative icon is no longer AiIcon.
  const dotBlock = src.match(/className=\{`ai-cs-dot[\s\S]{0,400}?<\/div>/)
  assert.ok(dotBlock, 'Could not locate .ai-cs-dot block in DashboardPage.tsx')
  assert.ok(
    !/<AiIcon\b/.test(dotBlock![0]),
    '.ai-cs-dot больше не должен рендерить <AiIcon /> (de-AI\'d to a neutral glyph)',
  )
  assert.ok(
    !/<AiIcon\b/.test(src),
    'DashboardPage.tsx больше не должен рендерить <AiIcon /> нигде (AI surface = WeeklyReportWidget)',
  )
  // Regression: lightning-bolt polygon must stay gone too.
  assert.ok(
    !/<polygon\s+points="13\s+2\s+3\s+14/.test(src),
    'DashboardPage.tsx не должен содержать старый lightning-bolt polygon',
  )
})

test('AI Command Strip сохраняет .ai-cs-dot контейнер + has-alerts toggle', () => {
  const src = readFrontend('src/features/dashboard/DashboardPage.tsx')
  assert.ok(
    /className=\{`ai-cs-dot\$\{hasAlerts\s*\?\s*'\s+has-alerts'\s*:\s*''\}`\}/.test(src),
    '.ai-cs-dot должен сохранить hasAlerts class toggle (animated pulse preserved)',
  )
  assert.ok(
    /className="ai-cs-label"/.test(src) && /Сводка · что важно/.test(src),
    'Command Strip должен использовать честный non-AI label "Сводка · что важно"',
  )
  assert.ok(
    !/AI · что важно/.test(src),
    'Command Strip больше не должен заявлять "AI · что важно" (computed summary, не AI-анализ)',
  )
})

// ── D. Admin AI Finance nav uses AiIcon (no pulse polyline) ────────────────

test('AdminPage AI Finance nav использует AiIcon (no pulse polyline)', () => {
  const src = readFrontend('src/features/admin/AdminPage.tsx')
  assert.ok(
    /import\s*\{\s*AiIcon\s*\}\s*from\s*'@\/components\/comisio'/.test(src),
    'AdminPage.tsx должен импортировать AiIcon из @/components/comisio',
  )
  // The ai-finance AdminNavItem must render AiIcon (not <Icon><polyline.../></Icon>).
  const navBlock = src.match(/section\s*===\s*'ai-finance'[\s\S]{0,300}?<\/AdminNavItem>/)
  assert.ok(navBlock, 'Could not locate ai-finance AdminNavItem block')
  assert.ok(
    /<AiIcon\s+className="h-4\s+w-4"\s*\/>/.test(navBlock![0]),
    'AdminPage ai-finance nav должен рендерить <AiIcon className="h-4 w-4" />',
  )
  // Regression: pulse polyline must be gone.
  assert.ok(
    !/<polyline\s+points="22\s+12\s+18\s+12\s+15\s+21/.test(src),
    'AdminPage.tsx больше не должен содержать heart-rate / pulse polyline (был wrong icon для AI Финансы)',
  )
})

// ── E. AiCoinExplain (🪙) intentionally untouched ─────────────────────────

test('AiCoinExplain сохраняет 🪙 emoji (AI Coins ≠ AI agent — intentional distinction)', () => {
  const src = readFrontend('src/components/comisio/AiCoinExplain.tsx')
  assert.ok(
    /🪙/.test(src),
    'AiCoinExplain должен сохранить 🪙 emoji в обоих вариантах — это маркер currency, не AI mark',
  )
  assert.ok(
    !/import\s*\{\s*AiIcon\s*\}/.test(src),
    'AiCoinExplain не должен импортировать AiIcon — это распространённая ошибка путаницы Coin/AI символов',
  )
})

// ── F. Token discipline — no hardcoded blue introduced ────────────────────

test('AiIcon source НЕ содержит hardcoded #2D5BFF / Tailwind blue (token discipline)', () => {
  const src = readFrontend('src/components/comisio/AiIcon.tsx')
  assert.ok(
    !/#2D5BFF/i.test(src),
    'AiIcon не должен содержать hardcoded #2D5BFF',
  )
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-|fill-blue-/.test(src),
    'AiIcon не должен содержать Tailwind blue классы',
  )
})

// ── G. Discipline + carry-over regression guards ──────────────────────────

test('Touched surfaces не содержат native dialogs / console (discipline carry-over)', () => {
  const files = [
    'src/components/comisio/AiIcon.tsx',
    'src/components/comisio/InsightBanner.tsx',
    'src/features/dashboard/DashboardPage.tsx',
    'src/features/admin/AdminPage.tsx',
  ]
  for (const rel of files) {
    const stripped = stripTsxComments(readFrontend(rel))
    assert.ok(
      !/window\.(confirm|prompt|alert)\s*\(/.test(stripped),
      `${rel} не должен использовать window.confirm/prompt/alert`,
    )
    assert.ok(
      !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
      `${rel} не должен содержать console.* вызовов`,
    )
  }
})

test('BL-183 DASHBOARD-ACTION-OVERLAP-FIX-1 marker classes preserved (carry-over)', () => {
  const src = readFrontend('src/features/dashboard/DashboardPage.tsx')
  assert.ok(
    /className=\{`dash-grid-block\s+relative\s+group\s+\$\{BLOCK_SPANS\[id\]\}/.test(src),
    'BL-183 .dash-grid-block wrapper class должен сохраниться (regression guard)',
  )
  assert.ok(
    /className="dash-card-head\s+mb-4\s+flex/.test(src),
    'BL-183 .dash-card-head CHead marker class должен сохраниться (regression guard)',
  )
})

test('BL-181 + BL-182 FAB callback props preserved (carry-over)', () => {
  const fabSrc = readFrontend('src/components/FloatingActionButton.tsx')
  assert.ok(
    /onCreateTask\?:\s*\(\s*\)\s*=>\s*void/.test(fabSrc),
    'FloatingActionButton onCreateTask prop должен сохраниться (BL-181 regression guard)',
  )
  assert.ok(
    /onCreateClient\?:\s*\(\s*\)\s*=>\s*void/.test(fabSrc),
    'FloatingActionButton onCreateClient prop должен сохраниться (BL-182 regression guard)',
  )
})

// ── H. Backend not modified ───────────────────────────────────────────────

test('Backend / Prisma / API не модифицированы (AI-ICON-CONSISTENCY-1 frontend-only)', () => {
  const backendSrcRoot = path.join(BACKEND_ROOT, 'src')
  function walk(dir: string): string[] {
    const out: string[] = []
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name)
      const stat = fs.statSync(p)
      if (stat.isDirectory()) out.push(...walk(p))
      else if (name.endsWith('.ts')) out.push(p)
    }
    return out
  }
  for (const file of walk(backendSrcRoot)) {
    const src = fs.readFileSync(file, 'utf8')
    assert.ok(
      !/AI-ICON-CONSISTENCY-1/.test(src),
      `${path.relative(BACKEND_ROOT, file)} не должен содержать AI-ICON-CONSISTENCY-1 marker (frontend-only fix)`,
    )
  }
})
