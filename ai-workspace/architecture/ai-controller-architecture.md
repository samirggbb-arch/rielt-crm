# AI Controller — architecture & remaining AI roadmap (AI-CONTROLLER-DOCS-1)

**Status:** architecture / planning doc (no code). **Snapshot:** 2026-06-10 · dev @ `7661913`
(ADMIN-AI-RUNTIME-CONTROLS-1 committed). **Owner direction:** the AI block must grow as a clean **platform**,
not scattered one-off features. Every future AI capability is added **per feature, per user, per model, per tariff,
per taskType**, and is eventually managed from one admin section — **"AI Controller"**.

This document defines: (1) the AI block checklist, (2) the target AI Controller architecture, (3) the platform
rules every new AI feature must follow, (4) the recommended near-term order, and (5) the minimum "sellable wow"
package. It is the single source of truth for *where the AI block is going*; per-task detail lives in
`ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md`, `history/completed-work.md`, and the `qa/` runbooks.

**Redaction rule:** no secrets, tokens, provider keys, prompts, or raw provider payloads appear in any AI surface
(frontend, admin, logs, or these docs).

---

## 1. AI block checklist

### ✅ Completed (shipped on dev)
- ✅ AI Runtime queue (DB-backed `ai_jobs`/`ai_job_attempts` adapter)
- ✅ Worker (in-process, env-gated, stoppable poller)
- ✅ Job API (`POST/GET/DELETE /api/ai/jobs`, runtime-gated)
- ✅ Billing exactly-once (charge-on-success via `chargedLedgerId` latch)
- ✅ `ai_insights` cache (lazy, read-only on page load)
- ✅ `weekly_report` runner (sole provider carve-out)
- ✅ Worker boot wiring (`maybeStartAiRuntimeWorker`, default-off)
- ✅ Echo load-smoke PASS (provider-free, on staging)
- ✅ Dashboard `weekly_report` widget
- ✅ Admin AI queue visibility (jobs/detail/queue-health, retry/cancel)
- ✅ Kill switches (hard env gates)
- ✅ Provider budget guard (env-gated, fail-closed, pre-provider)
- ✅ `providerCostUsd` ledger (dollar-accurate budget)
- ✅ Provider output parser hardening
- ✅ Safe plaintext fallback
- ✅ Tiny real `weekly_report` provider smoke PASS (1 job, 5 credits, cost stored, insight READY)
- ✅ Structured report rendering (never raw JSON)
- ✅ Widget polish (premium, demo-ready)
- ✅ User-facing AI job status UX (queued/processing/terminal, safe error copy)
- ✅ Production rollout checklist (`qa/ai-runtime-production-rollout-checklist.md`)
- ✅ Admin **soft** controls (runtime/worker toggles, emergency stop; `ai_runtime_control`)
- ✅ **Admin AI Providers (ADMIN-AI-PROVIDER-CONTROL-1)** — admin section + `ai_provider_configs` (NO secrets in DB; key status env-derived via `providerKeyStatus`; env defaults shown; `lastSuccessAt`/`lastErrorAt`/`lastErrorClass` diagnostics). Save («Сохранить (в БД)») persists env defaults as DB override rows after **ADMIN-AI-PROVIDER-SAVE-DEFAULT-FIX-1**.
- ✅ **Text model routing (MODEL-ROUTER-2)** — `lead_parse`/`task_parse`/`message_reply` route through the admin provider config; resolved provider/model logged in `ai_usage_ledger`. OpenAI text transport intentionally not implemented yet; explicit failure classes `provider_disabled`/`provider_unsupported`/`provider_key_missing`.

### ⬜ Remaining (planned)
- 🟡 STAGING-AI-CONTROLS-SMOKE-1 — runbook prepared (`qa/staging-ai-controls-smoke-1-runbook.md`); execution owner-gated (needs commit→deploy→owner run)
- ✅ AI-CONTROLLER-DOCS-1 — **this document**
- ✅ ADMIN-AI-CONTROLLER-SHELL-1 — the unified "AI Controller" admin section shell (nav + tabbed shell reusing Runtime/Queue/Budget + Finance; Overview + Roadmap placeholders; read-only on open)
- ✅ WEEKLY-REPORT-V2-PROMPT-QUALITY-1 — richer realtor-specific structured output (prompt V2 + V2 content superset + renderer; back-compatible with V1 cached reports; no runtime/billing/schema change)
- 🟡 AI-MODEL-POLICY-1 — per-taskType/tariff/user model selection. **Partially shipped:** Admin AI Providers + MODEL-ROUTER-2 already give per-useCase provider/model selection for text (`lead_parse`/`task_parse`/`message_reply`) + voice (`voice_transcription`); per-**tariff**/per-**user** policy is still future.
- ⬜ USER-AI-POLICY-1 — per-user AI enable/limits/blocks
- ⬜ AI-FINANCE-MARGIN-1 — cost vs. credit-revenue margin analytics
- ⬜ AI-LEAD-ANALYSIS-1 — per-lead AI analysis
- ⬜ AI-FOLLOW-UP-SUGGESTIONS-1 — next-action suggestions
- ⬜ AI-CLIENT-MESSAGE-DRAFTS-1 — drafted client messages
- ⬜ AI-TASK-PRIORITIZER-1 — task prioritization
- ⬜ AI-OBJECT-MATCHING-1 — client↔property matching
- ⬜ AI-DAILY-DIGEST-1 — daily digest
- ⬜ TELEGRAM-AI-OPERATOR (priority track) — Telegram as the fast operational CRM interface; reuses AI Runtime + confirm-before-save; usage/limits/cost will surface in AI Controller. Canonical plan: `telegram-ai-operator-architecture.md` (DOCS-1 ✅). Waves 1–4 are separate tasks.
- ⬜ AI-AUDIT-VIEW-1 — admin view of AI audit trail (`ai_runtime_controls_updated`, etc.)
- ⬜ AI-RUNTIME-PROD-ROLLOUT-1 — controlled production enablement (per checklist)

