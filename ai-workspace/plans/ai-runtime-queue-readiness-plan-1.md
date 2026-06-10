# AI Runtime / Queue Readiness Plan — AI-RUNTIME-QUEUE-READINESS-PLAN-1 (BL-198)

**Block:** AI-RUNTIME-QUEUE-READINESS-PLAN-1 / BL-198
**Date:** 2026-06-09
**Type:** planning / design only — **no implementation, no runtime/schema/dependency changes.**
**Gate status:** AI Runtime planning gate OPEN (AUTH-ENABLED-CRM-LOAD-TEST-1 PASS, commit c43046c) — still owner-gated for each implementation block below.

> **This document designs an architecture. It does not build it.** Every implementation block named in §11 is a separate, owner-gated future task. Nothing here installs Redis/Arq/BullMQ, calls an AI provider, changes the Prisma schema, or touches the AI ledger implementation.

---

## 0. Current-state inventory (verified from source 2026-06-09)

| Surface | File(s) | Reality today |
|---|---|---|
| AI entry point (only live AI task) | `services/telegram.service.ts` → `services/ai-intake.service.ts:parseIntakeMessage` → `services/claude.service.ts:parseLeadText` | **Synchronous, in-request.** Telegram webhook handler awaits the provider call inline. |
| Provider call | `claude.service.ts:parseLeadText` | Blocking `fetch` with `AbortSignal.timeout(25_000)`. EU gateway primary (HMAC `sha256(timestamp + "." + body)`), direct Anthropic fallback (transitional `ANTHROPIC_API_KEY`), local non-AI fallback when neither configured. Returns `aiUsed: boolean`. |
| Model routing | `services/aiModelRouter.service.ts:resolveModel({actionType, plan})` | Pure; returns `{model, maxTokens}`. |
| Provider cost | `services/aiProviderCost.service.ts:computeProviderCost` | Pure; USD + RUB estimate from tokens. |
| Rate/usage log | `services/ai-limits.service.ts:checkAiLimit / logAiCall` | `logAiCall` is fire-and-forget (Supabase optional). |
| Credit ledger | `services/ai-credits.service.ts` | `checkAiBalance` (pre-flight), `spendAiCredits` (charge + write ledger row, conditional `updateMany` anti-double-spend), `refundAiCredits`, `updateLedgerProviderUsage`, `grantMonthlyCredits`, `grantPurchasedCredits`, `getAiBalance`, `ensureAiCreditAccount`. **Coin charged only on provider success.** |
| taskType registry (cost) | `ai-credits.service.ts:ACTION_CREDIT_COSTS` | 10 taskTypes defined (`lead_parsing`=1, `screenshot_lead_parse`=3, `voice_lead_parse`=2, `document_lead_parse`=5, `next_action`=1, `message_draft`=2, `daily_summary`=3, `object_matching`=3, `pipeline_analysis`=5, `weekly_report`=5). **Only `lead_parsing` is wired live.** |
| Schema (AI) | `prisma/schema.prisma` | `AiCreditAccount`, `AiUsageLedger` (rich: `type`/`actionType`/`creditsDelta`/`provider`/`model`/tokens/cost/`durationMs`/`callStatus`/`metadata`/`relatedEntityType`/`relatedEntityId`), `AiCreditPurchase`. **No `ai_jobs` / queue / worker model.** |
| Admin visibility | `services/adminAiFinance.service.ts` + `routes/admin.routes.ts` | `/api/admin/ai-finance/{summary,usage,export.csv}` + `/api/admin/users/:id/ledger`, over `ai_usage_ledger`. |
| User-facing AI | `routes/ai.routes.ts` + `controllers/ai.controller.ts` | **Only** `GET /api/ai/balance`. No job APIs. |
| Queue infra | — | **None.** No `redis`/`ioredis`/`bull`/`bullmq`/`arq`/`kue`/`bee-queue` deps; no `workers/` dir; no `backend/src/ai/` dir. |
| Architecture guards | `backend/test/backend-architecture-guard.contract.test.ts` (BL-211) | §7 pins **absent**: 8 queue libs, `workers/` dir, `runAiTask`/`promptRegistry`/`schemaRegistry`/`getAiTaskStatus` definitions. §8 pins controllers must not import AI provider symbols. **These guards must be intentionally updated in the implementing block that introduces each surface.** |
| Load posture | `qa/auth-enabled-crm-load-test-1-report.md` | Authenticated CRM data path green to 100-VU burst + 30-min soak (0 5xx, p95 ≤194 ms). AI path was **not** in those scenarios (read-only). |

**Key insight:** the existing `ai_usage_ledger` already carries `relatedEntityType` + `relatedEntityId` + `metadata` JSON, so a future job can be correlated to its ledger row(s) via `relatedEntityType='ai_job'`, `relatedEntityId=<jobId>` **without changing the ledger schema**. Only an additive `ai_jobs` table is needed.

---

## 1. Diagnosis table — Area / Current state / Risk / Required decision

| Area | Current state | Risk | Required decision before implementation |
|---|---|---|---|
| AI provider calls / EU Gateway | Sync `fetch` in request; HMAC-signed gateway primary + Anthropic fallback; 25 s timeout | A slow/failing provider blocks the request thread; Telegram webhook can time out; no retry/backoff beyond a single attempt | Keep `parseLeadText` callable both sync (today) and from a worker; do NOT change HMAC contract; decide whether the worker reuses `parseLeadText` as-is (recommended) |
| AI usage ledger | `spendAiCredits` charges 1 coin only on provider success; rich ledger row; refund + update helpers exist | Async jobs must charge exactly once and never double-charge on retry; partial provider responses | Define "charge on first success only; persist `chargedLedgerId` on the job; retries before success are free, refunds explicit" |
| Sync vs async execution | 100% sync, in-request | Heavier taskTypes (screenshot/voice/document/report) will block requests and exceed HTTP timeouts | Adopt async job model for non-trivial taskTypes; keep `lead_parsing` sync-capable for backward compat |
| Queue storage | None | Choosing Redis now adds infra/ops cost prematurely; choosing nothing loses durability across Coolify redeploys | **Primary = DB-backed (`ai_jobs` table + SKIP LOCKED poller). Fallback = Redis/BullMQ** behind the same adapter interface |
| Worker deployment | None | A separate worker container adds ops surface; an in-process worker competes with HTTP for CPU | Start **in-process worker** (same container, bounded concurrency, env-gated) → escalate to a separate worker process only when load demands |
| Idempotency | None (sync path is naturally one-shot) | At-least-once delivery could double-execute / double-charge | `idempotencyKey = sha256(userId + taskType + inputHash)` (or client-supplied); unique constraint; duplicate enqueue returns existing job |
| Retries | Single attempt, then local fallback | Transient provider/network errors fail permanently or silently fall back | Per-taskType `maxAttempts` + backoff; classify retryable vs terminal errors; each attempt is its own `ai_job_attempts` row |
| Job cancellation | N/A | Long jobs (future) can't be stopped; user can't cancel | Cooperative cancellation: `cancelRequestedAt` flag checked at attempt boundaries; running provider call may finish but result is discarded uncharged |
| User-facing status | Only `GET /api/ai/balance` | No way to poll a job; frontend can't show "processing" | Add `POST /api/ai/jobs` + `GET /api/ai/jobs/:id` + `GET /api/ai/jobs` + `DELETE /api/ai/jobs/:id` (later block) |
| Admin visibility | AI Finance over ledger | Admin can't see job queue depth / stuck jobs / retry storms | Extend admin to list `ai_jobs` (status, attempts, age) + a retry action (later block) |
| Cost limits | Per-user monthly + purchased balance; `isAiBlocked` kill flag; pre-flight `checkAiBalance` | No global concurrency / provider-budget guard; a runaway taskType could burn provider budget | Add global concurrency cap + provider-budget guard + per-job max-cost ceiling (config, not new pricing) |
| Rate limits | HTTP `authLimiter`/global limiter only | Job creation endpoint could be spammed; provider QPS could spike | Per-user job-create rate limit + global in-flight cap; never bypass `ai_credit` balance checks |
| Failure recovery | Sync fallback to local parse | Jobs stuck in `running` after a crash/redeploy are orphaned | Lease/heartbeat (`leasedUntil`) reclaim of stale `running` jobs by the poller |
| Schema/migration impact | No job table | Adding `ai_jobs` is additive but still a migration (owner-gated) | One additive migration (`ai_jobs` + `ai_job_attempts`); **no change to existing tables**; ledger correlation via existing `relatedEntity*` fields |
| Frontend impact | None | A job UI is new surface | Out of scope until `AI-RUNTIME-FRONTEND-STATUS-1`; sync taskTypes keep working without UI change |
| Telegram impact | Telegram is the only live AI caller | Moving `lead_parsing` to async would change bot UX (instant vs "processing…") | **Keep `lead_parsing` sync by default**; async is opt-in per taskType; no Telegram runtime change in any planning/early block |
| Avito impact | None (Avito has no AI path) | — | No Avito interaction in any AI Runtime block; reaffirm exclusion |

---

## 2 (§1 of brief). Architecture options compared

### Option A — In-process async job runner (fire-and-forget Promise / queue in memory)

