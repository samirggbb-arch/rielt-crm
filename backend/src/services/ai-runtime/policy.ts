// AI Runtime — pure policy helpers (AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b)
//
// No DB, no I/O, no provider calls — fully unit-testable. These encode the job
// state machine, idempotency/backoff math, and the safe DTO projection. The
// DB adapter (db-ai-job-adapter.ts) composes these with Prisma operations.

import { createHash } from 'node:crypto'
import type { AiJobStatus, AiJobStatusDto, RetryPolicy } from './types'

// ─── Status sets + transition matrix ──────────────────────────────────────────

export const OPEN_STATUSES: readonly AiJobStatus[] = ['QUEUED', 'RUNNING', 'RETRYING']
export const TERMINAL_STATUSES: readonly AiJobStatus[] = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED']
/** Statuses a worker may claim from. */
export const CLAIMABLE_STATUSES: readonly AiJobStatus[] = ['QUEUED', 'RETRYING']
/** Statuses a user may cancel from. */
export const CANCELLABLE_STATUSES: readonly AiJobStatus[] = ['QUEUED', 'RUNNING', 'RETRYING']

export function isTerminal(status: AiJobStatus): boolean {
  return TERMINAL_STATUSES.includes(status)
}

/** Allowed forward transitions of the job state machine. */
export const JOB_TRANSITIONS: Record<AiJobStatus, readonly AiJobStatus[]> = {
  QUEUED: ['RUNNING', 'CANCELLED', 'EXPIRED'],
  RUNNING: ['SUCCEEDED', 'FAILED', 'RETRYING', 'CANCELLED', 'EXPIRED'],
  RETRYING: ['RUNNING', 'CANCELLED', 'EXPIRED'],
  SUCCEEDED: [],
  FAILED: [],
  CANCELLED: [],
  EXPIRED: [],
}

export function canTransition(from: AiJobStatus, to: AiJobStatus): boolean {
  return JOB_TRANSITIONS[from].includes(to)
}

// ─── Worker claim ordering (priority desc, runAfter asc, createdAt asc) ───────

export const CLAIM_ORDER_BY = [
  { priority: 'desc' as const },
  { runAfter: 'asc' as const },
  { createdAt: 'asc' as const },
]

// ─── Idempotency + input hashing ──────────────────────────────────────────────

/** Stable, order-independent hash of a sanitized payload. */
export function deriveInputHash(payload: unknown): string {
  const canonical = canonicalJson(payload)
  return createHash('sha256').update(canonical).digest('hex')
}

/** idempotencyKey = sha256(userId + ':' + taskType + ':' + inputHash). */
export function deriveIdempotencyKey(userId: string, taskType: string, inputHash: string): string {
  return createHash('sha256').update(`${userId}:${taskType}:${inputHash}`).digest('hex')
}

/** Deterministic JSON: object keys sorted recursively. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value))
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(obj).sort()) out[key] = sortKeys(obj[key])
    return out
  }
  return value
}

// ─── Retry / backoff ──────────────────────────────────────────────────────────

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  baseMs: 2_000,
  capMs: 30_000,
  strategy: 'exponential',
}

/** Retryable error codes (transient transport). Everything else is terminal. */
export const RETRYABLE_ERROR_CODES: readonly string[] = [
  'provider_timeout',
  'provider_5xx',
  'network_error',
  'gateway_unavailable',
]

export function isRetryableErrorCode(code: string): boolean {
  return RETRYABLE_ERROR_CODES.includes(code)
}

/**
 * Backoff for the Nth retry (attemptsCount already consumed). Exponential by
 * default, capped, with no negative/overflow. attemptsCount is 1-based.
 */
export function computeBackoffMs(attemptsCount: number, policy: RetryPolicy = DEFAULT_RETRY_POLICY): number {
  const n = Math.max(1, Math.floor(attemptsCount))
  const raw = policy.strategy === 'linear'
    ? policy.baseMs * n
    : policy.baseMs * 2 ** (n - 1)
  return Math.min(policy.capMs, Math.max(policy.baseMs, raw))
}

export function nextRunAfter(now: Date, attemptsCount: number, policy?: RetryPolicy, overrideMs?: number): Date {
  const ms = overrideMs != null ? Math.max(0, overrideMs) : computeBackoffMs(attemptsCount, policy)
  return new Date(now.getTime() + ms)
}

/** Whether a fresh failure should retry vs go terminal. */
export function shouldRetry(retryable: boolean, attemptsCount: number, maxAttempts: number): boolean {
  return retryable && attemptsCount < maxAttempts
}

// ─── Safe DTO projection (never leaks lease/lock internals or secrets) ────────

interface JobRowLike {
  id: string
  taskType: string
  status: AiJobStatus
  attemptsCount: number
  maxAttempts: number
  result: unknown | null
  errorCode: string | null
  errorMessage: string | null
  createdAt: Date
  updatedAt: Date
  startedAt: Date | null
  finishedAt: Date | null
}

export function toJobStatusDto(row: JobRowLike): AiJobStatusDto {
  return {
    id: row.id,
    taskType: row.taskType,
    status: row.status,
    attemptsCount: row.attemptsCount,
    maxAttempts: row.maxAttempts,
    // result is only surfaced once succeeded; otherwise null
    result: row.status === 'SUCCEEDED' ? row.result : null,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  }
}