---

## 2. AI Controller — target admin architecture

A single future admin section (**AI Controller**) centralizes all AI management. It is **read-only on render**,
admin-gated (`isAdminMiddleware`), and exposes only safe DTOs (flags/limits/spend/status — never secrets, prompts,
or raw provider output). It **composes existing endpoints** first, then adds new ones per sub-section.

Status legend: ✅ exists · 🟡 partial (exists elsewhere, not yet unified) · ⬜ not built.

| # | Sub-section | Purpose | Data shown | Controls / actions | Safety restrictions | Exists? |
|---|---|---|---|---|---|---|
| 1 | **Overview** | One-glance AI health + safety model | safety model explainer + honest section index (live KPIs to add later) | none (tabs to sub-sections) | read-only, no fetch on open | ✅ shell (ADMIN-AI-CONTROLLER-SHELL-1); live KPI roll-up TBD |
| 2 | **Runtime Controls** | Soft narrow-only switches over hard env | hard env gates (read-only), soft runtime/worker, emergency stop, effective status | toggle soft runtime/worker, emergency stop/clear (ConfirmDialog) | admin can only NARROW; env is hard switch; audited | ✅ (ADMIN-AI-RUNTIME-CONTROLS-1) |
| 3 | **Queue / Jobs** | Inspect & nudge jobs | jobs list/detail, attempts timeline, queue health, stuck/failed | retry (uncharged terminal only), cancel | no provider/charge/enqueue from reads; retry never double-charges | ✅ (ADMIN-VISIBILITY-1) |
| 4 | **Provider Budget** | Guard config & spend | guard enabled, daily/monthly limits, spend, fail-closed, reason | none in-app (env-set); display only | env-configured; guard fails closed; no secret | ✅ status (KILL-SWITCH-1); limits set via env |
| 5 | **AI Finance** | Cost & usage finance | usage rows, `providerCostUsd`, credits, CSV export | filters, export | rounded cost only; no raw usage/prompt | 🟡 (AI Finance section exists; fold in) |
| 6 | **Insights** | Cached AI outputs | `ai_insights` by user/scope/type, status, generatedAt | invalidate/refresh (future, explicit) | no provider on view; content is sanitized | 🟡 (cache + job-linkage exist; no browser) |
| 7 | **Users / Blocks** | Per-user AI policy | per-user AI-block, credits, usage | block/unblock, set limits (future) | billing stays authority; no credit bypass | 🟡 (`isAiBlocked`/credits exist; not unified) |
| 8 | **Models / Policies** | Model selection policy | provider/model per useCase (text + voice), fallbacks; per-tariff/user TBD | edit + persist per-useCase config (Admin AI Providers); per-tariff/user policy future | NO secrets in DB; key status env-derived; OpenAI text transport not yet implemented | 🟡 per-useCase shipped (ADMIN-AI-PROVIDER-CONTROL-1 + MODEL-ROUTER-2); per-tariff/user = AI-MODEL-POLICY-1 ⬜ |
| 9 | **Prompts** | Prompt policy/versioning | prompt version per taskType, change history | edit/version (future) | prompts never shown to end users; admin-only; redacted in logs | ⬜ (prompts in code today) |
| 10 | **Audit Log** | AI admin action trail | `ai_runtime_controls_updated` + future AI admin events (actor/before/after/reason) | filter/view | scrubbed metadata; no secrets | 🟡 (`auditLog` writes exist; no view) |
| 11 | **Rollout / Smoke** | Rollout & smoke status | checklist state, last staging/prod smoke result, deployed SHA | links to runbooks | docs-driven; owner-gated actions | 🟡 (checklist + runbooks exist as docs) |

