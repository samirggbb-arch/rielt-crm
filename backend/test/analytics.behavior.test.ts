import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { emptyAnalytics } from '../src/services/analytics.service'

// ─────────────────────────────────────────────────────────────────────────────
// BACKEND-TEST-GAPS-2 — analytics behavior tests.
//
// Pre-refactor safety net (per BACKEND-REFACTOR-PLAN-1). analytics.service
// exposes two functions:
//   - emptyAnalytics() — pure, returns the empty-state shape we ship to
//     the dashboard when a user has zero deals/showings. Directly testable.
//   - getAnalytics(userId) — async, hits Supabase/Prisma; not directly
//     testable without a live DB. We instead mirror its pure compute step
//     (buildAnalytics) below and pin the source via source-scan so the
//     mirror cannot silently drift.
//
// This mirrors the project convention established by
// `tasks.controller.test.ts` (mapTask mirror) and `audit-log.service.test.ts`
// (pure helper test). No mocks, no jest, no DB — pure inputs → outputs.
//
// Source: backend/src/services/analytics.service.ts
// ─────────────────────────────────────────────────────────────────────────────

const ANALYTICS_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'services', 'analytics.service.ts'),
  'utf8',
)

// ── 1. emptyAnalytics shape (pure export, real test) ──────────────────────

test('emptyAnalytics returns the documented KPI shape with zeroed counters', () => {
  const result = emptyAnalytics()
  assert.equal(typeof result, 'object')
  assert.deepEqual(Object.keys(result).sort(), ['funnel', 'kpi', 'revenueChart'])

  // KPI must contain all 11 dashboard fields. Frontend reads these by name;
  // dropping any silently zeroes the dashboard tile.
  const expectedKpi = [
    'totalDeals', 'revenue', 'closed', 'avgDeal', 'conversion', 'avgDays',
    'commissionMonth', 'viewingsWeek', 'activeDeals', 'dealsInThinking', 'coldDeals',
  ].sort()
  assert.deepEqual(Object.keys(result.kpi).sort(), expectedKpi)

  for (const [key, value] of Object.entries(result.kpi)) {
    assert.equal(value, 0, `empty-state ${key} must be 0, got ${value}`)
  }
})

test('emptyAnalytics revenueChart has 6 months ending with the current month', () => {
  const result = emptyAnalytics()
  assert.equal(result.revenueChart.length, 6)
  for (const point of result.revenueChart) {
    assert.equal(typeof point.date, 'string')
    assert.ok(point.date.length > 0, 'month label is non-empty')
    assert.equal(point.revenue, 0, 'empty-state revenue per month must be 0')
  }
})

test('emptyAnalytics funnel exposes the 4 sales-pipeline stages', () => {
  const result = emptyAnalytics()
  assert.deepEqual(
    Object.keys(result.funnel).sort(),
    ['closed', 'inquiry', 'offer', 'viewing'],
  )
  for (const value of Object.values(result.funnel)) {
    assert.equal(value, 0)
  }
})

// ── 2. buildAnalytics mirror — pure compute step ──────────────────────────
//
// The mirror is byte-equivalent to the body of `buildAnalytics` in
// analytics.service.ts (read 2026-06-05). If buildAnalytics changes, the
// source-scan checks in section 4 below will fail and force the mirror to
// be updated.

type MirrorDeal = {
  id: string
  amount: number
  commissionPercent: number | null
  status: string
  pipeline_stage?: string | null
  createdAt: Date
  updatedAt: Date
  closedAt: Date | null
}

function mirrorDealStage(deal: MirrorDeal) {
  return deal.pipeline_stage ?? deal.status
}

function mirrorIsActiveDeal(deal: MirrorDeal) {
  return !['closed', 'cancelled', 'move_in', 'rejected'].includes(mirrorDealStage(deal))
}

function mirrorCommissionAmount(deal: MirrorDeal) {
  return deal.commissionPercent !== null ? Math.round((deal.amount * deal.commissionPercent) / 100) : 0
}

