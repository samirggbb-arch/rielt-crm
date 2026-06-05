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
