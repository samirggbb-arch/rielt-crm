# AI-RUNTIME-PRODUCTION-ROLLOUT-CHECKLIST-1 — operating runbook

**Status of this document:** ✅ **Ready to use** — AI Runtime is **staging-validated end-to-end** (real paid
`weekly_report` provider smoke PASS, 2026-06-10). **Production rollout has NOT been done.** Production gates
**must stay OFF** (`AI_RUNTIME_ENABLED=false`, `AI_RUNTIME_WORKER_ENABLED=false`) until the owner runs the
controlled enablement in §E. **No production provider traffic has been run.** The agent has no
staging/prod/Coolify/provider/token access — every step marked **(OWNER)** is performed by the owner.

Authoring branch/commit: `dev` @ `f99d238` (HEAD) — includes, in order:
`a5442d3` AI-PROVIDER-COST-LEDGER-1 → `10ce117` parser hardening → `f17a81b` plaintext fallback →
`b295f9c` tiny weekly_report provider smoke PASS (docs) → `e7474c1` WEEKLY-REPORT-RESULT-RENDERING-1 →
`7ad0c15` DASHBOARD-AI-WIDGET-POLISH-1 → `f99d238` FRONTEND-STATUS-1.

Related runbooks:
- `ai-runtime-load-smoke-1-runbook.md` — provider-free echo load-smoke (proved the engine).
- `tiny-weekly-report-provider-smoke-1-runbook.md` — real paid `weekly_report` smoke (proved the billable loop). **Use the same procedure for the production §E smoke.**

**Redaction rules (always):** never put auth tokens, provider/EU-gateway keys, prompts, raw provider
payloads, user PII, or full ledger/job UUIDs in docs/logs/screenshots. Provider cost is a rounded number only.

---

## A. Current proven status (staging)

