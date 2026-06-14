import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1 contract tests.
//
// Owner manual browser smoke нашёл два бага после photo upload/save flow и
// PropertyQuickView photo viewer:
//
// Bug 1 — Property filters wrong:
//   property `Квартира · Жилая` появлялся под вкладкой «Коммерция». Root cause:
//   backend `listProperties` принимал validated `listingCategory` параметр, но
//   silently игнорировал его (никакого `where.type` mapping). Frontend верил
//   ответу backend-а без re-filtering и рендерил полный pool в каждом category
//   tab. Counts (3 separate API calls с разными listingCategory) returned
//   identical totals.
//
// Bug 2 — PropertyQuickView photos counted но не visible:
//   QuickView показывал photo count = 3, но hero показывал только thin
//   cropped strips. Root cause: BL-171 button-conversion добавил
//   `.pqv-hero-button { display: block }` который overrides `.pqv-hero
//   { display: flex }`; в Safari/некоторых UA `<button>` с `<img height: 100%>`
//   schlопывает content-area в 0 при отсутствии min-height chain.
//
// Fix:
//   (a) Backend — добавлен listingCategory → type mapping в `listProperties`
//       (residential → not commercial, commercial → commercial, rent →
//       sentinel `__rent_not_persisted__` → empty result by design; future
//       PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 добавит rent column).
//   (b) Frontend — новый `matchesCategory()` helper, applied defensively
//       к visible list даже после backend fix-а (защита от stale deploy).
//   (c) Photo source — новый `getPhotoSrc()` helper с `publicUrl ?? storagePath`
//       fallback chain.
//   (d) CSS — `display: block` дропнут из `.pqv-hero-button`, добавлены
//       `min-height: 180px` на `.pqv-hero` / `.pqv-hero-img` + mobile @540
//       `min-height: 150px` overrides.
//
// Никаких schema / migration / API payload / auth / AI ledger / Telegram /
// EU gateway / dependency изменений.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')

function readFrontend(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'frontend', rel), 'utf8')
}

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

const HELPERS_SRC = readFrontend('src/features/properties/helpers.ts')
const PAGE_SRC = readFrontend('src/features/properties/pages/PropertiesListPage.tsx')
const PQV_SRC = readFrontend('src/features/properties/components/PropertyQuickView.tsx')
const PROPERTIES_CSS = readFrontend('src/features/properties/properties.css')
const PHOTO_UPLOAD_SRC = readFrontend('src/features/properties/components/PhotoUpload.tsx')
const PROPERTIES_SERVICE_SRC = readBackend('src/services/properties.service.ts')
const ROUTES_SRC = readBackend('src/routes/properties.routes.ts')

// ── A. Backend listProperties honors `listingCategory` ─────────────────────

test('backend listProperties: destructures `listingCategory` from query (added in PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1)', () => {
  assert.ok(
    /const\s+\{[^}]*\blistingCategory\b[^}]*\}\s*=\s*query/.test(PROPERTIES_SERVICE_SRC),
    'listProperties должен destructure `listingCategory` из query (раньше was silently dropped)',
  )
})

// PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 — `listingCategory` is now a persisted column
// (`listing_category`), no longer derived from `type`. The old `type`-mapping + the
// `__rent_not_persisted__` sentinel are gone; `rent` persists like any other category.
test('backend listProperties: filters by the persisted `listingCategory` column', () => {
  assert.ok(
    /if\s*\(listingCategory\)\s*where\[['"]listingCategory['"]\]\s*=\s*listingCategory/.test(PROPERTIES_SERVICE_SRC),
    'listProperties должен фильтровать по persisted where.listingCategory = listingCategory',
  )
})

test('backend listProperties: `rent` is now persistable — no `__rent_not_persisted__` sentinel, no type-derived mapping', () => {
  assert.ok(!/__rent_not_persisted__/.test(PROPERTIES_SERVICE_SRC), 'sentinel должен быть удалён — rent persisted')
  assert.ok(
    !/where\[['"]type['"]\]\s*=\s*\{\s*not:\s*['"]commercial['"]/.test(PROPERTIES_SERVICE_SRC),
    'старый type-derived residential mapping должен быть удалён',
  )
})

test('backend listProperties: listingCategory filter is independent of `type` (no `!type &&` gating)', () => {
  assert.ok(
    !/if\s*\(!type\s*&&\s*listingCategory\)/.test(PROPERTIES_SERVICE_SRC),
    'listingCategory теперь отдельная колонка — фильтр не зависит от type',
  )
})

test('backend createProperty/updateProperty persist listingCategory + mapProperty reads it', () => {
  assert.ok(
    /listingCategory:\s*input\.listingCategory/.test(PROPERTIES_SERVICE_SRC),
    'createProperty должен записывать input.listingCategory',
  )
  assert.ok(
    /if\s*\(['"]listingCategory['"] in input\)\s*data\[['"]listingCategory['"]\]\s*=\s*input\.listingCategory/.test(PROPERTIES_SERVICE_SRC),
    'updateProperty должен обновлять listingCategory когда present',
  )
  assert.ok(
    /listingCategory:\s*row\.listingCategory/.test(PROPERTIES_SERVICE_SRC),
    'mapProperty должен читать persisted row.listingCategory (не derived из type)',
  )
})

test('Prisma Property model + additive migration add the persisted listing_category column', () => {
  const schema = readBackend('prisma/schema.prisma')
  assert.ok(
    /listingCategory\s+String\s+@default\(['"]residential['"]\)\s+@map\(['"]listing_category['"]\)/.test(schema),
    'Property model должен иметь listingCategory String @default("residential") @map("listing_category")',
  )
  const migSql = readBackend('prisma/migrations/20260614153731_add_property_listing_category/migration.sql')
  assert.ok(/ADD COLUMN "listing_category" TEXT NOT NULL DEFAULT 'residential'/.test(migSql), 'migration должен ADD COLUMN listing_category (additive)')
  assert.ok(/UPDATE "properties" SET "listing_category" = 'commercial' WHERE "type" = 'commercial'/.test(migSql), 'migration должен backfill commercial')
})

test('backend properties.routes.ts: NO new routes added in this fix (behavior-only change)', () => {
  // Регрессия-guard: ensure что мы не случайно добавили /properties/upload
  // или другие route-ы как side-effect.
  assert.ok(
    !/router\.\w+\(\s*['"]\/upload['"]/.test(ROUTES_SRC),
    'properties.routes.ts не должен содержать /upload route',
  )
  // Standard 8 routes should still be there.
  const mutations = ROUTES_SRC.match(/router\.(get|post|put|delete)\(/g) || []
  assert.ok(
    mutations.length >= 7 && mutations.length <= 10,
    `Expected ~7-10 routes в properties.routes.ts, got ${mutations.length} (sanity guard against accidental route changes)`,
  )
})

// ── B. Frontend matchesCategory helper exists и используется консистентно ──

test('helpers.ts: exports `matchesCategory(property, category)`', () => {
  assert.ok(
    /export\s+function\s+matchesCategory\s*\(\s*property:\s*Property,\s*category:\s*ListingCategory\s*\):\s*boolean/.test(HELPERS_SRC),
    'helpers.ts должен экспортировать matchesCategory(property, category): boolean',
  )
  assert.ok(
    /return\s+getCategory\(property\)\s*===\s*category/.test(HELPERS_SRC),
    'matchesCategory должен использовать getCategory(property) === category (consistent с derive logic)',
  )
})

test('helpers.ts: exports `matchesStatus(property, status)` с empty string passthrough', () => {
  assert.ok(
    /export\s+function\s+matchesStatus\s*\(\s*property:\s*Property,\s*status:\s*PropertyStatus\s*\|\s*''\s*\):\s*boolean/.test(HELPERS_SRC),
    'helpers.ts должен экспортировать matchesStatus(property, status)',
  )
  assert.ok(
    /if\s*\(!status\)\s*return\s+true/.test(HELPERS_SRC),
    'matchesStatus должен возвращать true когда status — empty (Все статусы)',
  )
})

test('helpers.ts: exports `getPhotoSrc(photo)` с publicUrl ?? storagePath fallback', () => {
  assert.ok(
    /export\s+function\s+getPhotoSrc\s*\(\s*photo:\s*PropertyPhoto\s*\):\s*string\s*\|\s*null/.test(HELPERS_SRC),
    'helpers.ts должен экспортировать getPhotoSrc(photo): string | null',
  )
  assert.ok(
    /photo\.publicUrl\s*\?\?\s*photo\.storagePath/.test(HELPERS_SRC),
    'getPhotoSrc должен использовать publicUrl ?? storagePath chain',
  )
  // Empty / non-string должны возвращать null.
  assert.ok(
    /typeof\s+candidate\s*===\s*['"]string['"]\s*&&\s*candidate\.length\s*>\s*0\s*\?\s*candidate\s*:\s*null/.test(HELPERS_SRC),
    'getPhotoSrc должен возвращать null для empty / non-string значений',
  )
})

// ── C. PropertiesListPage uses defensive client-side filter ────────────────

test('PropertiesListPage: imports matchesCategory + applies к visibleProperties', () => {
  assert.ok(
    /import\s+\{[^}]*\bmatchesCategory\b[^}]*\}\s+from\s+['"]@\/features\/properties\/helpers['"]/.test(PAGE_SRC),
    'PropertiesListPage должен импортировать matchesCategory из helpers',
  )
  assert.ok(
    /const\s+visibleProperties\s*=\s*useMemo\(\s*\(\)\s*=>\s*properties\.filter\(\(p\)\s*=>\s*matchesCategory\(p,\s*category\)\)/.test(PAGE_SRC),
    'PropertiesListPage должен иметь visibleProperties = properties.filter(matchesCategory(p, category))',
  )
})

test('PropertiesListPage: visible cards + stats используют один и тот же visibleProperties (no drift)', () => {
  // visibleProperties.map → grid/list рендер; stats — useMemo на visibleProperties.
  assert.ok(
    /visibleProperties\.map\(\(property\)\s*=>\s*\(\s*<PropertyCard/.test(PAGE_SRC),
    'Grid view должен использовать visibleProperties.map для PropertyCard рендера',
  )
  assert.ok(
    /useMemo\(\(\)\s*=>\s*\{[\s\S]{0,1200}visibleProperties\.filter\(\(p\)\s*=>\s*p\.status\s*===\s*['"]active['"]\)/.test(PAGE_SRC),
    'stats useMemo должен derive из visibleProperties (а не сырых properties)',
  )
})

test('PropertiesListPage: empty-state gate уважает visibleProperties (не сырое properties)', () => {
  // Если backend случайно вернёт всё подряд, мы хотим показать «нет в этой
  // категории» если client filter дал 0.
  assert.ok(
    /visibleProperties\.length\s*===\s*0/.test(PAGE_SRC),
    'Empty-state условие должно сравнивать visibleProperties.length === 0',
  )
})

// ── D. PropertyQuickView: uses getPhotoSrc + heroPhotoSrc fallback ─────────

test('PropertyQuickView: импортирует getPhotoSrc и derives viewablePhotos через него', () => {
  assert.ok(
    /import\s+\{[^}]*\bgetPhotoSrc\b[^}]*\}\s+from\s+['"]@\/features\/properties\/helpers['"]/.test(PQV_SRC),
    'PropertyQuickView должен импортировать getPhotoSrc',
  )
  assert.ok(
    /property\.photos\s*\.map\(getPhotoSrc\)[\s\S]{0,200}\.filter\(\(url\)[^)]*=>\s*url\s*!==\s*null/.test(PQV_SRC),
    'viewablePhotos должен использовать .map(getPhotoSrc).filter(non-null)',
  )
})

test('PropertyQuickView: hero src derives из heroPhotoSrc (property.thumbnail ?? viewablePhotos[0])', () => {
  assert.ok(
    /const\s+heroPhotoSrc[\s\S]{0,200}property\.thumbnail\s*\?\?\s*viewablePhotos\[0\]\s*\?\?\s*null/.test(PQV_SRC),
    'PropertyQuickView должен derive heroPhotoSrc с fallback chain',
  )
  assert.ok(
    /viewableCount\s*>\s*0\s*&&\s*heroPhotoSrc/.test(PQV_SRC),
    'Hero button должен быть gated на viewableCount > 0 && heroPhotoSrc (не только viewableCount)',
  )
  assert.ok(
    /src=\{heroPhotoSrc\}/.test(PQV_SRC),
    'Hero <img> должен использовать src={heroPhotoSrc}',
  )
})

test('PropertyQuickView: hero img alt включает property.address (a11y)', () => {
  assert.ok(
    /alt=\{`Фото объекта \$\{property\.address\}`\}/.test(PQV_SRC) ||
    /alt=\{`[^`]*\$\{property\.address\}[^`]*`\}/.test(PQV_SRC),
    'Hero <img> alt должен включать property.address',
  )
})

// ── E. CSS: .pqv-hero / .pqv-hero-img / .pqv-hero-button height defenses ───

test('properties.css: .pqv-hero имеет min-height: 180px defensive guard', () => {
  const block = PROPERTIES_CSS.match(/\.pqv-hero\s*\{[^}]+\}/)?.[0] ?? ''
  assert.ok(/height:\s*180px/.test(block), '.pqv-hero должен сохранить height: 180px')
  assert.ok(/min-height:\s*180px/.test(block), '.pqv-hero должен иметь min-height: 180px (defense vs Safari button-baseline collapse)')
})

test('properties.css: .pqv-hero-img имеет min-height: 180px (no thin-strip collapse)', () => {
  const block = PROPERTIES_CSS.match(/\.pqv-hero-img\s*\{[^}]+\}/)?.[0] ?? ''
  assert.ok(/height:\s*100%/.test(block), '.pqv-hero-img должен иметь height: 100%')
  assert.ok(/min-height:\s*180px/.test(block), '.pqv-hero-img должен иметь min-height: 180px (фото никогда не сходлится в thin strip)')
  assert.ok(/object-fit:\s*cover/.test(block), '.pqv-hero-img должен использовать object-fit: cover')
})

test('properties.css: mobile @540 overrides min-height to 150px', () => {
  assert.ok(
    /@media\s*\(max-width:\s*540px\)\s*\{[\s\S]{0,400}\.pqv-hero\s*\{\s*height:\s*150px;\s*min-height:\s*150px/.test(PROPERTIES_CSS),
    '.pqv-hero @ ≤540px должен иметь height: 150px + min-height: 150px',
  )
  assert.ok(
    /\.pqv-hero-img\s*\{\s*min-height:\s*150px\s*;?\s*\}/.test(PROPERTIES_CSS),
    '.pqv-hero-img @ ≤540px должен иметь min-height: 150px',
  )
})

test('properties.css: .pqv-hero-button НЕ overrides display: block (regression fix)', () => {
  // Это критическая регрессия из BL-171. Если кто-то вернёт `display: block`,
  // фото снова коллапсируется в thin strip в Safari.
  const rawBlock = PROPERTIES_CSS.match(/\.pqv-hero-button\s*\{[^}]+\}/)?.[0] ?? ''
  assert.ok(rawBlock.length > 0, '.pqv-hero-button declaration должен присутствовать')
  // Strip CSS comments так чтобы не матчить mentions of `display: block` в
  // explanatory comment (которое объясняет почему МЫ его убрали).
  const block = rawBlock.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(
    !/\bdisplay\s*:\s*block\b/.test(block),
    '.pqv-hero-button НЕ должен задавать display: block — это override-ит .pqv-hero `display: flex` и фото schлопывается в Safari',
  )
})

// ── F. Don't-touch invariants — PhotoUpload BL-164 preserved ───────────────

test('PhotoUpload.tsx: BL-164 FileReader.readAsDataURL preserved', () => {
  assert.ok(
    /readAsDataURL/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить FileReader.readAsDataURL (BL-164)',
  )
  assert.ok(
    !/['"]\/properties\/upload['"]/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload не должен ссылаться на /properties/upload route',
  )
})

test('PhotoUpload.tsx: MIME + size validation preserved', () => {
  assert.ok(
    /ALLOWED_TYPES[\s\S]{0,200}image\/jpeg[\s\S]{0,100}image\/png[\s\S]{0,100}image\/webp/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить MIME whitelist',
  )
  assert.ok(
    /maxSizeMb\s*\*\s*1024\s*\*\s*1024/.test(PHOTO_UPLOAD_SRC),
    'PhotoUpload должен сохранить size guard',
  )
})

// ── G. Discipline — no native dialogs / console in touched files ───────────

test('PropertiesListPage + PropertyQuickView: no native dialogs / console', () => {
  for (const [name, src] of [['PropertiesListPage', PAGE_SRC], ['PropertyQuickView', PQV_SRC]] as const) {
    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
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

test('PropertyQuickView: preserved — CreateDealModal flow / related deals / openFull', () => {
  // PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1 не должен сломать существующий
  // QuickView contract.
  assert.ok(
    /<CreateDealModal[\s\S]{0,400}defaultPropertyId=\{property\.id\}/.test(PQV_SRC),
    'CreateDealModal flow должен оставаться: defaultPropertyId',
  )
  assert.ok(
    /dealsApi\.getAll\(\)/.test(PQV_SRC),
    'Related deals fetch (dealsApi.getAll) должен сохраниться',
  )
  assert.ok(
    /navigate\(`\/app\/properties\/\$\{property\.id\}`\)/.test(PQV_SRC),
    '«Открыть карточку» navigate должен сохраниться',
  )
})

test('properties.css: .pqv-* namespace не содержит хардкод #2D5BFF / Tailwind blue', () => {
  // Token discipline — colors via CSS vars.
  assert.ok(!/#2D5BFF/i.test(PROPERTIES_CSS), 'properties.css не должен содержать #2D5BFF')
  // Note: некоторые `bg-blue-` могут быть в comment-блоках в edit-pages
  // (carry-over), но в pqv namespace и в pcm — нет.
  const pqvBlock = PROPERTIES_CSS.match(/PROPERTY QUICK VIEW[\s\S]*?(?=\/\* ═{2,}|$)/)?.[0] ?? ''
  assert.ok(
    !/text-blue-|bg-blue-|border-blue-/.test(pqvBlock),
    'pqv namespace не должен содержать Tailwind blue классы',
  )
})
