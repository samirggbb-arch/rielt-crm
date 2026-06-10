import assert from 'node:assert/strict'
import { test } from 'node:test'

// AI-INSIGHTS-LAZY-CACHED-1 / BL-198k — insight cache service tests.
// No live DB and no provider: pure helpers + a fake in-memory prisma (DI) drive
// the real read/cache contract. Proves a page read never generates/charges and
// the AI-vs-placeholder distinction is reliable.

import {
  isValidInsightScopeType,
  isValidInsightType,
  computeInsightSourceHash,
  isInsightFresh,
  deriveReadState,
  toAiInsightDto,
  buildPlaceholderInsightDto,
  buildSystemHintInsightDto,
  createAiInsightCache,
  type AiInsightRow,
  type AiInsightPrismaLike,
} from '../src/services/ai-runtime/insights'
import {
  AiInsightInvalidScopeError,
  AiInsightInvalidTypeError,
} from '../src/services/ai-runtime/errors'

// ── pure: validation + hashing ──────────────────────────────────────────────────

test('scope/type validation', () => {
  assert.equal(isValidInsightScopeType('dashboard'), true)
  assert.equal(isValidInsightScopeType('deal'), true)
  assert.equal(isValidInsightScopeType('nope'), false)
  assert.equal(isValidInsightType('summary'), true)
  assert.equal(isValidInsightType('weekly_report'), true)
  assert.equal(isValidInsightType('nope'), false)
})

test('computeInsightSourceHash is deterministic + key-order independent', () => {
  const a = computeInsightSourceHash({ x: 1, y: [2, 3] })
  const b = computeInsightSourceHash({ y: [2, 3], x: 1 })
  assert.equal(a, b)
  assert.notEqual(a, computeInsightSourceHash({ x: 1, y: [2, 4] }))
  assert.match(a, /^[0-9a-f]{64}$/)
})

test('isInsightFresh: no expected hash → fresh; equal → fresh; different → stale', () => {
  assert.equal(isInsightFresh('h1'), true)
  assert.equal(isInsightFresh('h1', 'h1'), true)
  assert.equal(isInsightFresh('h1', 'h2'), false)
})

// ── pure: deriveReadState matrix ─────────────────────────────────────────────────

function row(partial: Partial<AiInsightRow>): AiInsightRow {
  return {
    id: 'i1', userId: 'u1', scopeType: 'dashboard', scopeId: '', insightType: 'summary',
    source: 'AI_GENERATED', status: 'READY', sourceHash: 'h1', content: { ok: true }, summaryText: 's',
    generatedByJobId: 'job1', generatedAt: new Date('2026-06-10T00:00:00Z'), staleAt: null, invalidatedAt: null,
    errorCode: null, errorMessage: null, createdAt: new Date(), updatedAt: new Date(),
    ...partial,
  }
}

test('deriveReadState: null → MISSING', () => {
  assert.equal(deriveReadState(null), 'MISSING')
})

test('deriveReadState: status passthrough for non-READY', () => {
  assert.equal(deriveReadState(row({ status: 'GENERATING' })), 'GENERATING')
  assert.equal(deriveReadState(row({ status: 'FAILED' })), 'FAILED')
  assert.equal(deriveReadState(row({ status: 'INVALIDATED' })), 'INVALIDATED')
  assert.equal(deriveReadState(row({ status: 'STALE' })), 'STALE')
})

test('deriveReadState: READY + same hash → READY; changed hash → STALE', () => {
  assert.equal(deriveReadState(row({ status: 'READY', sourceHash: 'h1' }), 'h1'), 'READY')
  assert.equal(deriveReadState(row({ status: 'READY', sourceHash: 'h1' }), 'h2'), 'STALE')
  assert.equal(deriveReadState(row({ status: 'READY', sourceHash: 'h1' })), 'READY') // no expected → fresh
})

test('deriveReadState: READY but staleAt in the past → STALE', () => {
  const now = new Date('2026-06-10T12:00:00Z')
  assert.equal(deriveReadState(row({ status: 'READY', staleAt: new Date('2026-06-10T11:00:00Z') }), undefined, now), 'STALE')
})

// ── pure: DTO + placeholder ──────────────────────────────────────────────────────

