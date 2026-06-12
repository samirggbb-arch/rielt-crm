'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-PARSE-FORWARDED-LEAD-1 — deterministic cleaner/classifier for messy
// forwarded/copied lead text. Pure unit tests + bot.js wiring source-scan. No AI/provider/ledger.

const {
  normalizeForwardedLeadText,
  detectLeadSource,
  parseForwardedLead,
  isForwardedLeadCandidate,
  nameBeforePhone,
} = require('../src/forwardedLeadParser')

// ── The canonical task example (copied lead) ───────────────────────────────────
test('parses the copied/forwarded example: name near phone, rooms, budget, rent intent', () => {
  const r = parseForwardedLead(
    'Здравствуйте, интересует 2к квартира в центре до 70 тыс.\nМожно сегодня посмотреть?\nАртем +7 999 123-45-67',
  )
  assert.ok(r)
  assert.equal(r.fullName, 'Артем') // not "Можно" — name-before-phone wins
  assert.equal(r.phone, '+79991234567')
  assert.equal(r.intent, 'rent') // small budget ⇒ rent, overriding the weak "интересует"
  assert.equal(r.intentLabel, 'Аренда')
  assert.equal(r.budget, 70000)
  assert.equal(r.propertyType, '2-комн')
})

// ── Source classification ───────────────────────────────────────────────────────
test('classifies platform sources from text markers', () => {
  assert.equal(detectLeadSource('Заявка с Авито: ищет 2к, +79001112233'), 'avito_like')
  assert.equal(detectLeadSource('Новый отклик Циан, 1к до 50к'), 'cian_like')
  assert.equal(detectLeadSource('Домклик: куплю студию, +79001112233'), 'domclick_like')
  assert.equal(detectLeadSource('Сообщение WhatsApp: сниму 2к до 60к'), 'whatsapp_like')
})

test('classifies a Telegram forward from message metadata (no private identity needed)', () => {
  const meta = { forward_origin: { type: 'hidden_user' } }
  assert.equal(detectLeadSource('Ищет 2к до 70к, +7 999 123-45-67', meta), 'forwarded_telegram')
  // pasted lead text with no marker → copied_message
  assert.equal(detectLeadSource('Анна, ищет 2к до 70к, +79001234567'), 'copied_message')
})

test('parseForwardedLead carries the source + ru source label + safe preview', () => {
  const r = parseForwardedLead('Заявка с Авито\nИван хочет купить 3к, бюджет 12 млн\n+7 999 111-22-33')
  assert.equal(r.source, 'avito_like')
  assert.equal(r.sourceLabel, 'заявка Авито')
  assert.equal(r.intent, 'buy') // 12 млн stays a purchase
  assert.ok(r.sourceTextPreview && r.sourceTextPreview.length <= 300)
})

