# TINY-WEEKLY-REPORT-PROVIDER-SMOKE-1 — runbook + results

**Status of this document:** ✅ **PASS on Run #3 (2026-06-10)** — the real paid `weekly_report` provider path
works end-to-end on staging. Earlier runs failed safely and drove two fixes:
Run #1 → `invalid_provider_output` (JSON wrapping) → `WEEKLY-REPORT-PROVIDER-OUTPUT-HARDENING-1`;
Run #2 → `no_json_object` (model returned **plain text**) → `WEEKLY-REPORT-PLAINTEXT-FALLBACK-1`;
**Run #3 → SUCCEEDED, 5 credits charged, `providerCostUsd` stored, insight READY, dashboard cached.**
Follow-up logged: **WEEKLY-REPORT-RESULT-RENDERING-1** (dashboard shows the report as raw JSON text).
See §10 / §10b / §10c for all three real recorded results. **No metrics are fabricated.**

This is the **real, paid provider path** (`weekly_report` → claude.service → EU gateway / Anthropic). The
agent itself has no staging/Coolify/provider/token access — the §10 results are **owner-supplied/observed**.

Branch/commit at authoring: `dev` @ `a5442d3` (HEAD) — includes, in order:
`673ed8b` DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1 → `c9c37ba` ADMIN-VISIBILITY-1 →
`3d70811` KILL-SWITCH-1 / BL-198g → `a5442d3` AI-PROVIDER-COST-LEDGER-1.

---

## 1. Purpose & scope

Validate the **real paid** `weekly_report` AI path end-to-end on **staging** with **exactly 1 job first**,
and **at most 1–3 jobs total** only if the owner explicitly approves. This complements the provider-free
echo load-smoke (`ai-runtime-load-smoke-1-runbook.md`) — that proved the engine; this proves the **billable
provider + ledger + cost + cache** loop.

The smoke must prove, on success:
- explicit Generate/Refresh creates a `weekly_report` job;
- the worker processes it; the provider call happens **only** via the existing weekly_report runner;
- `ai_insights` becomes **READY** (`scopeType='dashboard'`, `insightType='weekly_report'`, `generatedByJobId` = job id);
- exactly **one** `ai_usage_ledger` row is created (`relatedEntityType='ai_job'`, `relatedEntityId`=job id);
- credits charged **exactly once = 5**; `ai_jobs.chargedLedgerId` is set;
- `providerCostUsd` is stored **when the provider returned/derived a cost** (else null, documented — never faked);
- dashboard shows the cached result; a page reload does **not** create another job and does **not** charge again;
- admin AI Runtime page shows job / attempt / ledger / insight linkage; queue-health counts update;
- the provider budget guard sees the stored `providerCostUsd` spend;
- failed paths do **not** charge.

**Hard limits:** staging only (never production); no load test; **1 job** by default, **3 max** with explicit
owner approval; no provider calls in automated tests; no manual ledger writes; no billing bypass.

---

## 2. Required inspection — local (DONE by the agent)

| Check | Result |
|---|---|
| `git status --short` | clean except pre-existing untracked `.DS_Store`/`*.docx` + unrelated `block-2-visual-structure-summary.md` (none staged) |
| `git rev-parse --short HEAD` | `a5442d3` |
| `git rev-parse --short origin/dev` | `a5442d3` (HEAD == origin/dev) |
| dashboard widget commit on dev | ✅ `673ed8b` |
| admin visibility commit on dev | ✅ `c9c37ba` |
| kill-switch commit on dev | ✅ `3d70811` |
| provider-cost-ledger commit on dev | ✅ `a5442d3` |

## 3. Required inspection — staging (OWNER — agent cannot perform)

> The agent has no Coolify/staging/provider/token access. The owner runs these and records the results in §10.

1. **Staging deploy is on the current dev commit** `a5442d3` (Coolify shows the deployed SHA).
2. **Migrations up to date** on staging — in the backend container:
   ```bash
   cd /app/backend && npx prisma migrate status
   ```
   Expect: "Database schema is up to date" — including `20260609103430_add_ai_runtime_jobs` and `20260610090000_add_ai_insights`.
