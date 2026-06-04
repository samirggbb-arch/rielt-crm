import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3 contract tests
// (supersedes BL-176 and BL-177 — both based on wrong-theory CSS-only fixes
// for a problem that requires a JSX wrapper).
//
// Owner staging re-smoke after BL-176 + BL-177: thumbnails still broken.
// DevTools screenshot showed `<button class="pqv-thumb">` correctly sized
// 48×48, child `<img class="pqv-thumb-img" src="data:image/jpeg;base64,...">`
// with valid src — but img rendered as a tiny diagonal/strip inside the
// button instead of filling the 48×48 box.
//
// Real root cause: browser quirk where `<img>` as a DIRECT child of `<button>`
// has its `position: absolute` declaration silently overridden by the button-
// element's UA content layout (notably Safari/WebKit). Even though the CSS
// `position: absolute; inset: 0` ships in the bundle, the rendered img is
// not absolutely positioned — it falls back to button-content flow.
//
// FIX-3 escape hatch (JSX + CSS, both minimal):
//   1) Wrap the img in `<span class="pqv-thumb-frame">` inside the button.
//      The span is a normal element — absolute positioning on it works
//      reliably; the img inside the span is a normal block child filling
//      via standard percentages.
//   2) `.pqv-thumb-frame { position: absolute; inset: 0; display: block;
//      overflow: hidden }` — single shared class used by BOTH `.pqv-thumb`
//      and `.pqv-viewer-thumb` (no duplication).
//   3) `.pqv-thumb-img` and `.pqv-viewer-thumb-img` simplified to standard
//      `display: block; width: 100%; height: 100%; object-fit: cover` —
//      no more `position: absolute; inset: 0` since the wrapper handles it.
//   4) Mobile @540 cleanup: removed BL-176 leftover `min-width`/`min-height`
//      on img rules (redundant with wrapper-driven fill).
//
// JSX `PropertyQuickView.tsx` updated minimally — only added `<span>` wrapper
// around each `<img>` in both rails. Button onClick, role, aria-label, active
// state preserved exactly.
//
// BL-175 hero fix preserved (regression guards intact).
//
// Никаких backend / Prisma / API / auth / AI ledger / Telegram / EU gateway /
// dependency изменений.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

const PQV_SRC = readFrontend('src/features/properties/components/PropertyQuickView.tsx')
const PROPERTIES_CSS = readFrontend('src/features/properties/properties.css')

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function extractBlock(css: string, selector: string): string {
  const noComments = stripComments(css)
  const re = new RegExp(`(^|\\n|\\s)${selector.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\s*\\{[^}]+\\}`, 'm')
  const m = noComments.match(re)
  return m ? m[0] : ''
}

// ── A. .pqv-thumb (button) — position: relative + button reset + min-* ─────

test('properties.css: .pqv-thumb имеет position: relative + appearance: none + display: block + min-* floor', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-thumb')
  assert.ok(block.length > 0, '.pqv-thumb declaration должен присутствовать')
  assert.ok(
    /\bposition\s*:\s*relative\b/.test(block),
    '.pqv-thumb ДОЛЖЕН иметь position: relative — positioning context для `.pqv-thumb-frame` wrapper (PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3).',
  )
  assert.ok(
    /\bappearance\s*:\s*none\b/.test(block),
    '.pqv-thumb должен иметь appearance: none (UA button reset)',
  )
  assert.ok(
    /\bdisplay\s*:\s*block\b/.test(block),
    '.pqv-thumb должен иметь display: block (button-content layout safeguard)',
  )
  assert.ok(/\bwidth\s*:\s*56px\s*;/.test(block), '.pqv-thumb должен иметь width: 56px')
  assert.ok(/\bheight\s*:\s*56px\s*;/.test(block), '.pqv-thumb должен иметь height: 56px')
  assert.ok(
    /\bmin-width\s*:\s*56px\s*;/.test(block),
    '.pqv-thumb должен иметь min-width: 56px (defensive floor, защита от collapse в flex/scroll контекстах)',
  )
  assert.ok(
    /\bmin-height\s*:\s*56px\s*;/.test(block),
    '.pqv-thumb должен иметь min-height: 56px (defensive floor matching explicit height)',
  )
})

