import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildWhere,
  csvEscape,
  buildCsvRow,
  buildCsvContent,
  CSV_HEADERS,
  actionDisplayLabel,
  type AiFinanceUsageRow,
} from '../src/services/adminAiFinance.service'

// ── buildWhere — filter construction ─────────────────────────────────────────

test('buildWhere — always includes type=usage', () => {
  const where = buildWhere({})
  assert.equal((where as { type: string }).type, 'usage')
})

test('buildWhere — from filter sets createdAt.gte', () => {
  const where = buildWhere({ from: '2026-05-01' }) as {
    createdAt?: { gte?: Date; lte?: Date }
  }
  assert.ok(where.createdAt?.gte instanceof Date)
  assert.equal(where.createdAt!.gte!.toISOString().slice(0, 10), '2026-05-01')
})

test('buildWhere — to filter sets createdAt.lte ending at 23:59:59', () => {
  const where = buildWhere({ to: '2026-05-28' }) as {
    createdAt?: { gte?: Date; lte?: Date }
  }
  assert.ok(where.createdAt?.lte instanceof Date)
  assert.ok(where.createdAt!.lte!.toISOString().includes('23:59:59'))
})

test('buildWhere — userId filter is passed through', () => {
  const where = buildWhere({ userId: 'user-abc' }) as { userId?: string }
  assert.equal(where.userId, 'user-abc')
})

test('buildWhere — model filter is passed through', () => {
  const where = buildWhere({ model: 'claude-sonnet-4-6' }) as { model?: string }
  assert.equal(where.model, 'claude-sonnet-4-6')
})

test('buildWhere — status filter maps to callStatus', () => {
  const where = buildWhere({ status: 'success' }) as { callStatus?: string }
  assert.equal(where.callStatus, 'success')
})

test('buildWhere — no date filter means no createdAt key', () => {
  const where = buildWhere({ userId: 'x' }) as Record<string, unknown>
  assert.ok(!('createdAt' in where))
})

// ── csvEscape — safe CSV values ───────────────────────────────────────────────

test('csvEscape — plain string returned as-is', () => {
  assert.equal(csvEscape('hello'), 'hello')
})

test('csvEscape — null returns empty string', () => {
  assert.equal(csvEscape(null), '')
})

test('csvEscape — undefined returns empty string', () => {
  assert.equal(csvEscape(undefined), '')
})

test('csvEscape — string with comma is quoted', () => {
  assert.equal(csvEscape('a,b'), '"a,b"')
})

test('csvEscape — string with double-quote escapes to double-double-quote', () => {
  assert.equal(csvEscape('say "hello"'), '"say ""hello"""')
})

test('csvEscape — string with newline is quoted', () => {
  assert.equal(csvEscape('line1\nline2'), '"line1\nline2"')
})

test('csvEscape — number is stringified', () => {
  assert.equal(csvEscape(42), '42')
})

test('csvEscape — Date is stringified via toString', () => {
  const d = new Date('2026-05-28T10:00:00Z')
  assert.equal(csvEscape(d), String(d))
})

// ── AI-COINS-DEBIT-AND-ENRICHMENT-LABEL-AUDIT-1 — "ДЕЙСТВИЕ" display mapping ───────────────
test('actionDisplayLabel — Telegram AI features are distinguishable, not generic lead_parsing', () => {
  // enrichment + assistant reuse actionType lead_parsing but carry a relatedEntityType
  assert.equal(actionDisplayLabel('lead_parsing', 'telegram_lead_enrichment'), 'AI-рекомендации по лиду')
  assert.equal(actionDisplayLabel('lead_parsing', 'telegram_ai_assistant'), 'Telegram AI-ассистент')
  assert.equal(actionDisplayLabel('lead_parsing', 'telegram_intent_classification'), 'Классификация заявки')
  assert.equal(actionDisplayLabel('lead_parsing', 'telegram_property_parse'), 'AI-разбор объекта')
  assert.equal(actionDisplayLabel('voice_transcription', 'telegram_voice'), 'Голосовой разбор')
})

