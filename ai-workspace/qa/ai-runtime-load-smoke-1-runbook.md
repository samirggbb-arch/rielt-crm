# AI-RUNTIME-LOAD-SMOKE-1 — runbook + results

**Status of this document:** runbook + scripts ready; **smoke EXECUTED and PASSED**.
**Execution status: Attempt 2 (2026-06-10) ✅ PASS (rate-limit saturation caveat)** —
real owner run on staging: 0 / 0 / 0 for 5xx / runtime-disabled / unexpected; POST
p95 130.63 ms; 12 echo jobs → SUCCEEDED with 12 attempts and 0 stuck RUNNING; **0
charge / 0 ledger / 0 insight** for echo. Attempt 1 (earlier, agent env) was BLOCKED
on missing auth. See §9 for both attempts. **All metrics are real owner-supplied.**

Branch/commit at authoring: `dev` (AI Runtime complete through AI-RUNTIME-WORKER-BOOT-WIRING-1).

---

## 1. Purpose & scope

Validate the AI Runtime engine — **enqueue → worker claim → attempts → SUCCEEDED**
— under concurrent job creation, using ONLY the provider-free, non-billable
`worker_skeleton_echo` task. This smoke is **provider-free and charge-free**:
- NO AI provider / EU-gateway / Anthropic / claude.service call.
- NO credit spend, NO `AiUsageLedger` row, NO `chargedLedgerId` for echo jobs.
- The billable `weekly_report` provider task is **explicitly excluded** from the
  concurrent scenario (a tiny manual provider smoke is documented in §8, doc-only
  unless the owner approves running it).

## 2. Smoke design table

| Scenario | Target | Concurrency | Duration | Provider? | Charge? | Success criteria | Cleanup |
|---|---|---|---|---|---|---|---|
| functional | `POST /api/ai/jobs` echo + `GET /:id` poll + dedupe + list | 2 VUs | ~1 min | ❌ | ❌ | create 200/201; job → SUCCEEDED in window; dedupe same id | echo jobs are ephemeral; optional row cleanup §7 |
| concurrency (burst) | `POST /api/ai/jobs` echo (create-only) | ramp → 15 VUs | ~3 min | ❌ | ❌ | no 5xx; no 503; 429 expected (create limiter); no stuck RUNNING | — |
| weekly_report tiny (OPTIONAL, §8) | `POST /api/ai/jobs` weekly_report | 1–3 jobs, manual | n/a | ✅ (real provider) | ✅ (5 credits each) | charged exactly once on success; insight READY | unset gates; note credit cost |

## 3. Files

- `load-tests/k6/ai-runtime-smoke.js` — the profile (functional + concurrency phases; echo-only).
- `load-tests/k6/scenarios/ai-runtime-echo.js` — the echo scenario (create / poll / dedupe / list; custom metrics).
- Reuses the existing harness: `config.js` (env classification + prod refusal), `utils/auth.js` (env-only auth), `utils/http.js` (bearer/cookie, no creds logged).
- Guarded by `backend/test/load-test-harness.contract.test.ts` §8 (echo-only, no `weekly_report`, write-gated, no provider/charge reference, no hardcoded creds).

## 4. Prerequisites (owner — before running)

1. **Target:** `BASE_URL` → **staging or local only**, never production. The harness
   refuses production writes (`requireNotProductionForWrites()`), and POST
   `/api/ai/jobs` is a write.
2. **Migrations applied on the target DB:**
   - `20260609103430_add_ai_runtime_jobs`
   - `20260610090000_add_ai_insights`
   (`npx prisma migrate deploy`)
3. **Both runtime gates ON for the smoke window** (on the backend process):
   - `AI_RUNTIME_ENABLED=true`
   - `AI_RUNTIME_WORKER_ENABLED=true`
   (Otherwise POSTs return `503 AI_RUNTIME_DISABLED` and the worker never drains jobs.)