test('properties.css: .pqv-thumb-frame wrapper (FIX-3) absolute-fills button via inset: 0', () => {
  // The escape-hatch wrapper that bypasses `<img>`-direct-child-of-`<button>`
  // quirk. Shared by `.pqv-thumb` and `.pqv-viewer-thumb` (same class).
  const block = extractBlock(PROPERTIES_CSS, '.pqv-thumb-frame')
  assert.ok(block.length > 0, '.pqv-thumb-frame declaration должен присутствовать (escape-hatch wrapper)')
  assert.ok(
    /\bposition\s*:\s*absolute\b/.test(block),
    '.pqv-thumb-frame ДОЛЖЕН иметь position: absolute (fills button via inset: 0)',
  )
  assert.ok(/\binset\s*:\s*0\b/.test(block), '.pqv-thumb-frame ДОЛЖЕН иметь inset: 0')
  assert.ok(/\bdisplay\s*:\s*block\b/.test(block), '.pqv-thumb-frame должен иметь display: block (<span> default is inline)')
  assert.ok(/\boverflow\s*:\s*hidden\b/.test(block), '.pqv-thumb-frame должен иметь overflow: hidden (img cover containment)')
})

test('properties.css: .pqv-thumb сохраняет button styling (padding/border/background/overflow)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-thumb')
  assert.ok(/\bpadding\s*:\s*0\s*;/.test(block), '.pqv-thumb должен иметь padding: 0 (UA button padding reset)')
  assert.ok(/\bborder-radius\s*:\s*8px\s*;/.test(block), '.pqv-thumb должен сохранить border-radius: 8px')
  assert.ok(/\bborder\s*:\s*1px\s+solid\s+var\(--c-line\)\s*;/.test(block), '.pqv-thumb должен сохранить border: 1px solid var(--c-line)')
  assert.ok(/\boverflow\s*:\s*hidden\s*;/.test(block), '.pqv-thumb должен сохранить overflow: hidden (img cover containment)')
  assert.ok(/\bcursor\s*:\s*pointer\s*;/.test(block), '.pqv-thumb должен иметь cursor: pointer')
  assert.ok(/\bflex\s*:\s*0\s+0\s+auto\s*;/.test(block), '.pqv-thumb должен иметь flex: 0 0 auto (не растягивается в flex rail)')
})

// ── B. .pqv-thumb-img — standard fill inside the .pqv-thumb-frame wrapper ──

test('properties.css: .pqv-thumb-img standard fill (display: block + 100% × 100% + object-fit cover); NO direct absolute (handled by wrapper)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-thumb-img')
  assert.ok(block.length > 0, '.pqv-thumb-img declaration должен присутствовать')
  // PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3: img lives inside `.pqv-thumb-frame`
  // wrapper (a `<span>`). The wrapper handles absolute fill of the button;
  // the img normal-block-fills the wrapper. No absolute on img itself.
  assert.ok(/\bwidth\s*:\s*100%\s*;/.test(block), '.pqv-thumb-img должен иметь width: 100%')
  assert.ok(/\bheight\s*:\s*100%\s*;/.test(block), '.pqv-thumb-img должен иметь height: 100%')
  assert.ok(/\bobject-fit\s*:\s*cover\s*;/.test(block), '.pqv-thumb-img должен использовать object-fit: cover')
  assert.ok(/\bdisplay\s*:\s*block\s*;/.test(block), '.pqv-thumb-img должен иметь display: block')
  // Critical regression guard: position is no longer needed on img — the
  // wrapper provides it. Pinning `!position: absolute` prevents future agent
  // from re-adding absolute on img (the FIX-1/FIX-2 wrong-theory leftover).
  assert.ok(
    !/\bposition\s*:\s*absolute\b/.test(block),
    '.pqv-thumb-img НЕ должен иметь position: absolute — это работа `.pqv-thumb-frame` wrapper (FIX-3). Если absolute вернётся на img, мы опять упираемся в button-direct-child quirk.',
  )
})

// ── C. .pqv-viewer-thumb — same preventive pattern ─────────────────────────