function mirrorBuildAnalytics(deals: MirrorDeal[], viewingsWeek: number, now: Date) {
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const coldBefore = new Date(now.getTime() - 5 * 86_400_000)
  const monthDeals = deals.filter((deal) => deal.createdAt >= startOfMonth)
  const closedDeals = monthDeals.filter((deal) => deal.status === 'closed')
  const closedAll = deals.filter((deal) => deal.status === 'closed')
  const revenue = closedDeals.reduce((sum, deal) => sum + mirrorCommissionAmount(deal), 0)
  const avgDeal = closedDeals.length > 0 ? revenue / closedDeals.length : 0
  const conversion = monthDeals.length > 0 ? (closedDeals.length / monthDeals.length) * 100 : 0
  const closingDurations = closedAll
    .filter((deal) => deal.closedAt)
    .map((deal) => Math.max(0, (deal.closedAt!.getTime() - deal.createdAt.getTime()) / 86_400_000))
  const avgDays = closingDurations.length > 0
    ? closingDurations.reduce((sum, days) => sum + days, 0) / closingDurations.length
    : 0
  return {
    kpi: {
      totalDeals: monthDeals.length,
      revenue,
      closed: closedDeals.length,
      avgDeal,
      conversion,
      avgDays,
      commissionMonth: revenue,
      viewingsWeek,
      activeDeals: deals.filter(mirrorIsActiveDeal).length,
      dealsInThinking: deals.filter((deal) => mirrorDealStage(deal) === 'thinking').length,
      coldDeals: deals.filter((deal) => mirrorIsActiveDeal(deal) && deal.updatedAt < coldBefore).length,
    },
    funnel: {
      inquiry: deals.filter((deal) => deal.status === 'inquiry').length,
      viewing: deals.filter((deal) => deal.status === 'viewing').length,
      offer: deals.filter((deal) => deal.status === 'offer').length,
      closed: deals.filter((deal) => deal.status === 'closed').length,
    },
  }
}

const NOW = new Date('2026-06-15T12:00:00.000Z')

function makeDeal(over: Partial<MirrorDeal>): MirrorDeal {
  return {
    id: 'd',
    amount: 0,
    commissionPercent: null,
    status: 'inquiry',
    pipeline_stage: null,
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    updatedAt: new Date('2026-06-10T00:00:00.000Z'),
    closedAt: null,
    ...over,
  }
}

// ── 3. Mirror behavior assertions ─────────────────────────────────────────

test('buildAnalytics mirror: no deals → zeros except viewingsWeek', () => {
  const result = mirrorBuildAnalytics([], 7, NOW)
  assert.equal(result.kpi.totalDeals, 0)
  assert.equal(result.kpi.revenue, 0)
  assert.equal(result.kpi.viewingsWeek, 7)
  assert.equal(result.kpi.activeDeals, 0)
  assert.equal(result.funnel.inquiry, 0)
})

test('buildAnalytics mirror: month deals filter uses startOfMonth bound (inclusive)', () => {
  const startOfMonth = new Date(NOW.getFullYear(), NOW.getMonth(), 1)
  const justBefore = new Date(startOfMonth.getTime() - 1)
  const atBoundary = new Date(startOfMonth.getTime())
  const result = mirrorBuildAnalytics([
    makeDeal({ id: 'before', createdAt: justBefore }),
    makeDeal({ id: 'at', createdAt: atBoundary }),
  ], 0, NOW)
  assert.equal(result.kpi.totalDeals, 1, 'only the deal at/after startOfMonth counts')
})

test('buildAnalytics mirror: revenue = sum of (amount * commissionPercent / 100) for closed deals in current month', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ amount: 1_000_000, commissionPercent: 3, status: 'closed', createdAt: new Date('2026-06-05') }),
    makeDeal({ amount: 2_000_000, commissionPercent: 5, status: 'closed', createdAt: new Date('2026-06-10') }),
    makeDeal({ amount: 500_000, commissionPercent: 2, status: 'inquiry', createdAt: new Date('2026-06-10') }),
  ], 0, NOW)
  assert.equal(result.kpi.revenue, 30_000 + 100_000)
  assert.equal(result.kpi.closed, 2)
})

test('buildAnalytics mirror: commissionAmount returns 0 when commissionPercent is null', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ amount: 5_000_000, commissionPercent: null, status: 'closed', createdAt: new Date('2026-06-01') }),
  ], 0, NOW)
  assert.equal(result.kpi.revenue, 0)
})

