'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// PROPERTY-CREATE-DRAFT-1 — additive property/object create draft. Deterministic parser + render +
// safe callbacks (pure). Confirm is HONEST: no bot-side create endpoint yet → no fake write.

const { parsePropertyText, looksLikePropertyForAi, parsePriceCorrection } = require('../src/textToProperty')
const {
  renderPropertyCard,
  propertyDraftKeyboard,
  parsePropertyCallback,
  renderPropertyCreated,
  propertyValidationMessage,
  messageFromPropertyCreateOutcome,
  messageFromPropertyParseOutcome,
  PROPERTY_CREATE_COPY,
  PROPERTY_PARSE_COPY,
  RENT_PRICE_SANITY_LIMITS,
  rentPriceSanityLevel,
  applyRentSanity,
  convertDraftToSale,
  patchDraftPrice,
  confirmRentPrice,
  renderRentSanityWarning,
  rentSanityKeyboard,
} = require('../src/propertyDraft')

// existing parsers — to prove a property message is NOT a lead/task/note/client-update
const { parseLeadText } = require('../src/textToLead')
const { parseTextToTask } = require('../src/textToTask')
const { parseNoteText } = require('../src/textToNote')
const { parseClientUpdateText } = require('../src/textToClientUpdate')

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

const EX1 = 'Создай объект: 2-комнатная, центр, 64 м2, 8.4 млн, 9 этаж'
const EX_FULL = 'Добавь объект: 2-комнатная на Достоевского, 64 м2, 9 этаж, цена 8.4 млн, ремонт хороший, рядом метро'
const EX_RENT = 'Добавь объект под аренду: 1к, 45м, квартал, 65к в месяц'

// ── AC1/AC3 — a property message yields a property draft with the structured fields ─────
test('AC1: "Создай объект: …" parses into a create_property draft', () => {
  const p = parsePropertyText(EX1)
  assert.ok(p && p.ok)
  assert.equal(p.intentType, 'create_property')
})

test('AC3: draft includes rooms, area, price, floor, location when present', () => {
  const p = parsePropertyText(EX1)
  assert.equal(p.rooms, 2)
  assert.equal(p.propertyType, '2-комн')
  assert.equal(p.area, 64)
  assert.equal(p.price, 8400000)
  assert.equal(p.floor, 9)
  assert.ok(/центр/.test(p.location))
  const full = parsePropertyText(EX_FULL)
  assert.equal(full.floor, 9)
  assert.equal(full.price, 8400000)
  assert.ok(/Достоевск/.test(full.location))
  assert.equal(full.condition && /ремонт/.test(full.condition), true)
  assert.deepEqual(full.features, ['метро'])
})

// ── AC4 — rent object parses a MONTHLY price ────────────────────────────────────────────
test('AC4: rent object parses monthly rent', () => {
  const p = parsePropertyText(EX_RENT)
  assert.equal(p.dealType, 'rent')
  assert.equal(p.price, 65000)
  assert.equal(p.pricePeriod, 'month')
  assert.ok(/\/мес/.test(p.priceLabel))
})

// ── AC2 — property text is NOT a lead/task/client-update; note WOULD grab it, so property
//    must (and does) run FIRST in the router ──────────────────────────────────────────────
test('AC2: property text is not a task/lead/client-update intent', () => {
  assert.equal(parseTextToTask(EX1), null)
  assert.equal(parseLeadText(EX1), null) // no lead keyword / phone
  assert.equal(parseClientUpdateText(EX1), null)
})

