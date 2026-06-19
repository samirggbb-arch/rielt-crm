import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

import {
  mapTelegramDraftToProperty,
  resolvePropertyType,
  resolveListingCategory,
} from '../src/services/telegram-property.service'

// TELEGRAM-PROPERTY-CREATE-CONFIRM-1 — confirmed text-only property create from a Telegram draft.
// PURE mapping is unit-tested here; the trust boundary (bot secret, server-side userId, no body-userId
// trust, no fake success) + reuse of the existing create path (no schema/migration) are source-scanned.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

// ── enum mapping (the prior sale/rent/category bug area) ─────────────────────────────────
test('resolvePropertyType maps the bot category (KIND) to the canonical enum', () => {
  assert.equal(resolvePropertyType('квартира'), 'apartment')
  assert.equal(resolvePropertyType('студия'), 'apartment')
  assert.equal(resolvePropertyType('комната'), 'apartment')
  assert.equal(resolvePropertyType('дом'), 'house')
  assert.equal(resolvePropertyType('коммерция'), 'commercial')
  assert.equal(resolvePropertyType(undefined), 'apartment') // safe default
})

test('resolveListingCategory: rent ALWAYS wins; commercial sale → commercial; else residential', () => {
  assert.equal(resolveListingCategory('sale', 'apartment'), 'residential')
  assert.equal(resolveListingCategory('rent', 'apartment'), 'rent')
  assert.equal(resolveListingCategory('rent', 'commercial'), 'rent') // rent wins over commercial
  assert.equal(resolveListingCategory('sale', 'commercial'), 'commercial')
  assert.equal(resolveListingCategory(undefined, 'house'), 'residential')
})

test('mapTelegramDraftToProperty: sale apartment → residential/apartment with required fields', () => {
  const r = mapTelegramDraftToProperty({ dealType: 'sale', category: 'квартира', rooms: 2, area: 58, price: 12_000_000, floor: 7, location: 'центр', condition: 'хороший ремонт' })
  assert.ok(r.ok)
  if (!r.ok) return
  assert.equal(r.body.listingCategory, 'residential')
  assert.equal(r.body.propertyType, 'apartment')
  assert.equal(r.body.price, 12_000_000)
  assert.equal(r.body.address, 'центр')
  assert.equal(r.body.area, 58)
  assert.equal(r.body.bedrooms, 2)
  assert.equal(r.body.status, 'draft')
  assert.ok(/Этаж: 7/.test(r.body.description ?? ''), 'floor folded into description (not persisted as a column)')
  assert.ok(/Источник: Telegram/.test(r.body.description ?? ''))
})

test('mapTelegramDraftToProperty: rent apartment → listingCategory rent', () => {
  const r = mapTelegramDraftToProperty({ dealType: 'rent', category: 'квартира', rooms: 1, area: 45, price: 65_000, location: 'квартал' })
  assert.ok(r.ok)
  if (!r.ok) return
  assert.equal(r.body.listingCategory, 'rent')
  assert.equal(r.body.propertyType, 'apartment')
})

test('mapTelegramDraftToProperty: missing address/price → structured validation failure (draft kept)', () => {
  const noPrice = mapTelegramDraftToProperty({ dealType: 'sale', category: 'квартира', location: 'центр' })
  assert.equal(noPrice.ok, false)
  if (noPrice.ok) return
  assert.equal(noPrice.code, 'validation_failed')
  assert.deepEqual(noPrice.missingFields, ['price'])

  const nothing = mapTelegramDraftToProperty({ dealType: 'sale', category: 'квартира' })
  assert.equal(nothing.ok, false)
  if (nothing.ok) return
  assert.deepEqual(nothing.missingFields, ['address', 'price'])
})

test('mapTelegramDraftToProperty produces ONLY canonical create-body fields (fits the existing validator → no schema change)', () => {
  const r = mapTelegramDraftToProperty({ dealType: 'sale', category: 'квартира', price: 1, location: 'x' })
  assert.ok(r.ok)
  if (!r.ok) return
  assert.deepEqual(
    Object.keys(r.body).sort(),
    ['address', 'area', 'bedrooms', 'description', 'listingCategory', 'price', 'propertyType', 'status'],
  )
})

// ── trust boundary + reuse contracts (source-scan) ───────────────────────────────────────
test('controller: botCreateParsedProperty is bot-secret guarded and degrades safely', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botCreateParsedProperty\([\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'handler present')
  assert.ok(/hasBotAccess\(req\)/.test(block) && /botUnauthorized\(res\)/.test(block), 'bot-secret guard')
  assert.ok(/chatId and draft are required/.test(block), 'requires chatId + draft')
  assert.ok(/createPropertyFromTelegram\(String\(chatId\), draft\)/.test(block), 'delegates to the service with chatId + draft only')
  assert.ok(!/req\.body[\s\S]*userId/.test(block), 'never reads userId from the request body')
})

test('route: bot POST /bot/parsed-properties registered', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/parsed-properties',\s*telegramController\.botCreateParsedProperty\)/.test(routes))
})

test('service: userId resolved server-side from chatId; unbound → not_linked (no write); write scoped to resolved userId', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function createPropertyFromTelegram\([\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'createPropertyFromTelegram present')
  assert.ok(/findSettingsByChatId\(chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/code: 'not_linked'/.test(block), 'unbound chat → not_linked (no write)')
  assert.ok(/createProperty\(settings\.userId, input\)/.test(block), 'write is scoped to the resolved userId')
  assert.ok(/validateCreatePropertyBody\(/.test(block), 'reuses the canonical create validator')
  // the service signature takes (chatId, draft) — it does NOT accept or read a userId from the caller
  assert.ok(/createPropertyFromTelegram\(chatId: string, draft: TelegramPropertyDraft\)/.test(svc), 'no userId param')
  assert.ok(!/draft\.userId/.test(block), 'never trusts a userId from the draft')
})

test('no migration / schema change shipped with property create (reuses existing model)', () => {
  const schema = readBack('prisma/schema.prisma')
  // listingCategory remains the 3-value app-validated column; no telegram-specific property field added
  assert.ok(/listingCategory String @default\("residential"\)/.test(schema), 'existing listingCategory column unchanged')
  const svc = readBack('src/services/telegram-property.service.ts')
  assert.ok(!/prisma\./.test(svc), 'pure mapper does not touch prisma (no schema coupling)')
})
