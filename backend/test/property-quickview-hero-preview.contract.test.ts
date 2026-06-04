import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1 contract tests.
//
// Owner staging re-smoke после BL-173: PropertyQuickView hero для property
// «Казань Мамадышский тракт 8» по-прежнему показывает thin blue/purple
// horizontal strip вместо реального фото. Click на strip открывает viewer
// корректно — данные/URL/viewer logic работают. Bug = hero markup/CSS only.
//
// Root cause (двойной):
// 1) Primary: `.pqv-hero { display: flex }` применяется к `<button>` (через
//    composed `.pqv-hero pqv-hero-button` class). Safari имеет long-standing
//    quirk — `<button>` element ignores `display: flex/grid` and falls back на
//    native button-content algorithm. `<img height: 100%>` resolves height
//    против indeterminate button content-area → коллапсирует к intrinsic
//    baseline (~5-15px) → thin strip. PropertyCard `.pr-hero` (тоже button)
//    использует `display: block` и работает везде.
// 2) Secondary (regression introduced by BL-173): `.pqv-hero-button
//    { min-height: inherit }` cascade-overrides `.pqv-hero { min-height:
//    180px }` (same specificity, later rule wins). `inherit` от parent
//    `.cm-shell-body` (no explicit min-height) → resolves к 0. Defensive
//    floor BL-173 silently neutralized.
//
// Fix (CSS-only):
// (a) `.pqv-hero { display: flex }` → `display: block` (matches working
//     `.pr-hero` pattern).
// (b) `.pqv-hero-empty` repositioned: `position: absolute; inset: 0;
//     display: grid; place-items: center` чтобы placeholder home icon
//     центрировался без flex parent.
// (c) `.pqv-hero-button { min-height: inherit }` удалён — defensive
//     `.pqv-hero { min-height: 180px }` теперь honored.
//
// JSX (PropertyQuickView.tsx) НЕ тронут — все BL-171/BL-173 invariants
// preserved (viewer behavior, photo count, alt с address, etc.).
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
  // Strip CSS comments first — иначе `[^}]+` aborts на `}` literal внутри
  // комментариев (e.g. mentions like `.pqv-hero { min-height: 180px }` в
  // объясняющих docstring-ах).
  const noComments = stripComments(css)
  const re = new RegExp(`(^|\\n|\\s)${selector.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\s*\\{[^}]+\\}`, 'm')
  const m = noComments.match(re)
  return m ? m[0] : ''
}

// ── A. .pqv-hero — primary fix: display: block (not flex) ──────────────────

test('properties.css: .pqv-hero использует display: block (NOT flex) — Safari <button> compat', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero')
  assert.ok(block.length > 0, '.pqv-hero declaration должен присутствовать')
  assert.ok(
    /\bdisplay\s*:\s*block\b/.test(block),
    '.pqv-hero ДОЛЖЕН использовать display: block (PropertyCard .pr-hero proven pattern; Safari `<button>` не honors display: flex/grid)',
  )
  assert.ok(
    !/\bdisplay\s*:\s*flex\b/.test(block),
    '.pqv-hero НЕ должен использовать display: flex — Safari `<button>` ignores it и фото schлопывается в thin strip',
  )
  assert.ok(
    !/\bdisplay\s*:\s*grid\b/.test(block),
    '.pqv-hero НЕ должен использовать display: grid — та же Safari `<button>` quirk',
  )
})

test('properties.css: .pqv-hero сохраняет defensive height + min-height + overflow + position', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero')
  assert.ok(/\bheight\s*:\s*180px\b/.test(block), '.pqv-hero должен иметь height: 180px')
  assert.ok(/\bmin-height\s*:\s*180px\b/.test(block), '.pqv-hero должен иметь min-height: 180px (defensive floor)')
  assert.ok(/\boverflow\s*:\s*hidden\b/.test(block), '.pqv-hero должен иметь overflow: hidden (object-fit cover containment)')
  assert.ok(/\bposition\s*:\s*relative\b/.test(block), '.pqv-hero должен иметь position: relative (для абсолютно-позиционированных детей)')
  assert.ok(/\bborder-radius\s*:\s*12px\b/.test(block), '.pqv-hero должен сохранить border-radius: 12px')
})

// ── B. .pqv-hero-img — block child, fills parent, object-fit cover ─────────

