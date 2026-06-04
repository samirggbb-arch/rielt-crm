import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// TELEGRAM-MINIAPP-UI-FIX-1 contract tests.
//
// Owner browser/mobile smoke: Telegram Mini App action buttons appear visually
// squeezed on narrow mobile widths (iPhone SE / 320–360 px). Long Russian
// labels like "Открыть полную карточку в Comisio" + icon crash against each
// other inside the fixed 48-px height of `.tg-primary-btn`.
//
// Root cause: `.tg-primary-btn` originally used `height: 48px` (fixed) with
// `padding: 0 20px` (zero vertical) and no built-in `gap`/`line-height`/`text-
// align`. On narrow viewports this gave the button zero ability to grow or
// breathe — content overflowed horizontally or crashed against itself.
//
// Fix (scoped CSS-only, .tg-* namespace):
// - `height: 48px` → `min-height: 48px` (allows growth, preserves tap target).
// - `padding: 0 20px` → `padding: 6px 20px` (vertical breathing).
// - Added `gap: 8px` baked-in default (consumers no longer need inline gap-2;
//   Tailwind class still wins via same-specificity cascade if specified).
// - Added `line-height: 1.25` (readable multi-line).
// - Added `text-align: center` (explicit center).
// - Same pattern applied to `.tg-primary-btn-sm` compact variant.
//
// JSX (all /tg/* pages) NOT touched. Telegram safe-area / 100dvh / theme
// tokens preserved. BL-179 formatEmail fix in TgDealPage preserved (regression
// guard).
//
// Никаких backend / Prisma / API / auth / AI ledger / Telegram bot runtime /
// EU gateway / dependency changes в этом блоке.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function stripTsxComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

const TELEGRAM_CSS = readFrontend('src/features/telegram/telegram.css')
const TG_DASHBOARD_SRC = readFrontend('src/features/telegram/TgDashboardPage.tsx')
const TG_DEAL_SRC = readFrontend('src/features/telegram/TgDealPage.tsx')
const TG_CLIENT_SRC = readFrontend('src/features/telegram/TgClientPage.tsx')
const TG_NOT_LINKED_SRC = readFrontend('src/features/telegram/TgNotLinkedPage.tsx')
const TELEGRAM_LAYOUT_SRC = readFrontend('src/features/telegram/TelegramLayout.tsx')

function extractCssBlock(css: string, selector: string): string {
  const noComments = stripCssComments(css)
  const escaped = selector.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
  const re = new RegExp(`(^|\\n)${escaped}\\s*\\{[^}]+\\}`, 'm')
  const m = noComments.match(re)
  return m ? m[0] : ''
}

// ── A. .tg-primary-btn defensive sizing/padding/gap ────────────────────────

test('telegram.css: .tg-primary-btn использует min-height: 48px (NOT fixed height) — allows growth on narrow viewports', () => {
  const block = extractCssBlock(TELEGRAM_CSS, '.tg-primary-btn')
  assert.ok(block.length > 0, '.tg-primary-btn declaration должен присутствовать')
  assert.ok(
    /\bmin-height\s*:\s*48px\b/.test(block),
    '.tg-primary-btn ДОЛЖЕН иметь min-height: 48px (preserves WCAG-friendly tap target)',
  )
  // Regression guard: must NOT revert to fixed `height: 48px`. Use negative
  // lookbehind to avoid matching the `height: 48px` substring inside the
  // `min-height: 48px` declaration (- is a non-word char, so naive \b would
  // match inside min-height).
  assert.ok(
    !/(?<!min-)\bheight\s*:\s*48px\b/.test(block),
    '.tg-primary-btn НЕ должен иметь фиксированную height: 48px — это вернёт squeeze на длинных Russian labels',
  )
})

test('telegram.css: .tg-primary-btn имеет vertical padding (breathing для multi-line edge cases)', () => {
  const block = extractCssBlock(TELEGRAM_CSS, '.tg-primary-btn')
  // Padding must include a vertical component > 0. Accept `6px 20px` (preferred) or any non-zero vertical shorthand.
  assert.ok(
    /\bpadding\s*:\s*(?:[1-9]\d*px|0\.[1-9]\d*\w+)\s+\d+\w+/.test(block),
    '.tg-primary-btn должен иметь padding с ненулевой vertical компонентой (не padding: 0 20px)',
  )
  // Explicit regression guard against the exact zero-vertical form.
  assert.ok(
    !/\bpadding\s*:\s*0(?:px)?\s+\d+px\s*;/.test(block),
    '.tg-primary-btn НЕ должен использовать padding: 0 Npx (zero vertical breathing — это squeeze regression)',
  )
})

test('telegram.css: .tg-primary-btn имеет gap default + line-height + text-align', () => {
  const block = extractCssBlock(TELEGRAM_CSS, '.tg-primary-btn')
  assert.ok(
    /\bgap\s*:\s*8px\b/.test(block),
    '.tg-primary-btn должен иметь gap: 8px default (consumer no longer needs inline gap-2)',
  )
  assert.ok(
    /\bline-height\s*:\s*1\.25\b/.test(block),
    '.tg-primary-btn должен иметь line-height: 1.25 (readable multi-line)',
  )
  assert.ok(
    /\btext-align\s*:\s*center\b/.test(block),
    '.tg-primary-btn должен иметь text-align: center (explicit center for multi-line wrap)',
  )
})