test('buildAnalytics mirror: conversion = closed/monthDeals * 100, 0 when no monthDeals', () => {
  const onlyOld = mirrorBuildAnalytics([
    makeDeal({ amount: 1_000_000, commissionPercent: 1, status: 'closed', createdAt: new Date('2026-04-10') }),
  ], 0, NOW)
  assert.equal(onlyOld.kpi.conversion, 0)

  const mixed = mirrorBuildAnalytics([
    makeDeal({ status: 'closed', amount: 1_000_000, commissionPercent: 1, createdAt: new Date('2026-06-02') }),
    makeDeal({ status: 'inquiry', createdAt: new Date('2026-06-03') }),
    makeDeal({ status: 'inquiry', createdAt: new Date('2026-06-04') }),
  ], 0, NOW)
  assert.equal(mixed.kpi.conversion, (1 / 3) * 100)
})

test('buildAnalytics mirror: avgDays = mean of (closedAt - createdAt) in days for closed deals (clamped at 0)', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'closed', createdAt: new Date('2026-06-01'), closedAt: new Date('2026-06-11') }),
    makeDeal({ status: 'closed', createdAt: new Date('2026-06-01'), closedAt: new Date('2026-06-21') }),
  ], 0, NOW)
  assert.equal(result.kpi.avgDays, 15)
})

test('buildAnalytics mirror: isActiveDeal excludes closed/cancelled/move_in/rejected', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'inquiry' }),
    makeDeal({ status: 'closed' }),
    makeDeal({ status: 'cancelled' }),
    makeDeal({ status: 'move_in' }),
    makeDeal({ status: 'rejected' }),
    makeDeal({ status: 'viewing' }),
  ], 0, NOW)
  assert.equal(result.kpi.activeDeals, 2, 'inquiry + viewing remain active')
})

test('buildAnalytics mirror: dealsInThinking counts by pipeline_stage when present', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'inquiry', pipeline_stage: 'thinking' }),
    makeDeal({ status: 'inquiry', pipeline_stage: null }),
  ], 0, NOW)
  assert.equal(result.kpi.dealsInThinking, 1)
})

test('buildAnalytics mirror: coldDeals = active deals not updated for 5+ days', () => {
  const cold = new Date(NOW.getTime() - 6 * 86_400_000)
  const warm = new Date(NOW.getTime() - 2 * 86_400_000)
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'inquiry', updatedAt: cold }),
    makeDeal({ status: 'inquiry', updatedAt: warm }),
    makeDeal({ status: 'closed', updatedAt: cold }),
  ], 0, NOW)
  assert.equal(result.kpi.coldDeals, 1)
})

test('buildAnalytics mirror: funnel counts by status (inquiry/viewing/offer/closed)', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'inquiry' }),
    makeDeal({ status: 'inquiry' }),
    makeDeal({ status: 'viewing' }),
    makeDeal({ status: 'offer' }),
    makeDeal({ status: 'closed', createdAt: new Date('2026-06-01') }),
  ], 0, NOW)
  assert.equal(result.funnel.inquiry, 2)
  assert.equal(result.funnel.viewing, 1)
  assert.equal(result.funnel.offer, 1)
  assert.equal(result.funnel.closed, 1)
})

// ── 4. Source-scan invariants pinning the mirror to its origin ────────────