test('properties.css: .pqv-hero-img sизы 100% × 100% + min-height: 180px + object-fit: cover + display: block', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero-img')
  assert.ok(block.length > 0, '.pqv-hero-img declaration должен присутствовать')
  // NOTE: `\b` после `%`/`px` не работает (оба non-word chars), используем `;`/`\s`-terminated формы.
  assert.ok(/\bwidth\s*:\s*100%\s*;/.test(block), '.pqv-hero-img должен иметь width: 100%')
  assert.ok(/\bheight\s*:\s*100%\s*;/.test(block), '.pqv-hero-img должен иметь height: 100%')
  assert.ok(/\bmin-height\s*:\s*180px\s*;/.test(block), '.pqv-hero-img должен иметь min-height: 180px (защита если parent height collapse)')
  assert.ok(/\bobject-fit\s*:\s*cover\s*;/.test(block), '.pqv-hero-img должен использовать object-fit: cover (фото cropped к фрейму без растяжения)')
  assert.ok(/\bdisplay\s*:\s*block\s*;/.test(block), '.pqv-hero-img должен иметь display: block (нет inline baseline collapse)')
})

// ── C. .pqv-hero-empty — placeholder centered via absolute positioning ─────

test('properties.css: .pqv-hero-empty центрируется через position: absolute + grid place-items', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero-empty')
  assert.ok(block.length > 0, '.pqv-hero-empty declaration должен присутствовать')
  assert.ok(
    /\bposition\s*:\s*absolute\b/.test(block),
    '.pqv-hero-empty должен иметь position: absolute (parent теперь block, не flex — placeholder центрируется через absolute + inset:0)',
  )
  assert.ok(/\binset\s*:\s*0\b/.test(block), '.pqv-hero-empty должен иметь inset: 0 (full-cover родителя)')
  assert.ok(/\bdisplay\s*:\s*grid\b/.test(block), '.pqv-hero-empty должен иметь display: grid (для place-items: center)')
  assert.ok(/\bplace-items\s*:\s*center\b/.test(block), '.pqv-hero-empty должен иметь place-items: center (home icon в центре hero)')
})

// ── D. .pqv-hero-button — secondary fix: убран min-height: inherit ─────────

test('properties.css: .pqv-hero-button НЕ содержит min-height: inherit (BL-173 misfire removed)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero-button')
  assert.ok(block.length > 0, '.pqv-hero-button declaration должен присутствовать')
  assert.ok(
    !/\bmin-height\s*:\s*inherit\b/.test(block),
    '.pqv-hero-button НЕ должен иметь min-height: inherit — это cascade-override-ило .pqv-hero { min-height: 180px } к 0 (inherit от parent .cm-shell-body без явного min-height = 0)',
  )
})

test('properties.css: .pqv-hero-button НЕ override-ит display (block from .pqv-hero stands)', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero-button')
  assert.ok(
    !/\bdisplay\s*:\s*(block|flex|grid|inline-block|inline-flex|inline-grid)\b/.test(block),
    '.pqv-hero-button НЕ должен задавать display — `.pqv-hero { display: block }` должен стоять',
  )
})

test('properties.css: .pqv-hero-button сохраняет button reset hygiene', () => {
  const block = extractBlock(PROPERTIES_CSS, '.pqv-hero-button')
  assert.ok(/\bappearance\s*:\s*none\b/.test(block), '.pqv-hero-button должен иметь appearance: none (UA button reset)')
  assert.ok(/\bpadding\s*:\s*0\b/.test(block), '.pqv-hero-button должен иметь padding: 0 (UA button reset)')
  assert.ok(/\bcursor\s*:\s*zoom-in\b/.test(block), '.pqv-hero-button должен иметь cursor: zoom-in (affordance)')
})

// ── E. Mobile @540 overrides preserved ─────────────────────────────────────

