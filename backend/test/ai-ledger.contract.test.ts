import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AI ledger invariant tests (ARCH-REFACTOR-1G.6)
//
// `ai-credits.service.ts` is the single financial ledger for AI usage and the
// only path that mutates `aiCreditAccount` and `aiUsageLedger`. A silent
// regression here means either:
//   - users get charged when they shouldn't (provider error → user loses coin)
//   - users don't get charged when they should (revenue leak)
//   - ledger row type/sign drift breaks the admin AI Finance dashboard
//   - audit trail gaps for billing events
//
// These are source-scan tests using the same pattern as 1G.3/1G.4/1G.5 — no
// Prisma mocking, no test DB. They lock structural invariants of the four
// mutation paths (spend/refund/monthly_grant/topup) plus the deferred
// provider-cost writer (updateLedgerProviderUsage).
//
// Pure-helper coverage (getActionCreditCost, calculateSpendBreakdown,
// checkBalanceSufficiency) lives in `ai-credits.service.test.ts`. This file
// covers what that file cannot: the transactional + ledger-row shape contract.
//
// Invariants verified (extracted from code on 2026-06-02):
//   • spendAiCredits writes type='usage', creditsDelta = -cost (negative)
//   • refundAiCredits writes type='refund', creditsDelta = +amount (positive),
//     credits go to purchasedCreditsBalance (persist across period reset)
//   • grantMonthlyCredits writes type='monthly_grant', creditsDelta = +limit,
//     resets monthlyCreditsUsed to 0 on renewal
//   • grantPurchasedCredits writes type='topup', creditsDelta = +amount,
//     adds to purchasedCreditsBalance (never monthly)
//   • All four mutation paths wrap the ledger write inside prisma.$transaction
//   • All four mutation paths fire an audit log event with category 'ai' or
//     'billing' and a stable eventType string
//   • spendAiCredits uses conditional updateMany (anti-race) — never plain update
//   • Provider cost values go through new Prisma.Decimal() for precision
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, relativePath), 'utf8')
}

function extractFunctionBody(src: string, signature: RegExp): string {
  const match = src.match(signature)
  assert.ok(match, `function with signature ${signature} not found in source`)
  const startIdx = src.indexOf(match![0])
  // Walk forward until the matching closing brace at column 0 (top-level).
  // Functions in this file all close with a `\n}` followed by a newline + the
  // next `export` declaration or a top-level comment block.
  const afterStart = src.slice(startIdx)
  const endMatch = afterStart.match(/\n\}\n/)
  assert.ok(endMatch, `closing brace not found for function ${signature}`)
  return afterStart.slice(0, endMatch!.index! + 2)
}

const SERVICE = 'src/services/ai-credits.service.ts'

// ─────────────────────────────────────────────────────────────────────────────
// A. spendAiCredits — ledger row shape (deeper than 1G.5)
// ─────────────────────────────────────────────────────────────────────────────

test('spendAiCredits writes ledger row with type "usage" and negative creditsDelta', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function spendAiCredits\(/)
  assert.ok(
    /type:\s*['"]usage['"]/.test(body),
    'spendAiCredits ledger row must have type: "usage"',
  )
  assert.ok(
    /creditsDelta:\s*-cost\b/.test(body),
    'spendAiCredits must record creditsDelta as -cost (negative) — never positive for usage',
  )
})

test('spendAiCredits uses conditional updateMany (anti-race) not plain update', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function spendAiCredits\(/)
  assert.ok(
    /tx\.aiCreditAccount\.updateMany\(/.test(body),
    'spendAiCredits must call updateMany (atomic conditional decrement) — plain update is race-vulnerable',
  )
  assert.ok(
    /isAiBlocked:\s*false/.test(body),
    'updateMany must include isAiBlocked: false in WHERE — blocked accounts must not be decremented',
  )
  assert.ok(
    /monthlyCreditsUsed:\s*\{\s*lte:/.test(body),
    'updateMany must guard monthlyCreditsUsed with { lte: ... } — prevents going over monthly limit on concurrent spend',
  )
  assert.ok(
    /purchasedCreditsBalance:\s*\{\s*gte:\s*fromPurchased\s*\}/.test(body),
    'updateMany must guard purchasedCreditsBalance with { gte: fromPurchased } — prevents negative balance on concurrent spend',
  )
})

test('spendAiCredits throws InsufficientCreditsError when updateMany count is 0', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function spendAiCredits\(/)
  assert.ok(
    /if\s*\(\s*updated\.count\s*===\s*0\s*\)[\s\S]{0,80}throw new InsufficientCreditsError/.test(body),
    'spendAiCredits must throw InsufficientCreditsError when updated.count === 0 (anti-race lost the bid)',
  )
})