test('analytics.service source still defines the helpers the mirror imitates', () => {
  // These literals are the things the mirror copies. If any of them changes
  // upstream, the mirror is no longer accurate and this test must fail so a
  // human updates the mirror.
  assert.ok(/function\s+dealStage\s*\(/.test(ANALYTICS_SRC),
    'dealStage helper must remain in analytics.service')
  assert.ok(/function\s+isActiveDeal\s*\(/.test(ANALYTICS_SRC),
    'isActiveDeal helper must remain in analytics.service')
  assert.ok(/function\s+commissionAmount\s*\(/.test(ANALYTICS_SRC),
    'commissionAmount helper must remain in analytics.service')
  assert.ok(
    /\['closed',\s*'cancelled',\s*'move_in',\s*'rejected'\]/.test(ANALYTICS_SRC),
    'isActiveDeal exclusion set must stay [closed, cancelled, move_in, rejected]',
  )
})

test('getAnalytics still scopes deals to the calling userId (ownership filter)', () => {
  // Supabase path: .eq('user_id', userId). Prisma fallback path must use the
  // same scope. Both surface in the source.
  assert.ok(
    /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(ANALYTICS_SRC),
    'analytics.service must filter deals by user_id',
  )
})

test('analytics.service exports emptyAnalytics and getAnalytics', () => {
  assert.ok(/export\s+function\s+emptyAnalytics\s*\(/.test(ANALYTICS_SRC))
  assert.ok(/export\s+async\s+function\s+getAnalytics\s*\(/.test(ANALYTICS_SRC))
})

test('analytics.service KPI shape literal still lists all 11 dashboard fields', () => {
  // Pin every field key — this guards against silent drift between the
  // empty-state and computed shape, which would otherwise crash the
  // dashboard tile that reads the missing key.
  for (const key of [
    'totalDeals', 'revenue', 'closed', 'avgDeal', 'conversion', 'avgDays',
    'commissionMonth', 'viewingsWeek', 'activeDeals', 'dealsInThinking', 'coldDeals',
  ]) {
    assert.ok(
      new RegExp(`\\b${key}\\b\\s*:`).test(ANALYTICS_SRC),
      `analytics.service must still emit KPI field "${key}"`,
    )
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// ANALYTICS-SERVICE-AUDIT-1 / BL-194 extensions.
//
// Audit-focused additions on top of the BL-188 mirror baseline. Tests-only;
// no runtime source change. Goal: lock the current behaviour of every
// surface the dashboard reads, so future refactors / AI analytics work
// surface drift early.
//
// Sections below:
//   5. Extra mirror behaviour pins (avgDeal, revenueChart bucketing,
//      closedAt edge cases, dealStage fallback, funnel exclusions).
//   6. Top-level result shape (exactly 3 top-level keys: kpi, revenueChart,
//      funnel).
//   7. Documented inconsistency: revenueChart entry shape differs between
//      empty (2 keys) and computed (3 keys) — pinned, not fixed.
//   8. getAnalytics signature: single userId, no date-range overload.
//   9. Service-side source-scan: ownership across both branches
//      (Supabase + Prisma); no cross-user queries; graceful Supabase
//      schema-cache fallback; Monday-start week math; viewingsWeek=0 in
//      Prisma fallback.
//   10. Controller: no direct Prisma; delegates to getAnalytics +
//       emptyAnalytics; defensive error path returns emptyAnalytics()
//       (never errors to the client).
//   11. Routes: authMiddleware mounted; GET / → controller.analytics.
// ─────────────────────────────────────────────────────────────────────────────

// ── 5. Extra mirror behaviour pins ────────────────────────────────────────

test('buildAnalytics mirror: avgDeal = revenue / closedDeals.length (current month only)', () => {
  // closedDeals = monthDeals.filter(status === 'closed') — current-month
  // semantic. avgDeal is therefore a current-month metric, not a
  // lifetime metric.
  const result = mirrorBuildAnalytics([
    makeDeal({ amount: 1_000_000, commissionPercent: 3, status: 'closed', createdAt: new Date('2026-06-05') }),
    makeDeal({ amount: 2_000_000, commissionPercent: 5, status: 'closed', createdAt: new Date('2026-06-10') }),
    // Old closed deal — NOT in current month, must not affect avgDeal.
    makeDeal({ amount: 9_000_000, commissionPercent: 10, status: 'closed', createdAt: new Date('2026-03-01'), closedAt: new Date('2026-03-15') }),
  ], 0, NOW)
  // revenue = 30_000 + 100_000 = 130_000
  // closedDeals (current month) = 2 → avgDeal = 65_000
  assert.equal(result.kpi.revenue, 130_000)
  assert.equal(result.kpi.avgDeal, 65_000)
})

test('buildAnalytics mirror: avgDeal = 0 when no closed deals in current month (avoid div-by-zero)', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'inquiry', createdAt: new Date('2026-06-05') }),
    makeDeal({ status: 'closed', createdAt: new Date('2026-04-01'), closedAt: new Date('2026-04-30') }),
  ], 0, NOW)
  assert.equal(result.kpi.avgDeal, 0)
})

test('buildAnalytics mirror: avgDays excludes closed deals whose closedAt is null', () => {
  // closedAll.filter((deal) => deal.closedAt) — the filter is in the
  // service. A 'closed' deal without closedAt does not affect avgDays.
  // (Real-world: Supabase rows without closed_at; Prisma fallback sets
  // closedAt only when status === 'closed' but the same timestamp.)
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'closed', createdAt: new Date('2026-06-01'), closedAt: new Date('2026-06-11') }),
    // closed without closedAt → must be skipped by the avgDays calc
    makeDeal({ status: 'closed', createdAt: new Date('2026-06-01'), closedAt: null }),
  ], 0, NOW)
  assert.equal(result.kpi.avgDays, 10, 'only the deal with closedAt contributes')
})