test('actionDisplayLabel — real lead parsing (no relatedEntityType) stays "Разбор лида"', () => {
  assert.equal(actionDisplayLabel('lead_parsing', null), 'Разбор лида')
})

test('actionDisplayLabel — unknown relatedEntityType falls back to actionType label, then raw, then dash', () => {
  assert.equal(actionDisplayLabel('lead_parsing', 'something_new'), 'Разбор лида') // unknown related → actionType label
  assert.equal(actionDisplayLabel('weekly_report', null), 'weekly_report') // no friendly label → raw actionType
  assert.equal(actionDisplayLabel(null, null), '—')
})

test('CSV_HEADERS expose relatedEntityType + actionLabel so enrichment is distinguishable in export', () => {
  assert.ok(CSV_HEADERS.includes('relatedEntityType') && CSV_HEADERS.includes('actionLabel'))
})

// ── buildCsvRow + CSV_HEADERS ─────────────────────────────────────────────────

const sampleRow: AiFinanceUsageRow = {
  id: 'ledger-1',
  createdAt: new Date('2026-05-28T10:00:00Z'),
  userId: 'user-1',
  userEmail: 'ivan@example.com',
  userName: 'Иван Петров',
  userCompany: null,
  actionType: 'lead_parsing',
  relatedEntityType: null,
  actionLabel: 'Разбор лида',
  provider: 'anthropic',
  model: 'claude-sonnet-4-6',
  inputTokens: 158,
  outputTokens: 99,
  cachedInputTokens: null,
  providerCostUsd: 0.001959,
  providerCostRub: 0.1763,
  durationMs: 2500,
  callStatus: 'success',
  creditsDelta: -1,
  creditsBalanceAfter: 99,
}

test('buildCsvRow — column count matches CSV_HEADERS length', () => {
  const row = buildCsvRow(sampleRow)
  assert.equal(row.split(',').length, CSV_HEADERS.length)
})

test('buildCsvRow — contains expected values', () => {
  const row = buildCsvRow(sampleRow)
  assert.ok(row.includes('ledger-1'))
  assert.ok(row.includes('lead_parsing'))
  assert.ok(row.includes('claude-sonnet-4-6'))
  assert.ok(row.includes('158'))
  assert.ok(row.includes('0.001959'))
  assert.ok(row.includes('success'))
})

test('buildCsvRow — contains user email and name', () => {
  const row = buildCsvRow(sampleRow)
  assert.ok(row.includes('ivan@example.com'))
  assert.ok(row.includes('Иван Петров'))
})

test('buildCsvRow — null cachedInputTokens becomes empty field', () => {
  const row = buildCsvRow(sampleRow)
  // cachedInputTokens is null → csvEscape(null) = ''
  // Surrounding commas must be present: ...outputTokens,,providerCostUsd...
  assert.ok(row.includes('99,,'))
})

test('buildCsvRow — null user fields produce empty CSV columns', () => {
  const legacyRow: AiFinanceUsageRow = {
    ...sampleRow,
    userEmail: null,
    userName: null,
    userCompany: null,
    providerCostUsd: null,
    providerCostRub: null,
    durationMs: null,
    callStatus: null,
  }
  const row = buildCsvRow(legacyRow)
  // userId present, then two empty fields for userEmail and userName
  assert.ok(row.includes('user-1,,'))
})

test('buildCsvRow — user email with comma is quoted', () => {
  const rowWithCommaEmail: AiFinanceUsageRow = { ...sampleRow, userEmail: 'test,user@example.com' }
  const row = buildCsvRow(rowWithCommaEmail)
  assert.ok(row.includes('"test,user@example.com"'))
})

test('CSV_HEADERS — contains required financial fields', () => {
  const required = ['providerCostUsd', 'providerCostRub', 'durationMs', 'callStatus', 'creditsDelta']
  for (const field of required) {
    assert.ok(CSV_HEADERS.includes(field as typeof CSV_HEADERS[number]), `missing header: ${field}`)
  }
})

test('CSV_HEADERS — contains user identity fields', () => {
  assert.ok(CSV_HEADERS.includes('userEmail'), 'missing userEmail header')
  assert.ok(CSV_HEADERS.includes('userName'), 'missing userName header')
})

