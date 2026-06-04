import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// DASHBOARD-ACTION-OVERLAP-FIX-1 contract tests.
//
// Owner browser UI smoke: on the Dashboard, the CTA action arrow (e.g.,
// "Все →" link in each draggable block's CHead) is visually overlapped by
// the drag/move grip on desktop hover.
//
// Geometry: each draggable grid block renders:
//   <div class="dash-grid-block relative group ...">
//     <div class="hidden lg:block absolute top-2.5 right-2.5 z-20 ..."> ← grip
//       <GripHandle />
//     </div>
//     <div class="dash-liquid-card ...">
//       <div class="dash-card-head mb-4 flex items-start justify-between gap-2">
//         <h3>Title</h3>
//         {action e.g. "Все →"}     ← collides with grip in top-right corner
//       </div>
//       ...
//     </div>
//   </div>
//
// `.dash-liquid-card` has padding-right 22px → action sits at 22px from
// outer edge. Grip is positioned right-2.5 (10px) with ~28px width → grip's
// left edge is at 38px from outer edge. Overlap zone ≈ 16px wide.
//
// Fix (scoped CSS + 2 marker classes):
//   1. JSX adds `dash-grid-block` to the draggable block wrapper (line 1080
//      area) and `dash-card-head` to the CHead row (function `CHead`).
//   2. dashboard.css adds:
//        @media (min-width: 1024px) {
//          .dash-grid-block .dash-card-head { padding-right: 36px; }
//        }
//      Pushes the action 36px (28px grip + 8px breathing) to the left,
//      clear of the grip's left edge. Mobile (<1024px) is unaffected
//      because the grip itself is `hidden lg:block`.
//
// No backend / Prisma / API / payload / auth / AI ledger / Telegram bot
// runtime / EU gateway / dependency changes.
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

const DASHBOARD_PAGE_SRC = readFrontend('src/features/dashboard/DashboardPage.tsx')
const DASHBOARD_CSS = readFrontend('src/features/dashboard/dashboard.css')

// ── A. CSS — the scoped padding rule that reserves space for the grip ─────