3. **Gates intentionally ON for the smoke window only** (backend process env):
   - `AI_RUNTIME_ENABLED=true`
   - `AI_RUNTIME_WORKER_ENABLED=true`
4. **Provider / EU-gateway env present** (e.g. `AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET`, or `ANTHROPIC_API_KEY`) — values **never** printed.
5. **Budget guard env intentionally configured** (default OFF is fine for the smoke; if testing the block, set a low `AI_PROVIDER_DAILY_SPEND_LIMIT_CENTS` and `AI_PROVIDER_BUDGET_ENABLED=true`). Do not paste secrets.
6. **Test user has ≥ 5 AI credits** (1 `weekly_report` job = 5).
7. **Admin account** can open the Admin → AI Runtime page.
8. **`LOAD_TEST_BYPASS_IPS`** is **not** left enabled unless the owner explicitly wants it.
9. **Owner acknowledges** this spends real provider/API cost (≈ a few cents per job, model-dependent).

## 4. Preflight (A) — read-only, no job created

- Staging `/health` (or equivalent) returns **200**.
- `prisma migrate status` clean (step 3.2).
- Admin queue-health shows `runtimeEnabled=true`, `workerEnabled=true`, and the provider-budget status block.
- Dashboard weekly_report widget **loads its cached state without** issuing `POST /api/ai/jobs` (it reads `GET /api/ai/insights/dashboard/weekly-report`).
- A **page reload does not create a job** (no new `ai_jobs` row appears).

## 5. Run the tiny smoke (B) — exactly 1 job

**Preferred — staging dashboard UI:**
1. Log in as the test user on staging.
2. On the dashboard weekly_report widget, click **Generate** (or **Refresh**) **once** → creates exactly **1** `weekly_report` job.
3. Watch the widget transition GENERATING → READY (or FAILED).
4. Open Admin → AI Runtime and watch the job/attempt rows appear.
5. Wait for a **terminal** state: `SUCCEEDED` or `FAILED`.

**Alternative — API (only if the UI path is not feasible):**
```bash
# Token comes from an env var sourced from OUTSIDE the repo — NEVER pasted into docs/logs/chat.
curl -sS -X POST "$BASE_URL/api/ai/jobs" \
  -H "Authorization: Bearer $AUTH_TOKEN" -H "Content-Type: application/json" \
  -d '{"taskType":"weekly_report","idempotencyKey":"tiny-wr-smoke-1-<unique>","payload":{"rangeDays":7}}'
# Then poll the returned id:
curl -sS "$BASE_URL/api/ai/jobs/<jobId>" -H "Authorization: Bearer $AUTH_TOKEN"
```
- Use a **unique** `idempotencyKey`. Do **not** paste the token into docs/chat/logs.
- **Do not exceed 1 job** unless the owner explicitly approves up to **3** total.

## 6. Verify the database (C) — read-only SQL (do NOT print user PII)