test('spendAiCredits ledger write happens inside the same prisma.$transaction as the balance update', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function spendAiCredits\(/)
  const txMatch = body.match(/prisma\.\$transaction\(async \(tx\) => \{[\s\S]*?\n\s{2}\}\)/)
  assert.ok(txMatch, 'spendAiCredits must wrap the balance update + ledger write in a single transaction')
  const txBody = txMatch![0]
  assert.ok(
    /tx\.aiCreditAccount\.updateMany\(/.test(txBody),
    'updateMany must be inside the transaction',
  )
  assert.ok(
    /tx\.aiUsageLedger\.create\(/.test(txBody),
    'ledger create must be inside the same transaction — never outside',
  )
})

test('spendAiCredits provider cost fields use new Prisma.Decimal for precision', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function spendAiCredits\(/)
  assert.ok(
    /providerCostUsd:\s*options\.providerCostUsd\s*!=\s*null[\s\S]{0,80}new Prisma\.Decimal\(options\.providerCostUsd\)/.test(body),
    'providerCostUsd must be wrapped in new Prisma.Decimal() — never raw float (precision required for billing)',
  )
  assert.ok(
    /providerCostRub:\s*options\.providerCostRub\s*!=\s*null[\s\S]{0,80}new Prisma\.Decimal\(options\.providerCostRub\)/.test(body),
    'providerCostRub must be wrapped in new Prisma.Decimal() — never raw float',
  )
})

test('spendAiCredits stores fromMonthly + fromPurchased in ledger metadata for audit reconstruction', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function spendAiCredits\(/)
  assert.ok(
    /metadata:\s*\{[^}]*actionType[^}]*fromMonthly[^}]*fromPurchased/.test(body),
    'spend ledger row metadata must include actionType, fromMonthly, fromPurchased for billing audit trail',
  )
})

