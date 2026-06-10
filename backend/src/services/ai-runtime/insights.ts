// AI Runtime — lazy, explicit, cached AI insights (AI-INSIGHTS-LAZY-CACHED-1 / BL-198k)
//
// Product + backend contract for cached AI insights. The cardinal rules this
// module enforces in code:
//   - A page READ never generates AI, never enqueues a job, never charges. It
//     returns a derived state (MISSING when no row, else READY / STALE /
//     GENERATING / FAILED / INVALIDATED) + a safe DTO.
//   - Generation is an explicit Generate/Refresh action (a LATER block) that runs
//     through an ai_job; credits are charged ONLY on job success via the BL-198e
//     billing layer — never here.
//   - A cache hit returns stored content and charges nothing.
//   - Non-AI placeholder / system hints are explicitly `isAiGenerated: false` and
//     are never labelled as AI-generated or cached-AI.
//
// This module makes NO AI provider / EU-gateway / Anthropic / claude.service call,
// writes NO credit ledger, enqueues NO job, and starts NO worker. It only reads
// and writes the `ai_insights` cache table. The DTO never exposes internal/secret
// fields (no sourceHash, no idempotency/lock/charge internals, no raw prompts).

import prisma from '../../utils/prisma'
import { createHash } from 'node:crypto'
import { canonicalJson } from './policy'
import { AiInsightInvalidScopeError, AiInsightInvalidTypeError } from './errors'

// ─────────────────────────────────────────────────────────────────────────────
// Allowed scopes + insight types — evolving product taxonomy validated here
// (kept as String in the DB so new scopes/types need no migration).
// ─────────────────────────────────────────────────────────────────────────────

export const AI_INSIGHT_SCOPE_TYPES = [
  'dashboard',
  'clients',
  'deals',
  'tasks',
  'properties',
  'client',
  'deal',
  'property',
] as const
export type AiInsightScopeType = (typeof AI_INSIGHT_SCOPE_TYPES)[number]

export const AI_INSIGHT_TYPES = ['summary', 'risks', 'next_actions', 'weekly_report'] as const
export type AiInsightType = (typeof AI_INSIGHT_TYPES)[number]

export function isValidInsightScopeType(scopeType: string): boolean {
  return (AI_INSIGHT_SCOPE_TYPES as readonly string[]).includes(scopeType)
}
export function isValidInsightType(insightType: string): boolean {
  return (AI_INSIGHT_TYPES as readonly string[]).includes(insightType)
}

/** Derived read state. MISSING is derived (no row) — NOT a DB status. */
export type AiInsightReadState = 'MISSING' | 'READY' | 'STALE' | 'GENERATING' | 'FAILED' | 'INVALIDATED'

/** Lowercased, label-safe source for the DTO. */
export type AiInsightSourceLabel = 'ai' | 'system' | 'placeholder'

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers — no DB, fully testable
// ─────────────────────────────────────────────────────────────────────────────

/** "" sentinel = global / no-entity scope (keeps the per-scope unique enforceable). */
export function normalizeScopeId(scopeId?: string | null): string {
  return scopeId == null ? '' : scopeId
}

/**
 * Stable freshness key from a caller-supplied context. This block does NOT scan
 * CRM data — callers pass whatever context (ids, counts, updatedAt stamps) should
 * invalidate the cache when it changes. sha256 over a key-sorted canonical JSON.
 */
export function computeInsightSourceHash(input: unknown): string {
  return createHash('sha256').update(canonicalJson(input)).digest('hex')
}

/** Same stored hash as the expected one → fresh. No expected hash → can't tell, treat as fresh. */
export function isInsightFresh(storedSourceHash: string, expectedSourceHash?: string): boolean {
  if (expectedSourceHash === undefined) return true
  return storedSourceHash === expectedSourceHash
}

/** Minimal row shape the cache reads/writes. */
export interface AiInsightRow {
  id: string
  userId: string
  scopeType: string
  scopeId: string
  insightType: string
  source: 'AI_GENERATED' | 'SYSTEM' | 'PLACEHOLDER'
  status: 'GENERATING' | 'READY' | 'STALE' | 'FAILED' | 'INVALIDATED'
  sourceHash: string
  content: unknown | null
  summaryText: string | null
  generatedByJobId: string | null
  generatedAt: Date | null
  staleAt: Date | null
  invalidatedAt: Date | null
  errorCode: string | null
  errorMessage: string | null
  createdAt: Date
  updatedAt: Date
}