test('telegram.css: .tg-primary-btn сохраняет accent token + theme-safe shadow + tap states', () => {
  const block = extractCssBlock(TELEGRAM_CSS, '.tg-primary-btn')
  // Token discipline preserved (TELEGRAM-MINIAPP-POLISH-1 invariants).
  assert.ok(/background\s*:\s*var\(--accent\)/.test(block), '.tg-primary-btn должен использовать var(--accent) (Mini App theme)')
  assert.ok(/box-shadow\s*:[^;]*var\(--accent\)/.test(block), '.tg-primary-btn должен сохранить accent-soft box-shadow')
  // Hover/active opacity rule still present (separate selector).
  assert.ok(
    /\.tg-primary-btn:active[\s\S]{0,200}opacity\s*:\s*0\.9/.test(stripCssComments(TELEGRAM_CSS)),
    '.tg-primary-btn:active/:hover opacity transitions должны сохраниться',
  )
})

// ── B. .tg-primary-btn-sm compact variant — same pattern at smaller scale ──

test('telegram.css: .tg-primary-btn.tg-primary-btn-sm использует min-height: 40px (NOT fixed)', () => {
  const block = extractCssBlock(TELEGRAM_CSS, '.tg-primary-btn.tg-primary-btn-sm')
  assert.ok(block.length > 0, '.tg-primary-btn.tg-primary-btn-sm declaration должен присутствовать')
  assert.ok(
    /\bmin-height\s*:\s*40px\b/.test(block),
    '.tg-primary-btn-sm должен иметь min-height: 40px',
  )
  assert.ok(
    !/(?<!min-)\bheight\s*:\s*40px\b/.test(block),
    '.tg-primary-btn-sm НЕ должен иметь фиксированную height: 40px (squeeze regression guard)',
  )
  // Vertical padding > 0.
  assert.ok(
    /\bpadding\s*:\s*[1-9]\d*px\s+\d+px/.test(block),
    '.tg-primary-btn-sm должен иметь vertical padding ≥ 4px',
  )
})

// ── C. JSX usages preserved — consumers still apply .tg-primary-btn ────────

test('TgDealPage / TgClientPage / TgNotLinkedPage / TgDashboardPage: все 4 surface продолжают использовать .tg-primary-btn', () => {
  // No JSX refactor in this block — consumers unchanged.
  assert.ok(
    /className="tg-primary-btn[^"]*"/.test(TG_DEAL_SRC),
    'TgDealPage должен сохранить usage .tg-primary-btn (Open full card CTA)',
  )
  assert.ok(
    /className="tg-primary-btn[^"]*"/.test(TG_CLIENT_SRC),
    'TgClientPage должен сохранить usage .tg-primary-btn',
  )
  assert.ok(
    /className="tg-primary-btn[^"]*"/.test(TG_NOT_LINKED_SRC),
    'TgNotLinkedPage должен сохранить usage .tg-primary-btn',
  )
  assert.ok(
    /className="tg-primary-btn\s+tg-primary-btn-sm[^"]*"/.test(TG_DASHBOARD_SRC),
    'TgDashboardPage должен сохранить usage .tg-primary-btn.tg-primary-btn-sm для Retry button',
  )
})

// ── D. TelegramLayout safe-area / 100dvh preserved ─────────────────────────

test('TelegramLayout: safe-area / 100dvh / theme tokens preserved (not touched в этом блоке)', () => {
  // Pin что мы не сломали Telegram WebView layout invariants.
  assert.ok(
    /safe-area-inset|safe-area|env\(\s*safe-area-inset/.test(TELEGRAM_LAYOUT_SRC),
    'TelegramLayout должен сохранить safe-area-inset handling',
  )
  assert.ok(
    /100dvh|min-h-dvh|minHeight.*100dvh/.test(TELEGRAM_LAYOUT_SRC) || /100dvh/.test(TELEGRAM_LAYOUT_SRC),
    'TelegramLayout должен сохранить 100dvh / min-h-dvh для Telegram WebView',
  )
})

// ── E. BL-179 regression guard — TgDealPage formatEmail fix intact ─────────

test('TgDealPage: BL-179 formatEmail filter preserved (synthetic emails не leak)', () => {
  // Pin что наш TELEGRAM-MINIAPP-UI-FIX-1 не сломал предыдущий display fix.
  assert.ok(
    /import\s+\{[^}]*\bformatEmail\b[^}]*\}\s+from\s+['"]@\/utils\/formatContact['"]/.test(TG_DEAL_SRC),
    'TgDealPage должен сохранить import formatEmail (BL-179)',
  )
  assert.ok(
    /formatEmail\(\s*deal\.client\.email\s*\)/.test(TG_DEAL_SRC),
    'TgDealPage должен сохранить вызов formatEmail(deal.client.email) (BL-179)',
  )
  const stripped = stripTsxComments(TG_DEAL_SRC)
  assert.ok(
    !/<Row\s+label=["']Email["']\s+value=\{\s*deal\.client\.email\s*\}/.test(stripped),
    'TgDealPage НЕ должен возвращать raw `<Row label="Email" value={deal.client.email} />` (BL-179 regression guard)',
  )
})

// ── F. Token discipline — .tg-* namespace не содержит хардкод blue ─────────

test('telegram.css: .tg-* namespace не содержит #2D5BFF / Tailwind blue (TELEGRAM-MINIAPP-POLISH-1 carry-over)', () => {
  const stripped = stripCssComments(TELEGRAM_CSS)
  assert.ok(!/#2D5BFF/i.test(stripped), 'telegram.css не должен содержать #2D5BFF')
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(stripped),
    'telegram.css не должен содержать Tailwind blue классы',
  )
})

// ── G. Discipline — no native dialogs / console в .tg-* pages ──────────────

test('Telegram Mini App pages: нет native dialogs / console (carry-over discipline)', () => {
  for (const [name, src] of [
    ['TgDashboardPage', TG_DASHBOARD_SRC],
    ['TgDealPage', TG_DEAL_SRC],
    ['TgClientPage', TG_CLIENT_SRC],
    ['TgNotLinkedPage', TG_NOT_LINKED_SRC],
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
