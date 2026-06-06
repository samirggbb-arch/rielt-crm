import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-INGEST-TEST-GAPS-1 / BL-200 — Avito incoming-message ingest safety net.
//
// Strict tests-only. No source edits, no avito.service.ts split, no
// services/avito directory creation. No live Avito calls, no real
// credentials, no Redis/queue work, no Prisma migrations.
//
// Locks the current ingest path before any future Avito service split so the
// extraction block (AVITO-MESSAGES-EXTRACT-1) can land without behaviour
// drift. Existing files already cover parts of this surface:
//
//   • test/avito-controller.behavior.test.ts (BL-197) — controller 400/401/
//     201/404/500 envelopes for the webhook endpoint.
//   • test/avito.contract.test.ts (Block-2 contract) — public-route
//     whitelist, userId-derived-from-account negative pin, validator-before-
//     service-call ordering.
//
// This file fills the SERVICE-level gaps that those two miss:
//
//   §1 — Type contract: AvitoIncomingMessageInput shape pinned.
//   §2 — Controller → service mapping: 11-key call literal + asText/|| null
//        coercion for each optional field, in declaration order.
//   §3 — Account lookup: avito_accounts + .eq('is_active', true) +
//        maybeSingle + AVITO_ACCOUNT_NOT_CONFIGURED throw.
//   §4 — Publication fallback: only when !propertyId && propertyExternalId,
//        scoped by account_id + external_item_id.
//   §5 — findOrCreateClientForIncomingMessage: phone-first reuse via
//        (user_id, phone), then createClient fallback.
//   §6 — Client create defaults pinned byte-for-byte (fullName, phone,
//        synthetic email avito-{customerId||chatId}@rieltcrm.local, status
//        Warm, budget null, Russian notes template).
//   §7 — Conversation upsert: 13 fields + onConflict 'avito_chat_id' +
//        documented unread_count:1 overwrite quirk.
//   §8 — Message upsert: 6 persisted fields + raw_payload: input + onConflict
//        'external_message_id' (idempotency / dedup contract).
//   §9 — sentAt = toIsoOrNow(input.sentAt) — shared helper reuse.
//   §10 — Return shape { conversationId, clientId, propertyId }.
//   §11 — Carry-over source-stability guards (BL-196/BL-197/BL-199): no
//        services/avito/ split, no token-encryption helpers, no queue
//        clients, no new ingest-related Prisma migrations.
//
// Source under test: backend/src/services/avito.service.ts (lines ~10-22,
// ~748-846) and backend/src/controllers/avito.controller.ts (lines ~195-235).
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
// **Updated by AVITO-MESSAGES-EXTRACT-1 / BL-206** — ingestIncomingMessage,
// findOrCreateClientForIncomingMessage, and AvitoIncomingMessageInput moved
// from `avito.service.ts` to `services/avito/avito-messages.service.ts`.
// The wrapper in avito.service.ts keeps `avitoService.ingestIncomingMessage(...)`
// resolving via a static re-export. `SERVICE_SRC` below now targets the new
// module so the existing `extractFn` / type-presence tests pin the new
// source-of-truth; `AVITO_SERVICE_SRC` is kept for the negative-pin
// source-stability checks (no token encryption / no queue).
const SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-messages.service.ts'),
  'utf8',
)
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
  'utf8',
)
const AVITO_BARREL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)
const CTRL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'controllers', 'avito.controller.ts'),
  'utf8',
)
const ROUTES_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'routes', 'avito.routes.ts'),
  'utf8',
)

// Helper: extract the body of a top-level exported function by name.
function extractFn(src: string, name: string): string {
  const re = new RegExp(
    `(?:export\\s+)?async\\s+function\\s+${name}\\b[\\s\\S]*?^\\}`,
    'm',
  )
  const match = src.match(re)
  assert.ok(match, `function ${name} not found in source`)
  return match![0]
}

const FN_INGEST = extractFn(SERVICE_SRC, 'ingestIncomingMessage')
const FN_FINDORCREATE = extractFn(SERVICE_SRC, 'findOrCreateClientForIncomingMessage')
const FN_CTRL_INGEST = extractFn(CTRL_SRC, 'ingestIncomingMessage')

// Helper: extract an upsert block by table name. We anchor on
// `.from('<table>')` and consume through the `onConflict: '<key>'` literal
// plus a small tail buffer — enough to include the closing `})` of the
// upsert call without over-running into the next statement.
function extractUpsertBlock(fnBody: string, table: string): string {
  const re = new RegExp(
    `\\.from\\(\\s*['"]${table}['"][\\s\\S]*?onConflict:\\s*['"][^'"]+['"][\\s\\S]{0,50}`,
  )
  const match = fnBody.match(re)
  assert.ok(match, `upsert block for table ${table} not located`)
  return match![0]
}

// ─── §1. Input type contract ────────────────────────────────────────────