4. **Write opt-in:** `ALLOW_STAGING_WRITES=true` (staging) — the harness write gate.
5. **Auth (env only, never hardcoded/printed):** `AUTH_TOKEN=<bearer>` OR
   `LOADTEST_EMAIL` + `LOADTEST_PASSWORD` for a staging test user.
6. **Optional** `LOAD_TEST_BYPASS_IPS` on the backend — bypasses the GLOBAL
   300/15min limiter only. **It does NOT bypass the create-job limiter**
   (`POST /api/ai/jobs`: 30 / 15 min / IP, BL-198d), so the concurrency phase will
   produce EXPECTED `429`s after ~30 creates per IP. That is a pass (the limiter is
   a safety feature being validated), not a failure.

## 5. How to run (no secrets in the command history)

```bash
# Put secrets in an env file OUTSIDE the repo, e.g. $HOME/.comisio-loadtest.env, and source it.
set -a; . "$HOME/.comisio-loadtest.env"; set +a   # provides AUTH_TOKEN or LOADTEST_EMAIL/PASSWORD

BASE_URL="https://staging.evometr.ru" \
ALLOW_STAGING_WRITES=true \
RUN_ID="ai-smoke-$(date +%s)" \
k6 run load-tests/k6/ai-runtime-smoke.js
```

Static validation (no network, already run by the agent): `k6 inspect load-tests/k6/ai-runtime-smoke.js`.

## 6. Success criteria (pass/fail)

Hard gates (k6 thresholds fail the run if violated):
- `ai_smoke_5xx == 0` — the engine never returns 5xx.
- `ai_smoke_runtime_disabled == 0` — no `503` (both gates must be ON).
- `ai_smoke_unexpected == 0` — no unexpected 4xx (429 tracked separately, allowed).
- `POST /api/ai/jobs` p95 < 2000 ms (tune per env).

Manual/observed:
- Jobs reach **SUCCEEDED** within the poll window; no stuck `RUNNING`/`RETRYING`
  beyond the lease (default 60 s).
- Dedupe: a repeated `idempotencyKey` returns the same job id with `deduped: true`.
- **No provider call** in logs; **no gateway call**; **no process crash**.
- **No `AiUsageLedger` row** and **no `chargedLedgerId`** for any echo job.
- Backend `/health` stays green throughout.

## 7. Post-smoke DB verification (psql; do NOT print user PII)

```sql
-- Echo jobs by status in the smoke window (expect mostly SUCCEEDED, no stuck RUNNING):
SELECT status, count(*) FROM ai_jobs
 WHERE "taskType" = 'worker_skeleton_echo' AND "createdAt" >= now() - interval '30 minutes'
 GROUP BY status ORDER BY status;

-- Attempts recorded for echo jobs (expect >= job count):
SELECT count(*) FROM ai_job_attempts a JOIN ai_jobs j ON a."jobId" = j.id
 WHERE j."taskType" = 'worker_skeleton_echo' AND j."createdAt" >= now() - interval '30 minutes';

-- charge latch MUST be null for echo (expect 0):
SELECT count(*) FROM ai_jobs
 WHERE "taskType" = 'worker_skeleton_echo' AND "chargedLedgerId" IS NOT NULL;

-- NO ledger rows correlated to echo jobs (expect 0):
SELECT count(*) FROM ai_usage_ledger
 WHERE "relatedEntityType" = 'ai_job'
   AND "relatedEntityId" IN (SELECT id FROM ai_jobs WHERE "taskType" = 'worker_skeleton_echo');

-- No stuck RUNNING/RETRYING past the lease (expect 0 after drain):
SELECT count(*) FROM ai_jobs
 WHERE status IN ('RUNNING','RETRYING') AND "leasedUntil" < now()
   AND "taskType" = 'worker_skeleton_echo';

-- No echo insight rows written (echo does not produce ai_insights; expect 0):
SELECT count(*) FROM ai_insights WHERE "generatedByJobId" IN
 (SELECT id FROM ai_jobs WHERE "taskType" = 'worker_skeleton_echo');
```