/**
 * Derive the read state from a stored row (or null) + an optional expected
 * source hash. Pure. A READY row becomes STALE if it was explicitly marked
 * stale (`staleAt <= now`) or the expected source hash no longer matches.
 */
export function deriveReadState(
  row: AiInsightRow | null,
  expectedSourceHash?: string,
  now: Date = new Date(),
): AiInsightReadState {
  if (!row) return 'MISSING'
  if (row.status === 'INVALIDATED') return 'INVALIDATED'
  if (row.status === 'GENERATING') return 'GENERATING'
  if (row.status === 'FAILED') return 'FAILED'
  if (row.status === 'STALE') return 'STALE'
  // status === 'READY'
  if (row.staleAt && row.staleAt.getTime() <= now.getTime()) return 'STALE'
  if (!isInsightFresh(row.sourceHash, expectedSourceHash)) return 'STALE'
  return 'READY'
}

function sourceLabel(source: AiInsightRow['source']): AiInsightSourceLabel {
  if (source === 'AI_GENERATED') return 'ai'
  if (source === 'SYSTEM') return 'system'
  return 'placeholder'
}

export interface AiInsightDto {
  scopeType: string
  scopeId: string
  insightType: string
  state: AiInsightReadState
  source: AiInsightSourceLabel
  isAiGenerated: boolean
  isCached: boolean
  isStale: boolean
  isGenerating: boolean
  canGenerate: boolean
  canRefresh: boolean
  summaryText: string | null
  content: unknown | null
  generatedByJobId: string | null
  generatedAt: string | null
  staleAt: string | null
  errorCode: string | null
  errorMessage: string | null
}

/**
 * Safe projection. NEVER exposes sourceHash (internal freshness key), raw
 * prompts, or any lock/idempotency/charge internals (none live on this model).
 * content/summaryText are surfaced only for READY/STALE (cached) AI states.
 */
export function toAiInsightDto(row: AiInsightRow, expectedSourceHash?: string, now: Date = new Date()): AiInsightDto {
  const state = deriveReadState(row, expectedSourceHash, now)
  const isAiGenerated = row.source === 'AI_GENERATED'
  const showsContent = state === 'READY' || state === 'STALE'
  return {
    scopeType: row.scopeType,
    scopeId: row.scopeId,
    insightType: row.insightType,
    state,
    source: sourceLabel(row.source),
    isAiGenerated,
    isCached: showsContent,
    isStale: state === 'STALE',
    isGenerating: state === 'GENERATING',
    canGenerate: state === 'MISSING' || state === 'FAILED' || state === 'INVALIDATED',
    canRefresh: state === 'READY' || state === 'STALE',
    summaryText: showsContent ? row.summaryText : null,
    content: showsContent ? (row.content ?? null) : null,
    generatedByJobId: row.generatedByJobId,
    generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
    staleAt: row.staleAt ? row.staleAt.toISOString() : null,
    errorCode: state === 'FAILED' ? row.errorCode : null,
    errorMessage: state === 'FAILED' ? row.errorMessage : null,
  }
}

export interface InsightScopeInput {
  scopeType: string
  scopeId?: string | null
  insightType: string
}

function assertValidScope(input: InsightScopeInput): void {
  if (!isValidInsightScopeType(input.scopeType)) throw new AiInsightInvalidScopeError(input.scopeType)
  if (!isValidInsightType(input.insightType)) throw new AiInsightInvalidTypeError(input.insightType)
}

/** MISSING DTO for a scope with no cached AI insight — the "nothing yet, Generate one" placeholder. */
export function buildPlaceholderInsightDto(input: InsightScopeInput): AiInsightDto {
  return {
    scopeType: input.scopeType,
    scopeId: normalizeScopeId(input.scopeId),
    insightType: input.insightType,
    state: 'MISSING',
    source: 'placeholder',
    isAiGenerated: false,
    isCached: false,
    isStale: false,
    isGenerating: false,
    canGenerate: true,
    canRefresh: false,
    summaryText: null,
    content: null,
    generatedByJobId: null,
    generatedAt: null,
    staleAt: null,
    errorCode: null,
    errorMessage: null,
  }
}