test('dashboard.css: scoped lg+ rule reserves right-padding на .dash-card-head внутри .dash-grid-block', () => {
  const stripped = stripCssComments(DASHBOARD_CSS)
  // The exact rule we shipped. Use a flexible regex that tolerates whitespace
  // but requires the precise selector pair + value.
  assert.ok(
    /@media\s*\(min-width:\s*1024px\)\s*\{[\s\S]{0,400}\.dash-grid-block\s+\.dash-card-head\s*\{\s*padding-right:\s*36px[\s\S]{0,40}\}/.test(stripped),
    'dashboard.css должен содержать `@media (min-width: 1024px) { .dash-grid-block .dash-card-head { padding-right: 36px } }` — это резервирует space для drag-grip над action arrow',
  )
})

test('dashboard.css: mobile дorab-grip behavior preserved — .dash-mobile-hint media query intact (MOBILE-FIX-1A carry-over)', () => {
  // The mobile hint (MOBILE-FIX-1A M5) explicitly tells the user that grip is
  // desktop-only. Pin that we didn't accidentally remove it.
  assert.ok(
    /\.dash-mobile-hint\s*\{[\s\S]{0,400}display:\s*none/.test(DASHBOARD_CSS),
    '.dash-mobile-hint должен сохранить `display: none` default (MOBILE-FIX-1A regression guard)',
  )
  assert.ok(
    /@media\s*\(max-width:\s*1023px\)\s*\{[\s\S]{0,200}\.dash-mobile-hint\s*\{\s*display:\s*block/.test(DASHBOARD_CSS),
    '.dash-mobile-hint должен сохранить `@media (max-width: 1023px) { display: block }` (MOBILE-FIX-1A regression guard)',
  )
})

// ── B. JSX — marker classes wired so CSS selector resolves ────────────────

test('DashboardPage: CHead row имеет marker class `dash-card-head` (CSS selector anchor)', () => {
  // The CHead function renders the flex header row. Its className must
  // include `dash-card-head` so the scoped CSS rule applies.
  assert.ok(
    /function\s+CHead[\s\S]{0,1200}className="dash-card-head\s+mb-4\s+flex\s+items-start\s+justify-between\s+gap-2"/.test(DASHBOARD_PAGE_SRC),
    'CHead должен иметь className начинающийся с `dash-card-head mb-4 flex items-start justify-between gap-2`',
  )
})

test('DashboardPage: draggable block wrapper имеет marker class `dash-grid-block`', () => {
  // The outer wrapper of each draggable grid block — same line that contains
  // the BLOCK_SPANS template literal — must include `dash-grid-block` so the
  // scoped CSS rule scopes only to draggable blocks (not AI Command Strip
  // or KPI rows which also use CHead).
  assert.ok(
    /className=\{`dash-grid-block\s+relative\s+group\s+\$\{BLOCK_SPANS\[id\]\}/.test(DASHBOARD_PAGE_SRC),
    'Draggable block wrapper className должен начинаться с `dash-grid-block relative group ${BLOCK_SPANS[id]}` ...',
  )
})

// ── C. Drag-grip JSX preserved (no DnD behavior change) ───────────────────

test('DashboardPage: drag grip остаётся `hidden lg:block absolute top-2.5 right-2.5 z-20` (no behavior/position change)', () => {
  // Pin that we didn't accidentally move the grip's position or change
  // mobile-hidden behavior — both are MOBILE-FIX-1A invariants.
  assert.ok(
    /draggable[\s\S]{0,400}className="hidden\s+lg:block\s+absolute\s+top-2\.5\s+right-2\.5\s+z-20/.test(DASHBOARD_PAGE_SRC),
    'Drag grip должен сохранить `hidden lg:block absolute top-2.5 right-2.5 z-20 ...` className (no position change, mobile-hidden preserved)',
  )
})

test('DashboardPage: drag handlers (onDragStart / onDragEnd / draggable) preserved', () => {
  // Pin that DnD wiring is byte-for-byte unchanged — we didn't drop any
  // handlers as a side effect of CSS-only fix.
  assert.ok(
    /onDragStart=\{\(\)\s*=>\s*onBlockDragStart\(id\)\}/.test(DASHBOARD_PAGE_SRC),
    'onDragStart={() => onBlockDragStart(id)} должен сохраниться',
  )
  assert.ok(
    /onDragEnd=\{onBlockDragEnd\}/.test(DASHBOARD_PAGE_SRC),
    'onDragEnd={onBlockDragEnd} должен сохраниться',
  )
  assert.ok(
    /onDragOver=\{e\s*=>\s*onBlockDragOver\(e,\s*id\)\}/.test(DASHBOARD_PAGE_SRC),
    'onDragOver={e => onBlockDragOver(e, id)} должен сохраниться',
  )
})

// ── D. Discipline — no native dialogs / console / hardcoded blue ──────────

test('DashboardPage: no native dialogs / console (carry-over discipline)', () => {
  const stripped = stripTsxComments(DASHBOARD_PAGE_SRC)
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(stripped),
    'DashboardPage не должен использовать window.confirm/prompt/alert',
  )
  assert.ok(
    !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
    'DashboardPage не должен содержать console.* вызовов',
  )
})

test('dashboard.css: .dash-card-head scoped rule не содержит хардкод #2D5BFF / Tailwind blue (token discipline carry-over)', () => {
  // The new rule must respect the token-discipline invariant. Scan only the
  // rule we added (not the whole file).
  const stripped = stripCssComments(DASHBOARD_CSS)
  const match = stripped.match(/\.dash-grid-block\s+\.dash-card-head\s*\{[^}]+\}/)
  assert.ok(match, 'Could not extract `.dash-grid-block .dash-card-head` rule for token-discipline scan')
  const block = match[0]
  assert.ok(!/#2D5BFF/i.test(block), 'scoped rule не должен содержать #2D5BFF')
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(block),
    'scoped rule не должен содержать Tailwind blue классы',
  )
})

// ── E. Carry-over regression guards — BL-181 / BL-182 modal flows intact ──

test('FloatingActionButton: BL-181 onCreateTask + BL-182 onCreateClient props preserved (regression guards)', () => {
  const fabSrc = readFrontend('src/components/FloatingActionButton.tsx')
  assert.ok(
    /onCreateTask\?:\s*\(\s*\)\s*=>\s*void/.test(fabSrc),
    'FloatingActionButton должен сохранить onCreateTask?: () => void prop (BL-181 regression guard)',
  )
  assert.ok(
    /onCreateClient\?:\s*\(\s*\)\s*=>\s*void/.test(fabSrc),
    'FloatingActionButton должен сохранить onCreateClient?: () => void prop (BL-182 regression guard)',
  )
})

test('Backend dashboard routes не модифицированы (DASHBOARD-ACTION-OVERLAP-FIX-1 is frontend-only)', () => {
  // Smoke check: ensure no backend reference to this fix's name leaked.
  // Dashboard doesn't have a dedicated route file; analytics is the closest.
  // Just verify the fix marker doesn't appear in backend/src.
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
      !/DASHBOARD-ACTION-OVERLAP-FIX-1/.test(src),
      `${path.relative(BACKEND_ROOT, file)} не должен содержать DASHBOARD-ACTION-OVERLAP-FIX-1 marker (frontend-only fix)`,
    )
  }
})
