import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TEST-GAPS-1 / BL-197 — Avito feed XML shape contract.
// **Updated by AVITO-FEED-EXTRACT-1 / BL-202** — `buildFeedXml` was moved
// from `avito.service.ts` to `backend/src/services/avito/avito-feed.service.ts`.
// `avito.service.ts` now re-exports it via `export { buildFeedXml } from
// './avito/avito-feed.service'` so controllers see no change. Every wire-
// format pin below now targets the new file. Behaviour pins (XML literals,
// sync_status whitelist, ordering, NOT_FOUND throw, 7 escapeXml-wrapped
// interpolations) are unchanged — only the source-scan target moves.
//
// Source: backend/src/services/avito/avito-feed.service.ts (helper body)
//         backend/src/services/avito.service.ts (compatibility re-export)
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
  'utf8',
)
const AVITO_FEED_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-feed.service.ts'),
  'utf8',
)
const AVITO_BARREL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)

// Local mirror of escapeXml (kept in sync with avito-xml.behavior.test.ts).
function mirrorEscapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// ─── 1. Per-Ad render mirror ─────────────────────────────────────────────
//
// Mirrors the inline ads-builder closure in buildFeedXml. The mirror
// takes already-projected property + photo rows (the real function reads
// them from Supabase) and produces the same XML fragment per publication.

type MirrorPub = { external_item_id: string | null; property_id: string }
type MirrorProperty = {
  id: string
  address: string | null
  description: string | null
  price: number | null
  area: number | null
  bedrooms: number | null
  property_type: string
}
type MirrorPhoto = { property_id: string; public_url: string | null; sort_order: number }

function mirrorText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function mirrorAdForPublication(
  row: MirrorPub,
  property: MirrorProperty | undefined,
  photos: MirrorPhoto[],
): string {
  if (!property) return ''
  const images = photos
    .map((photo) => mirrorText(photo.public_url))
    .filter(Boolean)
    .map((url) => `    <Image url="${mirrorEscapeXml(url!)}" />`)
    .join('\n')
  return [
    '  <Ad>',
    `    <Id>${mirrorEscapeXml(mirrorText(row.external_item_id) || String(property.id))}</Id>`,
    `    <Category>${property.property_type === 'commercial' ? 'Коммерческая недвижимость' : 'Квартиры'}</Category>`,
    `    <Address>${mirrorEscapeXml(String(property.address || ''))}</Address>`,
    `    <Description>${mirrorEscapeXml(String(property.description || ''))}</Description>`,
    `    <Price>${mirrorEscapeXml(String(property.price || 0))}</Price>`,
    property.area ? `    <Square>${mirrorEscapeXml(String(property.area))}</Square>` : '',
    property.bedrooms ? `    <Rooms>${mirrorEscapeXml(String(property.bedrooms))}</Rooms>` : '',
    images ? `    <Images>\n${images}\n    </Images>` : '',
    '  </Ad>',
  ]
    .filter(Boolean)
    .join('\n')
}