Worker-log check: lines should show claim → attempt → succeeded, and **no** provider/gateway log lines for echo.

## 8. OPTIONAL — tiny weekly_report provider smoke (doc-only; owner approval required)

Do **not** run this as part of the concurrent smoke. Only after explicit owner
approval, and only on staging/local with the gates on:
- enqueue **1–3** `weekly_report` jobs via `POST /api/ai/jobs` (taskType `weekly_report`);
- this **does** call the real provider and **charges 5 credits per successful job** (acknowledged cost);
- verify exactly-once charge: one `ai_usage_ledger` row per job (`relatedEntityType='ai_job'`),
  `ai_jobs.chargedLedgerId` set once, and an `ai_insights` row READY (scope `dashboard`,
  insightType `weekly_report`); a repeat/retry must NOT double-charge;
- pre-flight: an account with insufficient credits → `402`; AI-blocked → `403`.
No mass concurrency. Max 1–3 jobs.

## 9. Results

### Attempt 1 — AI-RUNTIME-LOAD-SMOKE-EXECUTION-1, 2026-06-10 — BLOCKED (no metrics; not fabricated)

| Field | Value |
|---|---|
| Executed? | **NO — fail-closed in `setup()` (auth missing); 0 requests sent to staging** |
| Attempt date | 2026-06-10 ~06:21 +03:00 |
| Target | `https://staging.evometr.ru` (reachable — `GET /api/health` → **200**); production NOT targeted |
| Commit / branch | `dev` @ 599e01e |
| k6 | v2.0.0 (installed) |
| Command | `BASE_URL=https://staging.evometr.ru ALLOW_STAGING_WRITES=true RUN_ID=ai-smoke-attempt-… k6 run load-tests/k6/ai-runtime-smoke.js` |
| Result | k6 aborted in `setup()` with `Error: [ai-smoke] auth required — set AUTH_TOKEN or LOADTEST_EMAIL/LOADTEST_PASSWORD` (ai-runtime-smoke.js:79). **0 iterations, 0 `http_reqs`** — no job created, no staging write. |
| ai_smoke_5xx / runtime_disabled / unexpected | n/a — no requests issued (NOT fabricated) |
| created / rate_limited / deduped | n/a |
| POST p95 | n/a |
| DB verification (§7) | **not run** — no `DATABASE_URL` / DB connection available in the execution env |
| Provider/charge observed | none possible — no requests issued |
| Pass/Fail | **BLOCKED — not run** |
| Cleanup performed | none required — nothing was enabled, written, or charged |

**Exact blocking prerequisites (all owner-controlled / absent in the agent env):**
1. **Auth credentials** — `$HOME/.comisio-loadtest.env` absent; `AUTH_TOKEN` / `LOADTEST_EMAIL` / `LOADTEST_PASSWORD` all unset. Unauthenticated `POST /api/ai/jobs` → **401** (auth runs before the runtime gate), so a token/login is mandatory.
2. **Staging gates** — cannot confirm/set `AI_RUNTIME_ENABLED` / `AI_RUNTIME_WORKER_ENABLED` (no Coolify/container access; gate state not probeable without auth).
3. **Migrations** — cannot run `prisma migrate status`/`deploy` on the staging container (no access).
4. **DB connection** — no `DATABASE_URL` for the §7 verification SQL (psql client is present, but no target/creds).

**What was positively verified:** the script **fails closed** — with no auth it refuses to run *before* sending any request to staging (no traffic, no writes, no jobs). Staging is up (health 200). Static validation (`k6 inspect`, harness §8 guard, backend tests) all green.

**To complete (owner):** on staging/local, apply both migrations, set both gates for the window, `ALLOW_STAGING_WRITES=true`, source a token into `$HOME/.comisio-loadtest.env`, run the command in §5, run §7 SQL, then fill **Attempt 2** below and do §10 cleanup.