test('CSV_HEADERS — does not contain prompt or secret fields', () => {
  const forbidden = ['prompt', 'secret', 'key', 'password', 'rawText']
  for (const field of forbidden) {
    assert.ok(!CSV_HEADERS.includes(field as typeof CSV_HEADERS[number]), `forbidden header present: ${field}`)
  }
})

// ── buildCsvContent ───────────────────────────────────────────────────────────

test('buildCsvContent — first line is header', () => {
  const csv = buildCsvContent([])
  assert.equal(csv.split('\n')[0], CSV_HEADERS.join(','))
})

test('buildCsvContent — empty rows produces only header line', () => {
  const csv = buildCsvContent([])
  assert.equal(csv.split('\n').length, 1)
})

test('buildCsvContent — one row produces header + one data line', () => {
  const csv = buildCsvContent([sampleRow])
  const lines = csv.split('\n')
  assert.equal(lines.length, 2)
  assert.ok(lines[1]!.includes('ledger-1'))
})

// ── Decimal serialization invariant ───────────────────────────────────────────

test('Number() conversion of Prisma Decimal string preserves precision to 6 decimal places', () => {
  // Simulates what serializeRow does with Prisma Decimal values
  const asDecimalString = '0.001959'
  const asNumber = Number(asDecimalString)
  assert.ok(Math.abs(asNumber - 0.001959) < 1e-9)
})

test('Number(0) from null-safe Decimal guard returns 0', () => {
  assert.equal(Number('0'), 0)
})

// ── Source-scan: service exports ─────────────────────────────────────────────

test('adminAiFinance.service.ts exports getAiFinanceSummary, getAiFinanceUsage, getAiFinanceCsvRows', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/adminAiFinance.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('export async function getAiFinanceSummary'), 'missing getAiFinanceSummary')
  assert.ok(src.includes('export async function getAiFinanceUsage'), 'missing getAiFinanceUsage')
  assert.ok(src.includes('export async function getAiFinanceCsvRows'), 'missing getAiFinanceCsvRows')
})

test('adminAiFinance.service.ts reads AI_COIN_SELL_PRICE_RUB with default 1', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/adminAiFinance.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('AI_COIN_SELL_PRICE_RUB'), 'must read AI_COIN_SELL_PRICE_RUB env')
  assert.ok(src.includes("?? '1'"), "must default to '1'")
})

test('adminAiFinance.service.ts filters on type=usage only — not grants or refunds', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/adminAiFinance.service.ts'),
    'utf8',
  )
  assert.ok(src.includes("type: 'usage'"), "buildWhere must include type: 'usage'")
})

test('adminAiFinance.service.ts fetches user info via fetchUserMap to enrich rows', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/adminAiFinance.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('fetchUserMap'), 'must call fetchUserMap')
  assert.ok(src.includes('prisma.user.findMany'), 'must query User table')
  assert.ok(src.includes('userEmail'), 'must include userEmail in result')
  assert.ok(src.includes('userName'), 'must include userName in result')
})

test('adminAiFinance.service.ts coinSellPriceRub is included in summary response', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/adminAiFinance.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('coinSellPriceRub'), 'summary must return coinSellPriceRub')
})

test('admin.routes.ts registers ai-finance routes under isAdminMiddleware', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/routes/admin.routes.ts'),
    'utf8',
  )
  assert.ok(src.includes('/ai-finance/summary'), 'missing summary route')
  assert.ok(src.includes('/ai-finance/usage'), 'missing usage route')
  assert.ok(src.includes('/ai-finance/export.csv'), 'missing CSV export route')
  assert.ok(src.includes('isAdminMiddleware, adminController.getAiFinanceSummary'), 'summary must be admin-only')
  assert.ok(src.includes('isAdminMiddleware, adminController.getAiFinanceUsage'), 'usage must be admin-only')
  assert.ok(src.includes('isAdminMiddleware, adminController.exportAiFinanceCsv'), 'export must be admin-only')
})
