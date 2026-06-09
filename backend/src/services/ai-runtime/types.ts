// AI Runtime — queue adapter types (AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b)
//
// Storage-agnostic DTOs and inputs for the AI job queue. The DB-backed adapter
// (db-ai-job-adapter.ts) implements the interface in queue-adapter.ts; a future
// Redis/BullMQ adapter (Option C) can implement the SAME interface without
// touching callers. No worker loop, no provider calls, no ledger writes live in
// this surface — those are later, owner-gated blocks (BL-198c..e).

import type { AiJobStatus, AiJobAttemptStatus } from '@prisma/client'

export type { AiJobStatus, AiJobAttemptStatus }

// taskType is an open string (matches ACTION_CREDIT_COSTS keys in
// ai-credits.service). It is NOT a Prisma enum so new task types can be added
// without a migration. The adapter does not interpret it.
export type AiTaskType = string

// ─── Enqueue ─────────────────────────────────────────────────────────────────

export interface EnqueueAiJobInput {
  userId: string
  taskType: AiTaskType
  /** Sanitized job input — NO raw prompt text, NO secrets. */
  payload?: unknown
  /** Pre-computed input hash, or omit to derive from payload via deriveInputHash. */
  inputHash?: string
  /** Pre-computed idempotency key, or omit to derive sha256(userId+taskType+inputHash). */
  idempotencyKey?: string
  maxAttempts?: number
  priority?: number
  runAfter?: Date
}

export interface EnqueueAiJobResult {
  id: string
  status: AiJobStatus
  /** true when an existing job with the same idempotencyKey was returned. */
  deduped: boolean
}

// ─── Read / status ───────────────────────────────────────────────────────────

/** Safe, user-facing job view. Never includes lock/lease internals or secrets. */
export interface AiJobStatusDto {
  id: string
  taskType: AiTaskType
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

export interface GetAiTaskStatusInput {
  jobId: string
  /** When provided, ownership is enforced (job.userId must equal this). */
  userId?: string
}

export interface ListUserAiJobsInput {
  userId: string
  status?: AiJobStatus
  taskType?: AiTaskType
  limit?: number
  /** id cursor — return jobs created before this id's createdAt (keyset paging). */
  beforeId?: string
}

// ─── Cancel ──────────────────────────────────────────────────────────────────

export interface CancelAiJobInput {
  jobId: string
  /** Ownership is enforced when set. */
  userId?: string
}

// ─── Worker-facing (claim + transitions) — used later by the worker skeleton ──

export interface ClaimNextAiJobInput {
  /** Opaque worker identity for lockedBy (e.g. hostname:pid). */
  lockedBy: string
  /** Lease duration in ms; a claimed job is reclaimable after now+leaseMs. */
  leaseMs?: number
  /** Restrict to specific task types (optional). */
  taskTypes?: AiTaskType[]
  now?: Date
}

/** A job the caller has exclusively claimed (status RUNNING). */
export interface ClaimedAiJob {
  id: string
  userId: string
  taskType: AiTaskType
  payload: unknown | null
  attemptsCount: number
  maxAttempts: number
  leasedUntil: Date | null
}

export interface MarkJobSucceededInput {
  jobId: string
  /** Sanitized result — NO raw provider payload. */
  result?: unknown
  now?: Date
}

export interface MarkJobFailedInput {
  jobId: string
  errorCode: string
  errorMessage?: string
  /** When true and attemptsCount < maxAttempts, the job goes to RETRYING. */
  retryable: boolean
  now?: Date
  /** Backoff override in ms; otherwise computed from attemptsCount. */
  backoffMs?: number
}

export interface RetryPolicy {
  baseMs: number
  capMs: number
  /** 'exponential' (default) or 'linear'. */
  strategy: 'exponential' | 'linear'
}

// ─── Attempts ────────────────────────────────────────────────────────────────

export interface CreateAiJobAttemptInput {
  jobId: string
  attemptNo: number
  provider?: string | null
  now?: Date
}

export interface FinishAiJobAttemptInput {
  attemptId: string
  status: AiJobAttemptStatus
  provider?: string | null
  providerRequestId?: string | null
  promptTokens?: number | null
  completionTokens?: number | null
  totalTokens?: number | null
  estimatedCost?: number | null
  actualCost?: number | null
  errorCode?: string | null
  errorMessage?: string | null
  now?: Date
}