/** Non-AI computed hint shown in place of an AI summary — explicitly not AI-generated, not cached AI. */
export function buildSystemHintInsightDto(input: InsightScopeInput & { summaryText: string; content?: unknown }): AiInsightDto {
  return {
    ...buildPlaceholderInsightDto(input),
    source: 'system',
    summaryText: input.summaryText,
    content: input.content ?? null,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Cache service (DI factory — inject prisma + clock for unit tests w/o a DB)
// ─────────────────────────────────────────────────────────────────────────────

type ScopeWhere = { userId_scopeType_scopeId_insightType: { userId: string; scopeType: string; scopeId: string; insightType: string } }

export interface AiInsightPrismaLike {
  aiInsight: {
    findUnique(args: { where: ScopeWhere }): Promise<AiInsightRow | null>
    upsert(args: { where: ScopeWhere; create: Record<string, unknown>; update: Record<string, unknown> }): Promise<AiInsightRow>
    updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<{ count: number }>
  }
}

export interface AiInsightCacheDeps {
  prisma: AiInsightPrismaLike
  now?: () => Date
}

export interface GetReadStateInput extends InsightScopeInput {
  userId: string
  expectedSourceHash?: string
}
export interface UpsertFromJobInput extends InsightScopeInput {
  userId: string
  sourceHash: string
  content?: unknown
  summaryText?: string | null
  generatedByJobId: string
}
export interface MarkGeneratingInput extends InsightScopeInput {
  userId: string
  sourceHash?: string
  generatedByJobId?: string | null
}
export interface MarkFailedInput extends InsightScopeInput {
  userId: string
  errorCode: string
  errorMessage?: string | null
  generatedByJobId?: string | null
}

export interface AiInsightCache {
  getCachedAiInsight(input: GetReadStateInput): Promise<AiInsightRow | null>
  getAiInsightReadState(input: GetReadStateInput): Promise<AiInsightDto>
  upsertAiInsightFromSucceededJob(input: UpsertFromJobInput): Promise<AiInsightDto>
  markAiInsightGenerating(input: MarkGeneratingInput): Promise<AiInsightDto>
  markAiInsightFailed(input: MarkFailedInput): Promise<AiInsightDto>
  invalidateAiInsight(input: GetReadStateInput): Promise<AiInsightDto | null>
}

export function createAiInsightCache(deps: AiInsightCacheDeps): AiInsightCache {
  const clock = deps.now ?? (() => new Date())

  function scopeWhere(input: InsightScopeInput & { userId: string }): ScopeWhere {
    return {
      userId_scopeType_scopeId_insightType: {
        userId: input.userId,
        scopeType: input.scopeType,
        scopeId: normalizeScopeId(input.scopeId),
        insightType: input.insightType,
      },
    }
  }

  /** Read-only: load the cached row (or null). NEVER enqueues / charges / calls a provider. */
  async function getCachedAiInsight(input: GetReadStateInput): Promise<AiInsightRow | null> {
    assertValidScope(input)
    return deps.prisma.aiInsight.findUnique({ where: scopeWhere(input) })
  }

  /** Read-only page path → safe DTO with the derived state. Generates nothing, charges nothing. */
  async function getAiInsightReadState(input: GetReadStateInput): Promise<AiInsightDto> {
    const row = await getCachedAiInsight(input)
    if (!row) return buildPlaceholderInsightDto(input)
    return toAiInsightDto(row, input.expectedSourceHash, clock())
  }

  /** Cache the result of a SUCCEEDED generation job → READY. Does NOT charge (billing did that). */
  async function upsertAiInsightFromSucceededJob(input: UpsertFromJobInput): Promise<AiInsightDto> {
    assertValidScope(input)
    const now = clock()
    const scopeId = normalizeScopeId(input.scopeId)
    const row = await deps.prisma.aiInsight.upsert({
      where: scopeWhere(input),
      create: {
        userId: input.userId,
        scopeType: input.scopeType,
        scopeId,
        insightType: input.insightType,
        source: 'AI_GENERATED',
        status: 'READY',
        sourceHash: input.sourceHash,
        content: (input.content ?? null) as never,
        summaryText: input.summaryText ?? null,
        generatedByJobId: input.generatedByJobId,
        generatedAt: now,
        staleAt: null,
        invalidatedAt: null,
        errorCode: null,
        errorMessage: null,
      },
      update: {
        source: 'AI_GENERATED',
        status: 'READY',
        sourceHash: input.sourceHash,
        content: (input.content ?? null) as never,
        summaryText: input.summaryText ?? null,
        generatedByJobId: input.generatedByJobId,
        generatedAt: now,
        staleAt: null,
        invalidatedAt: null,
        errorCode: null,
        errorMessage: null,
      },
    })
    return toAiInsightDto(row, input.sourceHash, now)
  }

  /** Mark a scope as actively generating (a generate job was enqueued — later block). */
  async function markAiInsightGenerating(input: MarkGeneratingInput): Promise<AiInsightDto> {
    assertValidScope(input)
    const now = clock()
    const row = await deps.prisma.aiInsight.upsert({
      where: scopeWhere(input),
      create: {
        userId: input.userId,
        scopeType: input.scopeType,
        scopeId: normalizeScopeId(input.scopeId),
        insightType: input.insightType,
        source: 'AI_GENERATED',
        status: 'GENERATING',
        sourceHash: input.sourceHash ?? '',
        generatedByJobId: input.generatedByJobId ?? null,
        errorCode: null,
        errorMessage: null,
        invalidatedAt: null,
      },
      update: {
        status: 'GENERATING',
        ...(input.sourceHash !== undefined ? { sourceHash: input.sourceHash } : {}),
        ...(input.generatedByJobId !== undefined ? { generatedByJobId: input.generatedByJobId } : {}),
        errorCode: null,
        errorMessage: null,
      },
    })
    return toAiInsightDto(row, undefined, now)
  }

  /** Record a failed generation with a safe, enumerated error. */
  async function markAiInsightFailed(input: MarkFailedInput): Promise<AiInsightDto> {
    assertValidScope(input)
    const now = clock()
    const row = await deps.prisma.aiInsight.upsert({
      where: scopeWhere(input),
      create: {
        userId: input.userId,
        scopeType: input.scopeType,
        scopeId: normalizeScopeId(input.scopeId),
        insightType: input.insightType,
        source: 'AI_GENERATED',
        status: 'FAILED',
        generatedByJobId: input.generatedByJobId ?? null,
        errorCode: input.errorCode,
        errorMessage: input.errorMessage ?? null,
      },
      update: {
        status: 'FAILED',
        ...(input.generatedByJobId !== undefined ? { generatedByJobId: input.generatedByJobId } : {}),
        errorCode: input.errorCode,
        errorMessage: input.errorMessage ?? null,
      },
    })
    return toAiInsightDto(row, undefined, now)
  }

  /** Invalidate an existing cached insight (e.g. underlying data changed). No-op (null) if absent. */
  async function invalidateAiInsight(input: GetReadStateInput): Promise<AiInsightDto | null> {
    assertValidScope(input)
    const now = clock()
    const updated = await deps.prisma.aiInsight.updateMany({
      where: {
        userId: input.userId,
        scopeType: input.scopeType,
        scopeId: normalizeScopeId(input.scopeId),
        insightType: input.insightType,
      },
      data: { status: 'INVALIDATED', invalidatedAt: now },
    })
    if (updated.count === 0) return null
    const row = await getCachedAiInsight(input)
    return row ? toAiInsightDto(row, undefined, now) : null
  }

  return {
    getCachedAiInsight,
    getAiInsightReadState,
    upsertAiInsightFromSucceededJob,
    markAiInsightGenerating,
    markAiInsightFailed,
    invalidateAiInsight,
  }
}

/** Default cache instance bound to the shared Prisma singleton. */
export const aiInsightCache = createAiInsightCache({
  prisma: prisma as unknown as AiInsightPrismaLike,
})