test('AC2: note WOULD hijack "объект: …" — so property runs FIRST in the deterministic pipeline', () => {
  // demonstrates the risk the ordering guards against
  assert.ok(parseNoteText(EX1), 'note parser matches "объект:" + colon (would mis-handle it)')
  // bot.js: property is the first deterministic handler, before task/lead/note
  assert.ok(/deterministic: \[\s*[\s\S]*?name: 'property', run: \(\) => maybeHandleTextToProperty\([\s\S]*?name: 'task'[\s\S]*?name: 'lead'[\s\S]*?name: 'note'/.test(BOT_SRC),
    'property handler is registered first, before task/lead/note')
})

// ── existing flows preserved: the property parser never steals lead/task/note/client text ──
test('property parser returns null for lead/task/note/client/showing messages (no regression)', () => {
  for (const t of [
    'Создай клиента Алина, хочет 2-комнатную до 8 млн, телефон +79991234567, район центр',
    'напомни завтра в 12 позвонить Анне',
    'заметка по Анне: любит центр',
    'Добавь её как потенциального покупателя и потом напомни связаться',
    'у Анны бюджет теперь 8 млн',
    'завтра в 15 показ Анне на Чистопольской',
  ]) {
    assert.equal(parsePropertyText(t), null, `must not match: ${t}`)
  }
})

// ── render + label honesty (⚡ deterministic; 🧠 only for a real AI pass) ─────────────────
test('renderPropertyCard: deterministic → "⚡ Быстрый разбор объекта", never a fake 🧠', () => {
  const card = renderPropertyCard(parsePropertyText(EX_FULL))
  assert.ok(card.includes('⚡') && card.includes('Быстрый разбор объекта'))
  assert.ok(!card.includes('🧠'), 'no fake AI label on a deterministic draft')
  assert.ok(/Цена: .*8\.4 млн/.test(card) && /Этаж: 9/.test(card) && /Площадь: 64 м²/.test(card))
})

test('renderPropertyCard: 🧠 label only when parserSource === "ai"', () => {
  const aiCard = renderPropertyCard({ ...parsePropertyText(EX1), parserSource: 'ai' })
  assert.ok(aiCard.includes('🧠') && aiCard.includes('ИИ-анализ объекта'))
  assert.ok(!aiCard.includes('⚡'))
})

// ── buttons + safe callbacks ────────────────────────────────────────────────────────────
test('property keyboard: ✅ Создать объект / ✏️ Изменить / ❌ Отмена with safe callbacks', () => {
  const kb = propertyDraftKeyboard('k1')
  const flat = kb.reply_markup.inline_keyboard.flat()
  assert.deepEqual(flat.map((b) => b.text), ['✅ Создать объект', '✏️ Изменить', '❌ Отмена'])
  assert.deepEqual(flat.map((b) => b.callback_data), ['prop:create:k1', 'prop:edit:k1', 'prop:cancel:k1'])
  assert.deepEqual(parsePropertyCallback('prop:create:k1'), { ns: 'prop', action: 'create', key: 'k1' })
  assert.equal(parsePropertyCallback('prop:bogus:k1'), null)
  assert.equal(parsePropertyCallback('other:create:k1'), null)
  assert.equal(parsePropertyCallback('prop:create:bad id!'), null)
})

// ── TELEGRAM-PROPERTY-CREATE-CONFIRM-1 — confirmed create: write ONLY on ✅, honest outcomes ─────
test('the modules themselves stay pure (no network/crm/provider/env); the write lives in bot.js→backend', () => {
  for (const f of ['textToProperty.js', 'propertyDraft.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')
    assert.ok(!/\bfetch\s*\(/.test(src) && !/\bcrm\s*\(/.test(src), `${f} makes no network/crm call`)
    assert.ok(!/process\.env/.test(src), `${f} reads no env`)
  }
})

test('outcome mapper: only ok:true renders a created card; failures NEVER fake success', () => {
  const ok = messageFromPropertyCreateOutcome({ ok: true, property: { id: 'p1', title: 'центр', price: '12 000 000', listingCategory: 'residential' } }, null)
  assert.match(ok, /Объект создан/)
  assert.match(ok, /p1/)
  // validation failure → keep-and-ask copy, with the missing field; not a success
  const val = messageFromPropertyCreateOutcome({ ok: false, code: 'validation_failed', missingFields: ['price', 'address'] }, null)
  assert.match(val, /Не хватает/)
  assert.match(val, /цена/)
  assert.match(val, /адрес/)
  assert.ok(!/Объект создан/.test(val))
  // not linked
  assert.equal(messageFromPropertyCreateOutcome({ ok: false, code: 'not_linked' }, null), PROPERTY_CREATE_COPY.notLinked)
  // transport errors map distinctly + keep the draft; none fake success
  const mk = (s) => { const e = new Error('x'); if (s != null) e.status = s; return e }
  assert.equal(messageFromPropertyCreateOutcome(null, mk(404)), PROPERTY_CREATE_COPY.notDeployed)
  assert.equal(messageFromPropertyCreateOutcome(null, mk(401)), PROPERTY_CREATE_COPY.accessError)
  assert.equal(messageFromPropertyCreateOutcome(null, mk(403)), PROPERTY_CREATE_COPY.accessError)
  assert.equal(messageFromPropertyCreateOutcome(null, mk(500)), PROPERTY_CREATE_COPY.serverError)
  assert.equal(messageFromPropertyCreateOutcome(null, mk(null)), PROPERTY_CREATE_COPY.serverError)
  for (const c of Object.values(PROPERTY_CREATE_COPY)) assert.ok(!/Объект создан/.test(c))
})

test('plain property text alone does NOT create — only the confirm callback writes to CRM', () => {
  // The parse/draft path may call the analysis-only AI parse endpoint, but NEVER a CRM-write endpoint
  // (/parsed-properties). The actual create happens only in the prop:create callback branch.
  const handlerIdx = BOT_SRC.indexOf('async function maybeHandleTextToProperty')
  const handlerEnd = BOT_SRC.indexOf('async function maybeHandleTextToPropertyMatch', handlerIdx)
  const handler = BOT_SRC.slice(handlerIdx, handlerEnd)
  assert.ok(!/\/telegram\/bot\/parsed-properties/.test(handler), 'parse/draft path performs NO CRM-create write')
  assert.ok(!/method:\s*'POST'\s*,\s*body:[\s\S]*?\/bot\/leads/.test(handler), 'no lead write either')
  // the only backend call here is the analysis-only AI parse
  assert.ok(/\/telegram\/bot\/parse-property/.test(handler) && (handler.match(/\bcrm\(/g) || []).length === 1, 'only the analysis AI parse call')
})

test('bot.js: prop:create calls /parsed-properties only on the create tap; consume on success, keep on failure; anti double-tap', () => {
  const propIdx = BOT_SRC.indexOf("if (type === 'prop')")
  const nextBranch = BOT_SRC.indexOf('// TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1', propIdx)
  const slice = BOT_SRC.slice(propIdx, nextBranch)
  assert.ok(propIdx > 0 && nextBranch > propIdx, 'prop branch located')
  // single create call to the new endpoint
  assert.ok(/\/telegram\/bot\/parsed-properties/.test(slice), 'create tap calls the parsed-properties endpoint')
  assert.equal((slice.match(/\bcrm\(/g) || []).length, 1, 'exactly one crm() call in the whole prop branch (create only)')
  // edit/cancel must NOT write
  assert.ok(/action === 'edit'[\s\S]*?propertyDraftStates\.delete/.test(slice), 'edit consumes draft, no write')
  assert.ok(/action === 'cancel'[\s\S]*?propertyDraftStates\.delete/.test(slice), 'cancel consumes draft, no write')
  // userId is never sent as a payload field from the bot (backend resolves it from chatId)
  assert.ok(!/userId:/.test(slice), 'bot never sends a userId payload field (resolved server-side)')
  // anti double-tap guard + consume-on-success + honest outcome mapping
  assert.ok(/propertyCreateInFlight\.(has|add|delete)\(/.test(slice), 'in-flight guard against double-tap')
  assert.ok(/resp && resp\.ok === true\) \{[\s\S]*?propertyDraftStates\.delete/.test(slice), 'draft consumed ONLY on success')
  assert.ok(/messageFromPropertyCreateOutcome\(resp, createErr\)/.test(slice), 'honest outcome message')
})

// ── TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — Part 1: human-readable labels ─────────────
test('success card shows RU human labels (Продажа/Аренда/Коммерция, квартира/дом/участок) — no raw values', () => {
  const sale = renderPropertyCreated({ title: 'центр', price: '12 000 000 ₽', listingCategory: 'residential', propertyType: 'apartment', id: 'p1' })
  assert.match(sale, /Сделка: Продажа/)
  assert.match(sale, /Тип: квартира/)
  assert.ok(!/residential|apartment/.test(sale), 'no raw internal values shown')
  assert.match(renderPropertyCreated({ listingCategory: 'rent', propertyType: 'apartment' }), /Сделка: Аренда/)
  assert.match(renderPropertyCreated({ listingCategory: 'commercial', propertyType: 'commercial' }), /Сделка: Коммерция/)
  assert.match(renderPropertyCreated({ listingCategory: 'residential', propertyType: 'house' }), /Тип: дом/)
  assert.match(renderPropertyCreated({ listingCategory: 'residential', propertyType: 'land' }), /Тип: участок/)
})

// ── Part 2: AI property parse fallback ───────────────────────────────────────────────────
test('looksLikePropertyForAi: typo/unclear object-add → true; leads/tasks/clean → false', () => {
  for (const t of [
    'добвь обьект прадажа двушка 58 квадратов 12 млн центр 7 этаж ремонт',
    'хата на сдачу центр 2 комнаты 80к 50м',
    'комерция помещение 100 квадратов 15 млн первая линия',
    'обькт 3к в советском 9 млн 72м этаж 5',
  ]) {
    assert.equal(parsePropertyText(t), null, `strict parser does not handle: ${t}`)
    assert.equal(looksLikePropertyForAi(t), true, `loose detector flags: ${t}`)
  }
  for (const t of ['Алина хочет снять 2к квартиру, бюджет 80к', 'Напомни завтра позвонить Алине', 'подбери Алине квартиру 3к 9 млн']) {
    assert.equal(looksLikePropertyForAi(t), false, `must not steal: ${t}`)
  }
})

test('AI parse outcome: success renders the draft (🧠 via parserSource); failures are honest, never fake 🧠', () => {
  // render of an AI draft uses the 🧠 label (parserSource: 'ai')
  const card = renderPropertyCard({ parserSource: 'ai', dealType: 'sale', dealLabel: 'Продажа', category: 'квартира', rooms: 2, area: 58, price: 12000000, priceLabel: '12 000 000 ₽', location: 'центр', floor: 7, missingFields: [] })
  assert.match(card, /🧠/)
  assert.match(card, /ИИ-анализ объекта/)
  // failure copy: distinct, honest, none fakes a 🧠 card
  assert.equal(messageFromPropertyParseOutcome({ code: 'insufficient_credits' }, null), PROPERTY_PARSE_COPY.insufficientCredits)
  assert.equal(messageFromPropertyParseOutcome({ code: 'invalid_ai_response' }, null), PROPERTY_PARSE_COPY.cannotUnderstand)
  assert.equal(messageFromPropertyParseOutcome({ code: 'provider_unavailable' }, null), PROPERTY_PARSE_COPY.cannotUnderstand)
  assert.equal(messageFromPropertyParseOutcome({ code: 'not_linked' }, null), PROPERTY_PARSE_COPY.notLinked)
  const mk = (s) => { const e = new Error('x'); if (s != null) e.status = s; return e }
  assert.equal(messageFromPropertyParseOutcome(null, mk(404)), PROPERTY_PARSE_COPY.notDeployed)
  assert.equal(messageFromPropertyParseOutcome(null, mk(401)), PROPERTY_PARSE_COPY.accessError)
  assert.equal(messageFromPropertyParseOutcome(null, mk(500)), PROPERTY_PARSE_COPY.serverError)
  for (const c of Object.values(PROPERTY_PARSE_COPY)) assert.ok(!/🧠/.test(c), 'failure copy never fakes a 🧠 card')
})

test('bot.js: deterministic property draft stays free (no AI call); AI fallback only when strict parse fails AND property-like', () => {
  const idx = BOT_SRC.indexOf('async function maybeHandleTextToProperty')
  const end = BOT_SRC.indexOf('async function maybeHandleTextToPropertyMatch', idx)
  const handler = BOT_SRC.slice(idx, end)
  // deterministic branch returns BEFORE any AI call (via the shared presentPropertyDraft)
  assert.ok(/if \(parsed\) return presentPropertyDraft\(chatId, parsed\)/.test(handler), 'deterministic parse → draft, returns first (free)')
  // AI fallback gated by looksLikePropertyForAi, calls the parse endpoint, renders on ok, honest on failure
  assert.ok(/if \(!looksLikePropertyForAi\(text\)\) return false/.test(handler), 'AI only for property-like text')
  assert.ok(/\/telegram\/bot\/parse-property/.test(handler), 'calls the AI parse endpoint')
  assert.equal((handler.match(/\bcrm\(/g) || []).length, 1, 'exactly one crm() call (AI parse only); no CRM write')
  assert.ok(/resp && resp\.ok === true && resp\.draft/.test(handler), 'renders draft only on a real AI success')
  assert.ok(/messageFromPropertyParseOutcome\(resp, parseErr\)/.test(handler), 'honest failure message (no fake 🧠)')
})

// ── TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — suspicious rent price guard ───────────────────
const RENT_12M = { dealType: 'rent', dealLabel: 'Аренда', category: 'квартира', rooms: 2, area: 58, price: 12000000, priceLabel: '12 000 000 ₽/мес', location: 'центр', floor: 7, missingFields: [] }

test('rentPriceSanityLevel: thresholds apply to rent only', () => {
  assert.equal(RENT_PRICE_SANITY_LIMITS.high, 1000000)
  assert.equal(RENT_PRICE_SANITY_LIMITS.veryHigh, 5000000)
  assert.equal(rentPriceSanityLevel({ dealType: 'rent', price: 12000000 }), 'very_high')
  assert.equal(rentPriceSanityLevel({ dealType: 'rent', price: 1500000 }), 'high')
  assert.equal(rentPriceSanityLevel({ dealType: 'rent', price: 120000 }), null) // normal rent
  assert.equal(rentPriceSanityLevel({ dealType: 'sale', price: 12000000 }), null) // sale never flagged
})

test('AC1/AC6/AC7: rent 12M flags + shows "⚠️ Проверьте цену аренды"; sale 12M & rent 120k do NOT', () => {
  const flagged = applyRentSanity(RENT_12M)
  assert.equal(flagged.rentPriceNeedsConfirmation, true)
  assert.match(renderPropertyCard(flagged), /⚠️.*Проверьте цену аренды/s)
  assert.match(renderPropertyCard(flagged), /Это точно аренда\?/)
  assert.ok(!/residential|apartment/.test(renderPropertyCard(flagged)), 'no raw internal values')
  assert.equal(applyRentSanity({ dealType: 'sale', price: 12000000 }).rentPriceNeedsConfirmation, false)
  const normalRent = applyRentSanity({ dealType: 'rent', price: 120000 })
  assert.equal(normalRent.rentPriceNeedsConfirmation, false)
  assert.ok(!/Проверьте цену аренды/.test(renderPropertyCard(normalRent)))
})

test('AC8: commercial rent high price warns but does not assume an impossible value', () => {
  const com = applyRentSanity({ dealType: 'rent', category: 'коммерция', price: 6000000, priceLabel: '6 000 000 ₽/мес' })
  assert.equal(com.rentPriceNeedsConfirmation, true)
  const w = renderRentSanityWarning(com)
  assert.match(w, /коммерции/)
  assert.ok(!/имели в виду продажу/.test(w), 'commercial wording is softer (no sale/÷100 guess)')
})

test('AC4: convertDraftToSale → Продажа/residential intent, no /мес suffix, warning cleared', () => {
  const sale = convertDraftToSale(applyRentSanity(RENT_12M))
  assert.equal(sale.dealType, 'sale')
  assert.equal(sale.dealLabel, 'Продажа')
  assert.ok(!/мес/.test(sale.priceLabel))
  assert.equal(sale.rentPriceNeedsConfirmation, false)
  assert.match(renderPropertyCard(sale), /Сделка: Продажа/)
  assert.ok(!/Аренда/.test(renderPropertyCard(sale)))
})

test('AC5: patchDraftPrice 120000 clears the high-risk warning; AC3: confirmRentPrice unlocks normal card', () => {
  const fixed = patchDraftPrice(applyRentSanity(RENT_12M), 120000)
  assert.equal(fixed.price, 120000)
  assert.equal(fixed.rentPriceNeedsConfirmation, false)
  assert.ok(!/Проверьте цену аренды/.test(renderPropertyCard(fixed)))
  const ok = confirmRentPrice(applyRentSanity(RENT_12M))
  assert.equal(ok.rentPriceConfirmed, true)
  assert.equal(ok.rentPriceNeedsConfirmation, false)
  assert.match(renderPropertyCard(ok), /подтвердите ниже/)
})

test('AC9: AI draft (parserSource ai) with rent 12M is guarded too', () => {
  const ai = applyRentSanity({ ...RENT_12M, parserSource: 'ai' })
  assert.equal(ai.rentPriceNeedsConfirmation, true)
  const card = renderPropertyCard(ai)
  assert.match(card, /🧠/)
  assert.match(card, /Проверьте цену аренды/)
})

test('rent sanity keyboard exposes confirm / to-sale / fix-price / cancel', () => {
  const btns = rentSanityKeyboard('k1').reply_markup.inline_keyboard.flat()
  assert.deepEqual(btns.map((b) => b.callback_data), ['prop:rentok:k1', 'prop:tosale:k1', 'prop:fixprice:k1', 'prop:cancel:k1'])
  assert.ok(btns.some((b) => /Да, аренда верная/.test(b.text)))
  assert.ok(btns.some((b) => /Это продажа/.test(b.text)))
  // callbacks parse back
  assert.deepEqual(parsePropertyCallback('prop:rentok:k1'), { ns: 'prop', action: 'rentok', key: 'k1' })
  assert.deepEqual(parsePropertyCallback('prop:tosale:k1'), { ns: 'prop', action: 'tosale', key: 'k1' })
})

test('bot.js: drafts funnel through presentPropertyDraft (sanity applied uniformly); create is gated on risky rent', () => {
  // both deterministic + AI paths present via presentPropertyDraft (sanity applied once, centrally)
  assert.ok(/async function presentPropertyDraft\(chatId, draft\)/.test(BOT_SRC))
  assert.ok(/const parsed = applyRentSanity\(draft\)/.test(BOT_SRC), 'sanity applied before storing')
  assert.ok(/rentPriceNeedsConfirmation && !parsed\.rentPriceConfirmed[\s\S]*?rentSanityKeyboard\(key\)/.test(BOT_SRC), 'risky → sanity keyboard')
  // create tap is intercepted before the CRM write when the rent price is unconfirmed
  const propIdx = BOT_SRC.indexOf("if (type === 'prop')")
  const nextBranch = BOT_SRC.indexOf('// TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1', propIdx)
  const slice = BOT_SRC.slice(propIdx, nextBranch)
  assert.ok(/state\.parsed\.rentPriceNeedsConfirmation && !state\.parsed\.rentPriceConfirmed\)[\s\S]*?rentSanityKeyboard\(parsedCb\.key\)[\s\S]*?return/.test(slice), 'create intercepted → re-show warning, no write')
  const createIdx = slice.indexOf("backend resolves the owner")
  const interceptIdx = slice.indexOf('rentPriceNeedsConfirmation && !state.parsed.rentPriceConfirmed')
  const crmIdx = slice.indexOf('/telegram/bot/parsed-properties')
  assert.ok(interceptIdx > 0 && crmIdx > interceptIdx, 'the rent-price intercept runs BEFORE the create crm() call')
})

test('bot.js: rent-sanity resolution (buttons + text) makes NO AI/CRM call (clarification is free)', () => {
  // the rentok/tosale/fixprice callback branches contain no crm() call
  const okIdx = BOT_SRC.indexOf("parsedCb.action === 'rentok'")
  const createIdx = BOT_SRC.indexOf('backend resolves the owner', okIdx)
  const sanitySlice = BOT_SRC.slice(okIdx, createIdx)
  assert.ok(okIdx > 0 && createIdx > okIdx)
  assert.ok(!/\bcrm\(/.test(sanitySlice), 'rentok/tosale/fixprice perform no backend call (no AI charge)')
  assert.ok(!/parse-property/.test(sanitySlice), 'no AI re-parse on clarification')
  // the text clarification interceptor also makes no crm() call
  const txtIdx = BOT_SRC.indexOf('clarification text for an active risky rent draft')
  const txtEnd = BOT_SRC.indexOf('TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1', txtIdx)
  const txtSlice = BOT_SRC.slice(txtIdx, txtEnd)
  assert.ok(txtIdx > 0 && !/\bcrm\(/.test(txtSlice), 'text clarification performs no backend call')
})

// ── TELEGRAM-PROPERTY-PRICE-FIX-FOLLOWUP-1 — price correction after "✏️ Исправить цену" ──────
test('parsePriceCorrection: bare numbers AND unit forms; rejects ambiguous small numbers', () => {
  for (const t of ['120000', '120 000', '120к', '120 к', '120 тысяч', '120 тыс', '120 тыс.', '120 000 ₽', '120к в месяц']) {
    assert.equal(parsePriceCorrection(t, 'rent'), 120000, `parses ${t}`)
  }
  assert.equal(parsePriceCorrection('12 млн', 'rent'), 12000000)
  assert.equal(parsePriceCorrection('120', 'rent'), null) // too small / ambiguous
  assert.equal(parsePriceCorrection('просто текст', 'rent'), null)
})

test('AC1/AC2/AC3: correcting 12M rent to 120000 (any format) clears the warning; price patched', () => {
  for (const input of ['120 000', '120к', '120 тысяч', '120000']) {
    const fixed = patchDraftPrice(applyRentSanity(RENT_12M), parsePriceCorrection(input, 'rent'))
    assert.equal(fixed.price, 120000, `from "${input}"`)
    assert.equal(fixed.rentPriceNeedsConfirmation, false)
    assert.ok(!/Проверьте цену аренды/.test(renderPropertyCard(fixed)))
  }
})

test('AC8: a corrected price still ≥ threshold keeps the warning', () => {
  const still = patchDraftPrice(applyRentSanity(RENT_12M), parsePriceCorrection('6 млн', 'rent'))
  assert.equal(still.price, 6000000)
  assert.equal(still.rentPriceNeedsConfirmation, true)
})

test('AC9/AC10: price correction preserves the parser source label (🧠 AI / ⚡ deterministic)', () => {
  const ai = patchDraftPrice(applyRentSanity({ ...RENT_12M, parserSource: 'ai' }), 120000)
  assert.equal(ai.parserSource, 'ai')
  assert.match(renderPropertyCard(ai), /🧠/)
  const det = patchDraftPrice(applyRentSanity({ ...RENT_12M }), 120000) // no parserSource → deterministic
  assert.ok(!det.parserSource)
  assert.match(renderPropertyCard(det), /⚡/)
})

test('AC4/AC5/AC6: bot.js intercepts the price BEFORE generic handlers; no AI/CRM call', () => {
  // the price-fix interceptor is inside handleMessage and runs BEFORE the pending-flow/lead/pipeline
  const anchor = BOT_SRC.indexOf('after "✏️ Исправить цену", the NEXT message is the new')
  const pendingFlowIdx = BOT_SRC.indexOf('const pendingFlow = getActivePendingFlow(chatId)')
  const pipelineIdx = BOT_SRC.indexOf('await runTextPipeline(', anchor) // the message pipeline (after the interceptor)
  assert.ok(anchor > 0, 'price-fix interceptor present')
  assert.ok(anchor < pendingFlowIdx, 'runs before the generic pending-flow handler')
  assert.ok(anchor < pipelineIdx, 'runs before the intent pipeline / AI fallback')
  // the interceptor block makes no AI/CRM call and uses the robust parser
  const block = BOT_SRC.slice(anchor, anchor + 2000)
  assert.ok(/parsePriceCorrection\(text, pState\.parsed\.dealType\)/.test(block), 'uses the robust price parser')
  assert.ok(!/\bcrm\(/.test(block), 'no backend/CRM call during price correction')
  assert.ok(!/parse-property/.test(block), 'no AI re-parse during price correction')
  assert.ok(/patchDraftPrice\(/.test(block) && /Цена обновлена/.test(block), 'local patch + confirmation message')
  assert.ok(/return\b/.test(block), 'consumes the message (no fallthrough to AI fallback)')
})

// ── bot.js wiring ───────────────────────────────────────────────────────────────────────
test('bot.js wires the property handler + draft state + confirm keyboard', () => {
  assert.ok(/async function maybeHandleTextToProperty\(message, chatId, text\)/.test(BOT_SRC))
  assert.ok(/propertyDraftStates\.set\(key, \{ chatId, parsed \}\)/.test(BOT_SRC), 'stores pending draft state')
  assert.ok(/await send\(chatId, renderPropertyCard\(parsed\), propertyDraftKeyboard\(key\)\)/.test(BOT_SRC), 'renders card + keyboard')
  assert.ok(/if \(type === 'prop'\)/.test(BOT_SRC), 'prop callback branch present')
})