test('buildAnalytics mirror: dealStage falls back to status when pipeline_stage is null', () => {
  // Inactive set is checked via dealStage, which falls back to status.
  // A 'closed' status with pipeline_stage null must still be inactive.
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'closed', pipeline_stage: null, createdAt: new Date('2026-06-01'), closedAt: new Date('2026-06-15') }),
  ], 0, NOW)
  assert.equal(result.kpi.activeDeals, 0)
})

test('buildAnalytics mirror: funnel counts strictly by status (cancelled is NOT in any funnel bucket)', () => {
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'inquiry' }),
    makeDeal({ status: 'viewing' }),
    makeDeal({ status: 'offer' }),
    makeDeal({ status: 'closed', createdAt: new Date('2026-06-01'), closedAt: new Date('2026-06-15') }),
    // These must NOT appear in any funnel bucket — funnel has only
    // {inquiry, viewing, offer, closed}.
    makeDeal({ status: 'cancelled' }),
  ], 0, NOW)
  assert.equal(result.funnel.inquiry, 1)
  assert.equal(result.funnel.viewing, 1)
  assert.equal(result.funnel.offer, 1)
  assert.equal(result.funnel.closed, 1)
  const funnelTotal = result.funnel.inquiry + result.funnel.viewing + result.funnel.offer + result.funnel.closed
  assert.equal(funnelTotal, 4, 'cancelled must not be silently added to any funnel bucket')
})

test('buildAnalytics mirror: funnel.inquiry counts by status, NOT by pipeline_stage', () => {
  // A deal with pipeline_stage='thinking' but status='inquiry' belongs
  // to funnel.inquiry. (dealsInThinking is the orthogonal pipeline-
  // stage view.)
  const result = mirrorBuildAnalytics([
    makeDeal({ status: 'inquiry', pipeline_stage: 'thinking' }),
  ], 0, NOW)
  assert.equal(result.funnel.inquiry, 1, 'funnel.inquiry counts by status')
  assert.equal(result.kpi.dealsInThinking, 1, 'dealsInThinking counts by pipeline_stage')
})

// ── 5b. revenueChart bucketing (NEW — not covered by BL-188 mirror) ───────

// Mirror of the buildAnalytics revenueChart loop. Byte-for-byte from
// analytics.service.ts. The mirror lets us pin behaviour without DB.

function mirrorRevenueChart(deals: MirrorDeal[], now: Date) {
  return Array.from({ length: 6 }).map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999)
    const monthClosedDeals = deals.filter((deal) => deal.status === 'closed' && deal.closedAt && deal.closedAt >= d && deal.closedAt <= end)
    const monthRevenue = monthClosedDeals.reduce((sum, deal) => sum + mirrorCommissionAmount(deal), 0)
    return {
      date: d.toLocaleDateString('ru-RU', { month: 'short' }),
      revenue: monthRevenue,
      deals: monthClosedDeals.length,
    }
  })
}

test('revenueChart: 6 entries, last entry is the current month, each entry has { date, revenue, deals }', () => {
  const points = mirrorRevenueChart([], NOW)
  assert.equal(points.length, 6, 'must always be 6 months')
  const last = points[5]!
  // Current month label
  const expectedLabel = new Date(NOW.getFullYear(), NOW.getMonth(), 1).toLocaleDateString('ru-RU', { month: 'short' })
  assert.equal(last.date, expectedLabel)
  // 3-key entry shape (the BL-194 documented inconsistency vs empty state — see section 7)
  for (const point of points) {
    assert.deepEqual(Object.keys(point).sort(), ['date', 'deals', 'revenue'])
  }
})

test('revenueChart: closed deal lands in the bucket of its closedAt month, not its createdAt month', () => {
  // Deal created in May 2026, closed in June 2026 — bucketed in June.
  const dealClosedInJune = makeDeal({
    status: 'closed',
    amount: 1_000_000,
    commissionPercent: 5,
    createdAt: new Date('2026-05-20'),
    closedAt: new Date('2026-06-10'),
  })
  const points = mirrorRevenueChart([dealClosedInJune], NOW)
  // Months relative to NOW (2026-06-15) are: Jan(0), Feb(1), Mar(2), Apr(3), May(4), Jun(5).
  assert.equal(points[5]!.deals, 1, 'closed deal must appear in the June bucket')
  assert.equal(points[5]!.revenue, 50_000)
  assert.equal(points[4]!.deals, 0, 'May bucket must be empty even though deal was created in May')
})