test('properties.css: mobile @540 sохраняет .pqv-hero 150px height + min-height (BL-173)', () => {
  assert.ok(
    /@media\s*\(max-width:\s*540px\)\s*\{[\s\S]{0,400}\.pqv-hero\s*\{\s*height:\s*150px;\s*min-height:\s*150px/.test(PROPERTIES_CSS),
    'mobile @540 должен override .pqv-hero { height: 150px; min-height: 150px }',
  )
  assert.ok(
    /\.pqv-hero-img\s*\{\s*min-height:\s*150px/.test(PROPERTIES_CSS),
    'mobile @540 должен override .pqv-hero-img { min-height: 150px }',
  )
})

// ── F. JSX preservations — viewer / count / alt / placeholder branch ───────

test('PropertyQuickView: hero `<button>` gated на viewableCount > 0 && heroPhotoSrc (BL-173 preserved)', () => {
  assert.ok(
    /viewableCount\s*>\s*0\s*&&\s*heroPhotoSrc/.test(PQV_SRC),
    'Hero button gating должен сохраниться: viewableCount > 0 && heroPhotoSrc',
  )
  assert.ok(
    /className=\{`pqv-hero pqv-hero-button \$\{config\.toneClass\}`\}/.test(PQV_SRC),
    'Hero button должен использовать composed `pqv-hero pqv-hero-button` className',
  )
})

test('PropertyQuickView: hero img src=heroPhotoSrc + alt включает address (BL-173 preserved)', () => {
  assert.ok(
    /src=\{heroPhotoSrc\}/.test(PQV_SRC),
    'Hero img должен использовать src={heroPhotoSrc}',
  )
  assert.ok(
    /alt=\{`Фото объекта \$\{property\.address\}`\}/.test(PQV_SRC),
    'Hero img alt должен включать property.address',
  )
  assert.ok(
    /className="pqv-hero-img"/.test(PQV_SRC),
    'Hero img должен использовать className="pqv-hero-img"',
  )
})

test('PropertyQuickView: photo count chip всё ещё рендерится в обеих branches', () => {
  // Count chip присутствует и в button branch (photo), и в div branch (no-photo).
  const chipMatches = PQV_SRC.match(/className="pqv-hero-photos"/g) || []
  assert.ok(chipMatches.length >= 2, `pqv-hero-photos chip должен рендериться в обеих branches (got ${chipMatches.length})`)
})

test('PropertyQuickView: placeholder branch — `<div>` + `<span class="pqv-hero-empty">` для no-photo', () => {
  // No-photo branch использует `<div class="pqv-hero">` + `<span class="pqv-hero-empty">` SVG home.
  assert.ok(
    /className=\{`pqv-hero \$\{config\.toneClass\}`\}/.test(PQV_SRC),
    'No-photo branch должен использовать `<div class="pqv-hero ${toneClass}">`',
  )
  assert.ok(
    /className="pqv-hero-empty"/.test(PQV_SRC),
    'No-photo branch должен рендерить `<span class="pqv-hero-empty">`',
  )
})

test('PropertyQuickView: photo viewer ModalShell `nested` preserved (BL-171)', () => {
  // PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1 не должен сломать viewer modal.
  assert.ok(
    /viewerOpen\s*&&\s*activePhoto[\s\S]{0,2400}<ModalShell[\s\S]{0,400}\bnested\b/.test(PQV_SRC),
    'Photo viewer должен оставаться nested ModalShell',
  )
})

test('PropertyQuickView: openPhotoViewer/showPrev/showNext/keydown preserved (BL-171)', () => {
  assert.ok(/openPhotoViewer\(0\)/.test(PQV_SRC), 'Hero onClick должен открывать viewer на index 0')
  assert.ok(/showPrevPhoto/.test(PQV_SRC), 'showPrevPhoto handler должен существовать')
  assert.ok(/showNextPhoto/.test(PQV_SRC), 'showNextPhoto handler должен существовать')
  assert.ok(/ArrowLeft/.test(PQV_SRC) && /ArrowRight/.test(PQV_SRC), 'ArrowLeft/ArrowRight keyboard handlers должны сохраниться')
})

// ── G. Discipline — touched CSS namespace не содержит хардкод blue ─────────

test('properties.css: .pqv-hero* namespace не содержит #2D5BFF / Tailwind blue', () => {
  // Все hero rules должны идти через CSS токены.
  const startIdx = PROPERTIES_CSS.indexOf('.pqv-hero {')
  const endIdx = PROPERTIES_CSS.indexOf('.pqv-detail-list')
  const heroSection = startIdx >= 0 && endIdx > startIdx ? PROPERTIES_CSS.slice(startIdx, endIdx) : ''
  assert.ok(heroSection.length > 0, '.pqv-hero section должен найтись для color discipline scan')
  assert.ok(!/#2D5BFF/i.test(heroSection), '.pqv-hero* section не должен содержать #2D5BFF')
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(heroSection),
    '.pqv-hero* section не должен содержать Tailwind blue классы',
  )
})

// ── H. No native dialogs / console (touched file) ──────────────────────────

test('PropertyQuickView: нет native dialogs / console (carry-over discipline)', () => {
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
