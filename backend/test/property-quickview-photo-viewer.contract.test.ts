import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// PropertyQuickView photo viewer contract tests
// (PROPERTY-QUICKVIEW-PHOTO-VIEWER-1)
//
// Owner browser smoke: photos сейчас видны только как compact strip/count
// внутри PropertyQuickView, но нет способа открыть фото в большом viewer-е.
//
// Fix: добавлен local viewer state + handlers + clickable hero + optional
// thumbnail rail + nested ModalShell viewer с prev/next + counter + keyboard
// nav (ArrowLeft/ArrowRight). PhotoUpload (BL-164/BL-165 data URL flow),
// CreateDealModal flow, related deals section, edit/delete buttons,
// propertiesApi — НЕ тронуты.
//
// Эти source-scan тесты pin-ят invariants. Никаких runtime / DB / network /
// browser / API / Prisma / auth / Telegram / EU gateway / dependency
// изменений.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

const PQV_SRC = readFrontend('src/features/properties/components/PropertyQuickView.tsx')
const PROPERTIES_CSS = readFrontend('src/features/properties/properties.css')
const PHOTO_UPLOAD_SRC = readFrontend('src/features/properties/components/PhotoUpload.tsx')

// ── A. Viewer state + handlers ─────────────────────────────────────────────

test('PropertyQuickView: viewer state declared (viewerOpen + viewerIndex)', () => {
  assert.ok(
    /useState\(\s*false\s*\)/.test(PQV_SRC) && /\[viewerOpen,\s*setViewerOpen\]/.test(PQV_SRC),
    'PropertyQuickView должен иметь viewerOpen useState',
  )
  assert.ok(
    /\[viewerIndex,\s*setViewerIndex\]\s*=\s*useState\(\s*0\s*\)/.test(PQV_SRC),
    'PropertyQuickView должен иметь viewerIndex useState (initial 0)',
  )
})