test('properties.css: .pqv-viewer-thumb имеет position: relative + button reset (preventive same pattern)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-viewer-thumb')
  assert.ok(block.length > 0, '.pqv-viewer-thumb declaration должен присутствовать')
  assert.ok(
    /\bposition\s*:\s*relative\b/.test(block),
    '.pqv-viewer-thumb должен иметь position: relative (positioning context для absolutely-positioned img)',
  )
  assert.ok(/\bappearance\s*:\s*none\b/.test(block), '.pqv-viewer-thumb должен иметь appearance: none')
  assert.ok(/\bdisplay\s*:\s*block\b/.test(block), '.pqv-viewer-thumb должен иметь display: block')
  assert.ok(/\bwidth\s*:\s*64px\s*;/.test(block), '.pqv-viewer-thumb должен иметь width: 64px')
  assert.ok(/\bheight\s*:\s*48px\s*;/.test(block), '.pqv-viewer-thumb должен иметь height: 48px')
  assert.ok(/\bmin-width\s*:\s*64px\s*;/.test(block), '.pqv-viewer-thumb должен иметь min-width: 64px')
  assert.ok(/\bmin-height\s*:\s*48px\s*;/.test(block), '.pqv-viewer-thumb должен иметь min-height: 48px')
})

test('properties.css: .pqv-viewer-thumb-img standard fill (no direct absolute — handled by .pqv-thumb-frame wrapper)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-viewer-thumb-img')
  assert.ok(block.length > 0, '.pqv-viewer-thumb-img declaration должен присутствовать')
  assert.ok(/\bwidth\s*:\s*100%\s*;/.test(block), '.pqv-viewer-thumb-img должен иметь width: 100%')
  assert.ok(/\bheight\s*:\s*100%\s*;/.test(block), '.pqv-viewer-thumb-img должен иметь height: 100%')
  assert.ok(/\bobject-fit\s*:\s*cover\s*;/.test(block), '.pqv-viewer-thumb-img должен использовать object-fit: cover')
  assert.ok(/\bdisplay\s*:\s*block\s*;/.test(block), '.pqv-viewer-thumb-img должен иметь display: block')
  assert.ok(
    !/\bposition\s*:\s*absolute\b/.test(block),
    '.pqv-viewer-thumb-img НЕ должен иметь position: absolute — handled by `.pqv-thumb-frame` wrapper (FIX-3)',
  )
})

// ── D. .pqv-viewer-thumb.is-active highlight preserved ─────────────────────