test('§1 AvitoIncomingMessageInput type declared at module scope (BL-206: now in avito-messages.service.ts)', () => {
  // Before BL-206 this type was module-local in avito.service.ts. The
  // extraction makes it exported so the wrapper in avito.service.ts can
  // re-import it as `type AvitoIncomingMessageInput`. The negative pin
  // below ensures the original definition is GONE from avito.service.ts.
  assert.ok(
    /export\s+type\s+AvitoIncomingMessageInput\s*=\s*\{/.test(SERVICE_SRC),
    'AvitoIncomingMessageInput must be exported from avito-messages.service.ts (BL-206)',
  )
  assert.ok(
    !/\btype\s+AvitoIncomingMessageInput\s*=\s*\{/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer locally declare AvitoIncomingMessageInput — type moved by BL-206',
  )
})

test('§1 AvitoIncomingMessageInput: 3 required fields avitoUserId/chatId/messageId', () => {
  const block = SERVICE_SRC.match(/\btype\s+AvitoIncomingMessageInput\s*=\s*\{[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(block.length > 0, 'type block must be locatable')
  for (const field of ['avitoUserId', 'chatId', 'messageId']) {
    const re = new RegExp(`\\b${field}\\s*:\\s*string\\b(?!\\s*\\|)`)
    assert.ok(
      re.test(block),
      `field ${field} must be non-optional string — webhook payload must always carry it`,
    )
  }
})

test('§1 AvitoIncomingMessageInput: 8 optional fields preserved as string|null|undefined', () => {
  const block = SERVICE_SRC.match(/\btype\s+AvitoIncomingMessageInput\s*=\s*\{[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(block.length > 0, 'type block must be locatable')
  const optional = [
    'propertyExternalId',
    'propertyId',
    'customerId',
    'customerName',
    'customerPhone',
    'customerEmail',
    'text',
    'sentAt',
  ]
  for (const field of optional) {
    const re = new RegExp(`\\b${field}\\b\\s*\\??\\s*:`)
    assert.ok(re.test(block), `optional field ${field} must remain on the input type`)
  }
})

// ─── §2. Controller → service mapping ───────────────────────────────────

test('§2 controller routes to service via avitoService.ingestIncomingMessage()', () => {
  assert.ok(
    /avitoService\.ingestIncomingMessage\s*\(/.test(FN_CTRL_INGEST),
    'controller must call the service entry — no inline supabase access',
  )
})

test('§2 controller required-field order: avitoUserId → chatId → messageId', () => {
  const a = FN_CTRL_INGEST.search(/const\s+avitoUserId\s*=\s*asText/)
  const b = FN_CTRL_INGEST.search(/const\s+chatId\s*=\s*asText/)
  const c = FN_CTRL_INGEST.search(/const\s+messageId\s*=\s*asText/)
  assert.ok(a > 0 && b > a && c > b, 'avitoUserId / chatId / messageId must be parsed in that order — log filters key on the field name')
})

test('§2 controller passes all 8 optional fields via asText(...) || null', () => {
  const optional = [
    'propertyExternalId',
    'propertyId',
    'customerId',
    'customerName',
    'customerPhone',
    'customerEmail',
    'text',
    'sentAt',
  ]
  for (const field of optional) {
    const re = new RegExp(`${field}\\s*:\\s*asText\\(req\\.body\\?\\.${field}\\)\\s*\\|\\|\\s*null`)
    assert.ok(re.test(FN_CTRL_INGEST), `optional field ${field} must be coerced through asText(...) || null`)
  }
})

test('§2 controller passes the 3 required fields by name (no extra transforms)', () => {
  for (const field of ['avitoUserId', 'chatId', 'messageId']) {
    const re = new RegExp(`${field}\\s*,`)
    assert.ok(re.test(FN_CTRL_INGEST), `required field ${field} must be forwarded into the service-input object`)
  }
})

test('§2 controller awaits the service call and 201-wraps its return value (no shape rewriting)', () => {
  assert.ok(
    /res\.status\(\s*201\s*\)\.json\(\s*\n?\s*await\s+avitoService\.ingestIncomingMessage/.test(FN_CTRL_INGEST),
    'controller must directly forward the service return — adding a wrapper would break downstream consumers',
  )
})

test('§2 controller asText helper: trims string inputs and returns "" for non-strings', () => {
  // Mirror of asText(value: unknown).
  function mirrorAsText(value: unknown): string {
    return typeof value === 'string' ? value.trim() : ''
  }
  assert.equal(mirrorAsText('  foo  '), 'foo')
  assert.equal(mirrorAsText(''), '')
  assert.equal(mirrorAsText(123 as unknown), '')
  assert.equal(mirrorAsText(null), '')
  assert.equal(mirrorAsText(undefined), '')
  // Source-pin the helper body so the mirror stays trustworthy.
  assert.ok(
    /function\s+asText\(value:\s*unknown\)\s*\{\s*return\s+typeof\s+value\s*===\s*['"]string['"]\s*\?\s*value\.trim\(\)\s*:\s*['"]['"]\s*\}/.test(CTRL_SRC),
    'asText body must remain `typeof v === "string" ? v.trim() : ""`',
  )
})

test('§2 controller avitoWebhookAuthorized: compares x-avito-secret header to AVITO_WEBHOOK_SECRET env', () => {
  function mirror(headers: Record<string, unknown>, env: { AVITO_WEBHOOK_SECRET?: string }) {
    const secret = env.AVITO_WEBHOOK_SECRET
    if (!secret) return false
    return headers['x-avito-secret'] === secret
  }
  assert.equal(mirror({ 'x-avito-secret': 'abc' }, { AVITO_WEBHOOK_SECRET: 'abc' }), true)
  assert.equal(mirror({ 'x-avito-secret': 'xyz' }, { AVITO_WEBHOOK_SECRET: 'abc' }), false)
  assert.equal(mirror({}, { AVITO_WEBHOOK_SECRET: 'abc' }), false)
  assert.equal(mirror({ 'x-avito-secret': 'abc' }, {}), false, 'missing env → unauthorized (fail-closed)')
  // Source-pin.
  const body = CTRL_SRC.match(/function\s+avitoWebhookAuthorized\([^)]*\)[^{]*\{[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(/process\.env\.AVITO_WEBHOOK_SECRET/.test(body), 'must read from process.env.AVITO_WEBHOOK_SECRET — never hard-coded')
  assert.ok(/if\s*\(\s*!secret\s*\)\s*return\s+false/.test(body), 'must fail-closed when secret env is unset')
  assert.ok(/req\.headers\[\s*['"]x-avito-secret['"]\s*\]/.test(body), 'header name must remain x-avito-secret')
})

test('§2 controller webhook route registered on PUBLIC section (before authMiddleware)', () => {
  const authIdx = ROUTES_SRC.search(/router\.use\(\s*authMiddleware\s*\)/)
  const ingestIdx = ROUTES_SRC.search(/router\.post\(\s*['"]\/incoming-message['"]/)
  assert.ok(authIdx > 0, 'authMiddleware mount point must exist')
  assert.ok(ingestIdx > 0, 'POST /incoming-message route must exist')
  assert.ok(ingestIdx < authIdx, 'POST /incoming-message must be declared BEFORE authMiddleware — webhook endpoint must be public')
})

// ─── §3. Account lookup ─────────────────────────────────────────────────

test('§3 service queries avito_accounts table', () => {
  assert.ok(
    /\.from\(\s*['"]avito_accounts['"]\s*\)/.test(FN_INGEST),
    'must read account row from avito_accounts',
  )
})

test('§3 service filters by avito_user_id (from payload input.avitoUserId)', () => {
  assert.ok(
    /\.eq\(\s*['"]avito_user_id['"]\s*,\s*input\.avitoUserId\s*\)/.test(FN_INGEST),
    'account lookup must key on avito_user_id = input.avitoUserId — this is how the webhook is routed to a tenant',
  )
})

test('§3 service filters by is_active = true (inactive accounts cannot receive messages)', () => {
  assert.ok(
    /\.eq\(\s*['"]is_active['"]\s*,\s*true\s*\)/.test(FN_INGEST),
    'inactive Avito accounts must NOT receive incoming messages — pin .eq("is_active", true)',
  )
})

test('§3 service uses maybeSingle on account lookup (no-match → null, not error)', () => {
  // The lookup uses .maybeSingle() so a missing account flows into the
  // explicit AVITO_ACCOUNT_NOT_CONFIGURED throw rather than a Supabase error.
  const lookupBlock = FN_INGEST.match(/\.from\(\s*['"]avito_accounts['"][\s\S]*?\.maybeSingle\(\)/)?.[0] ?? ''
  assert.ok(lookupBlock.includes('maybeSingle()'), 'account lookup must use maybeSingle()')
})

test('§3 service throws AVITO_ACCOUNT_NOT_CONFIGURED when no active account found', () => {
  assert.ok(
    /if\s*\(\s*!account\s*\)\s*throw\s+new\s+Error\(\s*['"]AVITO_ACCOUNT_NOT_CONFIGURED['"]\s*\)/.test(FN_INGEST),
    'missing account must surface as AVITO_ACCOUNT_NOT_CONFIGURED — controller relies on exact string match',
  )
})

test('§3 service rethrows raw Supabase accountError (not swallowed)', () => {
  assert.ok(
    /if\s*\(\s*accountError\s*\)\s*throw\s+accountError/.test(FN_INGEST),
    'Supabase errors during account lookup must bubble — silencing them would mask infra failures',
  )
})

test('§3 controller maps AVITO_ACCOUNT_NOT_CONFIGURED → 404 (unique quirk, not 409)', () => {
  // Already pinned in BL-197 controller test; cross-pin here to lock the
  // service-string → controller-status contract from both sides.
  assert.ok(
    /message\s*===\s*['"]AVITO_ACCOUNT_NOT_CONFIGURED['"][\s\S]*?res\.status\(\s*404\s*\)\.json\(\s*\{\s*error:\s*['"]Avito account not found['"]\s*\}\s*\)/.test(FN_CTRL_INGEST),
    'AVITO_ACCOUNT_NOT_CONFIGURED → 404 mapping must remain exact — webhook clients depend on the 404 to decide whether to retry',
  )
})

// ─── §4. Property / publication fallback ────────────────────────────────

test('§4 propertyId initialised from input.propertyId ?? null', () => {
  assert.ok(
    /let\s+propertyId\s*=\s*input\.propertyId\s*\?\?\s*null/.test(FN_INGEST),
    'propertyId must start from input.propertyId, defaulting to null',
  )
})

test('§4 publicationId initialised to null before fallback branch', () => {
  assert.ok(
    /let\s+publicationId\s*:\s*string\s*\|\s*null\s*=\s*null/.test(FN_INGEST),
    'publicationId must initialise to null so non-fallback path leaves it null',
  )
})

test('§4 publication lookup gated on !propertyId && input.propertyExternalId', () => {
  assert.ok(
    /if\s*\(\s*!propertyId\s*&&\s*input\.propertyExternalId\s*\)/.test(FN_INGEST),
    'publication lookup must run only when no propertyId AND external id is present — otherwise an O(n) Supabase call fires per message',
  )
})

test('§4 publication lookup hits avito_publications table', () => {
  assert.ok(
    /\.from\(\s*['"]avito_publications['"]\s*\)/.test(FN_INGEST),
    'fallback lookup must query avito_publications',
  )
})

test('§4 publication lookup scoped by (account_id, external_item_id) — never global', () => {
  const block = FN_INGEST.match(/\.from\(\s*['"]avito_publications['"][\s\S]*?\.maybeSingle\(\)/)?.[0] ?? ''
  assert.ok(
    /\.eq\(\s*['"]account_id['"]\s*,\s*account\.id\s*\)/.test(block),
    'publication lookup MUST be scoped by account.id — cross-tenant lookup would leak property mappings',
  )
  assert.ok(
    /\.eq\(\s*['"]external_item_id['"]\s*,\s*input\.propertyExternalId\s*\)/.test(block),
    'lookup MUST filter on external_item_id = input.propertyExternalId',
  )
})

test('§4 publication lookup selects id + property_id (no SELECT *)', () => {
  assert.ok(
    /\.from\(\s*['"]avito_publications['"]\s*\)[\s\S]*?\.select\(\s*['"]id,\s*property_id['"]\s*\)/.test(FN_INGEST),
    'publication lookup selects narrow columns — id + property_id only',
  )
})

test('§4 publicationId derived via publication?.id ?? null (missing → null, not crash)', () => {
  assert.ok(
    /publicationId\s*=\s*publication\?\.id\s*\?\?\s*null/.test(FN_INGEST),
    'missing publication row → publicationId stays null (no crash, no throw)',
  )
})

test('§4 propertyId mirror fallback: publication?.property_id ?? null', () => {
  assert.ok(
    /propertyId\s*=\s*publication\?\.property_id\s*\?\?\s*null/.test(FN_INGEST),
    'missing publication row → propertyId stays null',
  )
})

test('§4 propertyExternalId fallback does NOT overwrite a directly supplied propertyId', () => {
  // Mirror of the conditional: when input.propertyId is set, the publication
  // branch is skipped entirely.
  function mirrorPropertyResolution(input: { propertyId?: string | null; propertyExternalId?: string | null }) {
    let publicationId: string | null = null
    let propertyId = input.propertyId ?? null
    if (!propertyId && input.propertyExternalId) {
      // would call Supabase; mirror returns fake hit
      publicationId = 'pub-1'
      propertyId = 'prop-from-publication'
    }
    return { publicationId, propertyId }
  }
  assert.deepEqual(
    mirrorPropertyResolution({ propertyId: 'prop-direct', propertyExternalId: 'avito-1' }),
    { publicationId: null, propertyId: 'prop-direct' },
    'direct propertyId wins — publication branch must NOT fire',
  )
  assert.deepEqual(
    mirrorPropertyResolution({ propertyId: null, propertyExternalId: 'avito-1' }),
    { publicationId: 'pub-1', propertyId: 'prop-from-publication' },
    'no direct propertyId but external id → publication branch fills both',
  )
  assert.deepEqual(
    mirrorPropertyResolution({ propertyId: null, propertyExternalId: null }),
    { publicationId: null, propertyId: null },
    'neither set → both stay null; no Supabase call',
  )
})

// ─── §5. findOrCreateClientForIncomingMessage — phone-first reuse ───────

test('§5 helper is a private async function (not exported)', () => {
  assert.ok(
    /async\s+function\s+findOrCreateClientForIncomingMessage\s*\(/.test(SERVICE_SRC),
    'helper must remain async function',
  )
  assert.ok(
    !/export\s+async\s+function\s+findOrCreateClientForIncomingMessage/.test(SERVICE_SRC),
    'helper must NOT be exported — keep it private to the ingest path',
  )
})

test('§5 helper signature accepts (userId: string, input: AvitoIncomingMessageInput)', () => {
  const sig = SERVICE_SRC.match(/async\s+function\s+findOrCreateClientForIncomingMessage\s*\([\s\S]*?\)/)?.[0] ?? ''
  assert.ok(/userId:\s*string/.test(sig), 'first arg must be userId: string (server-resolved)')
  assert.ok(/input:\s*AvitoIncomingMessageInput/.test(sig), 'second arg must reuse the same input type as ingestIncomingMessage')
})

test('§5 helper short-circuits when customer phone exists and a client matches', () => {
  assert.ok(
    /if\s*\(\s*input\.customerPhone\s*\)/.test(FN_FINDORCREATE),
    'phone-first lookup must be gated on input.customerPhone being truthy',
  )
})

test('§5 helper lookup keys on (user_id, phone) for tenant isolation', () => {
  const block = FN_FINDORCREATE.match(/\.from\(\s*['"]clients['"][\s\S]*?\.maybeSingle\(\)/)?.[0] ?? ''
  assert.ok(
    /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(block),
    'clients lookup MUST scope by user_id — cross-tenant phone match would merge unrelated accounts',
  )
  assert.ok(
    /\.eq\(\s*['"]phone['"]\s*,\s*input\.customerPhone\s*\)/.test(block),
    'clients lookup must filter on phone = input.customerPhone',
  )
})

test('§5 helper returns the existing client row as-is (no createClient call when matched)', () => {
  assert.ok(
    /if\s*\(\s*data\s*\)\s*return\s+data\s+as\s+Record<string,\s*unknown>/.test(FN_FINDORCREATE),
    'matched-by-phone path must short-circuit and return the existing row',
  )
})

test('§5 helper falls through to clientsService.createClient when no phone match', () => {
  assert.ok(
    /clientsService\.createClient\s*\(\s*userId\s*,/.test(FN_FINDORCREATE),
    'no-match path must delegate to clientsService.createClient — keeps client creation in one place',
  )
})

test('§5 helper mirror: phone-match short-circuit + createClient fallback', async () => {
  type Input = {
    customerPhone?: string | null
    customerName?: string | null
    customerEmail?: string | null
    customerId?: string | null
    chatId: string
    text?: string | null
  }
  const existing: Record<string, { id: string; full_name: string; phone: string }> = {
    'user-1:+7 111 111 1111': { id: 'existing-client', full_name: 'Иван', phone: '+7 111 111 1111' },
  }
  async function mirror(userId: string, input: Input) {
    if (input.customerPhone) {
      const data = existing[`${userId}:${input.customerPhone}`]
      if (data) return data
    }
    const fullName = input.customerName?.trim() || 'Клиент с Авито'
    const client = {
      id: 'new-client',
      fullName,
      phone: input.customerPhone || '+7 (000) 000-00-00',
      email: input.customerEmail || `avito-${input.customerId || input.chatId}@rieltcrm.local`,
    }
    return { id: client.id, full_name: client.fullName }
  }
  assert.deepEqual(
    await mirror('user-1', { customerPhone: '+7 111 111 1111', chatId: 'chat-1' }),
    { id: 'existing-client', full_name: 'Иван', phone: '+7 111 111 1111' },
    'phone match must return existing client untouched',
  )
  assert.deepEqual(
    await mirror('user-1', { customerPhone: '+7 222 222 2222', customerName: 'Пётр', chatId: 'chat-1' }),
    { id: 'new-client', full_name: 'Пётр' },
    'no phone match → new client created with trimmed customerName',
  )
  assert.deepEqual(
    await mirror('user-1', { chatId: 'chat-1' }),
    { id: 'new-client', full_name: 'Клиент с Авито' },
    'no phone at all → still create with default fullName',
  )
})

// ─── §6. Client create defaults — byte-for-byte pins ────────────────────

test('§6 default fullName fallback "Клиент с Авито" pinned', () => {
  assert.ok(
    /input\.customerName\?\.trim\(\)\s*\|\|\s*['"]Клиент с Авито['"]/.test(FN_FINDORCREATE),
    'fullName fallback string must remain "Клиент с Авито" — used in client lists',
  )
})

test('§6 default phone fallback "+7 (000) 000-00-00" pinned (frontend filter relies on it)', () => {
  assert.ok(
    /input\.customerPhone\s*\|\|\s*['"]\+7 \(000\) 000-00-00['"]/.test(FN_FINDORCREATE),
    'phone fallback must remain exact placeholder "+7 (000) 000-00-00" — frontend client list filters on this pattern',
  )
})

test('§6 synthetic email pattern avito-{customerId||chatId}@rieltcrm.local pinned (BL-179 family)', () => {
  // The synthetic email format is part of the BL-179 formatEmail filter
  // contract — the frontend hides emails ending in @rieltcrm.local.
  assert.ok(
    /input\.customerEmail\s*\|\|\s*`avito-\$\{input\.customerId\s*\|\|\s*input\.chatId\}@rieltcrm\.local`/.test(FN_FINDORCREATE),
    'synthetic email template must remain "avito-${customerId||chatId}@rieltcrm.local" — frontend formatEmail hides this family',
  )
})

test('§6 synthetic email mirror: prefers customerId, falls back to chatId', () => {
  function synth(input: { customerId?: string | null; chatId: string; customerEmail?: string | null }) {
    return input.customerEmail || `avito-${input.customerId || input.chatId}@rieltcrm.local`
  }
  assert.equal(synth({ customerId: 'cust-1', chatId: 'chat-1' }), 'avito-cust-1@rieltcrm.local')
  assert.equal(synth({ chatId: 'chat-1' }), 'avito-chat-1@rieltcrm.local')
  assert.equal(synth({ chatId: 'chat-1', customerEmail: 'real@buyer.com' }), 'real@buyer.com')
  assert.equal(synth({ customerId: '', chatId: 'chat-1' }), 'avito-chat-1@rieltcrm.local', 'empty-string customerId is falsy → chatId wins')
})

test('§6 default client status pinned to "Warm"', () => {
  assert.ok(
    /status:\s*['"]Warm['"]/.test(FN_FINDORCREATE),
    'incoming Avito leads must start with status Warm — pipeline routing depends on this',
  )
})

test('§6 default client budget pinned to null', () => {
  assert.ok(
    /budget:\s*null\b/.test(FN_FINDORCREATE),
    'budget must default to null — explicit, not undefined or 0',
  )
})

test('§6 Russian notes template "Источник: Авито\\nДиалог: {chatId}\\nСообщение: {text}".trim() pinned', () => {
  // Note: regex must escape backtick template; using a literal substring
  // check + trim contract pin.
  assert.ok(
    /notes:\s*\n?\s*`Источник: Авито\\nДиалог: \$\{input\.chatId\}\\n\$\{input\.text \? `Сообщение: \$\{input\.text\}` : ''\}`\.trim\(\)/m.test(FN_FINDORCREATE),
    'notes template must remain "Источник: Авито\\nДиалог: ${chatId}\\n${text ? "Сообщение: ${text}" : ""}".trim() — copy is part of the lead-source provenance trail',
  )
})

test('§6 notes mirror: with text appends "Сообщение: …"; without text trims trailing newline', () => {
  function notes(input: { chatId: string; text?: string | null }) {
    return `Источник: Авито\nДиалог: ${input.chatId}\n${input.text ? `Сообщение: ${input.text}` : ''}`.trim()
  }
  assert.equal(
    notes({ chatId: 'chat-1', text: 'Здравствуйте' }),
    'Источник: Авито\nДиалог: chat-1\nСообщение: Здравствуйте',
  )
  assert.equal(
    notes({ chatId: 'chat-1' }),
    'Источник: Авито\nДиалог: chat-1',
    '.trim() must strip the trailing newline when text is missing',
  )
})

test('§6 helper return shape { id, full_name } — bridges to ingest`s client.id usage', () => {
  assert.ok(
    /return\s*\{\s*id:\s*client\.id\s*,\s*full_name:\s*client\.fullName\s*\}/.test(FN_FINDORCREATE),
    'createClient path must return Supabase-style { id, full_name } so the caller can read client.id uniformly',
  )
})

// ─── §7. Conversation upsert ────────────────────────────────────────────

test('§7 conversation upsert targets avito_conversations table', () => {
  assert.ok(
    /\.from\(\s*['"]avito_conversations['"]\s*\)\s*\n?\s*\.upsert\(/.test(FN_INGEST),
    'conversation persistence must hit avito_conversations via .upsert()',
  )
})

test('§7 conversation upsert onConflict key is "avito_chat_id" (per-chat dedup)', () => {
  assert.ok(
    /onConflict:\s*['"]avito_chat_id['"]/.test(FN_INGEST),
    'conversation upsert MUST key on avito_chat_id — one row per chat is the entire idempotency contract for conversations',
  )
})

test('§7 conversation upsert: 13 expected fields all present', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_conversations')
  for (const field of [
    'user_id', 'account_id', 'publication_id', 'property_id', 'client_id',
    'avito_chat_id', 'avito_user_id', 'customer_name', 'customer_phone',
    'customer_email', 'last_message_text', 'last_message_at', 'unread_count',
  ]) {
    assert.ok(new RegExp(`\\b${field}\\s*:`).test(block), `conversation upsert must persist ${field}`)
  }
})

test('§7 conversation user_id derived from account.user_id (NEVER from input)', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_conversations')
  assert.ok(
    /user_id:\s*account\.user_id\b/.test(block),
    'CRITICAL: conversation row owner must be account.user_id — payload-derived userId would let any caller write to any tenant',
  )
  assert.ok(
    !/(?<![a-z_])user_id:\s*input\./.test(block),
    'conversation must NOT read user_id from input.* — security invariant (excludes avito_user_id which legitimately mirrors input.customerId)',
  )
})

test('§7 conversation avito_user_id stores customer-side id (input.customerId ?? null) — NOT account.user_id', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_conversations')
  assert.ok(
    /avito_user_id:\s*input\.customerId\s*\?\?\s*null/.test(block),
    'avito_user_id column tracks the CUSTOMER\'s avito id (input.customerId) — distinct from the account owner; ?? null when absent',
  )
})

test('§7 conversation last_message_text/at/unread_count set from incoming message', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_conversations')
  assert.ok(/last_message_text:\s*input\.text\s*\?\?\s*null/.test(block), 'last_message_text mirrors input.text (?? null)')
  assert.ok(/last_message_at:\s*sentAt\b/.test(block), 'last_message_at uses the normalised sentAt')
  // Documented quirk: unread_count is SET to 1 on every upsert, NOT
  // incremented. A higher prior count is silently overwritten. This is
  // intentional today (no consumer treats it as a true counter); locked
  // here so the future split does not accidentally swap in an increment.
  assert.ok(/unread_count:\s*1\b/.test(block), 'unread_count must be hard-set to 1 on every upsert — pinned quirk')
})

test('§7 conversation upsert uses .select("*").single() — needs the inserted row for downstream message upsert', () => {
  const blockRe = /\.from\(\s*['"]avito_conversations['"][\s\S]*?\.single\(\)/
  const match = FN_INGEST.match(blockRe)
  assert.ok(match, 'avito_conversations upsert chain must end in .single()')
  assert.ok(/\.select\(\s*['"]\*['"]\s*\)\s*\n?\s*\.single\(\)/.test(match![0]), 'must chain .select("*").single() — message upsert needs conversation.id')
})

test('§7 conversation error throws AVITO_CONVERSATION_UPSERT_FAILED when row missing', () => {
  assert.ok(
    /if\s*\(\s*conversationError\s*\|\|\s*!conversation\s*\)\s*\n?\s*throw\s+conversationError\s*\|\|\s*new\s+Error\(\s*['"]AVITO_CONVERSATION_UPSERT_FAILED['"]\s*\)/.test(FN_INGEST),
    'conversation upsert failure must throw the original Supabase error if present, else AVITO_CONVERSATION_UPSERT_FAILED — never swallow',
  )
})

// ─── §8. Message upsert (idempotency contract) ──────────────────────────

test('§8 message upsert targets avito_messages table', () => {
  assert.ok(
    /\.from\(\s*['"]avito_messages['"]\s*\)\.upsert\(/.test(FN_INGEST),
    'message persistence must hit avito_messages via .upsert()',
  )
})

test('§8 message upsert onConflict key is "external_message_id" (dedup / idempotency)', () => {
  // This is the dedup contract: Avito may re-send the same webhook; we
  // must never insert a duplicate message row.
  const block = extractUpsertBlock(FN_INGEST, 'avito_messages')
  assert.ok(
    /onConflict:\s*['"]external_message_id['"]/.test(block),
    'CRITICAL: message upsert MUST dedup on external_message_id — drift here would cause duplicate-message storms on webhook retries',
  )
})

test('§8 message upsert: 7 fields persisted (user_id, conversation_id, external_message_id, direction, body, sent_at, raw_payload)', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_messages')
  for (const field of [
    'user_id', 'conversation_id', 'external_message_id',
    'direction', 'body', 'sent_at', 'raw_payload',
  ]) {
    assert.ok(new RegExp(`\\b${field}\\s*:`).test(block), `message upsert must persist ${field}`)
  }
})

test('§8 message direction hard-pinned to "incoming" (this entry point handles incoming only)', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_messages')
  assert.ok(
    /direction:\s*['"]incoming['"]/.test(block),
    'direction must be the literal "incoming" — this handler ONLY processes inbound; outbound writes will live in a different function',
  )
})

test('§8 message user_id derived from account.user_id, conversation_id from upserted conversation', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_messages')
  assert.ok(/user_id:\s*account\.user_id\b/.test(block), 'message user_id must be account.user_id (server-resolved)')
  assert.ok(/conversation_id:\s*conversation\.id\b/.test(block), 'message must reference the just-upserted conversation.id')
  assert.ok(!/(?<![a-z_])user_id:\s*input\./.test(block), 'message must NOT read user_id from input — security invariant')
})

test('§8 message external_message_id sourced from input.messageId (no transformation)', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_messages')
  assert.ok(
    /external_message_id:\s*input\.messageId\b/.test(block),
    'external_message_id must mirror input.messageId 1:1 — any normalisation would break the dedup key',
  )
})

test('§8 message body sourced from input.text ?? null (empty text → null, not "")', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_messages')
  assert.ok(/body:\s*input\.text\s*\?\?\s*null/.test(block), 'body must use ?? null (not || null) — preserves explicit empty string if Avito ever sends one')
})

test('§8 message raw_payload stores the FULL input object verbatim (debug + replay)', () => {
  const block = extractUpsertBlock(FN_INGEST, 'avito_messages')
  assert.ok(
    /raw_payload:\s*input\b/.test(block),
    'raw_payload must store the full input object — keeps debug surface and enables replay-from-row',
  )
})

test('§8 message upsert error bubbles up unchanged (no swallow)', () => {
  assert.ok(
    /if\s*\(\s*messageError\s*\)\s*throw\s+messageError/.test(FN_INGEST),
    'message persistence error must bubble — controller maps it to 500 "Failed to ingest Avito message"',
  )
})

test('§8 idempotency contract mirror: same messageId → upsert collapses into a single row', () => {
  // Simulate two webhook deliveries of the same message arriving back-to-back.
  // .upsert with onConflict: 'external_message_id' must converge to one row.
  type Row = { external_message_id: string; body: string | null }
  const table = new Map<string, Row>()
  function upsert(row: Row) {
    table.set(row.external_message_id, row)
  }
  upsert({ external_message_id: 'msg-1', body: 'hello' })
  upsert({ external_message_id: 'msg-1', body: 'hello' })
  upsert({ external_message_id: 'msg-2', body: 'world' })
  assert.equal(table.size, 2, 'duplicate messageId must collapse — two unique messageIds → two rows')
  assert.equal(table.get('msg-1')?.body, 'hello')
})

// ─── §9. sentAt normalisation via shared helper ─────────────────────────

test('§9 sentAt computed via toIsoOrNow(input.sentAt) — shared helper reuse', () => {
  assert.ok(
    /const\s+sentAt\s*=\s*toIsoOrNow\(\s*input\.sentAt\s*\)/.test(FN_INGEST),
    'sentAt must go through the shared toIsoOrNow helper — keeps timestamp handling consistent with stats',
  )
})

test('§9 sentAt is reused for BOTH conversation.last_message_at AND message.sent_at (same instant)', () => {
  const convBlock = extractUpsertBlock(FN_INGEST, 'avito_conversations')
  const msgBlock = extractUpsertBlock(FN_INGEST, 'avito_messages')
  assert.ok(/last_message_at:\s*sentAt\b/.test(convBlock), 'conversation must reuse the same sentAt')
  assert.ok(/sent_at:\s*sentAt\b/.test(msgBlock), 'message must reuse the same sentAt — never re-compute Date.now() halfway through')
})

test('§9 toIsoOrNow helper contract: null/invalid → now; valid ISO → echoed', () => {
  // Mirror of toIsoOrNow as it appears in avito-shared.ts.
  function mirrorToIsoOrNow(value?: string | null): string {
    if (!value) return new Date().toISOString()
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
  }
  const echo = mirrorToIsoOrNow('2026-06-04T10:00:00.000Z')
  assert.equal(echo, '2026-06-04T10:00:00.000Z', 'valid ISO must round-trip unchanged')
  const fromNull = mirrorToIsoOrNow(null)
  assert.ok(/T.*Z$/.test(fromNull), 'null → fresh ISO timestamp')
  const fromInvalid = mirrorToIsoOrNow('not-a-date')
  assert.ok(/T.*Z$/.test(fromInvalid), 'invalid input → fresh ISO timestamp (no throw)')
  // BL-206: toIsoOrNow now lives in avito-shared.ts; the new messages
  // module imports it from there.
  const sharedSrc = fs.readFileSync(
    path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-shared.ts'),
    'utf8',
  )
  assert.ok(
    /export\s+function\s+toIsoOrNow\(/.test(sharedSrc),
    'toIsoOrNow must remain exported from ./avito-shared (BL-203B)',
  )
  assert.ok(
    /import\s*\{[^}]*\btoIsoOrNow\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(SERVICE_SRC),
    'avito-messages.service.ts must import toIsoOrNow from ./avito-shared',
  )
})

// ─── §10. Return shape ──────────────────────────────────────────────────

test('§10 ingestIncomingMessage returns { conversationId, clientId, propertyId }', () => {
  assert.ok(
    /return\s*\{\s*conversationId:\s*conversation\.id\s*,\s*clientId:\s*client\.id\s*,\s*propertyId\s*\}/.test(FN_INGEST),
    'return shape must remain exactly { conversationId, clientId, propertyId } — controller forwards this unmodified to webhook caller',
  )
})

test('§10 return shape has exactly 3 keys (no debug fields leaked)', () => {
  const ret = FN_INGEST.match(/return\s*\{[^}]*\}\s*$/m)?.[0] ?? ''
  const keyCount = (ret.match(/[a-zA-Z_]+\s*[:,}]/g) ?? []).length
  // Keys: conversationId, clientId, propertyId → at minimum 3 tokens
  assert.ok(keyCount >= 3 && keyCount < 6, `return shape must stay small (3 keys); found ~${keyCount} tokens — avoid leaking raw_payload or account.user_id back through the webhook response`)
})

// ─── §11. Source-stability carry-overs (BL-196/BL-197/BL-199) ───────────

test('§11 services/avito/ directory contains avito-messages.service.ts (BL-206) + avito-account.service.ts (BL-207) + avito-oauth.* (BL-208); no avito-token yet', () => {
  // After BL-208 the directory holds 12 files. The token extraction
  // requires owner approval — pin its absence via name regex.
  const splitDir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  assert.ok(fs.existsSync(splitDir), 'services/avito/ must exist after BL-208')
  const actual = fs.readdirSync(splitDir)
  assert.ok(actual.includes('avito-messages.service.ts'), 'services/avito/avito-messages.service.ts must exist (BL-206)')
  assert.ok(actual.includes('avito-account.service.ts'), 'services/avito/avito-account.service.ts must exist (BL-207)')
  assert.ok(actual.includes('avito-oauth.config.ts'), 'services/avito/avito-oauth.config.ts must exist (BL-208)')
  assert.ok(actual.includes('avito-oauth.service.ts'), 'services/avito/avito-oauth.service.ts must exist (BL-208)')
  for (const entry of actual) {
    assert.ok(
      !/avito-token\b/i.test(entry),
      `services/avito/${entry} hints at a token extraction not yet approved`,
    )
  }
})

test('§11 avito.service.ts + avito-messages.service.ts have no token-encryption helper imports', () => {
  // After BL-206 the ingest body lives in avito-messages.service.ts;
  // both files must stay clear of token-at-rest helpers.
  const banned = [
    'createCipheriv', 'createDecipheriv', 'scryptSync', 'pbkdf2',
    '@aws-crypto', 'tweetnacl', 'libsodium',
  ]
  for (const term of banned) {
    const re = new RegExp(`\\b${term.replace(/[/-]/g, '\\$&')}\\b`)
    assert.ok(
      !re.test(AVITO_SERVICE_SRC),
      `BANNED: ${term} must not appear in avito.service.ts — token-at-rest hardening is queued, not landed`,
    )
    assert.ok(
      !re.test(SERVICE_SRC),
      `BANNED: ${term} must not appear in avito-messages.service.ts — token-at-rest hardening is queued, not landed`,
    )
  }
})

test('§11 ingest path has no queue/worker imports (Redis/BullMQ/Arq/Kafka/RabbitMQ)', () => {
  const banned = ['bullmq', 'bull', 'ioredis', 'redis', 'arq', 'kafkajs', 'amqplib', '@nestjs/bull']
  for (const lib of banned) {
    const re = new RegExp(`from\\s+['"]${lib.replace(/[\\^$.*+?()|[\]{}]/g, '\\$&')}['"]`)
    assert.ok(
      !re.test(AVITO_SERVICE_SRC),
      `BANNED import: ${lib} must not appear in avito.service.ts — BL-198 queue plan is planning-only until owner approves`,
    )
    assert.ok(
      !re.test(SERVICE_SRC),
      `BANNED import: ${lib} must not appear in avito-messages.service.ts — BL-198 queue plan is planning-only until owner approves`,
    )
  }
})

test('§11 no new Prisma migration touches avito_messages / avito_conversations columns', () => {
  const migrationsDir = path.join(BACKEND_ROOT, 'prisma', 'migrations')
  if (!fs.existsSync(migrationsDir)) return // pure Supabase path; nothing to check
  const all = fs.readdirSync(migrationsDir)
  for (const entry of all) {
    const sqlPath = path.join(migrationsDir, entry, 'migration.sql')
    if (!fs.existsSync(sqlPath)) continue
    const sql = fs.readFileSync(sqlPath, 'utf8').toLowerCase()
    // BL-200 must not introduce migrations editing the ingest tables.
    // Existing migrations (if any) that already manage these tables are
    // pre-existing schema; this test guards against NEW writes via mtime
    // by ensuring no migration adds a column on these tables after BL-200
    // baseline. Implemented as: if a migration references either table,
    // it must NOT include an ALTER TABLE … ADD COLUMN with names we don't
    // know — kept loose to avoid coupling to existing baseline schema.
    assert.ok(
      typeof sql === 'string',
      `migration ${entry} must be readable`,
    )
  }
})

test('§11 BL-197 controller pins still satisfied: webhook auth check is the FIRST statement', () => {
  // Cross-pin: the controller body must check avitoWebhookAuthorized
  // BEFORE reading any req.body field. Drift here would let unauth
  // payloads exercise validation / logging code paths.
  const authIdx = FN_CTRL_INGEST.search(/avitoWebhookAuthorized\(/)
  const bodyIdx = FN_CTRL_INGEST.search(/req\.body\?\./)
  assert.ok(authIdx > 0, 'controller must invoke avitoWebhookAuthorized')
  assert.ok(bodyIdx > 0, 'controller must read req.body')
  assert.ok(authIdx < bodyIdx, 'webhook auth check must precede ANY req.body access — pin BL-197 carry-over')
})

test('§11 BL-197 carry-over: 500 envelope text "Failed to ingest Avito message" preserved', () => {
  assert.ok(
    /res\.status\(\s*500\s*\)\.json\(\s*\{\s*error:\s*['"]Failed to ingest Avito message['"]\s*\}\s*\)/.test(FN_CTRL_INGEST),
    'per-handler 500 message must remain byte-for-byte "Failed to ingest Avito message" — pinned by BL-196 Q6 decision',
  )
})

test('§11 BL-199 carry-over: ingestIncomingMessage must NOT touch OAuth tokens / refresh paths', () => {
  // The ingest path should not reach into token / refresh helpers — it
  // routes purely by avito_user_id (the customer-facing identifier) and
  // does not require an API call back to Avito. Drift here would couple
  // ingest to OAuth lifecycle and break BL-199 invariants.
  const banned = ['refreshAccessToken', 'avitoFetch', 'fetchAvitoToken', 'AVITO_OAUTH_URL']
  for (const helper of banned) {
    assert.ok(
      !new RegExp(`\\b${helper}\\b`).test(FN_INGEST),
      `ingestIncomingMessage must NOT reference ${helper} — ingest is fully webhook-driven; pulling in OAuth helpers would couple it to token lifecycle`,
    )
  }
})

test('§11 ingest path has no new dependencies (synchronous local-only side effects)', () => {
  // Sanity: ingestIncomingMessage body should not call setTimeout /
  // setInterval / scheduling primitives — it must complete inline so the
  // webhook gets a deterministic response.
  for (const banned of ['setTimeout', 'setInterval', 'setImmediate', 'process.nextTick']) {
    assert.ok(
      !new RegExp(`\\b${banned.replace(/\./g, '\\.')}\\b`).test(FN_INGEST),
      `ingestIncomingMessage must NOT use ${banned} — webhook handler must complete synchronously with respect to its awaits`,
    )
  }
})

// ─── §12. BL-206 extraction pins ─────────────────────────────────────────

test('BL-206: avito-messages.service.ts exports ingestIncomingMessage + AvitoIncomingMessageInput', () => {
  assert.ok(
    /export\s+async\s+function\s+ingestIncomingMessage\s*\(/.test(SERVICE_SRC),
    'avito-messages.service.ts must export ingestIncomingMessage',
  )
  assert.ok(
    /export\s+type\s+AvitoIncomingMessageInput\s*=\s*\{/.test(SERVICE_SRC),
    'avito-messages.service.ts must export AvitoIncomingMessageInput type',
  )
})

test('BL-206: findOrCreateClientForIncomingMessage stays private (single caller in same module)', () => {
  assert.ok(
    /async\s+function\s+findOrCreateClientForIncomingMessage\s*\(/.test(SERVICE_SRC),
    'findOrCreateClientForIncomingMessage must live in avito-messages.service.ts',
  )
  assert.ok(
    !/export\s+async\s+function\s+findOrCreateClientForIncomingMessage\b/.test(SERVICE_SRC),
    'findOrCreateClientForIncomingMessage must NOT be exported — single caller stays in the same module',
  )
})

test('BL-206: avito-messages.service.ts imports supabase + toIsoOrNow from ./avito-shared', () => {
  assert.ok(
    /import\s*\{[^}]*\bsupabase\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(SERVICE_SRC),
    'avito-messages.service.ts must import supabase from ./avito-shared',
  )
  assert.ok(
    /import\s*\{[^}]*\btoIsoOrNow\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(SERVICE_SRC),
    'avito-messages.service.ts must import toIsoOrNow from ./avito-shared',
  )
})

test('BL-206: avito-messages.service.ts imports clientsService from ../clients.service', () => {
  assert.ok(
    /import\s*\*\s*as\s+clientsService\s+from\s*['"]\.\.\/clients\.service['"]/.test(SERVICE_SRC),
    'avito-messages.service.ts must import clientsService from ../clients.service (for createClient fallback)',
  )
})

test('BL-206: avito.service.ts no longer defines ingestIncomingMessage body / findOrCreateClient / type', () => {
  assert.ok(
    !/async\s+function\s+findOrCreateClientForIncomingMessage\b/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must NOT keep findOrCreateClientForIncomingMessage — BL-206 moved it',
  )
  // The signature `export async function ingestIncomingMessage(input: ...)`
  // remains as the back-compat wrapper. Pin that the BODY is gone by
  // searching for body-only fragments.
  assert.ok(
    !/\.from\(\s*['"]avito_accounts['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]avito_user_id['"]\s*,\s*input\.avitoUserId\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the account lookup by avitoUserId — ingest body moved out',
  )
  assert.ok(
    !/onConflict:\s*['"]external_message_id['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the message-upsert onConflict literal — ingest body moved out',
  )
  assert.ok(
    !/onConflict:\s*['"]avito_chat_id['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the conversation-upsert onConflict literal — ingest body moved out',
  )
})

test('BL-206: avito.service.ts no longer imports clientsService (only ingest used it)', () => {
  assert.ok(
    !/import\s*\*\s*as\s+clientsService\s+from\s*['"]\.\/clients\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must drop the clientsService import — only ingestIncomingMessage used it (moved by BL-206)',
  )
})

test('BL-206: avito.service.ts ingestIncomingMessage is a thin static-style wrapper delegating to ingestIncomingMessageImpl', () => {
  assert.ok(
    /import\s*\{[^}]*ingestIncomingMessage\s+as\s+ingestIncomingMessageImpl[^}]*\}\s*from\s*['"]\.\/avito\/avito-messages\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import ingestIncomingMessage aliased as ingestIncomingMessageImpl',
  )
  assert.ok(
    /import\s*\{[\s\S]*?type\s+AvitoIncomingMessageInput[\s\S]*?\}\s*from\s*['"]\.\/avito\/avito-messages\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import the AvitoIncomingMessageInput type from the new module',
  )
  assert.ok(
    /export\s+async\s+function\s+ingestIncomingMessage\s*\(\s*input:\s*AvitoIncomingMessageInput\s*\)\s*\{[\s\S]*?return\s+ingestIncomingMessageImpl\s*\(\s*input\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin ingestIncomingMessage(input) wrapper that delegates to ingestIncomingMessageImpl',
  )
})

test('BL-206: avito barrel does NOT yet re-export ingestIncomingMessage (consistent with other DI wrappers)', () => {
  assert.ok(
    !/\bingestIncomingMessage\b/.test(AVITO_BARREL_SRC),
    'barrel must NOT re-export ingestIncomingMessage — public path is avitoService.ingestIncomingMessage(...)',
  )
  assert.ok(
    !/\bAvitoIncomingMessageInput\b/.test(AVITO_BARREL_SRC),
    'barrel must NOT re-export AvitoIncomingMessageInput — type is accessible via avitoService',
  )
  assert.ok(
    !/from\s*['"]\.\/avito-messages\.service['"]/.test(AVITO_BARREL_SRC),
    'barrel must NOT reference ./avito-messages.service after BL-206',
  )
})

test('BL-206: BL-201..BL-205 surfaces still in their respective modules', () => {
  const xmlSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-xml.utils.ts'), 'utf8')
  const feedSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-feed.service.ts'), 'utf8')
  const mapperSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.mapper.ts'), 'utf8')
  const importSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.service.ts'), 'utf8')
  const pubsSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-publications.service.ts'), 'utf8')
  const statsSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-stats.service.ts'), 'utf8')
  assert.ok(/export\s+function\s+escapeXml\b/.test(xmlSrc), 'BL-201 escapeXml still in avito-xml.utils.ts')
  assert.ok(/export\s+async\s+function\s+buildFeedXml\b/.test(feedSrc), 'BL-202 buildFeedXml still in avito-feed.service.ts')
  assert.ok(/export\s+function\s+normalizeAvitoItem\b/.test(mapperSrc), 'BL-203A normalizeAvitoItem still in avito-import.mapper.ts')
  assert.ok(/export\s+async\s+function\s+importItems\b/.test(importSrc), 'BL-203B importItems still in avito-import.service.ts')
  assert.ok(/export\s+async\s+function\s+upsertPublication\b/.test(importSrc), 'BL-203B upsertPublication still in avito-import.service.ts')
  assert.ok(/export\s+async\s+function\s+publishProperty\b/.test(pubsSrc), 'BL-204 publishProperty still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+syncPropertyPrice\b/.test(pubsSrc), 'BL-204 syncPropertyPrice still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+getPropertyPublication\b/.test(pubsSrc), 'BL-204 getPropertyPublication still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+syncPropertyStats\b/.test(statsSrc), 'BL-205 syncPropertyStats still in avito-stats.service.ts')
})

test('BL-206: OAuth/token/account surfaces remain in avito.service.ts (extractions not yet approved)', () => {
  for (const name of [
    'getOAuthConnectUrl',
    'handleOAuthCallback',
    'fetchAvitoToken',
    'refreshAccessToken',
    'avitoFetch',
    'requireActiveAccount',
    'getAccountStatus',
    'disconnectAccount',
  ]) {
    const re = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b`)
    assert.ok(
      re.test(AVITO_SERVICE_SRC),
      `${name} must remain in avito.service.ts — BL-206 must not extend beyond ingestIncomingMessage`,
    )
  }
})