- **Pros:** zero infra; trivial to prototype; no migration.
- **Cons:** **no durability** — in-flight jobs are lost on every Coolify redeploy/crash (Comisio redeploys frequently); no cross-instance coordination; no retry persistence; no status after restart; back-pressure is ad hoc.
- **Complexity:** lowest. **Reliability:** poor. **Ops risk:** low infra, high data-loss risk. **Stage fit:** only acceptable for the very first `AI-RUNTIME-WORKER-SKELETON-1` scaffold, never for real jobs.

### Option B — DB-backed job queue (Postgres `ai_jobs` table + `SELECT … FOR UPDATE SKIP LOCKED` poller, in-process worker)

- **Pros:** **durable** (survives redeploys); reuses Prisma + Postgres (already the single source of truth); transactional charge+status in the same DB; idempotency via a unique constraint; retries + attempts persisted; status pollable; **no new infra, no Redis**; naturally satisfies the BL-198 "sync now, async later" requirement; admin/ledger correlation trivial (same DB).
- **Cons:** polling latency (mitigated by short interval + `NOTIFY`/`LISTEN` later); not ideal at very high throughput (thousands of jobs/sec — far beyond Comisio's stage); a single busy worker shares CPU with HTTP.
- **Complexity:** moderate. **Reliability:** good (Postgres durability + SKIP LOCKED is a well-worn pattern, e.g. pg-boss/graphile-worker). **Ops risk:** low (no new service). **Stage fit:** **best for Comisio now** — single Coolify container, modest AI volume, Postgres already present.

### Option C — Redis-backed queue / BullMQ-style worker

- **Pros:** purpose-built; low-latency; mature retry/backoff/concurrency primitives; scales horizontally; good observability tooling.
- **Cons:** **requires Redis** (new managed service / container on Coolify → ops + cost + a second durability story); job state split between Redis and Postgres (ledger) → consistency burden; HMAC/EU-gateway unaffected but more moving parts; over-provisioned for current volume.
- **Complexity:** higher (infra + adapter). **Reliability:** very good once operated correctly. **Ops risk:** new stateful dependency. **Stage fit:** **the escalation target** — adopt when DB-backed polling becomes a bottleneck or when horizontal worker scaling is required.

### Option D — External worker service (separate deployable, pulls from B or C)

- **Pros:** isolates AI CPU/timeout from the API container; independent scaling/restart; failure isolation.
- **Cons:** a whole new deployable (Coolify service, env, secrets, monitoring); premature for one live taskType; duplicates the gateway/secret surface.
- **Complexity:** highest. **Reliability:** good. **Ops risk:** highest. **Stage fit:** **deferred** — revisit only after C, when AI is a material, separately-scaled workload.

### Recommendation

- **Primary path: Option B (DB-backed `ai_jobs` queue + in-process worker, SKIP LOCKED).** No new infra, durable, reuses Prisma + the ledger, and is the cleanest "queue-ready without starting Redis" design — exactly the BL-198 requirement.
- **Fallback / escalation path: Option C (Redis/BullMQ)** behind the **same `runAiTask` / queue-adapter interface**, so swapping storage is a contained change (the adapter, not the callers). Option D only if/when AI becomes a separately-scaled workload.
- **A** is used only as the throwaway skeleton in `AI-RUNTIME-WORKER-SKELETON-1` and is replaced by B before any real job runs.

**Interface that makes the swap cheap (design contract, not code):**

```
enqueueAiJob(taskType, input, opts) -> { jobId, status }      // persists an ai_jobs row (B) or pushes to Redis (C)
getAiTaskStatus(jobId)              -> { status, result?, error?, attempts }
runAiTask(taskType, input, opts)    -> Promise<result>          // sync convenience: enqueue + await terminal (for lead_parsing back-compat)
cancelAiJob(jobId)                  -> { status }
```

The worker loop and the providers (`parseLeadText` etc.) are storage-agnostic; only the queue adapter knows B vs C.

---

## 3 (§2 of brief). Job lifecycle

### Statuses

`queued → running → succeeded` (happy path); `running → retrying → running` (transient failure within `maxAttempts`); `running/retrying → failed` (terminal); `queued/running → cancelled` (user/admin); `queued/running → expired` (TTL exceeded before terminal).

| Status | When set | Who sets it | User sees | Admin sees | Ledger written | Retry behavior |
|---|---|---|---|---|---|---|
| `queued` | On `enqueueAiJob` (or duplicate-idempotent return) | API (job-create) | "Queued" + jobId | row with attempts=0, age | **none yet** (no charge at enqueue) | n/a |
| `running` | Worker leases the job (`leasedUntil` set) | Worker | "Processing…" | leased worker + attempt n | none | attempt n in `ai_job_attempts` |
| `retrying` | Attempt failed with a **retryable** error and `attempts < maxAttempts` | Worker | "Retrying…" | attempt n failed + next-run-at | **none** (no charge for failed attempts) | backoff, then back to `running` |
| `succeeded` | Provider returned a valid, schema-validated result | Worker | result payload | success + cost | **exactly one** `spendAiCredits` row (charge), correlated `relatedEntityId=jobId`; `chargedLedgerId` saved on job | none |
| `failed` | Terminal error, or retryable error with `attempts == maxAttempts` | Worker | "Failed" + safe error class | failure + last error class | **no charge** (and refund any prior reservation if reservations are added later) | none |
| `cancelled` | `cancelRequestedAt` observed at an attempt boundary, or cancelled while `queued` | User/Admin → Worker | "Cancelled" | cancelled-by + when | **no charge** | none |
| `expired` | `now > expiresAt` and not yet terminal | Worker (sweep) | "Expired" | expired + age | **no charge** | none |

**Charge invariant (preserves the existing ai-credits policy):** a Coin is spent **only on `succeeded`**, **exactly once per job** (guarded by `ai_jobs.chargedLedgerId IS NULL`). Failed/cancelled/expired/retrying never charge. This is the same "charge only on provider success" rule as the current sync path, lifted to the job level.

---

## 4 (§3 of brief). Data model requirements (PROPOSED — not implemented in this block)

> Additive only. **No change to `AiCreditAccount` / `AiUsageLedger` / `AiCreditPurchase`.** Migration lands in `AI-RUNTIME-SCHEMA-1` (owner-gated), not here.

### `ai_jobs` (proposed)

| Field | Type | MVP? | Notes |
|---|---|---|---|
| `id` | String cuid PK | ✅ | jobId |
| `userId` | String (indexed) | ✅ | tenant/owner; every read/write ownership-checked |
| `taskType` | String | ✅ | one of `ACTION_CREDIT_COSTS` keys |
| `status` | String | ✅ | queued/running/retrying/succeeded/failed/cancelled/expired |
| `idempotencyKey` | String @unique | ✅ | `sha256(userId + taskType + inputHash)` or client-supplied; duplicate enqueue returns existing job |
| `inputHash` | String | ✅ | sha256 of canonical input (for idempotency + dedup; not the raw input) |
| `inputRef` | String? / Json? | ✅ | where the input lives (sanitized JSON or a reference; see §9 privacy) |
| `resultRef` | Json? | ✅ | sanitized result (or reference); null until success |
| `attempts` | Int @default(0) | ✅ | incremented per attempt |
| `maxAttempts` | Int | ✅ | per-taskType config snapshot |
| `costEstimateCoins` | Int | ✅ | `getActionCreditCost(taskType)` snapshot |
| `chargedLedgerId` | String? | ✅ | set once on success → double-charge guard |
| `provider` | String? | later | filled on success |
| `model` | String? | later | filled on success |
| `providerRequestId` | String? | later | if gateway/provider returns one |
| `errorClass` | String? | ✅ | safe, enumerated (e.g. `provider_timeout`, `provider_5xx`, `insufficient_credits`, `schema_invalid`, `cancelled`) — never raw provider text |
| `leasedUntil` | DateTime? | ✅ | lease for stale-`running` reclaim |
| `cancelRequestedAt` | DateTime? | ✅ | cooperative cancellation |
| `priority` | Int @default(0) | later | future scheduling |
| `availableAt` | DateTime @default(now()) | ✅ | backoff/next-run-at gate |
| `expiresAt` | DateTime? | ✅ | TTL → `expired` |
| `createdAt` / `updatedAt` | DateTime | ✅ | timestamps |

Indexes: `(status, availableAt)` (poller), `(userId, createdAt)` (user list), `@unique(idempotencyKey)`.

### `ai_job_attempts` (proposed)

| Field | Type | MVP? | Notes |
|---|---|---|---|
| `id` | String cuid PK | ✅ | |
| `jobId` | String (indexed, FK→ai_jobs) | ✅ | |
| `attemptNo` | Int | ✅ | 1-based |
| `startedAt` / `finishedAt` | DateTime | ✅ | |
| `status` | String | ✅ | running/succeeded/failed/timeout/cancelled |
| `errorClass` | String? | ✅ | enumerated |
| `durationMs` | Int? | ✅ | |
| `model` | String? | later | |
| `inputTokens` / `outputTokens` | Int? | later | for cost reconciliation |
| `providerCostUsd` | Decimal? | later | mirrors ledger precision |

**Ledger correlation needs no new column:** on charge, `spendAiCredits(..., { relatedEntityType: 'ai_job', relatedEntityId: jobId, ... })` ties the existing `ai_usage_ledger` row to the job.

---

## 5 (§4 of brief). API contract requirements (PROPOSED — not implemented in this block)

All under `/api/ai`, all `authMiddleware` (user JWT) except worker health. Ownership-scoped to `req.userId`. Rate-limited.

| Endpoint | Method | Auth | Input | Output | Error classes | Rate-limit |
|---|---|---|---|---|---|---|
| Create AI job | `POST /api/ai/jobs` | user | `{ taskType, input, idempotencyKey? }` | `201 { jobId, status, costEstimateCoins }` | `400 invalid_task_type`, `400 invalid_input`, `402 insufficient_credits` (pre-flight), `403 ai_blocked`, `409 duplicate` (returns existing jobId), `429 rate_limited` | new per-user job-create limiter (e.g. N/min); never bypass `checkAiBalance` |
| Get job status | `GET /api/ai/jobs/:id` | user (owner) | — | `200 { id, taskType, status, result?, errorClass?, attempts, createdAt }` | `404 not_found` (or not owner) | cheap; standard global limiter |
| List user jobs | `GET /api/ai/jobs?status=&limit=` | user | query | `200 { jobs: [...], nextCursor? }` | `400 invalid_query` | standard |
| Cancel job | `DELETE /api/ai/jobs/:id` | user (owner) | — | `200 { id, status }` (cooperative) | `404 not_found`, `409 already_terminal` | standard |
| Admin list jobs | `GET /api/admin/ai/jobs?status=&userId=` | admin (`isAdminMiddleware`) | query | `200 { jobs, summary }` | `403` | admin-only |
| Admin retry job | `POST /api/admin/ai/jobs/:id/retry` | admin | — | `200 { id, status }` (re-queue if terminal-failed and policy allows) | `403`, `409 not_retryable` | admin-only; never re-charges a job that already has `chargedLedgerId` |
| Worker readiness | `GET /api/ai/worker/health` | internal/admin | — | `200 { workerEnabled, inFlight, queueDepth, oldestQueuedAgeMs }` | — | unauthenticated-safe shape (no secrets), or admin-gated |

**Sync convenience (back-compat):** `lead_parsing` keeps its current synchronous path. `runAiTask('lead_parsing', …)` may internally enqueue + await a terminal status with a short deadline, but the existing Telegram flow can continue calling `parseIntakeMessage` directly until `AI-RUNTIME-UNIFIED-INTERFACE-1` migrates it.

---

## 6 (§5 of brief). AI ledger integration

The existing `ai-credits.service` is the **single source of truth for charging** and must not be reimplemented. Jobs interact with it as follows:

- **Pre-flight (at enqueue):** call `checkAiBalance(userId, taskType)`. If `ai_blocked` → `403`; if insufficient → `402`. **No charge, no ledger row at enqueue** (mirrors today: balance is checked before the provider call).
- **No reservation in MVP.** Charging stays "on success only," matching the current policy and avoiding reserve/settle complexity. (A future `AI-RUNTIME-LEDGER-EXTENSION-1` *may* add an optional reservation model for expensive taskTypes; not in MVP.)
- **On `succeeded`:** the worker calls `spendAiCredits(userId, taskType, { provider, model, inputTokens, outputTokens, providerCostUsd, providerCostRub, durationMs, callStatus:'success', relatedEntityType:'ai_job', relatedEntityId: jobId })` **exactly once**, then stores `chargedLedgerId` on the job. The existing conditional `updateMany` already prevents balance double-spend; the `chargedLedgerId IS NULL` guard prevents job-level double-charge on a re-run.
- **On failed / cancelled / expired:** **no charge** (no `spendAiCredits` call). Nothing to refund because nothing was charged.
- **Partial provider response:** treated as a failed attempt (schema-invalid / truncated → `errorClass='schema_invalid'`); not charged; retried if attempts remain, else `failed`.
- **Avoiding double-charge on retry:** failed attempts never charge; only the first successful attempt charges; `chargedLedgerId` is the idempotency latch.
- **Correlation:** `ai_usage_ledger.relatedEntityType='ai_job'` + `relatedEntityId=jobId` (existing columns — no schema change).
- **Admin export:** `adminAiFinance` CSV/summary already reads `ai_usage_ledger`; job-charged rows appear automatically. `AI-RUNTIME-ADMIN-VISIBILITY-1` adds the **jobs** view (queue health) on top, and may join ledger rows by `relatedEntityId`.
- **Refund path:** if a future policy decides to refund (e.g. admin retry of a wrongly-charged job), use the existing `refundAiCredits(userId, amount, reason)` — no new ledger mechanics.

---

## 7 (§6 of brief). Cost controls

- **Per-user limits:** unchanged — monthly (`monthlyCreditsLimit/Used`) + purchased balance, enforced by `checkAiBalance` before enqueue and by `spendAiCredits`'s conditional update at charge. **No pricing change.**
- **Per-tenant/org limits:** Comisio is per-user today (no org model); reaffirm per-user is the unit. (Org-level limits deferred until an org model exists.)
- **Per-job max cost ceiling:** config map `maxCoinsPerJob[taskType]` (snapshot into `ai_jobs.costEstimateCoins`); a job whose estimate exceeds the ceiling is rejected at enqueue (`400`). Prevents a mis-specified expensive task from draining a balance.
- **Global concurrency:** worker config `AI_WORKER_CONCURRENCY` (e.g. 2–4) caps simultaneous provider calls in-process; protects the API container's CPU and the provider QPS.
- **Provider budget guard:** a soft global daily provider-cost ceiling (sum of `providerCostUsd` in `ai_usage_ledger` for the day); when exceeded, the worker stops dequeuing new provider calls and new jobs queue (or are rejected) until reset — an **observability + safety** guard, configured by env, not a pricing change.
- **Kill switch:** `AI_RUNTIME_ENABLED=false` (env) → worker does not lease jobs; `POST /api/ai/jobs` returns `503 ai_runtime_disabled` (or still queues but nothing runs, per `AI-RUNTIME-KILL-SWITCH-1` decision). Per-user `isAiBlocked` already exists and is honored.
- **Admin override:** existing `block-ai`/`unblock-ai` admin endpoints remain the per-user control; a global pause is the kill switch.
- **Behavior when a limit is exceeded:** balance → `402` at enqueue; per-job ceiling → `400`; global budget guard → jobs queue/`503`; concurrency → jobs wait in `queued`. Never silently charge or silently drop.

---

## 8 (§7 of brief). Idempotency & retries

- **Idempotency key:** `idempotencyKey = client-supplied OR sha256(userId + ':' + taskType + ':' + inputHash)`; `@unique` on `ai_jobs.idempotencyKey`. A duplicate enqueue returns the existing job (`409`/`200` with the original `jobId`) — **at-least-once enqueue, exactly-once execution**.
- **Retryable vs non-retryable:**
  - Retryable: `provider_timeout`, `provider_5xx`, `network_error`, `gateway_unavailable`.
  - Terminal (no retry): `insufficient_credits`, `ai_blocked`, `invalid_input`, `schema_invalid` (after the configured schema-retry budget), `cancelled`.
- **Backoff:** per-taskType `backoffStrategy` ('exponential' default) with base + cap (e.g. 2 s, 8 s, 30 s; jitter); `availableAt = now + backoff` gates re-lease.
- **Max attempts:** per-taskType `maxAttempts` (e.g. 3 for provider calls). Each attempt is an `ai_job_attempts` row.
- **Duplicate job handling:** the unique idempotency key + transactional enqueue prevents two identical concurrent enqueues from creating two jobs.
- **Provider timeout handling:** the existing 25 s `AbortSignal.timeout` becomes the attempt timeout; a timeout is a retryable `provider_timeout` attempt.
- **Network / gateway error handling:** retryable; respects the same backoff.
- **EU Gateway error handling:** HMAC stays identical; a 401/timeout from the gateway is a retryable transport error (not a charge); never log the signature/secret.
- **Exactly-once vs at-least-once:** **at-least-once execution attempts, exactly-once charge** (guarded by `chargedLedgerId`). The provider call itself is not transactional, so a successful provider response whose charge write fails leaves a chargeable-but-uncharged success — handled exactly like the current sync path's `coins_spend_failed` warning: the job is `succeeded`, charge is reconciled on a follow-up sweep using `chargedLedgerId IS NULL AND status='succeeded'`.

---

## 9 (§8 of brief). Observability

- **Structured logs:** every job transition logs `{ jobId, userId(hashed?), taskType, status, attemptNo, durationMs, errorClass }` via the existing `logger`. No prompt bodies, no PII, no tokens.
- **Correlation IDs:** `jobId` is the primary correlation id; carry it through worker logs and into the ledger row (`relatedEntityId`). If the EU gateway returns a `providerRequestId`, store it on the attempt for support.
- **Metrics to track (logged counters / future `/metrics`):** queue depth, oldest-queued age, in-flight count, attempts/job, success rate, retry rate, terminal-failure rate by `errorClass`, provider p95 latency, daily provider-cost sum vs budget.
- **Admin dashboard fields:** queue depth, stuck/`running`-too-long jobs (lease expired), retry storms (high retry rate), failure breakdown by `errorClass`, per-user job counts.
- **Alert triggers (later):** queue depth or oldest-queued age over threshold; terminal-failure rate spike; provider-budget guard tripped; worker heartbeat missing.
- **Do NOT log:** raw prompts / lead text (PII), provider secrets / `ANTHROPIC_API_KEY` / `AI_GATEWAY_SHARED_SECRET`, HMAC signatures, full provider payloads (store only sanitized/required fields), user passwords/tokens. (Consistent with existing BL-211 §6/§8 + security-hardening pins and the current `claude.service` which already avoids logging the body.)

---

## 10 (§9 of brief). Security / privacy (planning only)

- **Prompt-data boundaries:** lead text contains PII (names, phones). The job's stored `inputRef` must be either (a) sanitized/minimized, or (b) a reference to data already stored under the user's tenant (e.g. the conversation), not a second uncontrolled copy. Decide in `AI-RUNTIME-SCHEMA-1`.
- **PII handling / what is stored / redaction:** store `inputHash` (for idempotency) always; store raw input only if necessary and only under tenant ownership; redact phones/emails in any log line; results stored sanitized.
- **Tenant ownership checks:** every `GET/DELETE /api/ai/jobs/:id` checks `job.userId === req.userId` (mirrors the ownership pattern proven under load in AUTH-ENABLED-CRM-LOAD-TEST-1). Admin endpoints behind `isAdminMiddleware`.
- **Admin access boundaries:** admin can list/inspect/retry jobs but the result payloads shown to admin should be sanitized (no full PII dumps beyond what AI Finance already exposes).
- **Token/secret handling:** unchanged — `AI_GATEWAY_SHARED_SECRET` / `ANTHROPIC_API_KEY` stay server-only; never in jobs, logs, or API responses.
- **EU Gateway HMAC compatibility:** the worker reuses `computeGatewaySignature` (sha256(timestamp + "." + body)) byte-for-byte; `gateway-signing.test` (31 cross-side tests) must stay green; no change to the gateway.
- **Data retention:** define a TTL/cleanup for terminal `ai_jobs` + `ai_job_attempts` (e.g. purge after N days; ledger rows are retained per finance policy). Cleanup is a scheduled job (reuse the `scheduler.service` pattern from BL-195), added in a later block.

---

## 11 (§10 of brief). Rollback plan

- **Feature flag:** `AI_RUNTIME_ENABLED` (default `false` until rollout). When false: no worker leasing; job-create endpoint disabled or returns `503`. The **existing sync `lead_parsing` path is completely independent** of the flag and keeps working.
- **Kill switch:** flip `AI_RUNTIME_ENABLED=false` on Coolify → redeploy (or hot-read at poll boundary) → worker stops dequeuing; in-flight attempts finish or are abandoned at the next boundary; queued jobs simply wait.
- **Disable worker / drain queue:** worker stops leasing; queued jobs remain durable in `ai_jobs` for later processing or admin cancellation; no data loss.
- **Pause new jobs:** job-create endpoint gate (`503`) while the worker drains.
- **Preserve ledger consistency:** because charging is "on success only + `chargedLedgerId` latch," pausing/rolling back never produces an orphan charge; un-run jobs were never charged.
- **Revert migration strategy:** the `ai_jobs`/`ai_job_attempts` tables are additive and unreferenced by existing code paths; a rollback can leave the (empty/unused) tables in place safely, or a dedicated down-migration drops them. **No existing table is altered**, so the sync AI path is unaffected by any AI-Runtime migration.
- **Keep sync endpoint working:** `lead_parsing` via `parseIntakeMessage` remains the supported path throughout; AI Runtime is additive until `AI-RUNTIME-UNIFIED-INTERFACE-1` *optionally* routes it through `runAiTask` (still owner-gated, still reversible).

---

## 12 (§11 of brief). Implementation sequence (future, each owner-gated)

> Each block is small, tests-first where it touches code, and updates the BL-211 architecture guard **intentionally** for the surface it introduces (the guard currently pins these absent).

| Block | Goal | Files likely affected | Risks | Tests required | Deploy notes | Rollback notes |
|---|---|---|---|---|---|---|
| **AI-RUNTIME-SCHEMA-1** | Additive `ai_jobs` + `ai_job_attempts` Prisma models + one migration | `prisma/schema.prisma`, new migration | migration on prod (owner-gated); index choices | migration applies cleanly; contract test for new models; existing 1506 stay green | additive migration; run `migrate deploy` on prod after merge | tables additive + unused → safe to leave; or drop in down-migration |
| **AI-RUNTIME-QUEUE-ADAPTER-1** | Storage-agnostic adapter (`enqueueAiJob`/`getAiTaskStatus`/`cancelAiJob`) over `ai_jobs` (Option B), interface ready for Option C later | `backend/src/ai/queue/*` (new dir) | SKIP-LOCKED correctness; idempotency uniqueness | unit tests for enqueue/idempotency/dedup; update BL-211 §7 guard to allow the new dir | none (no worker yet) | revert dir; guard revert |
| **AI-RUNTIME-WORKER-SKELETON-1** | In-process poller (env-gated, default off) that leases + transitions jobs; **no provider call yet** (echo/no-op task) | `backend/src/ai/worker/*`, `app.ts` boot wire (guarded) | competing CPU with HTTP; lease/reclaim correctness | worker lease/heartbeat/reclaim tests; `AI_RUNTIME_ENABLED=false` default pinned | deploy with flag off | flag off = inert |
| **AI-RUNTIME-JOB-API-1** | `POST /api/ai/jobs`, `GET /api/ai/jobs[/:id]`, `DELETE /api/ai/jobs/:id` (thin controllers → service) | `routes/ai.routes.ts`, `controllers/ai.controller.ts`, `validators/*` | ownership checks; rate-limit; envelope consistency | contract tests (ownership, 402/403/409/429, envelopes); no direct AI import in controller (BL-211 §8) | flag-gated | endpoints 503 when flag off |
| **AI-RUNTIME-LEDGER-INTEGRATION-1** | Worker charges via `spendAiCredits` on success with `relatedEntityId=jobId` + `chargedLedgerId` latch; wire `parseLeadText` as the first real task | worker, `ai-credits.service` callers (no policy change) | double-charge; partial-response handling | charge-once tests; no-charge-on-fail tests; reconciliation sweep test; **ai-ledger.contract stays green** | flag-gated rollout to a test user first | latch guarantees no orphan charge |
| **AI-RUNTIME-ADMIN-VISIBILITY-1** | Admin jobs list + retry + queue-health, joined to ledger by `relatedEntityId` | `adminAiFinance.service`/new admin AI service, `admin.routes.ts`, `admin.controller.ts` | admin data exposure (sanitize) | admin auth + sanitization tests | additive | additive |
| **AI-RUNTIME-FRONTEND-STATUS-1** | Frontend job-status polling UI (processing/queued/failed), opt-in per taskType | `frontend/src/**` (new feature) | bundle size; UX | frontend source-scan guard (per FRONTEND-ARCHITECTURE-GUARD pattern) | additive lazy route | feature-flag UI |
| **AI-RUNTIME-LOAD-SMOKE-1** | Auth-enabled k6 scenario exercising `POST /api/ai/jobs` + status polling against staging (echo task, **no real provider**), reuse bearer + `LOAD_TEST_BYPASS_IPS` | `load-tests/k6/scenarios/*`, harness contract test | provider cost if not echo; rate-limit interaction | harness contract test update; report | staging only; bearer mode; no real provider | flag off |
| **AI-RUNTIME-KILL-SWITCH-1** | Formalize `AI_RUNTIME_ENABLED` global flag + per-user `isAiBlocked` interplay + `503` semantics + provider-budget guard | worker, job-create, config | flag precedence clarity | flag-state tests | env doc update | flip flag |
| **AI-RUNTIME-DOCS-1** | Update `comisio-backend-architecture.md` + developer handbook with the AI Runtime section; finalize ADR | docs only | none | n/a | n/a | n/a |

Suggested order: **SCHEMA-1 → QUEUE-ADAPTER-1 → WORKER-SKELETON-1 → JOB-API-1 → LEDGER-INTEGRATION-1 → ADMIN-VISIBILITY-1 → KILL-SWITCH-1 → LOAD-SMOKE-1 → FRONTEND-STATUS-1 → DOCS-1.** (KILL-SWITCH can move earlier if owner wants the flag in place before any real charge.)

---

## 13 (§12 of brief). Explicit non-goals (this block and a reminder for the series)

- ❌ No real Avito operations (Avito has no AI path; reaffirmed excluded).
- ❌ No provider-call changes yet (`parseLeadText` / EU gateway / HMAC untouched in this planning block).
- ❌ No production rollout of AI Runtime.
- ❌ No schema changes in this block (proposed models only; migration is `AI-RUNTIME-SCHEMA-1`).
- ❌ No worker implementation in this block.
- ❌ No AI prompt redesign in this block (the lead-parsing prompt stays as-is).
- ❌ No Telegram AI runtime change in this block (and not in any early block unless explicitly owner-approved later — `lead_parsing` stays sync by default).
- ❌ No Redis / Arq / BullMQ install. No `workers/` runtime started.
- ❌ No AI ledger implementation change (jobs *use* `spendAiCredits`/`refundAiCredits`; they do not reimplement charging).
- ❌ No security-phase work (token encryption at rest etc. remain separately deferred).

### Related follow-up (owner note 2026-06-09) — AI page bars / summaries

`AiInsight` / `AiSummary` surfaces (InsightBanner, dashboard AI strips, etc.) are **out of scope for the core AI Runtime sequence** and get a **dedicated follow-up block `AI-INSIGHTS-LAZY-CACHED-1` (BL-198k)**. Required properties when they are built: **lazy** (never auto-run on page load), **explicit** (user-triggered only), **cached** (repeat views reuse a stored result — no re-charge for the same input), **charge-on-success only**. Implementation route: through `runAiTask` + `ai_jobs` once the adapter/worker exist; cache via `idempotencyKey` (`sha256(userId+taskType+inputHash)`) + the existing `result` JSON + the `chargedLedgerId` latch so a cached summary never double-charges. **Do NOT** auto-trigger AI on render; **do NOT** charge on a cache hit.

---

## 14. Owner decisions (answered 2026-06-09)

| # | Decision | Owner answer (2026-06-09) |
|---|---|---|
| 1 | Primary / fallback architecture | ✅ **Accepted: Option B primary** (DB-backed `ai_jobs` queue + in-process SKIP-LOCKED worker); **Option C fallback** (Redis/BullMQ behind the same adapter interface, later). |
| 2 | First async taskType | ✅ **`weekly_report`** is the first async-job candidate. **`lead_parsing` stays synchronous** for now (no Telegram UX change). |
| 3 | Reservation model | ⏳ MVP = **charge-on-success-only** (no reservation) — implicitly accepted by accepting the plan; revisit only if `weekly_report` cost warrants a pre-reservation. To be confirmed in `AI-RUNTIME-LEDGER-INTEGRATION-1`. |
| 4 | Input storage / PII | ⏳ Decide in `AI-RUNTIME-SCHEMA-1`: `weekly_report` input is derived from the user's own CRM data (already tenant-owned), so store a **reference/minimal params**, not a second PII copy. |
| 5 | Kill-switch timing | ⏳ Land `AI_RUNTIME_ENABLED` (default off) early — recommended **before** the first real charge (KILL-SWITCH-1 can move ahead of LEDGER-INTEGRATION-1). To confirm at SCHEMA-1. |
| 6 | Retention | ⏳ Default purge window for terminal jobs/attempts — propose at `AI-RUNTIME-SCHEMA-1` (e.g. 30 days), owner to confirm. |

**Status:** decisions 1–2 locked; 3–6 carried into `AI-RUNTIME-SCHEMA-1` for confirmation. AI Runtime implementation remains **owner-gated** per block.

**First-async-task note (`weekly_report`):** cost = 5 coins (`ACTION_CREDIT_COSTS.weekly_report`), currently unimplemented, derived from the user's own CRM data (clients/deals/tasks/analytics — the exact read paths validated under load in AUTH-ENABLED-CRM-LOAD-TEST-1). Being a heavier, non-interactive, batch-style task makes it the ideal first async job: it benefits most from background execution and has no Telegram-UX latency expectation.

---

## Update log

- **2026-06-09** — plan created (BL-198, planning-only). Primary architecture = DB-backed `ai_jobs` queue + in-process SKIP-LOCKED worker; fallback = Redis/BullMQ behind the same adapter. 10-block implementation sequence defined (AI-RUNTIME-SCHEMA-1 … AI-RUNTIME-DOCS-1), each owner-gated. 0 runtime/schema/dependency changes. Gates the first implementation block, `AI-RUNTIME-SCHEMA-1`.
- **2026-06-09 (owner decisions)** — §14 answered: **Option B accepted as primary, Option C as fallback**; **`lead_parsing` stays synchronous**; **`weekly_report` = first async taskType candidate**; AI Runtime implementation remains owner-gated; next block = **AI-RUNTIME-SCHEMA-1 / BL-198a**. Decisions 3–6 (reservation / input-PII / kill-switch timing / retention) carried into SCHEMA-1 for confirmation.
- **2026-06-10 (AI-PROVIDER-COST-LEDGER-1 done — provider budget guard made dollar-accurate)** — closes the KILL-SWITCH-1 caveat: real provider cost is now persisted on the AI usage ledger and feeds the budget guard. `requestClaudeJson` already returned `providerCostUsd`/`providerCostRub`/tokens/model (computed from the existing `computeProviderCost` pricing) but the weekly_report runner **discarded** it via a narrowed deps return type. Now the runner **captures** provider usage/cost and attaches it to its success result as `providerUsage: TaskProviderUsage`; the worker **forwards** it (`chargeOnSuccess(jobId, providerUsage)`) to the post-success finalizer; `chargeAiJobOnSuccess({ jobId, providerCostUsd, providerCostRub, model, inputTokens, outputTokens, durationMs })` threads it into the **single existing** `spendAiCredits` call, which already persists `providerCostUsd` on the `ai_usage_ledger` row. The safety guard's `getProviderSpendCents` sums that column → **real weekly_report spend now feeds the daily/monthly limits (dollar-accurate)**. **`providerCostUsd` is INFRASTRUCTURE cost metadata, NOT the user credit charge** — credits remain product pricing (weekly_report = 5). **Exactly-once preserved** — cost rides the one charge-path spend; `already_charged` / crash-recovery / latch-lost never re-spend → never double-count cost; **echo stays non-billable** (no ledger row, no cost); failed/cancelled/budget-blocked jobs → no charge, no cost. **No schema/migration/deps change** — the `providerCostUsd` Decimal column + `SpendOptions.providerCostUsd` already existed. BL-211 §7d strengthened (worker forwards `providerCostUsd` into the finalizer but never touches `aiUsageLedger`; billing remains the sole charge site). Tests: billing cost-threading + null-cost-still-charges + already-charged-no-recount + echo-no-cost + source-scan (cost inside the `deps.spendAiCredits` options, no new ledger write site); runner emits `providerUsage` (real + null-on-minimal-transport); worker forwards usage (echo forwards none); **new end-to-end safety test** wiring real billing → ledger → guard: two charged $6 weekly_reports accumulate $12 and the guard then blocks at the $10 daily limit. backend 1737 → 1745/1745; backend tsc clean; frontend build clean; gateway 31/31; `git diff --check` clean; no secrets; 0 deps; `lead_parsing` synchronous. **Tiny real weekly_report provider smoke (1–3 jobs) remains owner-gated.** Next (owner): FRONTEND-STATUS-1 or the owner-gated smoke.
- **2026-06-10 (KILL-SWITCH-1 / BL-198g done — formal AI safety rail before the real provider smoke)** — centralizes the AI Runtime safety model + adds the missing piece: a **provider budget guard** immediately before the real provider call. **NEW `services/ai-runtime/safety.ts`** — re-exports the gates (`isAiRuntimeEnabled`/`isAiRuntimeWorkerEnabled`, single source = worker-config); **pure** `readProviderBudgetConfig(env)` + `evaluateProviderBudget(config, spend)` (disabled / ok / daily_exceeded / monthly_exceeded / spend_unknown→fail-closed-blocks-or-fail-open-allows); **DI** `createAiRuntimeSafety` → `getProviderSpendCents` (sums `ai_usage_ledger.providerCostUsd` for day+month → cents; query error → null), `assertProviderBudgetAvailable` (throws `AiProviderBudgetExceededError` when enabled + unavailable), `getAiRuntimeSafetyStatus` (admin snapshot — flags/limits/spend, **no secrets**), `assertCanCreateAiJob` (→ billing pre-flight: user AI-block 403 + credits 402, no charge/provider). **Env** (default OFF, documented in `.env.example`): `AI_PROVIDER_BUDGET_ENABLED`, `AI_PROVIDER_DAILY/MONTHLY_SPEND_LIMIT_CENTS`, `AI_PROVIDER_FAIL_CLOSED` (default true). **Provider budget guard wired into the weekly_report runner IMMEDIATELY before `requestClaudeJson`** (a job may be queued before the budget is exhausted, so the guard sits at the runner, not only the controller). On block: terminal `AI_PROVIDER_BUDGET_EXCEEDED`, **no provider call, no charge, no READY insight**. The runner now also **marks the dashboard insight FAILED** on every failure path (budget/provider/invalid/context) so the widget reflects FAILED instead of a stuck GENERATING. **No schema change** — reuses the existing `providerCostUsd` Decimal column. **Behaviors centralized/confirmed:** runtime off → `POST /api/ai/jobs` 503 (existing route gate) + **admin retry 503** (NEW; cancel stays allowed since it prevents work) + dashboard Generate disabled + cached read still works + admin reads still work; worker off → no processing/provider; `isAiBlocked` → 403; insufficient credits → 402. **Admin safety visibility:** queue-health + `AdminAiRuntimeSection` now expose `runtimeEnabled`/`workerEnabled`/`providerBudget{guardEnabled,available,reason,failClosed,daily/monthlyLimitCents,daily/monthlySpentCents}` as badges. **Dashboard:** widget shows "AI-отчёты временно отключены администратором" + disables Generate when runtime off; budget-exceeded job → FAILED → "Кредиты не списаны". BL-211 NEW §7f assertion (the runner CALLS the budget guard before the provider call). NEW `ai-runtime-safety.test.ts` (~16 pure+DI) + runner budget-block test (provider not called, insight FAILED, no upsert) + admin queue-health budget field + admin retry-503 source-scan + dashboard runtime-off assertions. backend 1719 → 1737/1737; frontend build clean; gateway 31/31; predeploy ✅; 0 deps; no schema/migration change; `lead_parsing` synchronous. **Caveat:** ai_job charges don't yet write `providerCostUsd` to the ledger (the charge finalizer doesn't pass it), so the guard's *effective* weekly_report spend is currently 0 — the rail is fully in place, fail-closed, and correctly positioned; wiring the runner's provider cost into the charge is a small follow-up that makes it dollar-accurate. **Tiny real weekly_report provider smoke remains owner-gated.** Next (owner): FRONTEND-STATUS-1 or the cost-recording follow-up.
- **2026-06-10 (ADMIN-VISIBILITY-1 / BL-198f done — admin AI queue observability/control)** — the first admin operational surface for the AI Runtime. **Backend:** NEW `services/adminAiRuntime.service.ts` (DI factory + pure helpers: `buildAdminAiJobsWhere`, `deriveIsStuck`, `canRetryJob`/`canCancelJob`, `toAdminAiJobDto`, `clampPageSize`; DB fns `listAiJobs`/`getAiJobDetail`/`getQueueHealth`/`cancelAiJobAdmin`/`requeueFailedAiJob`) + `controllers/admin-ai.controller.ts` + 5 routes under `isAdminMiddleware`: `GET /api/admin/ai/jobs` (filters: status/taskType/userId/from-to/hasCharge/hasInsight/failedOnly/stuckOnly + page/pageSize), `GET .../jobs/:id` (attempts timeline + safe ledger/insight linkage), `GET .../queue-health` (counts by status/taskType, stuck RUNNING, failed-24h, charged, latest errorCodes, runtimeEnabled/workerEnabled), `POST .../jobs/:id/retry`, `POST .../jobs/:id/cancel`. **Safe DTO**: scalars + derived (isStuck/canRetry/canCancel/hasCharge/durationMs/hasInsight) ONLY — never the raw `payload`/`result`, `inputHash`/`idempotencyKey`/`lockedBy`/`leasedUntil`/`sourceHash`/full `chargedLedgerId` (only `chargedLedgerIdShort`); a `SAFE_JOB_SELECT` whitelist enforces this at the query. Attempts expose provider name + timing + token count + safe error (no `providerRequestId`/raw response). **Controls:** cancel reuses the adapter `cancelAiJob({jobId})` (admin, no ownership check); **retry is a guarded RE-QUEUE** — only `FAILED`/`EXPIRED` AND `chargedLedgerId == null` may be re-queued to `QUEUED` (attempts reset, lease/error cleared), re-entering the normal worker → billing path (so a weekly_report retry still charges exactly-once only on the next success; a charged/running/succeeded job is rejected 409). The read paths + both controls call **no provider, no charge, no enqueue-new-job**. **Frontend:** NEW `features/admin/AdminAiRuntimeSection.tsx` (queue-health cards + jobs table + filters + a detail drawer with the attempts timeline + ledger/insight linkage + retry/cancel via `ConfirmDialog` — the app's sanctioned confirm, never native; indigo/token-disciplined, no raw `blue-`) wired into `AdminPage` as the "AI Runtime" nav section; **read-only on render** (loads health + jobs only). `api/admin.ts` extended with the 5 endpoints + DTO types. BL-211 NEW §8d (admin AI controller + service make no provider/charge/enqueue call) + NEW `admin-ai-runtime.contract.test.ts` (~16: pure helpers, DI service incl. retry guards/charged-rejection/cancel-delegation, authz behind isAdminMiddleware, safe-DTO, no-provider, frontend read-only + ConfirmDialog). backend 1702 → 1719/1719; frontend build clean; gateway 31/31; predeploy ✅; 0 deps; no schema/migration change; `lead_parsing` synchronous. Next (owner): KILL-SWITCH-1 or FRONTEND-STATUS-1.
- **2026-06-10 (DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1 / BL-198n done — first user-facing AI surface)** — a cached weekly_report widget on the dashboard over the BL-198k/l foundation. **Backend:** NEW `controllers/ai-insights.controller.ts` + `GET /api/ai/insights/dashboard/weekly-report` — authed, **NOT runtime-gated** (a cache read is always safe; shows the last report even when the runtime is off), reads only via `getAiInsightReadState`, returns the safe `AiInsightDto` + `runtimeEnabled`, and **never enqueues/charges/calls a provider**. `createJob` marks the insight GENERATING on a `weekly_report` enqueue (best-effort, persistent state; no charge/provider). **Frontend:** NEW `WeeklyReportWidget.tsx` — MISSING/GENERATING/READY/STALE/FAILED/DISABLED; **render is read-only (never generates/charges)**; explicit Generate/Refresh → `POST /api/ai/jobs` weekly_report (gated + billed on success) → bounded job polling (MAX_POLLS, unmount-safe) → re-read cache; one job per click (guard + per-click idempotencyKey); 5-credit cost; 402/403/503 mapping; FAILED says "Кредиты не списаны"; READY is dated + AI-labelled. **Old AI bar:** the "AI · что важно" command strip was a non-AI computed heuristic mislabelled as AI → **relabelled "Сводка · что важно"** (honest; the genuine AI surface is the new widget). Guard: §8 auto-covers the new controller; NEW §8c pins it read-only; `ai-icon-consistency` updated; NEW `dashboard-weekly-report-widget.contract.test.ts`. No frontend/read-path provider call, no controller ledger write, no second sync-Claude endpoint, no schema change, 0 deps; `lead_parsing` synchronous. backend 1691 → 1702/1702; frontend build clean; gateway 31/31; predeploy ✅. Generation needs both gates ON. Next (owner): ADMIN-VISIBILITY-1 or KILL-SWITCH-1.
- **2026-06-10 (AI-RUNTIME-LOAD-SMOKE-1 / BL-198h — script + runbook done; execution owner-gated)** — a controlled, provider-free AI Runtime engine smoke. **NEW `load-tests/k6/ai-runtime-smoke.js`** (profile: a functional phase at 2 VUs/1 min + a bounded concurrency phase ramping to 15 VUs/3 min) + **`load-tests/k6/scenarios/ai-runtime-echo.js`** (create echo job / bounded poll to terminal / idempotency dedupe / list, with custom metrics `ai_smoke_5xx`, `ai_smoke_runtime_disabled`, `ai_smoke_unexpected`, `ai_smoke_rate_limited`, `ai_smoke_deduped`). **ECHO-ONLY** (`worker_skeleton_echo`) — provider-free and charge-free; it **never enqueues `weekly_report`** (the billable provider task). Reuses the existing k6 harness (`config.js` production-refusal + `requireNotProductionForWrites()`, `utils/auth.js` env-only token, `utils/http.js` — no creds/tokens logged or hardcoded). Thresholds **hard-fail on any 5xx, any 503 (`AI_RUNTIME_DISABLED` — both gates must be ON), and any unexpected 4xx**; the create-job limiter's 429s (BL-198d: 30/15min/IP, no bypass) are EXPECTED and tracked, not failures. **NEW runbook `ai-workspace/qa/ai-runtime-load-smoke-1-runbook.md`** — prerequisites (both migrations applied; both gates on; `ALLOW_STAGING_WRITES`; env-only token; optional `LOAD_TEST_BYPASS_IPS`), run command (secrets sourced from outside the repo), success criteria, post-smoke **DB verification SQL** (echo jobs SUCCEEDED, no stuck RUNNING past lease, `chargedLedgerId` null for echo, **no `ai_usage_ledger` rows correlated to echo jobs**, no echo `ai_insights`), cleanup (unset gates + `LOAD_TEST_BYPASS_IPS`, rotate token), and a **doc-only / owner-approval-only** tiny `weekly_report` provider smoke (1–3 jobs, charge acknowledged). Harness contract guard **§8** added (echo-only, never `'weekly_report'` literal, write-gated via `requireNotProductionForWrites`, no provider/EU-gateway/charge reference, no hardcoded creds) and the two new files added to the harness `REQUIRED_FILES`. `k6 inspect` validates the profile parses; backend 1680 → 1691/1691; gateway 31/31; builds clean; predeploy ✅; no backend `src`/schema/deps change. **Execution status: NOT YET RUN — blocked on owner env** (no running backend with both gates enabled, no auth token, no migrated DB in the agent environment); per the block's honesty rule, no metrics are fabricated — the owner runs it on staging/local and fills runbook §9. Next (owner choice): dashboard cached AI widget, or ADMIN-VISIBILITY-1.
- **2026-06-10 (AI-RUNTIME-WORKER-BOOT-WIRING-1 / BL-198m done — worker wired into backend boot; DEFAULT-OFF)** — the first intentional AI-Runtime backend-boot integration; `app.ts` had been deliberately untouched across BL-198a–l. **`app.ts` is the real entrypoint** (it owns `app.listen()` + the SIGTERM/SIGINT `shutdown()` handler + `server.close()`; there is no separate `server.ts`), so the wiring lands there per the existing convention (alongside the existing side-effect `import './scheduler'`). **Startup:** after `app.listen` + `keepAliveTimeout`, `maybeStartAiRuntimeWorker()` is called inside a defensive `try/catch` so a worker startup problem can never break HTTP boot. **Shutdown:** `stopAiRuntimeWorker()` is called at the top of `shutdown(signal)` (before `server.close`) — it clears the worker's `unref`'d poll interval and is a no-op when the worker never started. **Default-off preserved:** `maybeStartAiRuntimeWorker()` self-gates — it starts the worker ONLY when BOTH `AI_RUNTIME_ENABLED` and `AI_RUNTIME_WORKER_ENABLED` are truthy; otherwise it logs the disabled state and returns null (no polling / no claim / no provider call / no charge). **No env values were changed** (every gate stays unset/false), `worker-config` defaults are untouched, and queued `weekly_report` jobs will run automatically ONLY once both gates are enabled (and after both AI-Runtime migrations are applied on that env). The boot layer holds NO provider/charge logic — the provider call stays in the weekly_report runner and charging stays in billing. BL-211 **NEW §7g**: `app.ts` wires `maybeStartAiRuntimeWorker()` + `stopAiRuntimeWorker()` (the only place this is allowed) AND the boot file imports no provider/`claude.service`, calls no `spendAiCredits`/`refundAiCredits`/`chargeAiJobOnSuccess`/`maybeChargeAiJobOnSuccess`/`createAiRuntimeWorker`/`runOneAiRuntimeTick`/`startAiRuntimeWorker`, makes no `fetch`/gateway call, and runs no direct `setInterval`/`while(true)` (the worker owns its interval). Existing worker tests already lock the default-off behaviour (both gates required; disabled → inert; `maybeStart` → null). +2 guard tests; backend 1678 → 1680/1680; gateway 31/31; builds clean; predeploy ✅; **only `app.ts` + the architecture-guard test changed**; no schema/migration/deps/frontend change; `lead_parsing` synchronous; AI Runtime still default-off. Next (owner choice): AI Runtime load smoke, or the dashboard cached AI widget (generate/refresh API + frontend bar).
- **2026-06-10 (AI-RUNTIME-WEEKLY-REPORT-RUNNER-1 / BL-198l done — first real async AI task; provider isolated; charge-on-success)** — the first real task wires the whole foundation end-to-end: AI job → worker dispatch → weekly_report runner → provider call → `ai_insights` cache write → job success → charge-once. **NEW `backend/src/services/ai-runtime/tasks/weekly-report-runner.ts`** — the ONLY new provider-call carve-out. It builds a bounded, PII-free CRM context (**COUNT aggregates only**: clients created/updated, tasks created/completed/overdue, properties created/updated, deals created/closed, showings scheduled, over a default-7-day range capped at 92), builds a structured-JSON prompt, calls **`requestClaudeJson`** — a generic transport ADDED to `claude.service` that reuses the existing EU-gateway/HMAC/model-router/cost path (`computeGatewaySignature`/`resolveModel`/`computeProviderCost`/`logAiCall`) so no client logic is duplicated and **`parseLeadText` is byte-for-byte untouched** — then parses/sanitizes the JSON (invalid output → retryable failure, no charge) and caches the result READY into `ai_insights` (`upsertAiInsightFromSucceededJob`, scope `dashboard`/`weekly_report`, `generatedByJobId`). **Worker dispatch** (`worker-skeleton.ts`): routes `weekly_report` → the INJECTED runner and, only AFTER `markJobSucceeded`, runs the post-success charge finalizer `maybeChargeAiJobOnSuccess` (exactly-once via the BL-198e `chargedLedgerId` latch; non-billable echo is skipped; any failure/cancel/expired never charges). The runner + charge are INJECTED (defaults = none), so the worker stays echo-only/no-charge when not provided — BL-198c's skeleton tests are unchanged. **Job API:** `weekly_report` added to the allow-list; the controller runs `checkAiJobBillingPreflight` BEFORE enqueue (blocked → 403, insufficient → 402; no charge in pre-flight); it remains `AI_RUNTIME_ENABLED`-gated and explicit-only (no page-load path enqueues it). **No app.ts / worker-boot wiring, no auto-start, no frontend, no schema/migration change, 0 deps; AI Runtime stays default-off.** BL-211 guard: §7b carves the runner out of the dir-wide claude.service-import ban (keeping fetch/gateway/SDK bans even there — the runner delegates); §7d now lets the worker call the billing finalizer (but never spend/refund directly or set the latch); **NEW §7f** — the runner is the sole provider site, calls no charge/spend/latch, makes no direct fetch/gateway call, and uses count() aggregates only (no findMany / `.notes` / `.phone` / `.email` / `.fullName`). +15 tests (`ai-runtime-weekly-report.test.ts` — runner DI with a fake provider + fake counts + fake insight cache: provider-called-once + insight cached / provider-fail → retryable, no insight / invalid-output → no insight / prompt carries counts only; worker: weekly_report success → charge finalizer once, failure → never charges, no-runner → unsupported, echo unchanged; + controller preflight contract; updated BL-198c/d/e tests). Backend 1663 → 1678/1678; gateway 31/31; builds clean; predeploy ✅; **no real provider call in tests** (DI mocks); no secrets/prompts/keys logged; `lead_parsing` synchronous. Next (owner choice): worker boot wiring into app.ts (to actually run queued jobs), generate/refresh API + frontend AI bar, or AI Runtime load smoke.
- **2026-06-10 (AI-INSIGHTS-LAZY-CACHED-1 / BL-198k done — backend cache contract/schema foundation; service-only)** — locks the lazy/explicit/cached AI-insight contract in code + schema before any page AI bars or `weekly_report` reach users. **Additive schema:** `ai_insights` model + `AiInsightStatus` (GENERATING/READY/STALE/FAILED/INVALIDATED) and `AiInsightSource` (AI_GENERATED/SYSTEM/PLACEHOLDER) Prisma enums (closed state machines → enums, same rationale as AiJobStatus; **MISSING is a derived no-row state, not a DB status**), migration `20260610090000_add_ai_insights` (purely additive: 2 CREATE TYPE + 1 CREATE TABLE + indexes + per-scope unique + cascade FK; `AiUsageLedger` + `ai_jobs` untouched). `scopeType`/`insightType` stay String (evolving taxonomy validated in the service); `scopeId` is non-null with a `""` sentinel (= global scope) so `@@unique([userId, scopeType, scopeId, insightType])` is enforceable in Postgres (NULLs are distinct in a unique index); `generatedByJobId` is a plain String correlating to `ai_jobs.id` (no FK). **NEW `backend/src/services/ai-runtime/insights.ts`:** scope/type allow-lists, `computeInsightSourceHash` (sha256 of key-sorted canonical JSON of a caller-supplied context — no CRM scan here), `isInsightFresh`/`deriveReadState` (READY downgrades to STALE on a changed source hash or a past `staleAt`), safe `toAiInsightDto` (exposes state/isAiGenerated/isCached/isStale/canGenerate/canRefresh/generatedAt/generatedByJobId/summary+content-when-READY|STALE/safe-error-when-FAILED; **never** sourceHash or any lock/idempotency/charge internal), `buildPlaceholderInsightDto`/`buildSystemHintInsightDto` (**isAiGenerated=false**, source placeholder/system — non-AI hints are never labelled AI), and DI cache `createAiInsightCache` (`getAiInsightReadState`/`getCachedAiInsight`/`upsertAiInsightFromSucceededJob`/`markAiInsightGenerating`/`markAiInsightFailed`/`invalidateAiInsight`). **Contract enforced in code:** a page read returns a derived state and **never enqueues a job, never calls a provider, never charges** (the read path issues a single `findUnique`); a cache hit returns stored content and charges nothing; charging stays the explicit-generate + BL-198e billing concern (a later block). 2 new typed errors (invalid scope/type). **DEFERRED:** Generate/Refresh API, frontend AI bars, and `weekly_report` generation are separate later blocks — this block adds NO routes, NO frontend, NO worker wiring. BL-211 NEW §7e (insights read/cache only — no provider/EU-gateway/`fetch`, no ledger spend/refund/charge, no `enqueueAiJob`/worker boot; DTO non-leak). +27 tests (`ai-insights-schema.contract.test.ts` ~8 additive-schema/enum/index/unique; `ai-insights.test.ts` ~17 pure helpers + DI-fake read/cache incl. read-only-findUnique / READY+STALE-by-hash / staleAt / GENERATING / FAILED / upsert-from-job / invalidate / placeholder-not-AI / DTO-non-leak) + 2 §7e. Backend 1636 → 1663/1663; gateway 31/31; builds clean; predeploy ✅; **additive migration only**; 0 deps; `lead_parsing` synchronous; AI Runtime default-off. Next (owner choice): generate/refresh API + frontend AI bar, first `weekly_report` runner, or worker boot wiring.
- **2026-06-10 (AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e done — billing/ledger layer ONLY; no real task; no worker boot)** — reusable AI Runtime billing layer at `backend/src/services/ai-runtime/billing.ts`. **Pricing policy** (single source; reuses canonical `ACTION_CREDIT_COSTS`): `isAiJobBillable`/`getAiJobCreditCost` — `worker_skeleton_echo`=non-billable/0, `weekly_report`=billable/5, **default false** for unknown (an unrecognized taskType is never charged). **`checkAiJobBillingPreflight`** — charges nothing; non-billable passes WITHOUT a balance check; billable → existing `checkAiBalance`, mapping `ai_blocked`→`AiJobBillingBlockedError` (403-ready) and insufficient/no-account→`AiJobInsufficientCreditsError` (402-ready). **`chargeAiJobOnSuccess`** — **charge-on-success, exactly-once**: skips non-billable (no ledger, no latch); requires `SUCCEEDED` (else `AiJobBillingInvalidStateError`, so failed/cancelled/expired never charge); short-circuits if `chargedLedgerId` already set; crash-recovery finalizes the latch from a pre-existing `ai_job` usage row instead of re-charging; otherwise `spendAiCredits(relatedEntityType='ai_job', relatedEntityId=jobId)` (atomic; returns `ledgerId`) then guarded `updateMany(chargedLedgerId: null → ledgerId)`; if a concurrent charger won the latch, refunds the duplicate so the NET charge is exactly one. **`maybeChargeAiJobOnSuccess`** — best-effort wrapper that never throws. DI factory `createAiJobBilling(deps)` + default instance bound to the shared prisma + real ledger service. **`ai-credits.service` and `AiUsageLedger` schema are UNCHANGED** (the existing atomic `spendAiCredits` already returns the ledger id) — no second ledger, no duplicate charge logic, `ai-ledger.contract`/`adminAiFinance` tests stay green. **`billing.ts` is the SOLE AI-Runtime charge site**; the Job API, the worker, and the first real task (`parseLeadText`/`weekly_report`) are **NOT wired to it yet** (integration deferred, by owner decision). 4 new typed billing errors. BL-211 §7b carves `billing.ts` out of the dir-wide ledger ban; NEW §7d asserts billing is the only charge site, makes no provider/EU-gateway call, uses the guarded `chargedLedgerId: null` latch, and the worker/adapter don't call the charge functions. +26 tests (`ai-runtime-billing.test.ts` — pure pricing + DI-fake preflight/charge incl. exactly-once / repeat-no-double-charge / crash-recovery / concurrent-refund / non-SUCCEEDED-states / block+insufficient mapping + source-scan; + 3 §7d). Backend 1610 → 1636/1636; gateway 31/31; builds clean; predeploy ✅; 0 deps; **no schema/migration change**; `lead_parsing` synchronous; AI Runtime default-off. Note on atomicity: spend and the job latch are separate aggregates so they cannot share one transaction; the design guarantees **never double-charge** (guarded latch + existing-row recovery + refund-on-lost-race) — worst case on a mid-charge crash is a reconcilable under-charge (the usage row stays correlated via `relatedEntityId=jobId`). Next (owner choice): first real `weekly_report` runner, or worker boot wiring, or AI-INSIGHTS-LAZY-CACHED contract (BL-198k).
- **2026-06-10 (AI-RUNTIME-JOB-API-1 / BL-198d done — thin authenticated job API, runtime-gated)** — `POST /api/ai/jobs` (201 new / 200 deduped), `GET /api/ai/jobs`, `GET /api/ai/jobs/:id`, `DELETE /api/ai/jobs/:id` (cancel) — thin controllers over the BL-198b adapter (`enqueueAiJob`/`getAiTaskStatus`/`listUserAiJobs`/`cancelAiJob`). NEW `controllers/ai-jobs.controller.ts` + `validators/ai-jobs.validator.ts`; routes added to `ai.routes.ts` (mounted at `/api/ai`, inherits `authMiddleware`; **`app.ts` untouched**). **Every /jobs route gated by `requireAiRuntimeEnabled`**: unless `AI_RUNTIME_ENABLED` is truthy it returns **503 `AI_RUNTIME_DISABLED`** and the adapter is never called (no silent enqueue). taskType allow-list = **only `worker_skeleton_echo`** (Zod enum rejects `weekly_report`/unknown); payload ≤16 KB; idempotencyKey/priority/runAfter bounded. Ownership scoped to `req.userId`; cross-user/missing → 404 (indistinguishable). Conservative create-job limiter (30/15min) additive on the global 300; existing sync `/balance` ungated. Typed-error → HTTP: NotFound/Forbidden→404, AlreadyTerminal/InvalidTransition→409, validation→400 envelope. **No AI provider / EU-gateway / Anthropic / claude.service; no charge / ledger write / `chargedLedgerId`; no worker boot; no `weekly_report` logic; no frontend; 0 deps.** BL-211 **NEW §8b** (gate present, no provider/ledger/worker-boot in the API surface) + 2 route-coverage exceptions. +30 tests (`ai-jobs.validator.test.ts` ~15 unit incl. real Zod allow-list; `ai-jobs.contract.test.ts` ~12 — real gate behaviour 503/next + source-scan); backend 1580 → 1610/1610; `lead_parsing` synchronous. Next: **AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e** (charge-on-success + first real task + worker boot wiring).
- **2026-06-09 (AI-RUNTIME-WORKER-SKELETON-1 / BL-198c done — worker skeleton, inert by default)** — env-gated in-process worker skeleton at `backend/src/services/ai-runtime/` (`worker-config.ts` + `worker-skeleton.ts`). Needs BOTH `AI_RUNTIME_ENABLED` + `AI_RUNTIME_WORKER_ENABLED`; default-off. Lifecycle over the BL-198b adapter: `claimNextAiJob → createAiJobAttempt → executeClaimedAiJobSkeleton (pure echo of sanitized metadata; non-echo → `AI_TASK_UNSUPPORTED` terminal) → finishAiJobAttempt → markJobSucceeded|markJobFailedOrRetrying`. Stoppable gated `setInterval` + in-flight guard; `start/stop/maybeStartAiRuntimeWorker`. **No AI provider / EU-gateway / ledger write / credit charge / `chargedLedgerId`; no `weekly_report`/CRM logic; no public API; no frontend; no deps.** **Startup wiring DEFERRED** (`maybeStart` exposed, NOT wired into `app.ts`; no callers). BL-211 §7b/§7c guard updated narrowly (worker allowed a gated stoppable interval; provider/ledger/loop bans intact). +17 tests; backend 1563 → 1580/1580; `lead_parsing` synchronous; worker default-off. Next: **AI-RUNTIME-JOB-API-1 / BL-198d** then **AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e** (charge-on-success + first real task + boot wiring).
- **2026-06-09 (AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b done — adapter/service only)** — storage-agnostic AI job queue adapter at `backend/src/services/ai-runtime/` (Option B over `ai_jobs`/`ai_job_attempts`; `AiJobQueueAdapter` interface ready for the Option C swap). Functions: `enqueueAiJob` (idempotent), `getAiTaskStatus`/`listUserAiJobs` (ownership + safe DTOs), `cancelAiJob` (cooperative — no kill), `claimNextAiJob` (atomic guarded transaction; SKIP-LOCKED deferred to BL-198c), `markJobSucceeded`/`markJobFailedOrRetrying`/`markJobExpired`, attempt helpers. **Charge stays out** (`chargedLedgerId` null — BL-198e wires the latch). Pure policy helpers unit-tested; adapter shape source-scan-tested; **BL-211 §7 guard updated** (getAiTaskStatus allowed; new §7b enforces no provider/EU-gateway/ledger-write/worker-loop in the adapter). +37 tests; backend 1526 → 1563/1563; 0 deps/0 Redis/0 provider/0 ledger-write; `lead_parsing` synchronous; no callers yet. Next: **AI-RUNTIME-WORKER-SKELETON-1 / BL-198c** or **AI-RUNTIME-JOB-API-1 / BL-198d** (owner choice).
- **2026-06-09 (AI-RUNTIME-SCHEMA-1 / BL-198a done — schema foundation only)** — additive Prisma models `AiJob` (`ai_jobs`) + `AiJobAttempt` (`ai_job_attempts`) + enums `AiJobStatus` (7) / `AiJobAttemptStatus` (4) + migration `20260609103430_add_ai_runtime_jobs` (fully additive: `CREATE TYPE`×2 + `CREATE TABLE`×2 + indexes + 2 FKs; **no DROP, no ALTER on existing tables**). Ledger compatibility confirmed: `AiUsageLedger` **unchanged** (already has `relatedEntityType`/`relatedEntityId`); `chargedLedgerId` is a plain nullable `String` (no ledger relation). Charge-on-success-only + `chargedLedgerId` latch are schema-ready but **not wired** (no worker/API/provider/ledger runtime yet). NEW `backend/test/ai-runtime-schema.contract.test.ts` (+20 source-scan tests). Backend **1506 → 1526/1526**. **`lead_parsing` remains synchronous.** Next: **AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b**.