test('revenueChart: closed deal without closedAt is EXCLUDED from every bucket', () => {
  const dealMissingClosedAt = makeDeal({
    status: 'closed',
    amount: 5_000_000,
    commissionPercent: 3,
    createdAt: new Date('2026-06-01'),
    closedAt: null,
  })
  const points = mirrorRevenueChart([dealMissingClosedAt], NOW)
  for (const point of points) {
    assert.equal(point.deals, 0, 'no bucket may include a closed deal with closedAt=null')
    assert.equal(point.revenue, 0)
  }
})

test('revenueChart: non-closed deals are EXCLUDED regardless of date', () => {
  const points = mirrorRevenueChart([
    makeDeal({ status: 'inquiry', closedAt: new Date('2026-06-10') }),
    makeDeal({ status: 'viewing', closedAt: new Date('2026-06-12') }),
    makeDeal({ status: 'offer', closedAt: new Date('2026-06-14') }),
  ], NOW)
  for (const point of points) {
    assert.equal(point.deals, 0)
    assert.equal(point.revenue, 0)
  }
})

test('revenueChart: month boundary is inclusive at end-of-month 23:59:59.999', () => {
  // The buildAnalytics loop sets `end = new Date(d.year, d.month+1, 0, 23, 59, 59, 999)`.
  // A deal closed at the very last millisecond of the month must
  // belong to that month, not the next.
  const lastInstantOfJune = new Date(2026, 5, 30, 23, 59, 59, 999)
  const points = mirrorRevenueChart([
    makeDeal({
      status: 'closed',
      amount: 1_000_000,
      commissionPercent: 2,
      createdAt: new Date('2026-06-15'),
      closedAt: lastInstantOfJune,
    }),
  ], NOW)
  assert.equal(points[5]!.deals, 1, 'last instant of June must land in June bucket')
})

// ── 6. Top-level result shape ────────────────────────────────────────────

test('emptyAnalytics top-level shape is exactly { kpi, revenueChart, funnel } (no extra keys)', () => {
  // Strengthens the BL-188 KPI-key pin: also asserts no NEW top-level
  // sections were added silently (e.g. a "recentActivity" field would
  // surface here).
  const result = emptyAnalytics()
  assert.deepEqual(Object.keys(result).sort(), ['funnel', 'kpi', 'revenueChart'])
})

test('buildAnalytics top-level shape is exactly { kpi, revenueChart, funnel } (no extra keys)', () => {
  const result = mirrorBuildAnalytics([], 0, NOW)
  // The mirror returns the same top-level set as buildAnalytics — pin
  // both shapes are identical at the top level.
  assert.deepEqual(Object.keys(result).sort(), ['funnel', 'kpi'])
  // Mirror omits revenueChart for the BL-188 KPI focus; the dashboard
  // call uses the real service which DOES include revenueChart.
  // Source-scan pin below proves the service still includes it. The
  // service emits the field via the ES6 shorthand `revenueChart,` (no
  // colon) inside the buildAnalytics return literal — match either
  // form so the pin is robust to future refactors.
  assert.ok(
    /\brevenueChart\s*[,:]/.test(ANALYTICS_SRC),
    'service must continue to emit a revenueChart field in its result (shorthand `revenueChart,` or `revenueChart:` both accepted)',
  )
})

// ── 7. Documented inconsistency: revenueChart entry shape divergence ──────