function mirrorWrapFeed(adsXml: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Ads formatVersion="3" target="Avito.ru">\n${adsXml}\n</Ads>\n`
}

// ─── 2. Per-Ad XML shape ─────────────────────────────────────────────────

test('Ad render: minimum required children (Id, Category, Address, Description, Price) with apartment Category', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'avito-123', property_id: 'p1' },
    {
      id: 'p1',
      address: 'Москва, Тверская 1',
      description: 'Квартира',
      price: 25_000_000,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [],
  )
  assert.match(ad, /^ {2}<Ad>$/m)
  assert.match(ad, /^ {2}<\/Ad>$/m)
  assert.match(ad, /<Id>avito-123<\/Id>/)
  assert.match(ad, /<Category>Квартиры<\/Category>/)
  assert.match(ad, /<Address>Москва, Тверская 1<\/Address>/)
  assert.match(ad, /<Description>Квартира<\/Description>/)
  assert.match(ad, /<Price>25000000<\/Price>/)
  // Conditional children must be absent.
  assert.ok(!/<Square>/.test(ad), 'no Square element when area is null')
  assert.ok(!/<Rooms>/.test(ad), 'no Rooms element when bedrooms is null')
  assert.ok(!/<Images>/.test(ad), 'no Images element when photos array empty')
})

test('Ad render: commercial property_type → Category="Коммерческая недвижимость"', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: null, property_id: 'p2' },
    {
      id: 'p2',
      address: 'Бизнес-центр',
      description: '',
      price: 0,
      area: null,
      bedrooms: null,
      property_type: 'commercial',
    },
    [],
  )
  assert.match(ad, /<Category>Коммерческая недвижимость<\/Category>/)
})

test('Ad render: Id falls back to property.id when external_item_id is null', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: null, property_id: 'prop-fallback' },
    {
      id: 'prop-fallback',
      address: '',
      description: '',
      price: 0,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [],
  )
  assert.match(ad, /<Id>prop-fallback<\/Id>/)
})

test('Ad render: empty Address/Description rendered as empty elements (not omitted)', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'x', property_id: 'p3' },
    {
      id: 'p3',
      address: null,
      description: null,
      price: 100,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [],
  )
  assert.match(ad, /<Address><\/Address>/)
  assert.match(ad, /<Description><\/Description>/)
})

test('Ad render: zero price coerces to <Price>0</Price>', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'x', property_id: 'p4' },
    {
      id: 'p4',
      address: '',
      description: '',
      price: 0,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [],
  )
  assert.match(ad, /<Price>0<\/Price>/)
})

test('Ad render: area and bedrooms present → Square + Rooms emitted', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'x', property_id: 'p5' },
    {
      id: 'p5',
      address: 'A',
      description: 'D',
      price: 100,
      area: 75,
      bedrooms: 3,
      property_type: 'apartment',
    },
    [],
  )
  assert.match(ad, /<Square>75<\/Square>/)
  assert.match(ad, /<Rooms>3<\/Rooms>/)
})

test('Ad render: photos with public_url produce <Image url=… /> elements wrapped in <Images>', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'x', property_id: 'p6' },
    {
      id: 'p6',
      address: 'A',
      description: 'D',
      price: 100,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [
      { property_id: 'p6', public_url: 'https://cdn.example.com/1.jpg', sort_order: 0 },
      { property_id: 'p6', public_url: 'https://cdn.example.com/2.jpg', sort_order: 1 },
    ],
  )
  assert.match(ad, /<Images>\n {4}<Image url="https:\/\/cdn\.example\.com\/1\.jpg" \/>\n {4}<Image url="https:\/\/cdn\.example\.com\/2\.jpg" \/>\n {4}<\/Images>/)
})

test('Ad render: photos with null public_url are skipped (truthy filter)', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'x', property_id: 'p7' },
    {
      id: 'p7',
      address: 'A',
      description: 'D',
      price: 100,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [
      { property_id: 'p7', public_url: null, sort_order: 0 },
      { property_id: 'p7', public_url: 'https://cdn.example.com/2.jpg', sort_order: 1 },
    ],
  )
  assert.match(ad, /<Image url="https:\/\/cdn\.example\.com\/2\.jpg" \/>/)
  // No leftover empty/null URL.
  assert.ok(!/<Image url="" \/>/.test(ad))
  assert.ok(!/<Image url="null" \/>/.test(ad))
})

test('Ad render: amp/quote in address get escaped via escapeXml', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'a&b', property_id: 'p8' },
    {
      id: 'p8',
      address: 'Tverskaya & "Main"',
      description: "O'Hare",
      price: 100,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [],
  )
  assert.match(ad, /<Id>a&amp;b<\/Id>/)
  assert.match(ad, /<Address>Tverskaya &amp; &quot;Main&quot;<\/Address>/)
  assert.match(ad, /<Description>O&apos;Hare<\/Description>/)
})

test('Ad render: missing property in lookup → empty string (publication skipped)', () => {
  const ad = mirrorAdForPublication(
    { external_item_id: 'x', property_id: 'orphan' },
    undefined,
    [],
  )
  assert.equal(ad, '')
})

// ─── 3. Root wrapper shape ───────────────────────────────────────────────

test('Feed root: empty publication list still emits the wrapper with formatVersion + target', () => {
  const feed = mirrorWrapFeed('')
  assert.equal(
    feed,
    '<?xml version="1.0" encoding="UTF-8"?>\n<Ads formatVersion="3" target="Avito.ru">\n\n</Ads>\n',
  )
})

test('Feed root: one rendered Ad fragment joins between wrapper tags', () => {
  const adFragment = mirrorAdForPublication(
    { external_item_id: 'x', property_id: 'p9' },
    {
      id: 'p9',
      address: 'A',
      description: 'D',
      price: 100,
      area: null,
      bedrooms: null,
      property_type: 'apartment',
    },
    [],
  )
  const feed = mirrorWrapFeed(adFragment)
  // Root must wrap the ad fragment exactly once.
  const openCount = (feed.match(/<Ads /g) ?? []).length
  const closeCount = (feed.match(/<\/Ads>/g) ?? []).length
  assert.equal(openCount, 1, 'exactly one opening <Ads> tag')
  assert.equal(closeCount, 1, 'exactly one closing </Ads> tag')
  assert.match(feed, /<Ads formatVersion="3" target="Avito\.ru">/)
})

// ─── 4. Source-scan pins for buildFeedXml (BL-202: targets avito-feed.service.ts) ──

test('source-scan: feed root literal `<?xml version="1.0" encoding="UTF-8"?>` preserved', () => {
  assert.ok(
    AVITO_FEED_SRC.includes('<?xml version="1.0" encoding="UTF-8"?>'),
    'buildFeedXml must keep the XML declaration literal',
  )
})

test('source-scan: feed root `<Ads formatVersion="3" target="Avito.ru">` literal preserved', () => {
  assert.ok(
    AVITO_FEED_SRC.includes('<Ads formatVersion="3" target="Avito.ru">'),
    'buildFeedXml must keep the <Ads formatVersion="3" target="Avito.ru"> root literal',
  )
})

test('source-scan: per-Ad child element names preserved (Id, Category, Address, Description, Price, Square, Rooms, Images, Image)', () => {
  for (const tag of [
    '<Id>', '</Id>',
    '<Category>', '</Category>',
    '<Address>', '</Address>',
    '<Description>', '</Description>',
    '<Price>', '</Price>',
    '<Square>', '</Square>',
    '<Rooms>', '</Rooms>',
    '<Images>', '</Images>',
    '<Image url=',
  ]) {
    assert.ok(
      AVITO_FEED_SRC.includes(tag),
      `buildFeedXml must keep the literal child element "${tag}"`,
    )
  }
})

test('source-scan: Category map literal `commercial → "Коммерческая недвижимость" else "Квартиры"` preserved', () => {
  assert.ok(
    /property\['property_type'\]\s*===\s*['"]commercial['"]\s*\?\s*['"]Коммерческая недвижимость['"]\s*:\s*['"]Квартиры['"]/.test(AVITO_FEED_SRC),
    'buildFeedXml Category ternary must remain `commercial ? "Коммерческая недвижимость" : "Квартиры"`',
  )
})

test('source-scan: sync_status whitelist `["feed_ready", "published", "imported"]` preserved (BL-188 carry-over)', () => {
  assert.ok(
    /\.in\(\s*['"]sync_status['"]\s*,\s*\[\s*['"]feed_ready['"]\s*,\s*['"]published['"]\s*,\s*['"]imported['"]\s*\]\s*\)/.test(AVITO_FEED_SRC),
    'buildFeedXml sync_status whitelist must remain ["feed_ready", "published", "imported"]',
  )
})

test('source-scan: publications ordered by updated_at descending', () => {
  assert.ok(
    /\.order\(\s*['"]updated_at['"]\s*,\s*\{\s*ascending:\s*false\s*\}\s*\)/.test(AVITO_FEED_SRC),
    'buildFeedXml must order publications by updated_at desc (most recent first)',
  )
})

test('source-scan: photos ordered by sort_order ascending (deterministic image order)', () => {
  assert.ok(
    /\.order\(\s*['"]sort_order['"]\s*,\s*\{\s*ascending:\s*true\s*\}\s*\)/.test(AVITO_FEED_SRC),
    'buildFeedXml must order photos by sort_order asc (frontend & Avito expect sort_order honoured)',
  )
})

test('source-scan: NOT_FOUND thrown when account lookup by feed token returns null', () => {
  assert.ok(
    /if\s*\(!account\)\s*throw\s+new\s+Error\(\s*['"]NOT_FOUND['"]\s*\)/.test(AVITO_FEED_SRC),
    'buildFeedXml must throw `NOT_FOUND` when getAccountByFeedToken returns null — controller maps this to 404 "Feed not found"',
  )
})

test('source-scan: every dynamic interpolation inside <Ad> goes through escapeXml', () => {
  // The 7 dynamic fields (Id, Address, Description, Price, Square,
  // Rooms, Image url) are interpolated. Pin each escapeXml-wrapped
  // expression so a future agent can't add a raw interpolation.
  const expected = [
    /<Id>\$\{escapeXml\(/,
    /<Address>\$\{escapeXml\(/,
    /<Description>\$\{escapeXml\(/,
    /<Price>\$\{escapeXml\(/,
    /<Square>\$\{escapeXml\(/,
    /<Rooms>\$\{escapeXml\(/,
    /<Image url="\$\{escapeXml\(/,
  ]
  for (const re of expected) {
    assert.ok(re.test(AVITO_FEED_SRC), `buildFeedXml must keep escapeXml around interpolation matching ${re}`)
  }
})

// ─── 5. BL-202 extraction pins ───────────────────────────────────────────

test('BL-202: avito-feed.service.ts exports buildFeedXml', () => {
  assert.ok(
    /export\s+async\s+function\s+buildFeedXml\s*\(/.test(AVITO_FEED_SRC),
    'buildFeedXml must be exported from avito-feed.service.ts',
  )
})

test('BL-202: avito-feed.service.ts imports escapeXml from ./avito-xml.utils (BL-201 carry-over)', () => {
  assert.ok(
    /import\s*\{\s*escapeXml\s*\}\s*from\s*['"]\.\/avito-xml\.utils['"]/.test(AVITO_FEED_SRC),
    'avito-feed.service.ts must import escapeXml from the BL-201 utils module',
  )
})

test('BL-202: getAccountByFeedToken lives in avito-feed.service.ts (private, feed-only)', () => {
  // Private helper, not exported. Lookup keyed on feed_token + is_active=true.
  const fnMatch = AVITO_FEED_SRC.match(/async\s+function\s+getAccountByFeedToken[\s\S]*?\n\}/)
  assert.ok(fnMatch, 'getAccountByFeedToken must live in avito-feed.service.ts')
  const body = fnMatch![0]
  assert.ok(
    /\.eq\(\s*['"]feed_token['"]\s*,\s*feedToken\s*\)/.test(body),
    'getAccountByFeedToken must filter by feed_token',
  )
  assert.ok(
    /\.eq\(\s*['"]is_active['"]\s*,\s*true\s*\)/.test(body),
    'getAccountByFeedToken must require is_active = true (inactive accounts must not serve feed)',
  )
  // Negative pin: helper must not be exported (feed-internal only).
  assert.ok(
    !/export\s+async\s+function\s+getAccountByFeedToken/.test(AVITO_FEED_SRC),
    'getAccountByFeedToken must remain private to avito-feed.service.ts (not exported, not in barrel)',
  )
})

test('BL-202: avito.service.ts re-exports buildFeedXml (back-compat for controller)', () => {
  // Controller still imports avitoService.buildFeedXml — must keep
  // resolving through the existing public module path.
  assert.ok(
    /export\s*\{\s*buildFeedXml\s*\}\s*from\s*['"]\.\/avito\/avito-feed\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must re-export buildFeedXml from ./avito/avito-feed.service so the controller import keeps working',
  )
})

test('BL-202: avito.service.ts no longer defines buildFeedXml locally', () => {
  // Negative pin: ensure the function body is GONE — a duplicate would
  // diverge silently. The re-export statement above does not count as a
  // local function definition.
  assert.ok(
    !/export\s+async\s+function\s+buildFeedXml\s*\(/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must NOT redefine buildFeedXml — BL-202 moved it to ./avito/avito-feed.service',
  )
})

test('BL-202: avito.service.ts no longer defines getAccountByFeedToken locally', () => {
  assert.ok(
    !/async\s+function\s+getAccountByFeedToken/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must NOT keep getAccountByFeedToken — BL-202 moved it (single caller) to ./avito/avito-feed.service',
  )
})

test('BL-202: avito barrel (services/avito/index.ts) re-exports both BL-201 + BL-202 surfaces, nothing more', () => {
  // After BL-202 the barrel may legitimately export escapeXml +
  // buildFeedXml. Negative-pin everything that should NOT yet appear.
  assert.ok(
    /export\s*\{\s*escapeXml\s*\}\s*from\s*['"]\.\/avito-xml\.utils['"]/.test(AVITO_BARREL_SRC),
    'barrel must keep BL-201 escapeXml re-export',
  )
  assert.ok(
    /export\s*\{\s*buildFeedXml\s*\}\s*from\s*['"]\.\/avito-feed\.service['"]/.test(AVITO_BARREL_SRC),
    'barrel must add BL-202 buildFeedXml re-export',
  )
  // Banned: future extraction surfaces (BL-203B+). BL-203A added the
  // four mapper helpers via `./avito-import.mapper` — that path is
  // allowed; only the import service/repo paths remain banned.
  for (const banned of [
    'importItems', 'syncPropertyStats', 'syncPropertyPrice',
    'ingestIncomingMessage', 'publishProperty', 'getPropertyPublication',
    'getOAuthConnectUrl', 'handleOAuthCallback',
    'fetchAvitoToken', 'refreshAccessToken', 'avitoFetch',
    './avito-import.service', './avito-import.repo',
    './avito-stats', './avito-messages',
    './avito-oauth', './avito-token', './avito-publications',
  ]) {
    const re = new RegExp(banned.replace(/[./]/g, '\\$&'))
    assert.ok(
      !re.test(AVITO_BARREL_SRC),
      `barrel must not yet reference ${banned} — only XML + feed + import-mapper extracted (BL-201/202/203A)`,
    )
  }
})

test('BL-202: getAccountByFeedToken not exposed via the barrel (private helper)', () => {
  assert.ok(
    !/getAccountByFeedToken/.test(AVITO_BARREL_SRC),
    'barrel must not expose getAccountByFeedToken — it is feed-internal',
  )
})