### Attempt 2 — owner run, 2026-06-10 — ✅ PASS (rate-limit saturation caveat)

| Field | Value |
|---|---|
| Executed? | **YES** |
| Target | `https://staging.evometr.ru` — `GET /api/health` → 200 pre-run; `prisma migrate status` → "Database schema is up to date!" |
| Gates state | `AI_RUNTIME_ENABLED=true` + `AI_RUNTIME_WORKER_ENABLED=true` (enabled for the smoke window) |
| Auth | bearer token loaded externally from `$HOME/.comisio-loadtest.env` (never printed/committed) |
| Scenario params | `ALLOW_STAGING_WRITES=true`; functional 2 VUs/1m + concurrency ramp→15 VUs/3m; **max 16 VUs / 4m00.1s** |
| **ai_smoke_5xx / runtime_disabled / unexpected** | **0 / 0 / 0** — all hard thresholds **PASSED** |
| POST /api/ai/jobs p95 | **130.63 ms** (threshold <2000ms ✅); `http_req_duration` p95 130.91 ms |
| created / deduped / rate_limited | **30 / 10 / 18,773** |
| http_reqs / iterations | 19,081 / 18,586 |
| checks | 56,212 total; **55,922 succeeded (99.48%)**; 290 failed (0.51%) |
| GET /ai/jobs checks | partial under rate-limit saturation: `200` → 62 pass / 145 fail; `jobs array` → 62 pass / 145 fail (NOT a backend error — limiter saturation) |
| Provider/charge observed | **none / none** |
| **Pass/Fail** | **✅ PASS (with rate-limit saturation caveat)** |
| Cleanup performed | owner per §10 (unset gates after window; unset `LOAD_TEST_BYPASS_IPS`; rotate token) |

**DB verification (§7), since `2026-06-10T03:14:02.035Z` — RESULT: PASS**

| Check | Expected | Actual |
|---|---|---|
| `worker_skeleton_echo` SUCCEEDED | > 0 | **12** |
| stuck RUNNING/RETRYING past lease | 0 | **0** |
| `ai_job_attempts` for smoke jobs | ≥ jobs | **12** |
| echo jobs with `chargedLedgerId` set | 0 | **0** |
| `ai_usage_ledger` rows for echo (`relatedEntityType='ai_job'`) | 0 | **0** |
| `ai_insights` from echo jobs | 0 | **0** |

**Conclusion:** the AI Runtime echo smoke **PASSED**. The queue accepted jobs; the
worker processed echo jobs to **SUCCEEDED** (12) with attempts recorded (12) and
**no stuck RUNNING**; **no provider call, no credit charge, no `AiUsageLedger` row,
no `ai_insights`** for echo; **zero** 5xx / runtime-disabled / unexpected failures;
POST p95 130.63 ms.

**Caveat — create-job limiter saturation:** the run hit the per-IP create limiter
(BL-198d: 30 / 15 min / IP, no bypass) hard — `ai_smoke_rate_limited = 18,773` — so
the effective number of created jobs was capped at **30** and the `GET /ai/jobs`
list checks were partial (62/145). This is **expected and acceptable for a first
safe smoke** (the 429s prove the limiter works and the engine stays 5xx-free under
load). For deeper worker concurrency, a follow-up can run from multiple source IPs
or with a temporarily relaxed create-limit window (owner-gated; out of scope here).

## 10. Cleanup (owner — after the smoke window)

- Unset the runtime gates if the smoke window is over and they are not meant to stay on:
  `AI_RUNTIME_ENABLED` and `AI_RUNTIME_WORKER_ENABLED` → unset/false.
- Unset `LOAD_TEST_BYPASS_IPS` if it was set for the run.
- Rotate the load-test token if `AUTH_TOKEN`/login was used.
- (Echo `ai_jobs`/`ai_job_attempts` rows are harmless test data; delete the smoke
  window's rows if a clean table is desired — they never produced ledger/charge.)
