import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// BACKEND-TEST-GAPS-2 — deals CSV export behavior tests.
//
// `exportDealsCsv` and its internal `csvEscape` helper are not exported,
// so we mirror them byte-for-byte and pin the source via source-scan to
// prevent silent drift. Standard project pattern (see
// tasks.controller.test.ts mapTask mirror).
//
// Coverage:
//   - csvEscape mirror: comma/newline/quote/null/undefined/number cases
//   - exportDealsCsv mirror: header row literal + row shape from listDeals
//   - controller: Content-Type + Content-Disposition + UTF-8 BOM prefix
//   - listDeals + ownership filter pinned (so CSV stays scoped to the
//     calling user)
//
// Carry-over from BACKEND-TEST-GAPS-1: this block adds *row content*
// behavior tests; the earlier block pinned csvEscape's always-quote
// strategy via source-scan.
//
// Source: backend/src/services/deals.service.ts +
//         backend/src/controllers/deals.controller.ts
// ─────────────────────────────────────────────────────────────────────────────

const DEALS_SERVICE_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'services', 'deals.service.ts'),
  'utf8',
)
const DEALS_CONTROLLER_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'controllers', 'deals.controller.ts'),
  'utf8',
)

// ── 1. csvEscape mirror ────────────────────────────────────────────────────
//
// Source (deals.service.ts:295-298):
//   function csvEscape(value: unknown) {
//     const text = value === null || value === undefined ? '' : String(value)
//     return `"${text.replace(/"/g, '""')}"`
//   }