Replace `:JOB` with the shortened/observed job id. All queries are **read-only**; do not write rows.
```sql
-- 1) Job status + charge latch + timing (expect SUCCEEDED, chargedLedgerId set, attemptsCount >= 1):
SELECT id, status, "attemptsCount", "chargedLedgerId" IS NOT NULL AS charged,
       "createdAt", "updatedAt"
  FROM ai_jobs WHERE id = ':JOB';

-- 2) Attempts for the job (expect >= 1; provider name + safe timing, no raw payload):
SELECT "attemptNo", status, provider, "durationMs", "errorCode"
  FROM ai_job_attempts WHERE "jobId" = ':JOB' ORDER BY "attemptNo";

-- 3) EXACTLY ONE usage ledger row for the job; credits = 5; providerCostUsd if returned:
SELECT count(*) AS rows,
       min("creditsDelta") AS credits_delta,         -- expect -5
       max("providerCostUsd") AS provider_cost_usd    -- numeric if provider returned cost, else NULL
  FROM ai_usage_ledger
 WHERE "relatedEntityType" = 'ai_job' AND "relatedEntityId" = ':JOB' AND type = 'usage';

-- 4) No DUPLICATE ledger rows for the job (expect rows = 1 above; this re-confirms):
SELECT "relatedEntityId", count(*) FROM ai_usage_ledger
 WHERE "relatedEntityType" = 'ai_job' AND "relatedEntityId" = ':JOB'
 GROUP BY "relatedEntityId" HAVING count(*) > 1;   -- expect 0 rows

-- 5) Insight READY, linked to the job (expect 1; scope dashboard / weekly_report):
SELECT status, "scopeType", "insightType", "generatedByJobId", "generatedAt"
  FROM ai_insights
 WHERE "generatedByJobId" = ':JOB';

-- 6) Budget-guard view: total stored provider spend today (USD) — should include this job's cost:
SELECT coalesce(sum("providerCostUsd"),0) AS provider_cost_usd_today
  FROM ai_usage_ledger
 WHERE type = 'usage' AND "createdAt" >= date_trunc('day', now());

-- 7) FAILED case (if the job FAILED): NO ledger charge for the job (expect 0):
SELECT count(*) FROM ai_usage_ledger
 WHERE "relatedEntityType" = 'ai_job' AND "relatedEntityId" = ':JOB';   -- expect 0 when FAILED
```
Optional read-only Prisma snippet (run in the backend container; **reads only, never writes**):
```js
// node -e '...'  — READ-ONLY. Do not add create/update/delete.
const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient();
(async () => {
  const id = process.env.JOB;
  console.log('job', await p.aiJob.findUnique({ where: { id }, select: { status: true, attemptsCount: true, chargedLedgerId: true } }));
  console.log('ledger', await p.aiUsageLedger.count({ where: { relatedEntityType: 'ai_job', relatedEntityId: id, type: 'usage' } }));
  console.log('insight', await p.aiInsight.findFirst({ where: { generatedByJobId: id }, select: { status: true, scopeType: true, insightType: true } }));
  await p.$disconnect();
})();
```
**If `providerCostUsd` is null:** document why from the provider response shape (e.g. the gateway/model did
not return token usage, so `computeProviderCost` produced 0/none). The exactly-once charge + READY insight
still constitute a PASS; only the cost field is absent. **Do not fabricate a cost.**

## 7. Verify the dashboard (D)

- **Success:** cached report visible; `generatedAt` shown; Refresh button visible; **page reload does not create another job**; the cache read does **not** charge again (no new `ai_usage_ledger` row).
- **Failure:** failed state visible; safe error shown; the "credits not charged" copy is preserved; no ledger row for the job.

## 8. Verify admin (E)

- Job visible in the Admin → AI Runtime list.
- Detail shows the attempts timeline.
- Ledger linkage present (short ledger id, creditsCharged, chargedAt) **if charged**.
- Insight linkage present (short id, status, generatedAt) **if generated**.
- Queue-health counts updated (succeeded/charged/by-taskType).
- Provider-budget status reflects the stored spend if `providerCostUsd` is present.

## 9. Negative / safety checks (F) + Cleanup

**Safety checks:**
- Refresh/reload the dashboard → does **not** create another job.
- Flip `AI_RUNTIME_ENABLED=false` → dashboard **Generate is disabled** but the cached report **still reads**; admin **reads still work**; `POST /api/ai/jobs` → **503**; admin **retry → 503**.
- Cancel/retry on invalid statuses are rejected (e.g. retry a SUCCEEDED/charged job → 409).

**Cleanup (unless the owner explicitly wants gates left on):**
- `AI_RUNTIME_ENABLED=false`
- `AI_RUNTIME_WORKER_ENABLED=false`
- Remove `LOAD_TEST_BYPASS_IPS` if it was set.
- Rotate/invalidate any token that appeared in a screenshot/log.
- Re-check admin queue-health after gates off (reads still work; no new jobs processed).