test('toAiInsightDto: READY exposes content + isAiGenerated, never sourceHash/internal fields', () => {
  const dto = toAiInsightDto(row({ status: 'READY', sourceHash: 'h1' }), 'h1')
  assert.equal(dto.state, 'READY')
  assert.equal(dto.isAiGenerated, true)
  assert.equal(dto.isCached, true)
  assert.equal(dto.canRefresh, true)
  assert.equal(dto.canGenerate, false)
  assert.deepEqual(dto.content, { ok: true })
  for (const leak of ['sourceHash', 'idempotencyKey', 'lockedBy', 'inputHash', 'chargedLedgerId', 'leasedUntil']) {
    assert.ok(!(leak in dto), `DTO must not leak ${leak}`)
  }
})

test('toAiInsightDto: FAILED exposes safe error, hides content', () => {
  const dto = toAiInsightDto(row({ status: 'FAILED', errorCode: 'provider_timeout', errorMessage: 'safe', content: { secret: 1 } }))
  assert.equal(dto.state, 'FAILED')
  assert.equal(dto.errorCode, 'provider_timeout')
  assert.equal(dto.content, null)
  assert.equal(dto.canGenerate, true)
})

test('placeholder + system hint are NOT labelled AI-generated or cached-AI', () => {
  const ph = buildPlaceholderInsightDto({ scopeType: 'dashboard', insightType: 'summary' })
  assert.equal(ph.isAiGenerated, false)
  assert.equal(ph.source, 'placeholder')
  assert.equal(ph.state, 'MISSING')
  assert.equal(ph.isCached, false)
  assert.equal(ph.canGenerate, true)

  const sys = buildSystemHintInsightDto({ scopeType: 'deals', insightType: 'risks', summaryText: '3 deals stale' })
  assert.equal(sys.isAiGenerated, false)
  assert.equal(sys.source, 'system')
  assert.equal(sys.summaryText, '3 deals stale')
  assert.equal(sys.isCached, false)
})

// ── DI cache: read never generates / charges ─────────────────────────────────────

function makeFakePrisma(initial: AiInsightRow[] = []) {
  const k = (u: string, st: string, si: string, it: string) => `${u}|${st}|${si}|${it}`
  const rows = new Map(initial.map((r) => [k(r.userId, r.scopeType, r.scopeId, r.insightType), { ...r }]))
  const calls = { findUnique: 0, upsert: 0, updateMany: 0 }
  const prisma = {
    aiInsight: {
      async findUnique({ where }: { where: { userId_scopeType_scopeId_insightType: { userId: string; scopeType: string; scopeId: string; insightType: string } } }) {
        calls.findUnique++
        const w = where.userId_scopeType_scopeId_insightType
        const r = rows.get(k(w.userId, w.scopeType, w.scopeId, w.insightType))
        return r ? { ...r } : null
      },
      async upsert({ where, create, update }: { where: { userId_scopeType_scopeId_insightType: { userId: string; scopeType: string; scopeId: string; insightType: string } }; create: Record<string, unknown>; update: Record<string, unknown> }) {
        calls.upsert++
        const w = where.userId_scopeType_scopeId_insightType
        const key = k(w.userId, w.scopeType, w.scopeId, w.insightType)
        const existing = rows.get(key)
        const merged = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: `ins_${key}`, createdAt: new Date(), updatedAt: new Date(), staleAt: null, invalidatedAt: null, generatedAt: null, generatedByJobId: null, content: null, summaryText: null, errorCode: null, errorMessage: null, sourceHash: '', ...create }
        rows.set(key, merged as AiInsightRow)
        return { ...(merged as AiInsightRow) }
      },
      async updateMany({ where, data }: { where: Record<string, string>; data: Record<string, unknown> }) {
        calls.updateMany++
        const key = k(where.userId as string, where.scopeType as string, where.scopeId as string, where.insightType as string)
        const existing = rows.get(key)
        if (!existing) return { count: 0 }
        rows.set(key, { ...existing, ...data, updatedAt: new Date() } as AiInsightRow)
        return { count: 1 }
      },
    },
  }
  return { prisma: prisma as unknown as AiInsightPrismaLike, calls, rows }
}