test('spendAiCredits emits ai.credit.spend audit event with category "ai"', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function spendAiCredits\(/)
  assert.ok(
    /auditLogFireAndForget\(\{[\s\S]{0,400}eventType:\s*['"]ai\.credit\.spend['"][\s\S]{0,200}category:\s*['"]ai['"]/.test(body),
    'spendAiCredits must emit auditLogFireAndForget with eventType "ai.credit.spend" + category "ai"',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// B. refundAiCredits
// ─────────────────────────────────────────────────────────────────────────────

test('refundAiCredits writes ledger row with type "refund" and positive creditsDelta', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function refundAiCredits\(/)
  assert.ok(
    /type:\s*['"]refund['"]/.test(body),
    'refundAiCredits ledger row must have type: "refund"',
  )
  assert.ok(
    /creditsDelta:\s*amount\b/.test(body),
    'refundAiCredits creditsDelta must be the positive amount (not negated)',
  )
})

test('refundAiCredits routes credits to purchasedCreditsBalance (persists across period reset)', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function refundAiCredits\(/)
  assert.ok(
    /tx\.aiCreditAccount\.update\([\s\S]{0,200}purchasedCreditsBalance:\s*\{\s*increment:\s*amount\s*\}/.test(body),
    'refundAiCredits must increment purchasedCreditsBalance — never monthlyCreditsUsed (refunds must survive monthly reset)',
  )
  // Negative assertion: refunds must NOT touch monthlyCreditsUsed.
  assert.ok(
    !/monthlyCreditsUsed:\s*\{\s*decrement:/.test(body),
    'refundAiCredits must not decrement monthlyCreditsUsed — refund is a positive purchased-balance credit',
  )
})

test('refundAiCredits rejects non-positive amount', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function refundAiCredits\(/)
  assert.ok(
    /if\s*\(\s*amount\s*<=\s*0\s*\)\s*throw new Error/.test(body),
    'refundAiCredits must reject amount <= 0 — never allow zero or negative refunds (would corrupt ledger)',
  )
})

test('refundAiCredits wraps balance update + ledger write in single $transaction', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function refundAiCredits\(/)
  const txMatch = body.match(/prisma\.\$transaction\(async \(tx\) => \{[\s\S]*?\n\s{2}\}\)/)
  assert.ok(txMatch, 'refundAiCredits must wrap balance update + ledger write in a transaction')
  const txBody = txMatch![0]
  assert.ok(/tx\.aiCreditAccount\.update\(/.test(txBody), 'balance update must be inside transaction')
  assert.ok(/tx\.aiUsageLedger\.create\(/.test(txBody), 'ledger create must be inside transaction')
})

test('refundAiCredits emits ai.credit.refund audit event with reason metadata', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function refundAiCredits\(/)
  assert.ok(
    /auditLogFireAndForget\(\{[\s\S]{0,400}eventType:\s*['"]ai\.credit\.refund['"]/.test(body),
    'refundAiCredits must emit auditLogFireAndForget with eventType "ai.credit.refund"',
  )
  assert.ok(
    /metadata:\s*\{\s*amount,\s*reason\s*\}/.test(body),
    'refund audit metadata must include both amount and reason (regulator-ready audit trail)',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// C. grantMonthlyCredits
// ─────────────────────────────────────────────────────────────────────────────

test('grantMonthlyCredits writes ledger row with type "monthly_grant" and positive creditsDelta', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantMonthlyCredits\(/)
  assert.ok(
    /type:\s*['"]monthly_grant['"]/.test(body),
    'grantMonthlyCredits ledger row must have type: "monthly_grant"',
  )
  assert.ok(
    /creditsDelta:\s*monthlyCreditsLimit\b/.test(body),
    'grantMonthlyCredits creditsDelta must equal the granted monthly limit',
  )
})

test('grantMonthlyCredits resets monthlyCreditsUsed to 0 on renewal', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantMonthlyCredits\(/)
  // Both `create` and `update` branches of the upsert must zero out monthlyCreditsUsed.
  assert.ok(
    /update:\s*\{[\s\S]*?monthlyCreditsUsed:\s*0/.test(body),
    'grantMonthlyCredits update branch must reset monthlyCreditsUsed to 0 — otherwise old usage carries forward into new month',
  )
  assert.ok(
    /create:\s*\{[\s\S]*?monthlyCreditsUsed:\s*0/.test(body),
    'grantMonthlyCredits create branch must initialize monthlyCreditsUsed to 0',
  )
})

test('grantMonthlyCredits reads plan from PLAN_MONTHLY_CREDITS table', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantMonthlyCredits\(/)
  assert.ok(
    /PLAN_MONTHLY_CREDITS\[plan\]\s*\?\?\s*0/.test(body),
    'grantMonthlyCredits must look plan up in PLAN_MONTHLY_CREDITS and default to 0 for unknown plans — never hardcode',
  )
})

test('grantMonthlyCredits wraps upsert + ledger write in single $transaction', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantMonthlyCredits\(/)
  const txMatch = body.match(/prisma\.\$transaction\(async \(tx\) => \{[\s\S]*?\n\s{2}\}\)/)
  assert.ok(txMatch, 'grantMonthlyCredits must wrap upsert + ledger write in a transaction')
  const txBody = txMatch![0]
  assert.ok(/tx\.aiCreditAccount\.upsert\(/.test(txBody), 'upsert must be inside transaction')
  assert.ok(/tx\.aiUsageLedger\.create\(/.test(txBody), 'ledger create must be inside same transaction')
})

test('grantMonthlyCredits emits ai.credit.monthly_grant audit event with category "billing"', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantMonthlyCredits\(/)
  assert.ok(
    /auditLogFireAndForget\(\{[\s\S]{0,400}eventType:\s*['"]ai\.credit\.monthly_grant['"][\s\S]{0,200}category:\s*['"]billing['"]/.test(body),
    'grantMonthlyCredits audit must use eventType "ai.credit.monthly_grant" + category "billing" (drives finance dashboards)',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// D. grantPurchasedCredits (topup)
// ─────────────────────────────────────────────────────────────────────────────

test('grantPurchasedCredits writes ledger row with type "topup" and positive creditsDelta', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantPurchasedCredits\(/)
  assert.ok(
    /type:\s*['"]topup['"]/.test(body),
    'grantPurchasedCredits ledger row must have type: "topup"',
  )
  assert.ok(
    /creditsDelta:\s*amount\b/.test(body),
    'grantPurchasedCredits creditsDelta must equal the purchased amount (positive)',
  )
})

test('grantPurchasedCredits increments purchasedCreditsBalance only (never monthly)', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantPurchasedCredits\(/)
  assert.ok(
    /data:\s*\{\s*purchasedCreditsBalance:\s*\{\s*increment:\s*amount\s*\}\s*\}/.test(body),
    'topup must increment purchasedCreditsBalance only — must not raise monthlyCreditsLimit',
  )
  assert.ok(
    !/monthlyCreditsLimit:\s*\{\s*increment:/.test(body),
    'topup must NOT increase monthlyCreditsLimit — paid credits are purchased balance forever',
  )
})

test('grantPurchasedCredits rejects non-positive amount', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantPurchasedCredits\(/)
  assert.ok(
    /if\s*\(\s*amount\s*<=\s*0\s*\)\s*throw new Error/.test(body),
    'grantPurchasedCredits must reject amount <= 0 (zero-amount topup is undefined behavior, negative would be revenue leak)',
  )
})

test('grantPurchasedCredits wraps balance update + ledger write in single $transaction', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantPurchasedCredits\(/)
  const txMatch = body.match(/prisma\.\$transaction\(async \(tx\) => \{[\s\S]*?\n\s{2}\}\)/)
  assert.ok(txMatch, 'grantPurchasedCredits must wrap balance update + ledger write in a transaction')
  const txBody = txMatch![0]
  assert.ok(/tx\.aiCreditAccount\.update\(/.test(txBody), 'balance update must be inside transaction')
  assert.ok(/tx\.aiUsageLedger\.create\(/.test(txBody), 'ledger create must be inside same transaction')
})

test('grantPurchasedCredits emits ai.credit.topup audit event with category "billing"', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function grantPurchasedCredits\(/)
  assert.ok(
    /auditLogFireAndForget\(\{[\s\S]{0,400}eventType:\s*['"]ai\.credit\.topup['"][\s\S]{0,200}category:\s*['"]billing['"]/.test(body),
    'topup audit must use eventType "ai.credit.topup" + category "billing"',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// E. updateLedgerProviderUsage (deferred provider-cost writer)
// ─────────────────────────────────────────────────────────────────────────────

test('updateLedgerProviderUsage updates an existing ledger row by id (no balance mutation)', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function updateLedgerProviderUsage\(/)
  assert.ok(
    /prisma\.aiUsageLedger\.update\(\s*\{\s*where:\s*\{\s*id:\s*ledgerId\s*\}/.test(body),
    'updateLedgerProviderUsage must update aiUsageLedger by id — never aiCreditAccount (no balance mutation)',
  )
  assert.ok(
    !/aiCreditAccount\.(update|updateMany|upsert)/.test(body),
    'updateLedgerProviderUsage must not touch aiCreditAccount — cost backfill never changes balances',
  )
})

test('updateLedgerProviderUsage wraps providerCostUsd in new Prisma.Decimal', () => {
  const src = readSource(SERVICE)
  const body = extractFunctionBody(src, /export async function updateLedgerProviderUsage\(/)
  assert.ok(
    /providerCostUsd:\s*usage\.providerCostUsd\s*!=\s*null[\s\S]{0,80}new Prisma\.Decimal\(usage\.providerCostUsd\)/.test(body),
    'providerCostUsd must use new Prisma.Decimal() in updateLedgerProviderUsage — same precision rule as spendAiCredits',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// F. Credits delta sign discipline (cross-function)
// ─────────────────────────────────────────────────────────────────────────────

test('only spendAiCredits writes a negative creditsDelta — all grants/refunds are positive', () => {
  const src = readSource(SERVICE)
  // There should be exactly one `creditsDelta: -...` in the whole service file,
  // and it lives inside spendAiCredits. All other ledger writes are positive.
  const negativeDeltas = src.match(/creditsDelta:\s*-/g) ?? []
  assert.equal(
    negativeDeltas.length,
    1,
    `Expected exactly one negative creditsDelta in the service (spendAiCredits only). Found ${negativeDeltas.length}.`,
  )
  const spendBody = extractFunctionBody(src, /export async function spendAiCredits\(/)
  assert.ok(
    /creditsDelta:\s*-cost\b/.test(spendBody),
    'The sole negative creditsDelta must be `-cost` inside spendAiCredits',
  )
})

test('ledger type labels are stable and writers do not drift', () => {
  const src = readSource(SERVICE)
  // `usage`, `refund`, `topup` each have exactly one writer (spend, refund,
  // grantPurchased respectively). `monthly_grant` legitimately has TWO writers:
  // `grantMonthlyCredits` for subscription renewal AND `ensureAiCreditAccount`
  // for first-time account provisioning when the plan has a non-zero monthly
  // allowance — both are the same semantic event.
  // `usage` has TWO writers: spendAiCredits (canonical text-AI spend) AND
  // recordVoiceTranscriptionUsage (VOICE-AI-USAGE-LEDGER-1 — preview-only voice transcription
  // recorded for finance visibility; type:'usage' so it shows in admin AI finance).
  const expected: Record<string, number> = {
    usage: 2,
    refund: 1,
    topup: 1,
    monthly_grant: 2,
  }
  for (const [label, count] of Object.entries(expected)) {
    const matches = src.match(new RegExp(`type:\\s*['"]${label}['"]`, 'g')) ?? []
    assert.equal(
      matches.length,
      count,
      `ledger type "${label}" must appear in exactly ${count} writer(s); found ${matches.length}. A new occurrence likely means a writer was copy-pasted without renaming, or a new entry point was added without updating this contract test.`,
    )
  }
})

test('every ledger writer sets creditsBalanceAfter (admin balance reconstruction depends on this)', () => {
  const src = readSource(SERVICE)
  // Each ledger writer must populate creditsBalanceAfter so the admin can
  // reconstruct point-in-time balances without replaying the ledger.
  const writers = [
    /export async function spendAiCredits\(/,
    /export async function refundAiCredits\(/,
    /export async function grantMonthlyCredits\(/,
    /export async function grantPurchasedCredits\(/,
  ]
  for (const sig of writers) {
    const body = extractFunctionBody(src, sig)
    assert.ok(
      /creditsBalanceAfter:/.test(body),
      `writer ${sig} must set creditsBalanceAfter on its ledger row`,
    )
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// G. Audit log discipline
// ─────────────────────────────────────────────────────────────────────────────

test('all four ledger writers emit auditLogFireAndForget with entityType "ai_credit_account"', () => {
  const src = readSource(SERVICE)
  const writers: Array<[RegExp, string]> = [
    [/export async function spendAiCredits\(/, 'spendAiCredits'],
    [/export async function refundAiCredits\(/, 'refundAiCredits'],
    [/export async function grantMonthlyCredits\(/, 'grantMonthlyCredits'],
    [/export async function grantPurchasedCredits\(/, 'grantPurchasedCredits'],
  ]
  for (const [sig, name] of writers) {
    const body = extractFunctionBody(src, sig)
    assert.ok(
      /auditLogFireAndForget\(/.test(body),
      `${name} must call auditLogFireAndForget`,
    )
    assert.ok(
      /entityType:\s*['"]ai_credit_account['"]/.test(body),
      `${name} audit must set entityType "ai_credit_account" (admin filters key off this)`,
    )
    assert.ok(
      /actorUserId:\s*userId/.test(body),
      `${name} audit must record actorUserId: userId (regulator: who caused the ledger change)`,
    )
  }
})

test('audit event types are stable kebab-dot strings — no template literals or interpolation', () => {
  const src = readSource(SERVICE)
  const eventTypeMatches = src.match(/eventType:\s*[^,\n}]+/g) ?? []
  assert.ok(eventTypeMatches.length >= 4, 'expected at least 4 eventType declarations across the service')
  for (const line of eventTypeMatches) {
    assert.ok(
      /eventType:\s*['"][a-z_]+(?:\.[a-z_]+)+['"]/.test(line),
      `eventType must be a stable single-quoted/double-quoted kebab-dot string. Found: ${line.trim()} — dynamic eventTypes break admin filtering and BI joins.`,
    )
  }
})