## 10. Results — Run #1 (2026-06-10) — reached provider, FAILED SAFELY

Real owner-observed staging run (dashboard UI). The engine + worker + runner + provider call all worked;
the **provider output did not match the parser/schema**, so the job failed **safely and uncharged** on all
3 attempts. This is exactly the safe-failure contract.

- Number of `weekly_report` jobs run: **1** (UI Generate).
- Path used: **UI** (dashboard Generate).
- Job id (shortened): `cmq7urdxw…`
- Final job status: **FAILED**.
- Attempts count: **3 / 3**.
- Error code: **`invalid_provider_output`** (every attempt).
- Backend log timestamps (safe; no raw output logged):
  `[ai-runtime] weekly_report invalid provider output` @ `2026-06-10T09:14:48.101Z`, `09:14:57.571Z`, `09:15:10.171Z`.
- Credits charged: **0** (no charge on failure).
- `ai_usage_ledger` rows for the job: **0**.
- `chargedLedgerId` set on job: **no**.
- `providerCostUsd` result: **n/a** (no charge → no ledger row; failure path does not record cost).
- `ai_insights`: **FAILED** (no READY insight — correct).
- Admin AI Runtime: showed the job + attempts, **no charge, no ledger, insight FAILED** — linkage correct.
- **Diagnosis:** the parser used naive first-`{` / last-`}` extraction; a real LLM response that wraps the
  JSON (markdown fence / prose preamble / schema-echo before the real object) spliced two brace spans into
  an unparseable substring → deterministic `invalid_provider_output`.

### Fix shipped — WEEKLY-REPORT-PROVIDER-OUTPUT-HARDENING-1
- Stronger JSON-only provider instruction (no markdown/fences/prose; exact shape; arrays-always-arrays; missing → empty/fallback).
- Tolerant, dependency-free extractor `extractJsonObjectFromModelOutput` — already-object / plain JSON / fenced / prose-wrapped / BOM; whole-parse first (rejects top-level array), then scans **all** balanced `{…}` spans and returns the first that parses to an object (skips an invalid schema-echo preamble — the observed failure mode).
- Strict validation `parseWeeklyReportProviderOutput` — `summary` required; lists capped; safe normalization; safe content-free reason tokens (`invalid_json`, `missing_required_field:summary`, `top_level_array`, …) stored as the safe `errorMessage`.
- **No raw provider output** is logged, stored in the admin DTO, or exposed to the frontend. Invalid output stays **uncharged**, no ledger, no READY insight, insight FAILED.
- Tests added for fenced/prose/object/BOM/schema-echo success + invalid/missing-field/array safe-fail. **No real provider call in tests.**

## 10b. Results — Run #2 (2026-06-10, after hardening deploy) — reached provider, FAILED SAFELY (plain text)

Second real owner-observed run, after `WEEKLY-REPORT-PROVIDER-OUTPUT-HARDENING-1` was deployed.

- Jobs: **1** (dashboard UI). Job id (shortened): `cmq7vk301…`
- Final status: **FAILED**. Attempts: **3 / 3**.
- Error: **`invalid_provider_output` — `no_json_object`** (hardened parser found no JSON object).
- Credits charged: **0**; ledger rows: **0**; insight: **FAILED**. Admin: **no charge**.
- **Diagnosis:** the real provider returned a **plain-text** weekly report (prose, not JSON), so the
  JSON-only parser correctly found no object and failed safely.

### Fix shipped — WEEKLY-REPORT-PLAINTEXT-FALLBACK-1
- `parseWeeklyReportProviderOutput` now, **only when extraction yields `no_json_object`**, attempts a
  **safe plaintext fallback** `buildWeeklyReportPlaintextFallback(raw)`: strips BOM + a wrapping code fence,
  trims, then accepts a contentful report as `{ title, summary:<sanitized text>, highlights:[], risks:[], nextActions:[], metrics:{} }`.