// ── Cleaning ────────────────────────────────────────────────────────────────────
test('cleaner drops forward headers, platform-label lines, URLs, emoji, dupes — keeps lead data', () => {
  const dirty = [
    'Переслано от Ivan',
    'Авито',
    '🔥🔥 Новая заявка с Авито 🔥',
    'Смотрите тут: https://avito.ru/12345',
    'Ищет 2к квартиру до 70 тыс',
    'Ищет 2к квартиру до 70 тыс',
    'Артем +7 999 123-45-67',
  ].join('\n')
  const clean = normalizeForwardedLeadText(dirty)
  assert.ok(!/Переслано от/i.test(clean), 'forward header removed')
  assert.ok(!/^Авито$/im.test(clean), 'standalone platform label removed')
  assert.ok(!/https?:\/\//i.test(clean), 'url removed')
  assert.ok(!/🔥/.test(clean), 'emoji removed')
  assert.equal((clean.match(/Ищет 2к квартиру/g) || []).length, 1, 'duplicate line collapsed')
  assert.ok(/Артем \+7 999 123-45-67/.test(clean), 'phone line preserved')
})

test('noisy links/headers do not break parsing', () => {
  const r = parseForwardedLead('https://t.me/somechannel\nПереслано от клиента\nСниму 1к до 40к 🙏\nОльга +7 (999) 222-33-44')
  assert.ok(r)
  assert.equal(r.phone, '+79992223344')
  assert.equal(r.intent, 'rent')
  assert.equal(r.fullName, 'Ольга')
})

// ── Phone / rooms / budget / intent extraction across formats ───────────────────
test('normalizes phones in +7 / 8 / bare formats to +7XXXXXXXXXX', () => {
  assert.equal(parseForwardedLead('Сниму 1к до 40к, Петр 8 999 123 45 67').phone, '+79991234567')
  assert.equal(parseForwardedLead('Аренда студии 35к, Лена 79991234567').phone, '+79991234567')
  assert.equal(parseForwardedLead('Ищет 2к до 70к, Артем +7 999 123-45-67').phone, '+79991234567')
})

test('extracts rooms: 2к / двушка / студия', () => {
  assert.equal(parseForwardedLead('Сниму двушку до 60к, Олег +79001112233').propertyType, '2-комн')
  assert.equal(parseForwardedLead('Ищет студию до 40к, Ника +79001112233').propertyType, 'студия')
  assert.equal(parseForwardedLead('2к до 70к, Иван +79001112233').propertyType, '2-комн')
})

test('extracts budget: "до 70 тыс", "70к", "70 000"', () => {
  assert.equal(parseForwardedLead('Сниму 2к до 70 тыс, Иван +79001112233').budget, 70000)
  assert.equal(parseForwardedLead('Аренда 2к 70к, Иван +79001112233').budget, 70000)
  assert.equal(parseForwardedLead('Снять 2к, бюджет 70 000, Иван +79001112233').budget, 70000)
})

test('rent intent from "снять"/"сниму"/"аренда"; sale from "купить"/"куплю"', () => {
  assert.equal(parseForwardedLead('Хочет снять 2к, бюджет 3 млн, Иван +79001112233').intent, 'rent') // explicit rent verb
  assert.equal(parseForwardedLead('Сниму квартиру, Иван +79001112233').intent, 'rent')
  assert.equal(parseForwardedLead('Куплю 3к, бюджет 12 млн, Иван +79001112233').intent, 'buy')
  assert.equal(parseForwardedLead('Хочет купить дом, бюджет 20 млн, Петр +79001112233').intent, 'buy')
})

// TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1 — rent-sized budget + neutral wording must NOT
// become a purchase (the live "Авито … интересует … 70 тыс → Покупка" bug). Explicit
// purchase markers still win; source=Avito alone is never a sale signal.
test('forwarded lead intent: neutral + rent-sized budget → rent; explicit purchase wins; Avito ≠ sale', () => {
  // The exact live example.
  const live = parseForwardedLead('Авито\nИнтересует 2к в центре до 70 тыс\nАртем +7 999 123-45-67')
  assert.equal(live.intent, 'rent')
  assert.equal(live.intentLabel, 'Аренда')
  assert.equal(live.source, 'avito_like')
  // "интересует" alone is neutral, not sale.
  assert.equal(parseForwardedLead('интересует 2к до 70 тыс, Иван +79001112233').intent, 'rent')
  // Explicit purchase markers OVERRIDE the budget heuristic (a cheap purchase stays buy).
  assert.equal(parseForwardedLead('куплю 2к до 7 млн, Иван +79001112233').intent, 'buy')
  assert.equal(parseForwardedLead('Куплю студию за 400 тыс, Иван +79001112233').intent, 'buy')
  assert.equal(parseForwardedLead('Ипотека, интересует 2к до 70 тыс, Иван +79001112233').intent, 'buy')
  // source=Avito with a neutral, rent-sized request must NOT be forced to purchase.
  assert.equal(parseForwardedLead('Заявка с Авито: смотрю 1к до 45 тыс, Лена +79001112233').intent, 'rent')
})

// ── Candidate / name helpers ────────────────────────────────────────────────────
test('isForwardedLeadCandidate: lead-like text yes, chatter no', () => {
  assert.equal(isForwardedLeadCandidate('Сниму 2к до 70к, Иван +79001112233'), true)
  assert.equal(isForwardedLeadCandidate('Привет, как дела?'), false)
})

test('nameBeforePhone ignores sentence-starters', () => {
  assert.equal(nameBeforePhone('Можно сегодня? Артем +7 999 123-45-67'), 'Артем')
  assert.equal(nameBeforePhone('Можно +7 999 123-45-67'), null) // "Можно" is not a name
})

// ── Non-leads return null (no hijack) ───────────────────────────────────────────
test('returns null for non-lead text and commands', () => {
  assert.equal(parseForwardedLead('Привет, как дела?'), null)
  assert.equal(parseForwardedLead('/lead'), null)
  assert.equal(parseForwardedLead(''), null)
})

// ── No provider/ledger references in the module ─────────────────────────────────
test('module references no provider/LLM/ledger/token', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'forwardedLeadParser.js'), 'utf8')
  for (const banned of ['anthropic', 'claude', 'openai', 'aiUsageLedger', 'spendAiCredits', 'TELEGRAM_BOT_TOKEN', 'fetch(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `must not reference ${banned}`)
  }
})

// ── bot.js wiring (source-scan): single owner, source fields, preview label ─────
test('bot.js folds forwarded parsing into the single lead owner with source fields', () => {
  const bot = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  assert.ok(/require\('\.\/forwardedLeadParser'\)/.test(bot), 'requires the forwarded parser')
  // The lead owner tries the forwarded cleaner first, falls back to the plain parser.
  assert.ok(/parseForwardedLead\(text, message\) \|\| parseLeadText\(text\)/.test(bot), 'single lead owner: forwarded-first, plain fallback')
  // Source provenance flows into the parse_lead draft payload.
  for (const f of ['source:', 'sourceLabel:', 'sourceTextPreview:']) {
    assert.ok(bot.includes(f), `draft payload carries ${f}`)
  }
  // The lead owner is still a single entry in the deterministic pipeline (no second owner).
  const owners = (bot.match(/name: '(?:task|lead|note|showing|update_client)'/g) || [])
  assert.equal(owners.filter((o) => o === "name: 'lead'").length, 1, 'exactly one lead owner in the router')
})

// ── Pending-flow interaction (TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1) ─────────
test('pending-flow guard detects a forwarded/copied lead as a new actionable lead intent', () => {
  const { detectNewActionableIntent } = require('../src/pendingFlowGuard')
  const forwarded = 'Переслано от клиента\nИщет 2к до 70 тыс 🔥\nАртем +7 999 123-45-67'
  const r = detectNewActionableIntent(forwarded)
  assert.ok(r && r.owner === 'lead', 'a forwarded lead paste triggers the replace prompt (no "Не понял дату" loop)')
})

test('leadIntent preview prefers the classified source label', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'leadIntent.js'), 'utf8')
  assert.ok(/Источник: \$\{p\.sourceLabel\}/.test(src), 'preview shows the source label when present')
})