function mirrorCsvEscape(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

// ── 2. csvEscape behavior assertions ───────────────────────────────────────

test('csvEscape always wraps the value in double quotes', () => {
  assert.equal(mirrorCsvEscape('simple'), '"simple"')
})

test('csvEscape with comma is wrapped — quoted-string standard handles the comma', () => {
  assert.equal(mirrorCsvEscape('Иванов, Иван'), '"Иванов, Иван"')
})

test('csvEscape with newline is wrapped — quoted-string standard handles the newline', () => {
  assert.equal(mirrorCsvEscape('line1\nline2'), '"line1\nline2"')
})

test('csvEscape with CRLF newline preserved inside quotes', () => {
  assert.equal(mirrorCsvEscape('a\r\nb'), '"a\r\nb"')
})

test('csvEscape doubles interior quotes (RFC 4180 conformant)', () => {
  assert.equal(mirrorCsvEscape('say "hi"'), '"say ""hi"""')
})

test('csvEscape handles repeated interior quotes', () => {
  assert.equal(mirrorCsvEscape('""'), '""""""')
  assert.equal(mirrorCsvEscape('"a"b"'), '"""a""b"""')
})

test('csvEscape converts null to empty quoted string', () => {
  assert.equal(mirrorCsvEscape(null), '""')
})

test('csvEscape converts undefined to empty quoted string', () => {
  assert.equal(mirrorCsvEscape(undefined), '""')
})

test('csvEscape stringifies numbers', () => {
  assert.equal(mirrorCsvEscape(25_000_000), '"25000000"')
  assert.equal(mirrorCsvEscape(0), '"0"')
  assert.equal(mirrorCsvEscape(-1.5), '"-1.5"')
})

test('csvEscape stringifies booleans', () => {
  assert.equal(mirrorCsvEscape(true), '"true"')
  assert.equal(mirrorCsvEscape(false), '"false"')
})

test('csvEscape handles empty string', () => {
  assert.equal(mirrorCsvEscape(''), '""')
})

// ── 3. exportDealsCsv row composition mirror ──────────────────────────────
//
// Source (deals.service.ts:300-312):
//   header = ['Название', 'Этап', 'Статус', 'Клиент', 'Телефон',
//             'Объект', 'Сумма', 'Комиссия %', 'Создано']
//   row    = [title, pipelineStage, status,
//             client?.fullName ?? '', client?.phone ?? '',
//             property?.address ?? '',
//             amount, commissionPercent ?? '', createdAt]
//   csv    = rows.map(row => row.map(csvEscape).join(',')).join('\n')

const EXPECTED_HEADER = ['Название', 'Этап', 'Статус', 'Клиент', 'Телефон', 'Объект', 'Сумма', 'Комиссия %', 'Создано']

type MirrorDeal = {
  title: string
  pipelineStage: string
  status: string
  client?: { fullName?: string; phone?: string } | null
  property?: { address?: string } | null
  amount: number | null
  commissionPercent: number | null
  createdAt: string
}

function mirrorBuildCsv(deals: MirrorDeal[]): string {
  const rows = [
    EXPECTED_HEADER,
    ...deals.map((d) => [
      d.title, d.pipelineStage, d.status,
      d.client?.fullName ?? '', d.client?.phone ?? '',
      d.property?.address ?? '',
      d.amount, d.commissionPercent ?? '', d.createdAt,
    ]),
  ]
  return rows.map((row) => row.map(mirrorCsvEscape).join(',')).join('\n')
}

test('exportDealsCsv mirror: empty input still emits the 9-column header row', () => {
  const csv = mirrorBuildCsv([])
  const firstLine = csv.split('\n')[0]
  assert.equal(
    firstLine,
    '"Название","Этап","Статус","Клиент","Телефон","Объект","Сумма","Комиссия %","Создано"',
  )
  // Single line (no trailing data rows).
  assert.equal(csv.split('\n').length, 1)
})

test('exportDealsCsv mirror: deal with comma in client name keeps row count = 1', () => {
  const csv = mirrorBuildCsv([{
    title: 'Покупка', pipelineStage: 'inquiry', status: 'inquiry',
    client: { fullName: 'Иванов, Иван', phone: '+79001234567' },
    property: { address: 'Москва, Тверская 1' },
    amount: 25_000_000, commissionPercent: 3, createdAt: '2026-06-01',
  }])
  // Header + 1 data row.
  assert.equal(csv.split('\n').length, 2)
  // The comma is preserved inside the quoted cell.
  assert.ok(csv.includes('"Иванов, Иван"'))
  assert.ok(csv.includes('"Москва, Тверская 1"'))
})

test('exportDealsCsv mirror: newline inside cell preserved (not row-split)', () => {
  const csv = mirrorBuildCsv([{
    title: 'Note with\nnewline', pipelineStage: 'inquiry', status: 'inquiry',
    client: null, property: null,
    amount: null, commissionPercent: null, createdAt: '2026-06-01',
  }])
  // CRLF in a cell would be parsed by spec-compliant readers as part of the
  // quoted value, not a row boundary. The mirror joins rows with \n; the
  // newline inside the cell appears as part of the quoted string.
  assert.ok(csv.includes('"Note with\nnewline"'))
  // Top-level row separator is \n, so embedded \n inside quotes creates an
  // extra physical line — that's RFC 4180 behavior. Pin row count to 3
  // physical lines: header + 2 caused by embedded \n.
  assert.equal(csv.split('\n').length, 3)
})

test('exportDealsCsv mirror: null client/property emit empty quoted cells', () => {
  const csv = mirrorBuildCsv([{
    title: 'Solo deal', pipelineStage: 'inquiry', status: 'inquiry',
    client: null, property: null,
    amount: 100, commissionPercent: null, createdAt: '2026-06-01',
  }])
  // Expect "","" for client cells, "" for property, and "" for commission.
  const dataRow = csv.split('\n')[1]
  assert.equal(
    dataRow,
    '"Solo deal","inquiry","inquiry","","","","100","","2026-06-01"',
  )
})

test('exportDealsCsv mirror: column order pins business meaning', () => {
  const csv = mirrorBuildCsv([{
    title: 'A', pipelineStage: 'B', status: 'C',
    client: { fullName: 'D', phone: 'E' },
    property: { address: 'F' },
    amount: 7, commissionPercent: 8, createdAt: 'I',
  }])
  const dataRow = csv.split('\n')[1]
  assert.equal(
    dataRow,
    '"A","B","C","D","E","F","7","8","I"',
  )
})

// ── 4. Source-scan invariants — pin csvEscape and exportDealsCsv ──────────

test('deals.service: csvEscape always-quote strategy preserved', () => {
  assert.ok(
    /function\s+csvEscape\s*\([^)]*\)\s*\{[\s\S]{0,200}return\s+`"\$\{text\.replace\(\/"\/g,\s*'""'\)\}"`/.test(DEALS_SERVICE_SRC),
    'csvEscape body must remain: return `"${text.replace(/"/g, \'""\')}"`',
  )
})

test('deals.service: csvEscape null/undefined → empty string preserved', () => {
  assert.ok(
    /value\s*===\s*null\s*\|\|\s*value\s*===\s*undefined\s*\?\s*['"]['"]\s*:\s*String\(value\)/.test(DEALS_SERVICE_SRC),
    'csvEscape null/undefined coercion must remain',
  )
})

test('deals.service: exportDealsCsv header row literal pinned (9 columns)', () => {
  for (const label of EXPECTED_HEADER) {
    assert.ok(
      new RegExp(`['"]${label}['"]`).test(DEALS_SERVICE_SRC),
      `exportDealsCsv header must keep column "${label}"`,
    )
  }
})

test('deals.service: exportDealsCsv row joins cells with comma then rows with \\n', () => {
  assert.ok(
    /rows\.map\(\s*\(\s*row\s*\)\s*=>\s*row\.map\(csvEscape\)\.join\(\s*['"],['"]\s*\)\s*\)\.join\(\s*['"]\\n['"]\s*\)/.test(DEALS_SERVICE_SRC),
    'cell-join and row-join must remain as ",\\n"',
  )
})

test('deals.service: exportDealsCsv calls listDeals (ownership inherited)', () => {
  // listDeals already filters by userId. CSV must go through it so the
  // exported file is scoped to the calling user.
  assert.ok(
    /export\s+async\s+function\s+exportDealsCsv\([^)]*\)[\s\S]{0,200}await\s+listDeals\(userId\)/.test(DEALS_SERVICE_SRC),
    'exportDealsCsv must remain a wrapper over listDeals(userId)',
  )
})

test('deals.service: listDeals scoped by userId (ownership)', () => {
  // The CSV export inherits this scope. If listDeals stops scoping by
  // userId, every user can read every deal as CSV.
  assert.ok(
    /export\s+async\s+function\s+listDeals\(userId:\s*string\)/.test(DEALS_SERVICE_SRC),
    'listDeals signature must keep userId',
  )
  assert.ok(
    /where\s*:\s*\{\s*userId\s*\}/.test(DEALS_SERVICE_SRC),
    'listDeals where clause must keep { userId }',
  )
})

// ── 5. Controller: response headers + BOM prefix ──────────────────────────

test('deals.controller: exportCsv sets Content-Type text/csv; charset=utf-8', () => {
  assert.ok(
    /setHeader\(\s*['"]Content-Type['"]\s*,\s*['"]text\/csv;\s*charset=utf-8['"]\s*\)/.test(DEALS_CONTROLLER_SRC),
    'CSV Content-Type must remain text/csv; charset=utf-8',
  )
})

test('deals.controller: exportCsv sets Content-Disposition attachment', () => {
  assert.ok(
    /setHeader\(\s*['"]Content-Disposition['"]\s*,\s*['"]attachment;\s*filename="deals\.csv"['"]\s*\)/.test(DEALS_CONTROLLER_SRC),
    'Content-Disposition attachment filename="deals.csv" must remain',
  )
})

test('deals.controller: exportCsv prepends UTF-8 BOM (\\uFEFF) so Excel renders Cyrillic', () => {
  assert.ok(
    /res\.send\(\s*['"]\\uFEFF['"]\s*\+\s*csv\s*\)/.test(DEALS_CONTROLLER_SRC),
    'response body must remain "\\uFEFF" + csv (BOM for Excel Cyrillic support)',
  )
})

test('deals.controller: exportCsv delegates to dealsService.exportDealsCsv with req.userId', () => {
  assert.ok(
    /dealsService\.exportDealsCsv\(\s*req\.userId!\s*\)/.test(DEALS_CONTROLLER_SRC),
    'exportCsv controller must call exportDealsCsv(req.userId!)',
  )
})

// ── 6. Carry-over discipline guards ───────────────────────────────────────

test('deals.service: no console.* leaked', () => {
  assert.ok(
    !/(^|[^.\w])console\.(log|warn|error|debug|info)\s*\(/m.test(DEALS_SERVICE_SRC),
    'deals.service must remain console-free',
  )
})

test('deals.controller: no native dialogs (discipline carry-over)', () => {
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(DEALS_CONTROLLER_SRC),
  )
})
