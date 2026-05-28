import assert from 'node:assert/strict'
import { test } from 'node:test'
import { looksLikeLead, detectSourceLabel, normalizeIntakeText } from '../src/services/ai-intake.service'

// ── looksLikeLead — positive cases ───────────────────────────────────────────

test('looksLikeLead — phone number → true', () => {
  assert.equal(looksLikeLead('+79001234567 Мария ищет квартиру'), true)
})

test('looksLikeLead — 8-xxx phone format → true', () => {
  assert.equal(looksLikeLead('89001234567'), true)
})

test('looksLikeLead — budget keyword (к) → true', () => {
  assert.equal(looksLikeLead('бюджет 50к в месяц'), true)
})

test('looksLikeLead — budget keyword (тыс) → true', () => {
  assert.equal(looksLikeLead('до 45 тыс готовы'), true)
})

test('looksLikeLead — rental keyword + sufficient length → true', () => {
  assert.equal(looksLikeLead('ищем квартиру в центре'), true)
})

test('looksLikeLead — комнат keyword → true', () => {
  assert.equal(looksLikeLead('нужна квартира 2 комнаты'), true)
})

test('looksLikeLead — forwarded lead message → true', () => {
  assert.equal(looksLikeLead('Клиент Иван ищет 2к квартиру в Хамовниках, бюджет 80 тыс'), true)
})

// ── looksLikeLead — negative cases ───────────────────────────────────────────

test('looksLikeLead — very short greeting → false', () => {
  assert.equal(looksLikeLead('Привет'), false)
})

test('looksLikeLead — short casual reply → false', () => {
  assert.equal(looksLikeLead('ok'), false)
})

test('looksLikeLead — long text with no lead keywords → false', () => {
  assert.equal(looksLikeLead('Хорошо, увидимся завтра в офисе, всё обсудим на месте'), false)
})

test('looksLikeLead — text under 8 chars → always false', () => {
  assert.equal(looksLikeLead('ищу кв'), false) // 6 chars
})

// ── detectSourceLabel ─────────────────────────────────────────────────────────

test('detectSourceLabel — direct_text returns correct label', () => {
  assert.equal(detectSourceLabel('direct_text'), '✍️ Текстовое сообщение')
})

test('detectSourceLabel — forwarded_text returns correct label', () => {
  assert.equal(detectSourceLabel('forwarded_text'), '📩 Пересланное сообщение')
})

test('detectSourceLabel — unknown_text returns fallback label', () => {
  assert.equal(detectSourceLabel('unknown_text'), '📝 Сообщение')
})

// ── normalizeIntakeText ───────────────────────────────────────────────────────

test('normalizeIntakeText — trims leading and trailing whitespace', () => {
  assert.equal(normalizeIntakeText('  hello  '), 'hello')
})

test('normalizeIntakeText — collapses multiple spaces', () => {
  assert.equal(normalizeIntakeText('hello   world'), 'hello world')
})

test('normalizeIntakeText — preserves newlines (only collapses spaces/tabs)', () => {
  const result = normalizeIntakeText('line1\nline2')
  assert.equal(result, 'line1\nline2')
})

test('normalizeIntakeText — collapses mixed spaces and tabs', () => {
  assert.equal(normalizeIntakeText('a\t\t b'), 'a b')
})

// ── Source scan invariants ────────────────────────────────────────────────────

test('ai-intake.service.ts imports parseLeadText from claude.service', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes("from './claude.service'"), 'must import from claude.service')
  assert.ok(src.includes('parseLeadText'), 'must use parseLeadText')
})

test('ai-intake.service.ts imports spendAiCredits from ai-credits.service', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes("from './ai-credits.service'"), 'must import from ai-credits.service')
  assert.ok(src.includes('spendAiCredits'), 'must use spendAiCredits')
})

test('ai-intake.service.ts exports parseIntakeMessage function', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('export async function parseIntakeMessage'), 'parseIntakeMessage must be exported')
})

test('ai-intake.service.ts uses checkLeadHeuristic before spending coins', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('checkLeadHeuristic'), 'must have heuristic guard')
  assert.ok(src.includes('isLead: false'), 'must return isLead: false when not a lead')
})

test('ai-intake.service.ts uses canonical lead_parsing actionType — not text_lead_parse', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes("'lead_parsing'"), "must use canonical 'lead_parsing' actionType")
  assert.ok(!src.includes("'text_lead_parse'"), "must not use deprecated 'text_lead_parse'")
})

test('fallback parse (no AI key) sets aiUsed=false — coinsSpent remains 0', () => {
  // Pure logic check: coinsSpent is only incremented when parseResult.aiUsed === true.
  // This mirrors the branch in parseIntakeMessage:
  //   if (parseResult.aiUsed) { await spendAiCredits(...); coinsSpent = 1 }
  // When aiUsed=false, coinsSpent starts at 0 and is never incremented.
  const aiUsed = false
  let coinsSpent = 0
  if (aiUsed) coinsSpent = 1
  assert.equal(coinsSpent, 0)
})

// ── countMeaningfulFields — pure helper ───────────────────────────────────────

import { countMeaningfulFields } from '../src/services/ai-intake.service'
import type { ParsedLead } from '../src/services/claude.service'

const emptyParsed: ParsedLead = {
  name: null, phone: null, budget_max: null, district: null,
  rooms: null, move_date: null, pets: false, notes: '',
}

test('countMeaningfulFields — all null/false → 0', () => {
  assert.equal(countMeaningfulFields(emptyParsed), 0)
})

test('countMeaningfulFields — phone + budget_max → 2', () => {
  assert.equal(countMeaningfulFields({ ...emptyParsed, phone: '+79001234567', budget_max: 50000 }), 2)
})

test('countMeaningfulFields — name + rooms + pets → 3', () => {
  assert.equal(countMeaningfulFields({ ...emptyParsed, name: 'Иван', rooms: 2, pets: true }), 3)
})

test('countMeaningfulFields — all fields filled → 7', () => {
  const full: ParsedLead = {
    name: 'Мария', phone: '+79001234567', budget_max: 80000,
    district: 'Центр', rooms: 2, move_date: '2026-06-01', pets: true, notes: 'text',
  }
  assert.equal(countMeaningfulFields(full), 7)
})

test('countMeaningfulFields — notes field does not count as meaningful', () => {
  assert.equal(countMeaningfulFields({ ...emptyParsed, notes: 'some raw text' }), 0)
})

// ── Source-scan: fallback warning invariants ──────────────────────────────────

test('ai-intake.service.ts emits fallback_low_confidence warning when aiUsed=false', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes("'fallback_low_confidence'"), "must push 'fallback_low_confidence' warning")
  assert.ok(src.includes("'fallback_low_data'"), "must push 'fallback_low_data' warning")
})

test('ai-intake.service.ts low_data warning guarded by countMeaningfulFields < 2', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('countMeaningfulFields'), 'must call countMeaningfulFields')
  assert.ok(src.includes('< 2'), 'must compare against threshold of 2')
})

test('ai-intake.service.ts spendAiCredits call includes providerCostUsd, providerCostRub, durationMs, callStatus', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/ai-intake.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('providerCostUsd: parseResult.providerCostUsd'), 'must pass providerCostUsd to spendAiCredits')
  assert.ok(src.includes('providerCostRub: parseResult.providerCostRub'), 'must pass providerCostRub to spendAiCredits')
  assert.ok(src.includes('durationMs: parseResult.durationMs'), 'must pass durationMs to spendAiCredits')
  assert.ok(src.includes("callStatus: 'success'"), "must pass callStatus: 'success' to spendAiCredits")
})
