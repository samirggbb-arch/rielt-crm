import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

import {
  validateParsedProperty,
  buildPropertyParsePrompt,
} from '../src/services/telegram-property-parse.service'
import { actionDisplayLabel } from '../src/services/adminAiFinance.service'

// TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — AI parse of an unclear/typo property message into a
// draft. PURE validation is unit-tested; the trust boundary + 3-state billing + no-CRM-write + admin
// label are source-scanned (no DB in the test harness). No new operationType / schema / migration.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

// ── validation: useful parse vs null (no-charge) ─────────────────────────────────────────
test('validateParsedProperty: useful AI parse → normalized draft in the canonical bot shape', () => {
  const text = JSON.stringify({ dealType: 'sale', category: 'квартира', rooms: 2, area: 58, price: 12000000, floor: 7, location: 'центр', condition: 'хороший ремонт', features: ['метро'], confidence: 'high' })
  const d = validateParsedProperty(text, 'добвь обьект ...')
  assert.ok(d)
  if (!d) return
  assert.equal(d.parserSource, 'ai')
  assert.equal(d.dealType, 'sale')
  assert.equal(d.dealLabel, 'Продажа')
  assert.equal(d.category, 'квартира')
  assert.equal(d.price, 12000000)
  assert.equal(d.area, 58)
  assert.equal(d.rooms, 2)
  assert.equal(d.floor, 7)
  assert.equal(d.location, 'центр')
  assert.equal(d.confidence, 'high')
  assert.match(d.priceLabel ?? '', /12\s?000\s?000/)
})

test('validateParsedProperty: rent → label Аренда + monthly price', () => {
  const d = validateParsedProperty(JSON.stringify({ dealType: 'rent', category: 'квартира', rooms: 2, area: 50, price: 80000, location: 'центр' }), 'хата на сдачу')
  assert.ok(d)
  if (!d) return
  assert.equal(d.dealType, 'rent')
  assert.equal(d.dealLabel, 'Аренда')
  assert.match(d.priceLabel ?? '', /\/мес/)
})

test('validateParsedProperty: low confidence when only one structured field', () => {
  const d = validateParsedProperty(JSON.stringify({ dealType: 'sale', category: 'квартира', price: 9000000, confidence: 'high' }), 'x')
  assert.ok(d)
  if (!d) return
  assert.equal(d.confidence, 'low') // structuredCount < 2 → low regardless of self-report
})

test('validateParsedProperty: unparseable OR no structured fields → null (caller charges nothing)', () => {
  assert.equal(validateParsedProperty('totally not json', 'x'), null)
  assert.equal(validateParsedProperty(JSON.stringify({ dealType: 'sale', category: 'квартира' }), 'x'), null) // 0 structured
})

test('prompt is compact and bounded (no leak of unrelated data)', () => {
  const p = buildPropertyParsePrompt('добвь обьект прадажа двушка 58 квадратов 12 млн центр')
  assert.ok(p.length < 2000, 'prompt bounded for cost')
  assert.ok(/строгий JSON/i.test(p) || /JSON/.test(p))
})

// ── trust boundary + 3-state billing (source-scan) ───────────────────────────────────────
test('controller: botParseProperty is bot-secret guarded; requires chatId + rawText; degrades safely', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botParseProperty\([\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'handler present')
  assert.ok(/hasBotAccess\(req\)/.test(block) && /botUnauthorized\(res\)/.test(block), 'bot-secret guard')
  assert.ok(/chatId and rawText are required/.test(block), 'requires chatId + rawText')
  assert.ok(/parsePropertyFromTelegram\(String\(chatId\), String\(rawText\)\)/.test(block), 'delegates to the service')
  assert.ok(!/req\.body[\s\S]*userId/.test(block), 'never reads userId from the body')
})

test('route: bot POST /bot/parse-property registered', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/parse-property',\s*telegramController\.botParseProperty\)/.test(routes))
})

test('service: balance-gated, charges ONCE only on a useful AI parse, analysis only (no CRM write)', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function parsePropertyFromTelegram\([\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'parsePropertyFromTelegram present')
  assert.ok(/findSettingsByChatId\(chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/code: 'not_linked'/.test(block), 'unbound chat → not_linked (no provider call)')
  // insufficient credits BEFORE the provider call → no charge
  assert.ok(/checkAiBalance\(settings\.userId, 'lead_parsing'\)[\s\S]*?insufficient_credits[\s\S]*?return/.test(block), 'balance gate before provider, returns insufficient_credits')
  // provider failure + invalid parse return BEFORE spend
  const spendIdx = block.indexOf('spendAiCredits')
  const provIdx = block.indexOf("code: 'provider_unavailable'")
  const invIdx = block.indexOf("code: 'invalid_ai_response'")
  assert.ok(spendIdx > 0 && provIdx > 0 && provIdx < spendIdx, 'provider_unavailable returns before spend')
  assert.ok(invIdx > 0 && invIdx < spendIdx, 'invalid_ai_response returns before spend')
  // exactly one spend, tagged property-parse + success
  assert.equal((block.match(/spendAiCredits\(/g) || []).length, 1, 'exactly one debit per useful parse')
  assert.ok(/relatedEntityType: 'telegram_property_parse'/.test(block) && /callStatus: 'success'/.test(block), 'tagged property-parse + success')
  // reuses existing operationType (no new one) and never writes CRM
  assert.ok(/actionType: 'lead_parsing'/.test(block), 'reuses lead_parsing operationType')
  assert.ok(!/\.(create|update|delete|upsert)\(/.test(block), 'analysis only — no CRM write')
  assert.ok(!/draft\.userId/.test(block), 'never trusts a body/draft userId')
})

// ── admin finance label + no migration ───────────────────────────────────────────────────
test('admin AI Finance maps telegram_property_parse → "AI-разбор объекта" (others unchanged)', () => {
  assert.equal(actionDisplayLabel('lead_parsing', 'telegram_property_parse'), 'AI-разбор объекта')
  assert.equal(actionDisplayLabel('lead_parsing', 'telegram_lead_enrichment'), 'AI-рекомендации по лиду')
  assert.equal(actionDisplayLabel('lead_parsing', null), 'Разбор лида')
})

test('no migration / schema change shipped with AI property parse', () => {
  const schema = readBack('prisma/schema.prisma')
  assert.ok(!/telegram_property_parse/.test(schema), 'no new enum/value added to schema')
  const svc = readBack('src/services/telegram-property-parse.service.ts')
  assert.ok(!/prisma\./.test(svc), 'pure parse service does not touch prisma')
})
