import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

import { validateEnrichmentResponse, buildEnrichUserPrompt } from '../src/services/telegram-enrich.service'
import { calculateSpendBreakdown, getActionCreditCost } from '../src/services/ai-credits.service'

// AI-DRAFT-ENRICHMENT-1 — backend lead-draft enrichment: strict server-side validation of the model
// output, compact privacy-safe prompt, bot-secret guarded route, ledger via the EXISTING
// lead_parsing operationType (no new operationType / no migration), analysis only (no CRM write).

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

// ── validation: coerce + safe defaults; null only when unparseable ──────────────────────
test('validateEnrichmentResponse coerces quality/risk + arrays/strings', () => {
  const e = validateEnrichmentResponse(JSON.stringify({
    quality: 'hot', risk: 'high', missingFields: ['срок', 1, 'район'],
    questions: ['Ипотека?'], clientMessage: 'Здравствуйте', nextTask: 'Перезвонить', recommendation: 'Уточнить бюджет',
  }))
  assert.ok(e)
  assert.equal(e!.quality, 'hot')
  assert.equal(e!.risk, 'high')
  assert.deepEqual(e!.missingFields, ['срок', 'район']) // non-strings dropped
  assert.equal(e!.clientMessage, 'Здравствуйте')
})

test('validateEnrichmentResponse defaults unknown quality/risk to warm/medium', () => {
  const e = validateEnrichmentResponse(JSON.stringify({ quality: 'bogus', risk: 'x' }))
  assert.ok(e)
  assert.equal(e!.quality, 'warm')
  assert.equal(e!.risk, 'medium')
  assert.deepEqual(e!.missingFields, [])
})

test('validateEnrichmentResponse handles ```json fences and returns null on non-JSON', () => {
  const e = validateEnrichmentResponse('```json\n{"quality":"cold","risk":"low"}\n```')
  assert.equal(e!.quality, 'cold')
  assert.equal(validateEnrichmentResponse('totally not json'), null) // → caller treats as aiUsed=false (no charge)
})

test('prompt is compact and does NOT echo the raw phone number', () => {
  const prompt = buildEnrichUserPrompt({ name: 'Алина', phone: '+79991234567', budget: 8000000, notes: 'x'.repeat(900) })
  assert.ok(!prompt.includes('+79991234567'), 'raw phone never sent to the model')
  assert.ok(/"phone":"есть"/.test(prompt) || /"phone": "есть"/.test(prompt), 'phone presence flagged, not the number')
  assert.ok(prompt.length < 1500, 'prompt kept compact for cost control')
})

// ── source-scan contracts: route/controller/service safety ──────────────────────────────
test('route: bot-secret-guarded POST /bot/enrich-lead registered', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/enrich-lead',\s*telegramController\.botEnrichLead\)/.test(routes), 'enrich-lead route present')
})

test('controller: botEnrichLead guarded, requires chatId, degrades safely, no CRM write', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botEnrichLead\([\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'handler present')
  assert.ok(/hasBotAccess\(req\)/.test(block), 'bot-secret guard')
  assert.ok(/chatId is required/.test(block), 'requires chatId')
  assert.ok(/ok: false[\s\S]*?enrichment: null/.test(block), 'degrades to an honest failure (no fake card)')
})

