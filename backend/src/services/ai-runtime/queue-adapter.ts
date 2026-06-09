// AI Runtime — storage-agnostic queue adapter interface (BL-198b)
//
// The DB-backed adapter (Option B) implements this today. A future Redis/BullMQ
// adapter (Option C) can implement the SAME interface so callers (worker, API)
// never change when the storage swaps. NOTHING here calls AI providers, the EU
// gateway, or the credit ledger — those are later, owner-gated blocks.

import type {
  EnqueueAiJobInput,
  EnqueueAiJobResult,
  GetAiTaskStatusInput,
  AiJobStatusDto,
  ListUserAiJobsInput,
  CancelAiJobInput,
  ClaimNextAiJobInput,
  ClaimedAiJob,
  MarkJobSucceededInput,
  MarkJobFailedInput,
  CreateAiJobAttemptInput,
  FinishAiJobAttemptInput,
} from './types'

export interface AiJobQueueAdapter {
  // ── enqueue / read (used by the future API layer) ──────────────────────────
  enqueueAiJob(input: EnqueueAiJobInput): Promise<EnqueueAiJobResult>
  getAiTaskStatus(input: GetAiTaskStatusInput): Promise<AiJobStatusDto>
  listUserAiJobs(input: ListUserAiJobsInput): Promise<AiJobStatusDto[]>
  cancelAiJob(input: CancelAiJobInput): Promise<AiJobStatusDto>

  // ── worker-facing claim + transitions (used by the future worker) ──────────
  claimNextAiJob(input: ClaimNextAiJobInput): Promise<ClaimedAiJob | null>
  markJobSucceeded(input: MarkJobSucceededInput): Promise<AiJobStatusDto>
  markJobFailedOrRetrying(input: MarkJobFailedInput): Promise<AiJobStatusDto>
  markJobExpired(jobId: string, now?: Date): Promise<AiJobStatusDto>

  // ── attempt audit rows ─────────────────────────────────────────────────────
  createAiJobAttempt(input: CreateAiJobAttemptInput): Promise<{ id: string; attemptNo: number }>
  finishAiJobAttempt(input: FinishAiJobAttemptInput): Promise<void>
}