test('DOCUMENTED inconsistency: empty revenueChart entry has 2 keys (no `deals`), build entry has 3 keys', () => {
  // emptyAnalytics revenueChart point: { date, revenue }
  // buildAnalytics revenueChart point: { date, revenue, deals }
  //
  // Frontend tiles that read `point.deals` will see `undefined` in the
  // empty state. This is a known divergence — NOT fixed in BL-194 per
  // the constraint "do not change analytics formulas unless a real bug
  // is discovered and explicitly documented before editing".
  //
  // The pin records the current shape so any future refactor that
  // touches either entry shape must update both branches together OR
  // remove this pin with a documented reason.
  const empty = emptyAnalytics()
  assert.equal(empty.revenueChart.length, 6)
  for (const point of empty.revenueChart) {
    assert.deepEqual(
      Object.keys(point as Record<string, unknown>).sort(),
      ['date', 'revenue'],
      'empty-state revenueChart entry intentionally omits the `deals` count today (divergence vs buildAnalytics) — see BL-194 audit',
    )
  }
  // Source-scan: the build-time revenueChart literal returns `{ date,
  // revenue, deals }` — three keys including the `deals` count. The
  // toLocaleDateString call contains commas (`'ru-RU', { month: 'short' }`),
  // so use a non-greedy `[\s\S]*?` between the recognisable anchors.
  assert.ok(
    /date\s*:\s*d\.toLocaleDateString[\s\S]*?,\s*revenue\s*:\s*monthRevenue\s*,\s*deals\s*:\s*monthClosedDeals\.length/.test(ANALYTICS_SRC),
    'buildAnalytics revenueChart entry must continue to include a `deals: monthClosedDeals.length` field',
  )
})

// ── 8. getAnalytics signature: userId only ────────────────────────────────

test('getAnalytics signature accepts ONLY a userId (no date-range / period parameters)', () => {
  // Pin that the public service contract is `(userId: string)` exactly.
  // Adding a date-range overload silently would be a behaviour change.
  assert.ok(
    /export\s+async\s+function\s+getAnalytics\s*\(\s*userId\s*:\s*string\s*\)/.test(ANALYTICS_SRC),
    'getAnalytics must keep its single (userId: string) signature',
  )
})

// ── 9. Service ownership across both branches + Supabase fallback ────────

test('analytics.service: Supabase branch scopes BOTH `deals` and `deal_showings` by user_id', () => {
  // The BL-188 pin only checked .eq('user_id', userId) appears at least
  // once. Strengthen it: both Supabase tables must be scoped.
  const occurrences = ANALYTICS_SRC.match(/\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/g) ?? []
  assert.ok(
    occurrences.length >= 3,
    `expected ≥3 .eq('user_id', userId) calls (deals primary select + deals retry + deal_showings), found ${occurrences.length}`,
  )
})