test('properties.css: .pqv-viewer-thumb.is-active highlight preserved (BL-171)', () => {
  // Active state pin — owner mentioned "active thumbnail should still be
  // visually highlighted." Это применяется к viewer-thumb (внутри modal),
  // не к main `.pqv-thumb` (тот open viewer без active tracking).
  assert.ok(
    /\.pqv-viewer-thumb\.is-active\s*\{[\s\S]{0,400}border-color:\s*var\(--c-accent\)/.test(PROPERTIES_CSS),
    '.pqv-viewer-thumb.is-active должен сохранить border-color: var(--c-accent)',
  )
  assert.ok(
    /\.pqv-viewer-thumb\.is-active\s*\{[\s\S]{0,400}box-shadow:[\s\S]{0,200}var\(--c-accent-soft\)/.test(PROPERTIES_CSS),
    '.pqv-viewer-thumb.is-active должен сохранить accent-soft box-shadow',
  )
})

// ── E. Mobile @540 — defensive floor matches bumped sizes ──────────────────

function findMobileViewerBlock(): string {
  // В файле есть несколько @media (max-width: 540px) блоков. Нужен именно тот,
  // который содержит .pqv-thumb и .pqv-viewer-thumb (viewer namespace).
  const stripped = stripComments(PROPERTIES_CSS)
  const re = /@media\s*\(max-width:\s*540px\)\s*\{[\s\S]+?\n\}/g
  for (const m of stripped.matchAll(re)) {
    if (m[0].includes('.pqv-thumb') || m[0].includes('.pqv-viewer-thumb')) return m[0]
  }
  return ''
}

test('properties.css: mobile @540 — .pqv-thumb 48×48 + min-* overrides (img min-* removed in FIX-3)', () => {
  const mobileBlock = findMobileViewerBlock()
  assert.ok(mobileBlock.length > 0, 'mobile @media block (viewer namespace) должен присутствовать')
  assert.ok(
    /\.pqv-thumb\s*\{[\s\S]{0,400}width:\s*48px[\s\S]{0,200}min-width:\s*48px[\s\S]{0,200}min-height:\s*48px/.test(mobileBlock),
    'mobile .pqv-thumb должен иметь width 48 + min-width/min-height 48',
  )
  // FIX-3 cleanup: `.pqv-thumb-img` mobile min-* rule removed (redundant with
  // wrapper-driven fill). Pin its absence so future agent doesn't re-add.
  assert.ok(
    !/\.pqv-thumb-img\s*\{[\s\S]{0,200}min-width/.test(mobileBlock),
    'mobile .pqv-thumb-img НЕ должен иметь min-width override (FIX-3 cleanup — wrapper handles fill)',
  )
})

test('properties.css: mobile @540 — .pqv-viewer-thumb 56×42 + min-* overrides (img min-* removed in FIX-3)', () => {
  const mobileBlock = findMobileViewerBlock()
  assert.ok(mobileBlock.length > 0, 'mobile @media block (viewer namespace) должен присутствовать')
  assert.ok(
    /\.pqv-viewer-thumb\s*\{[\s\S]{0,400}width:\s*56px[\s\S]{0,200}min-width:\s*56px[\s\S]{0,200}min-height:\s*42px/.test(mobileBlock),
    'mobile .pqv-viewer-thumb должен иметь width 56 height 42 + min-width 56 min-height 42',
  )
  assert.ok(
    !/\.pqv-viewer-thumb-img\s*\{[\s\S]{0,200}min-width/.test(mobileBlock),
    'mobile .pqv-viewer-thumb-img НЕ должен иметь min-width override (FIX-3 cleanup)',
  )
})

// ── F. Parent rails — flex containers preserved ────────────────────────────

test('properties.css: .pqv-thumb-rail остаётся flex (parent — `<div>`, не `<button>`, нет Safari quirk)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-thumb-rail')
  assert.ok(block.length > 0, '.pqv-thumb-rail declaration должен присутствовать')
  assert.ok(/\bdisplay\s*:\s*flex\b/.test(block), '.pqv-thumb-rail должен оставаться flex (parent <div>, safe)')
  assert.ok(/\boverflow-x\s*:\s*auto\b/.test(block), '.pqv-thumb-rail должен иметь overflow-x: auto (horizontal scroll)')
  assert.ok(/\bflex-wrap\s*:\s*nowrap\b/.test(block), '.pqv-thumb-rail должен иметь flex-wrap: nowrap')
})

test('properties.css: .pqv-viewer-rail остаётся flex (parent — `<div>`)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-viewer-rail')
  assert.ok(block.length > 0, '.pqv-viewer-rail declaration должен присутствовать')
  assert.ok(/\bdisplay\s*:\s*flex\b/.test(block), '.pqv-viewer-rail должен оставаться flex')
})

// ── G. BL-175 hero fix preserved (no regression) ───────────────────────────

test('properties.css: BL-175 `.pqv-hero { display: block }` preserved (no regression)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero')
  assert.ok(block.length > 0, '.pqv-hero declaration должен присутствовать')
  assert.ok(/\bdisplay\s*:\s*block\b/.test(block), '.pqv-hero должен сохранить display: block (BL-175 fix)')
  assert.ok(!/\bdisplay\s*:\s*flex\b/.test(block), '.pqv-hero НЕ должен возвращаться к display: flex (BL-175 regression guard)')
  assert.ok(/\bmin-height\s*:\s*180px\b/.test(block), '.pqv-hero должен сохранить min-height: 180px (BL-173 + BL-175)')
})

test('properties.css: BL-175 `.pqv-hero-img { min-height: 180px + object-fit cover + display block }` preserved', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero-img')
  assert.ok(block.length > 0, '.pqv-hero-img declaration должен присутствовать')
  assert.ok(/\bmin-height\s*:\s*180px\s*;/.test(block), '.pqv-hero-img должен сохранить min-height: 180px')
  assert.ok(/\bobject-fit\s*:\s*cover\s*;/.test(block), '.pqv-hero-img должен сохранить object-fit: cover')
  assert.ok(/\bdisplay\s*:\s*block\s*;/.test(block), '.pqv-hero-img должен сохранить display: block')
})