- **Conservative rejects** (safe reason tokens, no raw output): `empty_output`, `output_too_short` (< 40 chars or < 40 real letters/digits), `provider_error_text` (transport/refusal phrasing), `html_output` (HTML error page), `unsafe_content` (secret-like markers).
- The sanitized text is stored **only** as `summary` (capped to 2000 chars); raw output is never logged/stored/exposed. Any OTHER JSON failure (`invalid_json`/`top_level_array`/`not_an_object`/`missing_required_field`) still fails hard and uncharged.
- On fallback success the normal path runs: SUCCEEDED → READY insight → charge exactly once → `providerCostUsd` threads. Dashboard renders the summary (empty detail arrays render nothing — `List` returns null). +13 tests; **no real provider call**. backend 1771/1771.

### ⚠️ Cleanup reminders (owner — STILL OUTSTANDING from both smoke windows)
- **`LOAD_TEST_BYPASS_IPS` was still active on staging — UNSET it now.**
- Return the staging AI gates to **`AI_RUNTIME_ENABLED=false` / `AI_RUNTIME_WORKER_ENABLED=false`** after the smoke window.
- **Rotate/invalidate** any auth token that appeared in a screenshot/log during the smoke.

### Next
- Run #3 (below) confirmed SUCCESS. Remaining follow-up: **WEEKLY-REPORT-RESULT-RENDERING-1** (dashboard renders the structured report as raw JSON instead of polished sections).

## 10c. Results — Run #3 (2026-06-10, after plaintext-fallback deploy) — ✅ PASS end-to-end

Third real owner-observed run, after `WEEKLY-REPORT-PLAINTEXT-FALLBACK-1` was deployed. The real paid
`weekly_report` provider path now works end-to-end.

- Staging host: `https://staging.evometr.ru`
- Path used: **UI** (dashboard Generate).
- Jobs run: **1** (exactly one `weekly_report` job).
- Job id (shortened): `cmq7w2r5…`
- Final status: **SUCCEEDED**. Attempts: **1 / 3**. Duration: **~8.0 s** (AI job detail).
- Credits charged: **5**. `ai_usage_ledger` row: **present**. `chargedLedgerId`: **set** on the job.
- Provider/finance row (admin): action `weekly_report`, model `sonnet-4-6`, input tokens **326**, output tokens **300**, **`providerCostUsd` = $0.0055**, `providerCostRub` ≈ 0.49 ₽, coins 5, latency ~7.9 s, status `success`.
- `ai_insights`: **READY**, `generatedByJobId` matches the job.
- Dashboard: cached `weekly_report` visible after success; **no duplicate job/charge from render**; reload created no new job.
- Admin: job/attempt/ledger/insight linkage all present; provider-cost ledger **PASS** (`providerCostUsd` stored + visible in admin finance).

**Conclusion:** PASS — dashboard Generate → `ai_job weekly_report` → worker → Claude/provider → `ai_insights` READY → 5 credits charged → `AiUsageLedger` row → `providerCostUsd` stored → dashboard cached result → admin visibility/finance verified. The full AI Runtime billable loop is validated against the real provider.

### Follow-up logged
- **WEEKLY-REPORT-RESULT-RENDERING-1** — the dashboard currently displays the structured report as **raw JSON text** instead of polished report sections (summary / highlights / risks / next actions). Cosmetic/frontend; the data + billing + safety are correct.

### ⚠️ Cleanup reminders (owner — STILL OUTSTANDING after the smoke window)
- Set **`AI_RUNTIME_ENABLED=false`** and **`AI_RUNTIME_WORKER_ENABLED=false`** now that the smoke passed.
- **Remove `LOAD_TEST_BYPASS_IPS`** from staging.
- **Rotate/invalidate** any auth token that appeared in a screenshot/log.

## 11. Redaction rules (always)

Never put in docs/logs/screenshots: auth tokens, provider/EU-gateway keys, prompts, raw provider payloads,
user PII, or full ledger/job UUIDs (use shortened ids). Provider cost is recorded as a rounded number only.