| Capability | State |
|---|---|
| AI Runtime schema / queue / worker / job API | ✅ complete |
| Billing exactly-once (`spendAiCredits` + `chargedLedgerId` latch) | ✅ complete |
| `ai_insights` cache (lazy, read-only on page load) | ✅ complete |
| `weekly_report` runner (sole provider carve-out) + worker boot wiring | ✅ complete |
| Echo load-smoke on staging | ✅ PASS |
| Real tiny `weekly_report` provider smoke (Run #3, 2026-06-10) | ✅ PASS — 1 job, SUCCEEDED, attempts 1/3, **5 credits**, `providerCostUsd = $0.0055`, insight READY, dashboard cached, admin verified |
| Provider cost captured in ledger (`providerCostUsd`) | ✅ complete |
| Parser hardening + safe plaintext fallback | ✅ complete |
| Dashboard `weekly_report` widget (rendering fix + polish + status UX) | ✅ complete |
| Admin AI Runtime visibility (queue health / job / ledger / insight) | ✅ complete |
| Kill switches + provider budget guard | ✅ complete |
| Admin soft controls (ADMIN-AI-RUNTIME-CONTROLS-1) | ✅ complete · 🟡 staging-verified PARTIAL (STAGING-AI-CONTROLS-SMOKE-1, 2026-06-10): migration applied + panel visible PASS; soft-toggle behavior pending owner verification |
| **Known backend blocker for prod rollout** | ❌ **none** |

Full evidence: `tiny-weekly-report-provider-smoke-1-runbook.md` §10/§10b/§10c (owner-observed; no fabricated metrics).

---

## B. Safety model (how AI Runtime fails safe)

| Control | Behaviour |
|---|---|
| `AI_RUNTIME_ENABLED` | **Hard** master gate (env/Coolify). When false: `POST /api/ai/jobs` → **503 `AI_RUNTIME_DISABLED`**; no enqueue; dashboard Generate disabled. Cached reads still work. |
| `AI_RUNTIME_WORKER_ENABLED` | **Hard** worker gate (env/Coolify). The in-process worker runs **only** when this AND the master gate are true. Jobs are not processed otherwise. |
| Soft admin controls (ADMIN-AI-RUNTIME-CONTROLS-1) | A **second-layer, application-level** switch set from Admin → AI Runtime → "Управление AI Runtime (soft)" (persisted in `ai_runtime_control`). The admin can only **NARROW**, never widen — it can never override a hard env OFF. **Soft runtime off / emergency stop** → `POST /api/ai/jobs` → **503 `AI_RUNTIME_ADMIN_DISABLED`** (no charge/provider/ledger; cached reads still work). **Soft worker pause / emergency stop** → the worker stops claiming on the next tick (no restart); queued jobs stay queued; no provider call. Effective = `hardEnv && soft && !emergencyStop`. Audited via `auditLog`. |
| User `isAiBlocked` | A blocked account → create job → **403 `AI_BLOCKED`**; never charged. |
| Insufficient credits | Billing preflight before enqueue → **402 `INSUFFICIENT_CREDITS`**; no job, no charge. |
| Provider budget guard | `AI_PROVIDER_BUDGET_ENABLED` + daily/monthly cent limits, summed from `ai_usage_ledger.providerCostUsd`. Sits **immediately before** the provider call; on block → terminal `AI_PROVIDER_BUDGET_EXCEEDED`, **no provider call, no charge**. `AI_PROVIDER_FAIL_CLOSED=true` (default) → unknown spend blocks. |
| `providerCostUsd` ledger | Real provider cost persisted on the single charge-path spend row (infra cost metadata, **not** the 5-credit product charge). Feeds the budget guard. Never double-counted (guarded latch + crash-recovery + refund-on-lost-race). |
| Charge-on-success only | Credits charged **exactly once** on `SUCCEEDED`. FAILED / CANCELLED / EXPIRED / budget-blocked → **no charge** ("Кредиты не списаны"). |
| No generation on page load | Dashboard widget reads `GET /ai/insights/dashboard/weekly-report` only — **never** POSTs a job on render/reload. Generation is an explicit click. |
| Dashboard cached read | A cached read never charges and works even when the runtime is OFF (Generate disabled, report still readable). |
| Admin queue health | Admin → AI Runtime shows gate states, counts by status, charged jobs, provider-budget status — read-only. |
| Provider output safety | Hardened JSON extractor + safe plaintext fallback; invalid output → safe content-free reason tokens, **uncharged**, raw output never logged/stored/exposed. |

---

## C. Staging cleanup checklist (OWNER — do after each smoke window)

> Outstanding from the prior smoke windows per `tiny-weekly-report-provider-smoke-1-runbook.md` §10b/§10c — confirm done.

- [ ] **(OWNER)** Set `AI_RUNTIME_ENABLED=false` on staging.
- [ ] **(OWNER)** Set `AI_RUNTIME_WORKER_ENABLED=false` on staging.
- [ ] **(OWNER)** Remove / unset `LOAD_TEST_BYPASS_IPS` on staging.
- [ ] **(OWNER)** Rotate / invalidate any auth token that appeared in a screenshot or log during the smoke.
- [ ] **(OWNER)** Redeploy / restart the staging backend so the env changes take effect.
- [ ] **(OWNER)** Verify Admin → AI Runtime queue-health shows `runtimeEnabled=false` / `workerEnabled=false`.
- [ ] **(OWNER)** Verify the dashboard still loads the cached `weekly_report` read-only (Generate disabled, no new job on reload).

---

## D. Production preflight checklist (OWNER — before enabling anything)

- [ ] **(OWNER)** `dev` merged to `main` only after explicit owner approval (review the AI-runtime commits listed above).
- [ ] **(OWNER)** Migrations applied on prod: in the backend container `npx prisma migrate deploy` then `npx prisma migrate status` → "Database schema is up to date" (incl. `20260609103430_add_ai_runtime_jobs`, `20260610090000_add_ai_insights`).
- [ ] **(OWNER)** Prod health: `GET /api/health` → **200**.
- [ ] **(OWNER)** Prod env set but **gates default OFF**: `AI_RUNTIME_ENABLED=false`, `AI_RUNTIME_WORKER_ENABLED=false`.
- [ ] **(OWNER)** Provider env present (values never printed): `ANTHROPIC_API_KEY` (and EU-gateway vars if used, e.g. `AI_GATEWAY_URL` / `AI_GATEWAY_SHARED_SECRET`).
- [ ] **(OWNER)** Provider budget limits chosen and set:
  - `AI_PROVIDER_BUDGET_ENABLED=true`
  - `AI_PROVIDER_FAIL_CLOSED=true`
  - `AI_PROVIDER_DAILY_SPEND_LIMIT_CENTS=<chosen>` (e.g. a small cap for the first day)
  - `AI_PROVIDER_MONTHLY_SPEND_LIMIT_CENTS=<chosen>`
  - (0/unset = that window has no limit — choose deliberately.)
- [ ] **(OWNER)** Admin account available and can open Admin → AI Runtime on prod.
- [ ] **(OWNER)** A controlled **test user** with ≥ 5 AI credits exists (1 `weekly_report` = 5).
- [ ] **(OWNER)** Rollback branch/commit known (the pre-enable `main` SHA + the `false` gate values).
- [ ] **(OWNER)** Logs accessible (backend container / Coolify logs).
- [ ] **(OWNER)** **No `LOAD_TEST_BYPASS_IPS` set in production.**

---

## E. Production enablement checklist (OWNER — step by step, 1 job first)

1. **(OWNER)** Confirm prod migrations applied (`prisma migrate status` clean).
2. **(OWNER)** Confirm prod `GET /api/health` → 200.
3. **(OWNER)** Confirm admin access to Admin → AI Runtime.
4. **(OWNER)** Set `AI_RUNTIME_ENABLED=true`.
5. **(OWNER)** Set `AI_RUNTIME_WORKER_ENABLED=true` **only when ready** to process jobs.
6. **(OWNER)** Redeploy / restart the prod backend so both gates take effect.
7. **(OWNER)** From the controlled test user, generate **exactly 1** `weekly_report` job (dashboard Generate, one click).
8. **(OWNER)** Wait for a terminal state: **SUCCEEDED** or **failed safely** (FAILED/EXPIRED → no charge).
9. **(OWNER)** Verify ledger: exactly **1** `ai_usage_ledger` row for the job, **5 credits**, `providerCostUsd` present (or documented null — never faked), `ai_insights` **READY**. (Read-only SQL in `tiny-weekly-report-provider-smoke-1-runbook.md` §6.)
10. **(OWNER)** Verify the dashboard shows the cached report; a reload creates **no** new job and **no** new charge.
11. **(OWNER)** Verify Admin → AI Runtime: job / attempt / ledger / insight linkage + provider-budget status.
12. **(OWNER)** Decide: leave gates ON for a limited audience, or set them back OFF until a wider rollout. Document the decision and the SHA.

> Keep the first prod run to **1 job**. Expand only after a clean result, and watch the budget guard.

---

## F. Rollback checklist (OWNER — if anything looks wrong)

- [ ] **(OWNER)** Set `AI_RUNTIME_ENABLED=false`.
- [ ] **(OWNER)** Set `AI_RUNTIME_WORKER_ENABLED=false`.
- [ ] **(OWNER)** Redeploy / restart the prod backend.
- [ ] **(OWNER)** Cancel pending jobs if safe (`DELETE /api/ai/jobs/:id` cancels QUEUED; RUNNING gets a cooperative cancel — no process is killed).
- [ ] **(OWNER)** Verify no new jobs can be created: `POST /api/ai/jobs` → **503**; dashboard Generate disabled.
- [ ] **(OWNER)** Verify cached reports remain readable and admin reads remain available (reads are never gated).
- [ ] **(OWNER)** Inspect failed / running / stuck jobs in Admin → AI Runtime; note any `AI_PROVIDER_BUDGET_EXCEEDED` / `invalid_provider_output`.
- [ ] **(OWNER)** If a deploy issue, redeploy the known-good rollback SHA.

Rollback is **config-only** (gates) — no schema/data change is needed to stop AI Runtime.

**Fast soft rollback (no redeploy):** an admin can hit **Emergency stop** (or pause runtime/worker) in Admin → AI Runtime → "Управление AI Runtime (soft)". This stops new job creation (`503 AI_RUNTIME_ADMIN_DISABLED`) and pauses worker processing on the next tick — without changing env or redeploying. The hard env gates remain the upper switch for a full stop. Use the soft emergency stop as the immediate first response, then decide whether a hard env rollback is also warranted.

---

## G. Monitoring checklist (OWNER — first hours/days)

- [ ] **(OWNER)** Admin → AI Runtime **queue health**: gate states + counts by status.
- [ ] **(OWNER)** **Failed jobs** count + error codes (`AI_PROVIDER_BUDGET_EXCEEDED`, `invalid_provider_output`, …).
- [ ] **(OWNER)** **Stuck RUNNING** jobs (none should sit RUNNING long after the worker tick interval).
- [ ] **(OWNER)** **Charged jobs** count vs SUCCEEDED count (should match 1:1 for billable tasks).
- [ ] **(OWNER)** **Provider budget status** (guard not unexpectedly blocking; spend under the chosen cap).
- [ ] **(OWNER)** **`providerCostUsd` spend** trend (admin finance / ledger sum) vs the daily/monthly limit.
- [ ] **(OWNER)** **`ai_usage_ledger` anomalies**: no negative balances, credits per job = 5.
- [ ] **(OWNER)** **No duplicate `chargedLedgerId`**: each charged job has exactly one ledger row (SQL §6 query #4 in the smoke runbook returns 0 duplicates).
- [ ] **(OWNER)** **Frontend dashboard**: page load issues no POST; status UX shows queued/processing/terminal; cached read stays safe.
- [ ] **(OWNER)** **Logs**: `weekly_report invalid provider output` / provider-budget block lines are safe (no raw output); investigate spikes.

---

## H. Demo script (owner-facing / client-facing)

> For a **client** demo, do not expose provider internals. The admin/finance/cost view is **internal only**.

1. Open the dashboard. Point out **«Отчёт за неделю»** with the **AI** badge.
2. **Empty state:** show the value copy — AI will analyse the week's CRM activity (deals, clients, showings, overdue tasks, risks, next steps) and the coverage chips. Explain the cost: **5 кредитов**, charged **only on success**.
3. **Only if gates are enabled and the owner approves a real run:** click **Generate** once.
4. Show the **status progression** — «В очереди» → «AI обрабатывает» (timeline + "Обычно занимает до 10–20 секунд").
5. Show the **final report** — summary card, «Что важно» / «Риски» / «Что сделать дальше», metrics, dated «сгенерировано ИИ».
6. **Internal demo only:** open Admin → AI Runtime → finance to show the job, exactly-once charge, and `providerCostUsd` (rounded). **Skip this for a client.**
7. Reload the page to show it does **not** re-generate or re-charge (read-only cache).

If gates are OFF, demo the empty/cached states only (no generation) — still a complete product story.

---

## I. Known caveats

- **No frontend test runner** in the repo — frontend guarantees are enforced via **backend source-scan contract tests** (`dashboard-weekly-report-widget.contract.test.ts`, `ai-job-status.contract.test.ts`, `ai-icon-consistency.contract.test.ts`).
- The unrelated, pre-existing **`ai-workspace/reports/block-2-visual-structure-summary.md`** modification (and `.DS_Store` / `*.docx`) is **out of scope** — do not stage/commit it with this work.
- The real smoke cost observed was **$0.0055** for one job (model `sonnet-4-6`, 326 in / 300 out tokens). **Actual cost will vary** by model, prompt, and output length — treat it as a ballpark, set budget limits accordingly.
- Provider output can still vary; the parser handles wrapped JSON and the fallback handles plain text — both **safely** (invalid → uncharged, never raw-exposed). New failure shapes are possible; monitor logs.
- The **first production real smoke must be exactly 1 job**, from a controlled test user, before any wider exposure.
- `lead_parsing` is synchronous and unaffected by these gates; AI Runtime is a separate async path.

---

## J. Next backlog (recommended)

- **AI-RUNTIME-PROD-ROLLOUT-1** — execute §D→§E on production (owner-driven), record results here like the staging smoke runbook.
- **ADMIN-FINANCE-PROVIDER-COST-VIEW-1** — richer admin display of `providerCostUsd` (per-day/per-task trends, rounded; raw usage/prompt never exposed) if the current view needs more.
- **AI-WEEKLY-REPORT-V2-PROMPT-QUALITY-1** — iterate the weekly_report prompt for richer, more consistent structured output (more reliable JSON, fewer plaintext fallbacks).
- **FRONTEND-STATUS/CANCEL** — optional user-facing cancel button (the DTO + `DELETE /api/ai/jobs/:id` already exist); status UX itself is done (FRONTEND-STATUS-1).
- **Later AI surfaces** — AI lead analysis / follow-up suggestions / per-deal insights, reusing the same gated, charge-on-success, cached-insight pattern.