test('properties.css: BL-175 `.pqv-hero-button` все ещё БЕЗ min-height: inherit (regression guard)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero-button')
  assert.ok(block.length > 0, '.pqv-hero-button declaration должен присутствовать')
  assert.ok(
    !/\bmin-height\s*:\s*inherit\b/.test(block),
    '.pqv-hero-button НЕ должен возвращать min-height: inherit (BL-175 misfire regression guard)',
  )
})

// ── H. JSX preservations — thumb rail markup unchanged ─────────────────────

test('PropertyQuickView: thumbnail rail gated на viewableCount > 1', () => {
  assert.ok(
    /viewableCount\s*>\s*1\s*\?[\s\S]{0,400}pqv-thumb-rail/.test(PQV_SRC),
    'Thumbnail rail должен быть gated на viewableCount > 1',
  )
})

test('PropertyQuickView: каждый thumb — `<button class="pqv-thumb"><span class="pqv-thumb-frame"><img class="pqv-thumb-img"></span></button>` (FIX-3 wrapper)', () => {
  // PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3 critical JSX assertion: the img is
  // wrapped inside a `<span class="pqv-thumb-frame">` to bypass the
  // `<img>`-direct-child-of-`<button>` browser quirk.
  assert.ok(
    /className="pqv-thumb"[\s\S]{0,800}<span\s+className="pqv-thumb-frame"[\s\S]{0,300}<img\s+src=\{url\}[\s\S]{0,200}className="pqv-thumb-img"\s*\/>[\s\S]{0,100}<\/span>/.test(PQV_SRC),
    'Thumb должен быть `<button class="pqv-thumb"><span class="pqv-thumb-frame"><img class="pqv-thumb-img" /></span></button>` (FIX-3 escape-hatch wrapper)',
  )
})

test('PropertyQuickView: viewer-thumb тоже использует `.pqv-thumb-frame` wrapper (same pattern)', () => {
  assert.ok(
    /pqv-viewer-thumb[\s\S]{0,800}<span\s+className="pqv-thumb-frame"[\s\S]{0,300}<img\s+src=\{url\}[\s\S]{0,200}className="pqv-viewer-thumb-img"\s*\/>[\s\S]{0,100}<\/span>/.test(PQV_SRC),
    'Viewer-thumb должен использовать ту же `.pqv-thumb-frame` wrapper-обёртку (no class duplication)',
  )
})

test('PropertyQuickView: thumb onClick открывает viewer на правильный index', () => {
  assert.ok(
    /onClick=\{\(\)\s*=>\s*openPhotoViewer\(i\)\}/.test(PQV_SRC),
    'Thumb onClick должен вызывать openPhotoViewer(i) с правильным index',
  )
})

test('PropertyQuickView: thumb имеет role="listitem" + aria-label с index/total (a11y)', () => {
  assert.ok(
    /role="listitem"/.test(PQV_SRC),
    'Thumb должен иметь role="listitem" (rail имеет role="list")',
  )
  assert.ok(
    /aria-label=\{`Открыть фото \$\{i \+ 1\} из \$\{viewableCount\}`\}/.test(PQV_SRC),
    'Thumb должен иметь aria-label с номером фото',
  )
})

// ── I. Discipline — no native dialogs / console / hardcoded blue ───────────

test('PropertyQuickView: no native dialogs / console (carry-over discipline)', () => {
  const stripped = PQV_SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(stripped),
    'PropertyQuickView не должен использовать window.confirm/prompt/alert',
  )
  assert.ok(
    !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
    'PropertyQuickView не должен содержать console.* вызовов',
  )
})

test('properties.css: thumbnail/viewer-thumb namespace не содержит #2D5BFF / Tailwind blue', () => {
  // Token discipline scan на затронутые namespaces.
  const thumbStart = PROPERTIES_CSS.indexOf('.pqv-thumb-rail')
  const thumbEnd = PROPERTIES_CSS.indexOf('/* ── Viewer modal body ── */')
  const thumbBlock = thumbStart >= 0 && thumbEnd > thumbStart ? PROPERTIES_CSS.slice(thumbStart, thumbEnd) : ''
  assert.ok(thumbBlock.length > 0, '.pqv-thumb-rail block должен найтись для color scan')
  assert.ok(!/#2D5BFF/i.test(thumbBlock), '.pqv-thumb-* section не должен содержать #2D5BFF')
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(thumbBlock),
    '.pqv-thumb-* section не должен содержать Tailwind blue классы',
  )
})
