'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// PARSER-CONFIDENCE-AND-INTENT-PRECEDENCE-1 — the deterministic parsers must not be
// overconfident: lead-dominant messages with a reminder word must NOT become a task, and
// explicitly negated property formats ("не студию") must never be extracted as positives.
// Pure-function tests (no provider/network) over the same parsers the bot routes through.

const { parseLeadText, extractPropertyFormat } = require('../src/textToLead')
const { parseTextToTask, isLeadDominant } = require('../src/textToTask')

// The two messy staging cases from the task brief.
const CASE_1_MIXED =
  "Мне переслали очень кривое сообщение от клиента: 'алин вроде хочет взять что-то для жизни не студию, " +
  'чтобы рядом были нормальные школы и метро, деньги где-то восемь плюс-минус, номер 79991234567, ' +
  "говорит лучше центр или около, но точно не окраина'. Добавь её как потенциального покупателя и потом напомни связаться."
const CASE_2_NEGATED =
  'Разбери как лида: девушка Алина, телефон 79991234567, пишет сумбурно — хочет не однушку и не студию, ' +
  'бюджет примерно 8, район ближе к центру, цель купить для себя, надо внести в базу и не потерять.'
const CASE_5_CLEAN_LEAD = 'Создай клиента Алина, хочет 2-комнатную до 8 млн, телефон +79991234567, район центр'
const CASE_6_BROKEN = 'Алинв хрчуeт снябю квадрати тпи команты бюдхет 64к'

// ── Acceptance 1: mixed lead + reminder → NOT a task; escalates to lead/AI ──────────────
test('AC1: mixed lead+reminder message does NOT parse as a task (lead precedence)', () => {
  assert.equal(parseTextToTask(CASE_1_MIXED), null)
})

test('AC1: messy mixed message yields no deterministic lead name → declines to AI fallback', () => {
  const r = parseLeadText(CASE_1_MIXED)
  // It is recognised as lead-shaped (keyword + phone) but has no usable name → the bot's
  // lead owner returns false (needs name+phone) and the message escalates to AI lead_parse.
  assert.ok(r) // lead-shaped
  assert.equal(r.fullName, null) // "Мне"/"Добавь" are not names → no garbage fast draft
  assert.equal(r.propertyType, null) // "не студию" is negated, never extracted
})

// ── Acceptance 2-4: negation handling ──────────────────────────────────────────────────
test('AC2: "не студию" is not extracted as "студия"', () => {
  const f = extractPropertyFormat('хочет не студию, что-то побольше')
  assert.equal(f.propertyType, null)
  assert.equal(f.negated, true)
})

test('AC3: "не однушку" is not extracted as a 1-комн/однушка', () => {
  const f = extractPropertyFormat('точно не однушку')
  assert.equal(f.propertyType, null)
  assert.equal(f.rooms, null)
  assert.equal(f.negated, true)
})

test('AC2/3: all formats negated → format unknown', () => {
  const f = extractPropertyFormat('хочет не однушку и не студию')
  assert.equal(f.propertyType, null)
  assert.equal(f.negated, true)
})

test('AC4: negated formats variants ("не 1к", "не двухкомнатную", "не комнату") leave format unknown', () => {
  assert.equal(extractPropertyFormat('не 1к').propertyType, null)
  assert.equal(extractPropertyFormat('не двухкомнатную').propertyType, null)
  assert.equal(extractPropertyFormat('не комнату').propertyType, null)
})

test('negation does NOT over-strip: a positive format still extracts', () => {
  assert.equal(extractPropertyFormat('хочет двушку').propertyType, '2-комн')
  assert.equal(extractPropertyFormat('студию у метро').propertyType, 'студия')
  // mixed: positive survives, negated ignored
  assert.equal(extractPropertyFormat('не студию, лучше двушку').propertyType, '2-комн')
})

test('AC2-4: Case 2 parses as a lead with name+phone but format unknown + lowered confidence', () => {
  assert.equal(parseTextToTask(CASE_2_NEGATED), null) // no task trigger → not a task
  const r = parseLeadText(CASE_2_NEGATED)
  assert.ok(r && r.ok)
  assert.equal(r.fullName, 'Алина')
  assert.equal(r.phone, '+79991234567')
  assert.equal(r.propertyType, null) // "не однушку и не студию" → unknown, not "студия"
  assert.equal(r.negatedFormat, true)
  assert.equal(r.confidence, 'medium') // high → medium on contradiction
})

// ── Acceptance 5: clean structured lead still uses the fast parser ───────────────────────
test('AC5: clean structured lead → fast deterministic lead (no AI, full fields)', () => {
  assert.equal(parseTextToTask(CASE_5_CLEAN_LEAD), null) // not a task
  const r = parseLeadText(CASE_5_CLEAN_LEAD)
  assert.ok(r && r.ok)
  assert.equal(r.fullName, 'Алина')
  assert.equal(r.phone, '+79991234567')
  assert.equal(r.propertyType, '2-комн')
  assert.equal(r.rooms, 2)
  assert.equal(r.budget, 8_000_000)
  assert.equal(r.confidence, 'high') // clean → fast parser owns it (⚡ Быстрый разбор)
  assert.equal(r.negatedFormat, false)
})

// ── Acceptance 6: broken text → neither parser owns → AI attempt/clarification ───────────
test('AC6: broken/garbled text → both deterministic parsers decline (→ AI fallback)', () => {
  assert.equal(parseTextToTask(CASE_6_BROKEN), null)
  assert.equal(parseLeadText(CASE_6_BROKEN), null)
})

// ── isLeadDominant unit coverage + no-regression for genuine tasks ──────────────────────
test('isLeadDominant: strong lead phrases', () => {
  assert.equal(isLeadDominant('Добавь её как потенциального покупателя'), true)
  assert.equal(isLeadDominant('разбери как лида: Алина, 79991234567'), true)
  assert.equal(isLeadDominant('надо внести в базу клиента'), true)
  assert.equal(isLeadDominant('добавь Ивана в базу'), true)
})

test('isLeadDominant: phone + buy/rent or budget', () => {
  assert.equal(isLeadDominant('клиент 79991234567 хочет снять квартиру'), true)
  assert.equal(isLeadDominant('Иван +79991234567 бюджет 8 млн'), true)
})

test('isLeadDominant: genuine tasks are NOT lead-dominant (no regression)', () => {
  assert.equal(isLeadDominant('напомни завтра в 10 обсудить бюджет с клиентом'), false)
  assert.equal(isLeadDominant('завтра в 12 позвонить Анне'), false)
  assert.equal(isLeadDominant('напомни сегодня в 18 отправить подборку'), false)
})

test('regression: explicit task trigger without lead dominance still parses as a task', () => {
  const r = parseTextToTask('напомни завтра в 10 обсудить бюджет с клиентом')
  assert.ok(r && r.ok)
  assert.equal(r.intentType, 'create_task')
})