**Build approach:** ADMIN-AI-CONTROLLER-SHELL-1 ✅ (2026-06-10) created the **shell + Overview + Roadmap** and
homes the existing Runtime Controls + Queue/Jobs + Provider Budget (via `AdminAiRuntimeSection`) and AI Finance
(via `AdminAiFinanceSection`) under one tabbed nav — pure composition, no duplicated logic, existing sections
retained. New sub-sections (Models, Prompts, Users policy, Insights browser, Audit view, Rollout/Smoke surface)
land as their own tasks and plug into the shell's tabs. Files: `frontend/src/features/admin/ai-controller/`.

---

## 3. Platform rules for every future AI feature

Non-negotiable rules — enforced by code review + source-scan contract tests:

1. **Runtime-routed** — every async/billable AI feature goes through **AI Runtime** (queue → worker → runner). No bespoke pipelines.
2. **No direct provider calls** from controllers or the frontend. The provider call lives **only** inside a runner (`services/ai-runtime/tasks/*`).
3. **No provider call on page load.** Page render is **read-only** (cached insight read only); generation is an explicit user/admin action.
4. **No ledger writes outside the billing path.** `billing.ts` is the sole charge site; exactly-once via `chargedLedgerId`.
5. **No raw provider output / prompt / secrets** in frontend, admin, logs, or DTOs. Only sanitized display fields + safe content-free reason tokens.
6. **Every new `taskType` must define:** cost policy (credits) · model policy · permissions (who/which tariff) · result cache strategy (`ai_insights` scope/type) · admin visibility · safe error mapping · tests.
7. **Failed / cancelled / budget-blocked jobs must NOT charge** ("Кредиты не списаны").
8. **Provider cost tracked when available** (`providerCostUsd` on the ledger row) so the budget guard stays dollar-accurate; never fabricated.
9. **Admin controls can only NARROW access; env remains the hard switch.** `effective = hardEnv && soft && !emergencyStop`. Admin can never widen past env.
10. **Gated + default-off.** New AI runtime capabilities ship behind env gates, default OFF, and respect the soft controls + provider budget guard.
11. **Tests-first / contract-guarded.** Source-scan contracts assert: no provider import in controllers, no charge/enqueue on reads, no secrets in DTOs, read-only render.

A new taskType is "platform-complete" only when all of rule 6's seven artifacts exist.

---

## 4. Recommended near-term order

1. **STAGING-AI-CONTROLS-SMOKE-1** — validate the soft controls on staging (owner-run; runbook ready).
2. **AI-CONTROLLER-DOCS-1** — this document. ✅
3. **ADMIN-AI-CONTROLLER-SHELL-1** — unified AI Controller shell + Overview; re-home existing sub-sections.
4. **WEEKLY-REPORT-V2-PROMPT-QUALITY-1** — improve the flagship output (more reliable JSON, fewer fallbacks).
5. **AI-MODEL-POLICY-1** — per-taskType/tariff/user model selection (foundation for cost control + quality).
6. **USER-AI-POLICY-1** — per-user AI enable/limits/blocks (foundation for tariff-aware AI).
7. **AI-FINANCE-MARGIN-1** — cost vs. credit-revenue margin analytics.
8. **AI-LEAD-ANALYSIS-1** — first new user-facing AI feature beyond weekly_report.
9. **AI-FOLLOW-UP-SUGGESTIONS-1** — next-action suggestions (high sales value).
10. **AI-RUNTIME-PROD-ROLLOUT-1** — controlled production enablement (per the rollout checklist).

Rationale: prove controls (1) → centralize management (3) → raise flagship quality (4) → put the policy spine in
place (5–6) so every later feature is per-model/per-tariff/per-user by construction → ship user-facing value
(8–9) → roll out to prod (10).

---

## 5. Minimum "sellable wow" package

Before the AI story is used in sales/demo, this minimum must be in place:

- ✅/🔧 **Polished weekly report** — done; raise to V2 quality (#4) for demos.
- ⬜ **AI Controller visible** to the admin/internal team (#3) — the "we control & monitor AI" story.
- ✅ **Weekly Report V2 quality** (#4) — realtor-specific action digest shipped (prompt V2 + structured sections; back-compatible). Tune wording with real provider output during rollout.
- ⬜ **AI Lead Analysis** (#8) — visible per-lead intelligence.
- ⬜ **AI Follow-up Suggestions** (#9) — actionable next steps that feel like an assistant.
- ⬜ **Production rollout controlled & monitored** (#10) — gates, budget guard, soft controls, admin visibility.

Until these are met, demo the AI weekly report + the empty/cached states only; do not over-promise the broader
AI assistant story.

---

## 6. Related documents
- `ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md` — per-block implementation history + decisions.
- `ai-workspace/history/completed-work.md` — completed AI tasks (detailed).
- `ai-workspace/qa/ai-runtime-production-rollout-checklist.md` — production rollout/operating runbook.
- `ai-workspace/qa/staging-ai-controls-smoke-1-runbook.md` — soft controls staging smoke (owner-run).
- `ai-workspace/architecture/comisio-backend-developer-handbook.md` §3a — AI Runtime status for agents.