test('PropertyQuickView: viewablePhotos derived from property.photos with publicUrl/storagePath fallback', () => {
  // Защита что viewer использует existing photo shape — BL-164 stores
  // base64 data URL в обоих полях; prefer publicUrl, fall back to storagePath.
  //
  // PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1 refactor: fallback logic
  // вынесена в shared `getPhotoSrc()` helper. Accept либо inline form
  // (legacy) либо helper invocation (new). Helper-side fallback chain
  // pinned separately в `helpers.ts` source-scan (см.
  // property-filter-and-photo-visibility.contract.test.ts).
  assert.ok(
    /property\.photos[\s\S]{0,400}\.map\(\s*getPhotoSrc\s*\)/.test(PQV_SRC) ||
    /property\.photos[\s\S]{0,400}\.map\([\s\S]{0,200}publicUrl\s*\?\?\s*p\.storagePath/.test(PQV_SRC),
    'viewablePhotos должен использовать getPhotoSrc helper или inline publicUrl ?? storagePath fallback',
  )
  assert.ok(
    /\.filter\(/.test(PQV_SRC),
    'viewablePhotos должен фильтровать пустые URL',
  )
})

test('PropertyQuickView: openPhotoViewer guard — no-op when no viewable photos', () => {
  // Защита от пустого src в <img> — без viewable photos viewer не открывается.
  assert.ok(
    /openPhotoViewer[\s\S]{0,400}viewableCount\s*===\s*0\s*\)\s*return/.test(PQV_SRC),
    'openPhotoViewer должен early-return при viewableCount === 0',
  )
})

test('PropertyQuickView: prev/next handlers — wrap-around navigation', () => {
  // Plan: choose wrap-around (Next from last → first, Prev from first → last).
  // Тест pin-ит формулы.
  assert.ok(
    /showPrevPhoto[\s\S]{0,300}\(i\s*-\s*1\s*\+\s*viewableCount\)\s*%\s*viewableCount/.test(PQV_SRC),
    'showPrevPhoto должен использовать wrap-around формулу (i - 1 + N) % N',
  )
  assert.ok(
    /showNextPhoto[\s\S]{0,300}\(i\s*\+\s*1\)\s*%\s*viewableCount/.test(PQV_SRC),
    'showNextPhoto должен использовать wrap-around формулу (i + 1) % N',
  )
})

test('PropertyQuickView: ArrowLeft/ArrowRight keyboard nav scoped to open viewer', () => {
  assert.ok(
    /ArrowLeft[\s\S]{0,400}showPrevPhoto/.test(PQV_SRC),
    'PropertyQuickView должен ловить ArrowLeft → showPrevPhoto',
  )
  assert.ok(
    /ArrowRight[\s\S]{0,400}showNextPhoto/.test(PQV_SRC),
    'PropertyQuickView должен ловить ArrowRight → showNextPhoto',
  )
  assert.ok(
    /document\.addEventListener\(\s*['"]keydown['"]/.test(PQV_SRC),
    'PropertyQuickView должен добавлять keydown listener для viewer keyboard nav',
  )
  assert.ok(
    /document\.removeEventListener\(\s*['"]keydown['"]/.test(PQV_SRC),
    'PropertyQuickView keydown listener должен cleanup-ться (no leak)',
  )
})

// ── B. ModalShell viewer integration ───────────────────────────────────────

test('PropertyQuickView: viewer uses ModalShell (not raw cm-overlay / portal)', () => {
  // Pin что viewer построен на shared primitive — не custom global modal.
  const viewerMatch = PQV_SRC.match(/viewerOpen\s*&&\s*activePhoto\s*\?[\s\S]{0,2400}?:\s*null/)
  assert.ok(viewerMatch, 'PropertyQuickView должен иметь viewer modal block (viewerOpen && activePhoto)')
  const viewerBlock = viewerMatch![0]
  assert.ok(
    /<ModalShell\b/.test(viewerBlock),
    'Photo viewer должен рендериться внутри ModalShell',
  )
  assert.ok(
    !/cm-overlay/.test(viewerBlock),
    'Photo viewer не должен использовать raw .cm-overlay',
  )
})

test('PropertyQuickView: viewer ModalShell passes nested prop (z-index above PQV)', () => {
  // PropertyQuickView сам внутри ModalShell на z-index 200. Photo viewer
  // должен быть nested → z-index 240 (per architecture docs §10).
  const viewerMatch = PQV_SRC.match(/viewerOpen\s*&&\s*activePhoto\s*\?[\s\S]{0,2400}?:\s*null/)
  assert.ok(viewerMatch)
  const viewerBlock = viewerMatch![0]
  assert.ok(
    /\bnested\b/.test(viewerBlock),
    'Photo viewer ModalShell должен передавать nested prop для z-index 240',
  )
})

test('PropertyQuickView: viewer counter shows index / total (i + 1 / N)', () => {
  const viewerMatch = PQV_SRC.match(/viewerOpen\s*&&\s*activePhoto\s*\?[\s\S]{0,2400}?:\s*null/)
  assert.ok(viewerMatch)
  const viewerBlock = viewerMatch![0]
  assert.ok(
    /safeIndex\s*\+\s*1[\s\S]{0,200}viewableCount/.test(viewerBlock),
    'Viewer должен показывать counter "i + 1 / N"',
  )
})

test('PropertyQuickView: viewer renders prev/next buttons only when N > 1', () => {
  const viewerMatch = PQV_SRC.match(/viewerOpen\s*&&\s*activePhoto\s*\?[\s\S]{0,2400}?:\s*null/)
  assert.ok(viewerMatch)
  const viewerBlock = viewerMatch![0]
  assert.ok(
    /viewableCount\s*>\s*1[\s\S]{0,1000}pqv-viewer-prev[\s\S]{0,400}pqv-viewer-next/.test(viewerBlock),
    'Viewer должен gate prev/next buttons на viewableCount > 1',
  )
})

test('PropertyQuickView: viewer image src уважает activePhoto + alt включает property.address', () => {
  // Защита от visible broken-image — src driven by activePhoto (filtered).
  const viewerMatch = PQV_SRC.match(/viewerOpen\s*&&\s*activePhoto\s*\?[\s\S]{0,2400}?:\s*null/)
  assert.ok(viewerMatch)
  const viewerBlock = viewerMatch![0]
  assert.ok(
    /src=\{activePhoto\}/.test(viewerBlock),
    'Viewer img должен использовать src={activePhoto} (filtered URL)',
  )
  assert.ok(
    /alt=\{[\s\S]{0,200}property\.address/.test(viewerBlock),
    'Viewer img alt должен включать property.address',
  )
})

// ── C. Hero + thumb rail wiring ────────────────────────────────────────────

test('PropertyQuickView: hero становится <button> с openPhotoViewer когда viewable есть', () => {
  assert.ok(
    /<button[\s\S]{0,400}pqv-hero pqv-hero-button[\s\S]{0,400}onClick=\{\(\)\s*=>\s*openPhotoViewer\(0\)\}/.test(PQV_SRC),
    'Hero должен быть <button class="pqv-hero pqv-hero-button"> с onClick={() => openPhotoViewer(0)}',
  )
})

test('PropertyQuickView: thumbnail rail рендерится только при viewableCount > 1', () => {
  assert.ok(
    /viewableCount\s*>\s*1[\s\S]{0,800}pqv-thumb-rail/.test(PQV_SRC),
    '.pqv-thumb-rail должен быть gated на viewableCount > 1',
  )
})

// ── D. Behavior preservation — must NOT regress ────────────────────────────

test('PropertyQuickView: preserved — CreateDealModal flow (defaultPropertyId + onCreated reload)', () => {
  assert.ok(
    /<CreateDealModal[\s\S]{0,400}defaultPropertyId=\{property\.id\}[\s\S]{0,400}setDealsReloadKey/.test(PQV_SRC),
    'CreateDealModal flow должен оставаться: defaultPropertyId + setDealsReloadKey on onCreated',
  )
})

test('PropertyQuickView: preserved — related deals section (dealsApi.getAll + filter by propertyId)', () => {
  assert.ok(
    /dealsApi\.getAll\(\)/.test(PQV_SRC),
    'PropertyQuickView должен сохранить dealsApi.getAll() для related deals',
  )
  assert.ok(
    /\.filter\(\(d\)\s*=>\s*d\.propertyId\s*===\s*property\.id\)/.test(PQV_SRC),
    'PropertyQuickView должен сохранить client-side filter by propertyId',
  )
})

test('PropertyQuickView: preserved — openFull navigates to /app/properties/:id', () => {
  assert.ok(
    /navigate\(`\/app\/properties\/\$\{property\.id\}`\)/.test(PQV_SRC),
    '«Открыть карточку» должна navigate(`/app/properties/${property.id}`)',
  )
})

test('PropertyQuickView: no native dialogs (window.confirm/prompt/alert)', () => {
  const stripped = PQV_SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(stripped),
    'PropertyQuickView не должен использовать window.confirm/prompt/alert',
  )
})

test('PropertyQuickView: no console.* leak', () => {
  const stripped = PQV_SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/console\.(log|warn|error|debug|info)\s*\(/.test(stripped),
    'PropertyQuickView не должен содержать console.* вызовов',
  )
})

// ── E. CSS namespace presence ──────────────────────────────────────────────

test('properties.css: .pqv-viewer-stage / .pqv-viewer-img / .pqv-viewer-nav declared', () => {
  assert.ok(/\.pqv-viewer-stage\s*\{/.test(PROPERTIES_CSS), '.pqv-viewer-stage должен быть declared')
  assert.ok(/\.pqv-viewer-img\s*\{/.test(PROPERTIES_CSS), '.pqv-viewer-img должен быть declared')
  assert.ok(/\.pqv-viewer-nav\s*\{/.test(PROPERTIES_CSS), '.pqv-viewer-nav должен быть declared')
  assert.ok(/\.pqv-viewer-prev\s*\{/.test(PROPERTIES_CSS), '.pqv-viewer-prev должен быть declared')
  assert.ok(/\.pqv-viewer-next\s*\{/.test(PROPERTIES_CSS), '.pqv-viewer-next должен быть declared')
})

test('properties.css: .pqv-viewer-img использует object-fit: contain (no crop) + max-height', () => {
  // Pin что фото не cropped и не overflows mobile viewport.
  assert.ok(
    /\.pqv-viewer-img\s*\{[\s\S]{0,400}object-fit:\s*contain/.test(PROPERTIES_CSS),
    '.pqv-viewer-img должен использовать object-fit: contain',
  )
  assert.ok(
    /\.pqv-viewer-img\s*\{[\s\S]{0,400}max-height:\s*72vh/.test(PROPERTIES_CSS),
    '.pqv-viewer-img должен иметь max-height: 72vh',
  )
})

test('properties.css: .pqv-viewer-* namespace responsive @ ≤540px (mobile)', () => {
  assert.ok(
    /@media\s*\(max-width:\s*540px\)\s*\{[\s\S]{0,800}\.pqv-viewer-stage/.test(PROPERTIES_CSS),
    '.pqv-viewer-stage должен иметь mobile media rule',
  )
})

test('properties.css: .pqv-* viewer namespace не содержит хардкод hex blue (#2D5BFF)', () => {
  // Token discipline — colors через CSS vars.
  const block = PROPERTIES_CSS.match(/\/\* ═{2,}[\s\S]*?PHOTO VIEWER[\s\S]*$/)?.[0] ?? ''
  assert.ok(block.length > 0, '.pqv-viewer-* CSS block должен присутствовать')
  assert.ok(!/#2D5BFF/i.test(block), '.pqv-viewer-* namespace не должен содержать #2D5BFF')
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(block),
    '.pqv-viewer-* namespace не должен содержать Tailwind blue классы',
  )
})

// ── F. Don't-touch invariants ──────────────────────────────────────────────

test('PhotoUpload.tsx: BL-164 FileReader data URL fix preserved', () => {
  assert.ok(
    /readAsDataURL/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить FileReader.readAsDataURL (BL-164)',
  )
  assert.ok(
    !/['"]\/properties\/upload['"]/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload не должен ссылаться на /properties/upload',
  )
})

test('PhotoUpload.tsx: existing MIME + size validation preserved', () => {
  assert.ok(
    /ALLOWED_TYPES[\s\S]{0,200}image\/jpeg[\s\S]{0,100}image\/png[\s\S]{0,100}image\/webp/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить MIME whitelist',
  )
  assert.ok(
    /maxSizeMb\s*\*\s*1024\s*\*\s*1024/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить size guard',
  )
})