test('service: enrich wrapper charges ONLY on aiUsed via the existing lead_parsing op; analysis only', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function enrichLeadFromTelegram[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'enrichLeadFromTelegram present')
  assert.ok(/findSettingsByChatId\(chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/checkAiBalance\(settings\.userId, 'lead_parsing'\)/.test(block), 'balance-gated on lead_parsing')
  assert.ok(/if \(!result\.aiUsed[\s\S]*?return \{ ok: false[\s\S]*?\}/.test(block), 'no charge when the provider did not run')
  assert.ok(/spendAiCredits\(settings\.userId, 'lead_parsing'/.test(block), 'charges via existing lead_parsing operationType')
  assert.ok(!/\.(create|update|delete|upsert)\(/.test(block), 'no CRM write')
})

test('enrich service uses the EXISTING transport + no new operationType', () => {
  const enr = readBack('src/services/telegram-enrich.service.ts')
  assert.ok(/requestClaudeJson\(/.test(enr), 'reuses the existing EU-gateway transport')
  assert.ok(/actionType: 'lead_parsing'/.test(enr), 'reuses lead_parsing (no new operationType)')
  assert.ok(!/openai|whisper/i.test(enr), 'no OpenAI/voice transport')
})

test('no migration / schema change shipped with enrichment', () => {
  const schema = readBack('prisma/schema.prisma')
  assert.ok(!/telegram_lead_enrichment/.test(schema), 'no new enum/value added to schema for enrichment')
})

// ── AI-COINS-DEBIT-AND-ENRICHMENT-LABEL-AUDIT-1 — billing actually debits the balance ──────
test('billing: a successful enrichment costs exactly 1 coin and decrements the total balance by 1', () => {
  assert.equal(getActionCreditCost('lead_parsing'), 1) // enrichment reuses lead_parsing (1 coin)
  // calculateSpendBreakdown is the math spendAiCredits uses to decrement the account (monthly-first).
  // Monthly covers it → monthlyCreditsUsed +1 (total available drops by 1).
  const fromMonthly = calculateSpendBreakdown(100, 0, 1)
  assert.deepEqual(fromMonthly, { fromMonthly: 1, fromPurchased: 0, total: 1 })
  // Monthly exhausted → purchased balance -1 (total available drops by 1).
  const fromPurchased = calculateSpendBreakdown(0, 50, 1)
  assert.deepEqual(fromPurchased, { fromMonthly: 0, fromPurchased: 1, total: 1 })
  // Empty account → no spend possible (gate denies; no debit).
  assert.equal(calculateSpendBreakdown(0, 0, 1), null)
})

test('billing: enrich spend is gated, ordered after the aiUsed guard, success-stamped, no double charge', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function enrichLeadFromTelegram[\s\S]*?\n}/)?.[0] ?? ''
  // 1) insufficient credits → aiSkipped, returns BEFORE any spend (no debit)
  assert.ok(/if \(!balanceCheck\.allowed\)[\s\S]*?aiSkipped: true[\s\S]*?return/.test(block), 'gate returns aiSkipped before spend')
  // 2) provider failure / unparseable → return ok:false BEFORE the single spend call (no debit)
  const guardIdx = block.indexOf('!result.aiUsed')
  const spendIdx = block.indexOf('spendAiCredits')
  assert.ok(guardIdx > 0 && spendIdx > guardIdx, 'spend happens only after the aiUsed guard')
  // 3) exactly one spend (no double charge) tagged success + the enrichment relatedEntityType
  assert.equal((block.match(/spendAiCredits\(/g) ?? []).length, 1, 'exactly one debit per successful enrichment')
  assert.ok(/relatedEntityType: 'telegram_lead_enrichment'/.test(block) && /callStatus: 'success'/.test(block), 'tagged enrichment + success')
})

// ── DEBUG-AI-ENRICHMENT-UNAVAILABLE-STAGING-1 — root cause: 300-token truncation → invalid JSON ──
test('root cause: a truncated (mid-string) enrichment JSON → validateEnrichmentResponse null', () => {
  // A full answer parses…
  const full = '{"quality":"warm","risk":"medium","missingFields":["район"],"questions":["Когда?"],' +
    '"clientMessage":"Алина, поняла вас, давайте уточним детали.","nextTask":"Перезвонить","recommendation":"Уточнить бюджет"}'
  assert.ok(validateEnrichmentResponse(full), 'complete JSON parses')
  // …but the SAME answer cut off at ~300 tokens (mid-clientMessage) is invalid JSON → null (the
  // exact failure that surfaced to the bot as "ИИ-рекомендации временно недоступны").
  const truncated = full.slice(0, 120)
  assert.equal(validateEnrichmentResponse(truncated), null, 'truncated JSON → null → ok:false → unavailable')
})

test('fix: enrichment requests a larger output budget than the lead_parse default (300)', () => {
  const svc = readBack('src/services/telegram-enrich.service.ts')
  assert.ok(/requestClaudeJson\(\{[\s\S]*?maxTokens:\s*(\d+)/.test(svc), 'enrich passes an explicit maxTokens')
  const m = svc.match(/requestClaudeJson\(\{[\s\S]*?maxTokens:\s*(\d+)/)
  assert.ok(m && Number(m[1]) >= 700, `enrich maxTokens (${m && m[1]}) comfortably exceeds 300`)
})

test('fix: requestClaudeJson honours a per-call maxTokens override (raise-only, clamped)', () => {
  const claude = readBack('src/services/claude.service.ts')
  assert.ok(/maxTokens\?:\s*number/.test(claude), 'ClaudeJsonRequest exposes an optional maxTokens')
  assert.ok(/req\.maxTokens > resolution\.maxTokens[\s\S]*?Math\.min\(req\.maxTokens, 2048\)/.test(claude), 'raise-only + clamped to 2048')
  assert.ok(/max_tokens:\s*effectiveMaxTokens/.test(claude), 'request body uses the effective budget')
})