test('read: MISSING when no row — placeholder DTO, and ONLY a findUnique (no enqueue/charge/write)', async () => {
  const { prisma, calls } = makeFakePrisma()
  const cache = createAiInsightCache({ prisma })
  const dto = await cache.getAiInsightReadState({ userId: 'u1', scopeType: 'dashboard', insightType: 'summary' })
  assert.equal(dto.state, 'MISSING')
  assert.equal(dto.isAiGenerated, false)
  assert.equal(dto.canGenerate, true)
  assert.equal(calls.findUnique, 1)
  assert.equal(calls.upsert, 0) // read writes nothing
  assert.equal(calls.updateMany, 0)
})

test('read: READY cache hit returns isCached + content; STALE on changed hash', async () => {
  const stored = row({ userId: 'u1', sourceHash: 'hX', status: 'READY' })
  const { prisma } = makeFakePrisma([stored])
  const cache = createAiInsightCache({ prisma })
  const ready = await cache.getAiInsightReadState({ userId: 'u1', scopeType: 'dashboard', insightType: 'summary', expectedSourceHash: 'hX' })
  assert.equal(ready.state, 'READY')
  assert.equal(ready.isCached, true)
  const stale = await cache.getAiInsightReadState({ userId: 'u1', scopeType: 'dashboard', insightType: 'summary', expectedSourceHash: 'hChanged' })
  assert.equal(stale.state, 'STALE')
})

test('read: GENERATING shows no content; FAILED shows safe error', async () => {
  const { prisma } = makeFakePrisma([
    row({ userId: 'u1', scopeType: 'deals', insightType: 'summary', status: 'GENERATING' }),
    row({ userId: 'u1', scopeType: 'tasks', insightType: 'risks', status: 'FAILED', errorCode: 'provider_timeout' }),
  ])
  const cache = createAiInsightCache({ prisma })
  const gen = await cache.getAiInsightReadState({ userId: 'u1', scopeType: 'deals', insightType: 'summary' })
  assert.equal(gen.state, 'GENERATING')
  assert.equal(gen.isGenerating, true)
  assert.equal(gen.content, null)
  const fail = await cache.getAiInsightReadState({ userId: 'u1', scopeType: 'tasks', insightType: 'risks' })
  assert.equal(fail.state, 'FAILED')
  assert.equal(fail.errorCode, 'provider_timeout')
})

test('upsertAiInsightFromSucceededJob stores generatedByJobId + generatedAt and reads back READY', async () => {
  const { prisma } = makeFakePrisma()
  const cache = createAiInsightCache({ prisma })
  const dto = await cache.upsertAiInsightFromSucceededJob({
    userId: 'u1', scopeType: 'clients', insightType: 'summary',
    sourceHash: 'h1', content: { items: 3 }, summaryText: '3 clients', generatedByJobId: 'job_42',
  })
  assert.equal(dto.state, 'READY')
  assert.equal(dto.isAiGenerated, true)
  assert.equal(dto.generatedByJobId, 'job_42')
  assert.ok(dto.generatedAt)
  const read = await cache.getAiInsightReadState({ userId: 'u1', scopeType: 'clients', insightType: 'summary', expectedSourceHash: 'h1' })
  assert.equal(read.state, 'READY')
  assert.deepEqual(read.content, { items: 3 })
})

test('invalidateAiInsight: existing → INVALIDATED; absent → null', async () => {
  const { prisma } = makeFakePrisma([row({ userId: 'u1', scopeType: 'properties', insightType: 'summary', status: 'READY' })])
  const cache = createAiInsightCache({ prisma })
  const inv = await cache.invalidateAiInsight({ userId: 'u1', scopeType: 'properties', insightType: 'summary' })
  assert.equal(inv?.state, 'INVALIDATED')
  const absent = await cache.invalidateAiInsight({ userId: 'u1', scopeType: 'properties', insightType: 'risks' })
  assert.equal(absent, null)
})

test('invalid scope / type throw typed errors', async () => {
  const { prisma } = makeFakePrisma()
  const cache = createAiInsightCache({ prisma })
  await assert.rejects(() => cache.getAiInsightReadState({ userId: 'u1', scopeType: 'bogus', insightType: 'summary' }), AiInsightInvalidScopeError)
  await assert.rejects(() => cache.getAiInsightReadState({ userId: 'u1', scopeType: 'dashboard', insightType: 'bogus' }), AiInsightInvalidTypeError)
})