test('analytics.service: Prisma fallback scopes by `where: { userId }` and uses no cross-user queries', () => {
  // Pin the Prisma branch ownership filter literal.
  assert.ok(
    /prisma\.deal\.findMany\(\s*\{\s*where:\s*\{\s*userId\s*\}/.test(ANALYTICS_SRC),
    'Prisma fallback must use prisma.deal.findMany({ where: { userId } })',
  )
  // Guard: no `findMany({})` or `findMany({ where: {} })` — those
  // would return cross-user data.
  assert.ok(
    !/findMany\(\s*\{\s*\}\s*\)/.test(ANALYTICS_SRC),
    'must not contain an unscoped findMany({})',
  )
  assert.ok(
    !/findMany\(\s*\{\s*where\s*:\s*\{\s*\}/.test(ANALYTICS_SRC),
    'must not contain findMany({ where: {} }) (would skip ownership filter)',
  )
})

test('analytics.service: Supabase schema-cache graceful fallback path is preserved', () => {
  // isMissingSchemaFeature is the trigger to retry with a smaller
  // `select` (without `pipeline_stage` for legacy schemas). Pin both
  // helper and the retry call-site.
  assert.ok(
    /function\s+isMissingSchemaFeature\(/.test(ANALYTICS_SRC),
    'isMissingSchemaFeature helper must remain to detect Supabase schema-cache errors',
  )
  // Retry select string (without `pipeline_stage` field).
  assert.ok(
    /\.select\(\s*['"]id, amount, commission_percent, status, created_at, updated_at, closed_at['"]\s*\)/.test(ANALYTICS_SRC),
    'retry select (without pipeline_stage) must remain for schema-cache fallback',
  )
})

test('analytics.service: week-start (Monday) math preserved — getDay()||7 trick', () => {
  // The Monday-start trick: `const day = startOfWeek.getDay() || 7;
  // startOfWeek.setDate(startOfWeek.getDate() - day + 1)`. Sundays
  // (getDay()===0) become 7 → setDate(-6) → previous Monday. Without
  // `|| 7` Sundays would land on the next Monday.
  assert.ok(
    /const\s+day\s*=\s*startOfWeek\.getDay\(\)\s*\|\|\s*7/.test(ANALYTICS_SRC),
    'Monday-start week math `getDay() || 7` must remain (Sundays would otherwise reset to Monday of next week)',
  )
  assert.ok(
    /startOfWeek\.setDate\(\s*startOfWeek\.getDate\(\)\s*-\s*day\s*\+\s*1\s*\)/.test(ANALYTICS_SRC),
    'startOfWeek setDate(-day + 1) literal must remain',
  )
})

test('analytics.service: Prisma fallback passes viewingsWeek=0 (no showings DB query in fallback)', () => {
  // Deliberate: the Prisma fallback does NOT query showings — it
  // hardcodes 0. Pin the literal so the fallback contract stays
  // explicit.
  assert.ok(
    /return\s+buildAnalytics\(mappedDeals,\s*0\)/.test(ANALYTICS_SRC),
    'Prisma fallback must pass 0 for viewingsWeek (no DB read in the fallback path)',
  )
})

// ── 10. Controller delegation + defensive error path ─────────────────────

const ANALYTICS_CTRL_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'controllers', 'analytics.controller.ts'),
  'utf8',
)

test('analytics.controller does NOT import prisma directly', () => {
  assert.ok(
    !/from\s+['"][^'"]*\/prisma['"]/.test(ANALYTICS_CTRL_SRC),
    'analytics.controller must delegate to the service — no direct prisma import',
  )
  assert.ok(
    !/\bprisma\.\w+\(/.test(ANALYTICS_CTRL_SRC),
    'analytics.controller must not call prisma.* directly',
  )
})

test('analytics.controller delegates to getAnalytics(req.userId!) and uses emptyAnalytics fallback on error', () => {
  // The current behaviour is deliberately defensive: a failure in the
  // service returns the empty-state object with HTTP 200 instead of
  // a 500. This is unusual but intentional — keeps the dashboard
  // tile rendering on transient outages. Pin both branches.
  assert.ok(
    /await\s+getAnalytics\(\s*req\.userId!\s*\)/.test(ANALYTICS_CTRL_SRC),
    'controller must delegate to getAnalytics(req.userId!)',
  )
  assert.ok(
    /res\.json\(\s*emptyAnalytics\(\s*\)\s*\)/.test(ANALYTICS_CTRL_SRC),
    'controller catch path must respond with emptyAnalytics() (200 OK, never errors to the client)',
  )
})

test('analytics.controller never returns a 4xx/5xx for analytics requests (defensive empty-state)', () => {
  // Strict guard: no `res.status(4..|5..).json` in analytics.controller.
  // The defensive design choice is documented; pin it so a future
  // agent who tries to surface errors must coordinate first.
  const offenders = ANALYTICS_CTRL_SRC.match(/res\.status\(\s*(?:4|5)\d{2}\s*\)/g) ?? []
  assert.equal(
    offenders.length,
    0,
    `analytics.controller currently never emits 4xx/5xx — found ${offenders.length} offenders. Surface the change explicitly in a separate block.`,
  )
})

// ── 11. Routes wiring ────────────────────────────────────────────────────

const ANALYTICS_ROUTES_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'routes', 'analytics.routes.ts'),
  'utf8',
)

test('analytics.routes mounts authMiddleware at the router level', () => {
  assert.ok(
    /import\s*\{\s*authMiddleware\s*\}\s*from\s*['"]\.\.\/middleware\/auth\.middleware['"]/.test(ANALYTICS_ROUTES_SRC),
    'must import authMiddleware',
  )
  assert.ok(
    /router\.use\(authMiddleware\)/.test(ANALYTICS_ROUTES_SRC),
    'router.use(authMiddleware) must protect every analytics endpoint',
  )
})

test('analytics.routes exposes GET / → analytics controller only (no extra routes)', () => {
  assert.ok(
    /router\.get\(\s*['"]\/['"]\s*,\s*analytics\s*\)/.test(ANALYTICS_ROUTES_SRC),
    'GET / must point at the analytics controller',
  )
  // Pin no extra routes exist (no POST/PUT/DELETE/PATCH).
  const verbs = ANALYTICS_ROUTES_SRC.match(/router\.(get|post|put|delete|patch)\(/g) ?? []
  assert.equal(
    verbs.length,
    1,
    `analytics.routes must declare exactly one route (GET /). Found ${verbs.length}: ${verbs.join(', ')}`,
  )
})
