# Product Roadmap — Comisio (RieltCRM)

**Обновлён:** 2026-05-31  
**Язык:** русский  
**Статус выполненного:** в `ai-workspace/history/completed-work.md`

> Этот файл — живой roadmap. Обновляй статусы при каждом значимом прогрессе.
> Детальные task-файлы в `/tasks/`. Execution order — в `next-execution-plan.md`.

---

**Обновлён:** 2026-06-01

## TL;DR — фазы продукта

- **Phase 0–2 (готово):** auth, CRUD, Telegram bot, EU AI Gateway, AI Finance, Comisio Coins, PROD rollout. См. `completed-work.md`.
- **Phase 3 (в основном готово):** CRM-UX-1 — quickviews, dashboard, footer, **Comisio 2.0 visual rollout по основным `/app/*` страницам** (PAGE-POLISH-1A..G + VISUAL-STANDARD-1).

### 🎉 Current milestone — Backend Refactor Phase #1 CLOSED (2026-06-07)

After **BACKEND-REFACTOR-CLOSURE-1** ✅ 2026-06-07, Backend Refactor Phase #1 is **CLOSED**. The phase covered the foundation pass: service extraction (BL-189/190), error-handling foundation (BL-191/192/193), scheduler testability (BL-195), Avito split BL-196..BL-210 (avito.service.ts deleted; services/avito/index.ts canonical surface; 12 modules), and architecture gating (BL-211, 41 tests). Backend baseline **1416/1416** (+663 from 753). Docs synchronized (BACKEND-DOCS-SYNC-2 ✅).

**Standalone closure report:** [`ai-workspace/history/backend-refactor-phase-1-closure.md`](../history/backend-refactor-phase-1-closure.md) — full sequence table, test deltas, before/after, deferred items, risks, handoff checklist.

**Important:** This closure does NOT mean no future refactor. It records that the Phase #1 foundation pass is complete.

**Next product/engineering milestone — operational validation (in order):**
1. **STAGING-SMOKE-AFTER-REFACTOR-1** ✅ done 2026-06-07. Staging probes all green (`/api/health` 200; SPA shell 4/4; 6 protected API endpoints clean 401; 3 Avito read-only endpoints clean 401). 0 🔴 bugs. Report: [`ai-workspace/qa/staging-smoke-after-refactor-1-report.md`](../qa/staging-smoke-after-refactor-1-report.md).
2. **AVITO-INTEGRATION-SMOKE-1** 🔵 owner-deferred — real Avito integration smoke. Owner decided to connect Avito later; does NOT block the load-testing programme.
3. **BACKEND-LOAD-TEST-PLAN-1** ✅ done 2026-06-07 — staged load-testing plan. NEW [`ai-workspace/qa/backend-load-test-plan-1.md`](../qa/backend-load-test-plan-1.md) (13 sections; 8 scenario groups; 5 profiles Smoke / Baseline / Spike / Soak / Production tiny smoke; metrics + thresholds + abort triggers; proposed k6 harness structure not created in this block).
4. **BACKEND-LOAD-TEST-HARNESS-1** ✅ done 2026-06-08 — safe-by-default k6 harness scaffolded under `load-tests/k6/` (14 files) + `backend/test/load-test-harness.contract.test.ts` static safety guards (+61 tests). 0 npm deps; 0 k6 install; 0 runs.
5. **BACKEND-LOAD-TEST-DRY-RUN-1** ✅ done 2026-06-08 (partial — k6 install pending). Static validation green; k6 not installed locally so `k6 inspect` ×4 + the tiny 1 VU / 30 s public-only smoke deferred to owner-driven follow-up. 0 🔴 bugs. Report: [`ai-workspace/qa/backend-load-test-dry-run-1-report.md`](../qa/backend-load-test-dry-run-1-report.md).
5a. **BACKEND-LOAD-TEST-DRY-RUN-FINISH-1** ⏸ blocked 2026-06-08. Re-attempted to finish DRY-RUN-1; **k6 still not installed**; per FINISH-1 hard constraint, no install attempted, no `k6 inspect`, no tiny smoke. Local validation re-verified green. **Single prerequisite:** owner installs k6 externally (`brew install k6` or per docs; do NOT add to `package.json`). Updated report appended to the DRY-RUN-1 report (Update log + cumulative Findings + "Whether RUN-1 is approved").
6. **BACKEND-LOAD-TEST-RUN-1** 🔴 smoke FAILED at the gate 2026-06-08 (latency healthy; 0 5xx; `http_req_failed` 62.17 % from backend `express-rate-limit` 429 storm at single-IP 5-VU load). Baseline/Spike/Soak NOT run. 0 production traffic / 0 real Avito ops / 0 source changes. Report: [`ai-workspace/qa/backend-load-test-run-1-report.md`](../qa/backend-load-test-run-1-report.md).
6a. **RATE-LIMIT-TUNING-1** ✅ done 2026-06-08. Env-driven IP bypass on the global limiter only (precise; revertable; auditable). Production behaviour unchanged when `LOAD_TEST_BYPASS_IPS` unset (default). `authLimiter` (5/15min) and `uploadLimiter` (20/15min) intentionally NOT touched. NEW pure helpers + NEW contract test (+29 source-scan + helper purity assertions including NO-substring + NO-CIDR security pins). Backend tests 1477 → 1506/1506. 0 deps; 0 schema; 0 frontend.
7. **BACKEND-LOAD-TEST-RUN-1-RERUN** ✅🟡 done 2026-06-08. Smoke + Baseline + Spike fully GREEN. Soak (owner-approved 30 min) backend-side GREEN (0 5xx; p(95) 121 ms; latency flat) but `http_req_failed` crossed due to runner-side NAT-pool egress-IP rotation, not a backend regression. RATE-LIMIT-TUNING-1 bypass works correctly as designed. Report: [`ai-workspace/qa/backend-load-test-run-1-rerun-report.md`](../qa/backend-load-test-run-1-rerun-report.md).
8. **LOAD-TEST-FOUNDATION-DECISION-1** ✅ recorded 2026-06-09. Owner accepted the public / SPA-shell load-test foundation (path 1). `RATE-LIMIT-TUNING-2` → optional/backlog. AI Runtime re-gated behind a new required auth-enabled CRM load test.
9. **AUTH-ENABLED-CRM-LOAD-TEST-1** ✅ **PASS 2026-06-09 (bearer / Option B).** All four profiles green (sanity/baseline/spike/soak): combined 132,672 reqs, 0.00 % failed, 0 5xx, 0 429, 0 login calls; all authenticated CRM reads 200 under 25-VU sustained + 100-VU burst + 30-min soak; p95 141–194 ms, no soak drift, no token expiry, 0 DB/Prisma signals. (Earlier email/password re-entry was RED on authLimiter — harness/env, not a backend defect; resolved via Option B bearer token.) Report: [`ai-workspace/qa/auth-enabled-crm-load-test-1-report.md`](../qa/auth-enabled-crm-load-test-1-report.md). **🔓 AI Runtime gate OPEN (owner-gated).**
10. **AI-RUNTIME-QUEUE-READINESS-PLAN-1** (BL-198) ✅ done 2026-06-09 (planning). Plan: [`ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md`](../plans/ai-runtime-queue-readiness-plan-1.md). Recommended PRIMARY DB-backed `ai_jobs` queue + in-process SKIP-LOCKED worker; FALLBACK Redis/BullMQ behind the same adapter; charge-on-success-only; ledger correlation via existing columns (no ledger schema change); 10-block implementation sequence; 6 open owner decisions. 0 runtime/schema/dep changes.
11. **AI Runtime implementation series** (owner-gated, each block tests-first): **AI-RUNTIME-SCHEMA-1** ✅ done 2026-06-09 (additive `ai_jobs`+`ai_job_attempts` models + enums + migration; `AiUsageLedger` unchanged; +20 tests; backend 1526/1526; 0 runtime/deps) → **AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b** ✅ done 2026-06-09 (storage-agnostic adapter at `services/ai-runtime/`; enqueue/get/list/cancel/claim/mark*/attempts; pure policy helpers; §7b guard enforces adapter-only; +37 tests; backend 1563/1563; 0 deps/provider/ledger-write/worker) → **WORKER-SKELETON-1 / BL-198c** ✅ done 2026-06-09 (env-gated inert-by-default in-process worker skeleton; pure echo exec + claim→attempt→mark lifecycle + stoppable gated poller; no provider/ledger/charge; startup wiring deferred; +17 tests; backend 1580/1580; 0 deps) → **JOB-API-1 / BL-198d** ✅ done 2026-06-10 (thin authenticated `POST/GET/DELETE /api/ai/jobs` over the adapter; all /jobs gated by `AI_RUNTIME_ENABLED` → 503 when off; taskType allow-list = only `worker_skeleton_echo`; ownership/cross-user 404; create-job limiter; no provider/charge/ledger/worker-boot; §8b guard; +30 tests; backend 1610/1610; app.ts untouched) → **LEDGER-INTEGRATION-1 / BL-198e** ✅ done 2026-06-10 (billing/ledger layer only; pricing + preflight + charge-on-success exactly-once via `chargedLedgerId` latch; `worker_skeleton_echo` non-billable, `weekly_report` billable/5 but not yet enabled; `ai-credits.service`/schema unchanged; §7d guard; +26 tests; backend 1636/1636; first-real-task + worker-boot + API charge deferred) → **AI-INSIGHTS-LAZY-CACHED-1 / BL-198k** ✅ done 2026-06-10 (backend AI insight cache contract/schema foundation; additive `ai_insights` model + 2 enums + migration; `insights.ts` read-state/cache service; page read never enqueues/charges, cache hit never charges, placeholder/system `isAiGenerated=false`; §7e guard; +27 tests; backend 1663/1663; frontend AI bars + generate/refresh API + `weekly_report` generation deferred) → **AI-RUNTIME-WEEKLY-REPORT-RUNNER-1 / BL-198l** ✅ done 2026-06-10 (first real async AI task; NEW `tasks/weekly-report-runner.ts` = sole provider carve-out: bounded count-only CRM context → `requestClaudeJson` reusing claude.service transport with `parseLeadText` untouched → parse/sanitize → cache READY into `ai_insights`; worker dispatches weekly_report→runner and charges exactly-once **after** success via the billing finalizer; `weekly_report` enabled in the Job API with billing preflight 402/403, still gated + explicit-only; no app.ts/worker-boot/frontend/schema change; §7b/§7d/§7f guard; +15 tests; backend 1678/1678) → **AI-RUNTIME-WORKER-BOOT-WIRING-1 / BL-198m** ✅ done 2026-06-10 (worker boot wired into `app.ts` — `maybeStartAiRuntimeWorker()` after `listen` + `stopAiRuntimeWorker()` on SIGTERM/SIGINT; **DEFAULT-OFF** — starts only when `AI_RUNTIME_ENABLED`+`AI_RUNTIME_WORKER_ENABLED` both true; no env/schema/deps change; no provider/charge/loop in boot; §7g guard; +2 tests; backend 1680/1680; only app.ts + guard touched) → **AI-RUNTIME-LOAD-SMOKE-1 / BL-198h** ✅ script/runbook done 2026-06-10 (NEW `load-tests/k6/ai-runtime-smoke.js` + `scenarios/ai-runtime-echo.js`, ECHO-ONLY/provider-free/charge-free; runbook with prereqs/criteria/DB-verification/cleanup; harness §8 guard; `k6 inspect` ✅; backend 1691/1691; **execution owner-gated — needs both gates + token + migrated DB, no faked metrics**) → ****DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1** ✅ done 2026-06-10 (first user-facing AI surface: cached weekly_report widget — thin read endpoint `GET /api/ai/insights/dashboard/weekly-report` (no enqueue/charge/provider; never generates on render), explicit Generate/Refresh via `POST /ai/jobs` weekly_report with bounded polling + 5-credit cost + 402/403; old "AI · что важно" computed strip relabelled "Сводка · что важно" since it was non-AI mislabelled AI; §8c guard; backend 1702/1702; 0 deps) → **ADMIN-VISIBILITY-1** ✅ done 2026-06-10 (admin AI queue observability/control: `services/adminAiRuntime.service.ts` + `controllers/admin-ai.controller.ts` + 5 routes under `isAdminMiddleware` — jobs list/filters, detail w/ attempts+ledger/insight linkage, queue-health, retry, cancel; safe DTO scalars-only; cancel reuses adapter, retry = guarded re-queue of FAILED/EXPIRED+uncharged→QUEUED never double-charging; `AdminAiRuntimeSection` health cards+table+filters+detail+ConfirmDialog actions, read-only on render; §8d guard; backend 1719/1719; 0 deps) → **KILL-SWITCH-1** ✅ done 2026-06-10 (formal AI safety rail: NEW `services/ai-runtime/safety.ts` — gates + pure `evaluateProviderBudget` + DI `assertProviderBudgetAvailable`/`getAiRuntimeSafetyStatus`; **provider budget guard env-gated + fail-closed, wired immediately before the provider call** in the weekly_report runner → block = terminal `AI_PROVIDER_BUDGET_EXCEEDED`, no provider/charge/READY-insight, runner marks insight FAILED; admin retry 503 when runtime off; admin + dashboard safety badges/banner; `.env.example` documents gates+budget default-OFF; no schema change reusing `providerCostUsd`; +18 tests; backend 1737/1737; caveat: ai_job cost not recorded yet → effective weekly_report spend currently 0, rail in place) → **AI-PROVIDER-COST-LEDGER-1 / BL-198p** ✅ done 2026-06-10 (closes that caveat — the runner captures `providerUsage` from `requestClaudeJson` → the worker forwards it → `chargeAiJobOnSuccess` threads `providerCostUsd` into the single existing `spendAiCredits`, persisting it on the ledger; the budget guard now sums real cost → **dollar-accurate**; `providerCostUsd` = infra cost metadata, NOT the credit charge; exactly-once preserved; echo/failed/budget-blocked write no cost; no schema/migration/deps; §7d strengthened; +8 tests; backend 1745/1745) → **WEEKLY-REPORT-PROVIDER-OUTPUT-HARDENING-1 / BL-198q** ✅ done 2026-06-10 (first real provider smoke — 1 UI job `cmq7urdxw…` — reached provider and FAILED SAFELY: 3/3 `invalid_provider_output`, no charge/ledger, insight FAILED → proved engine + safe-failure; root cause = naive first-`{`/last-`}` splicing wrapped JSON; fix = stronger JSON-only instruction + tolerant `extractJsonObjectFromModelOutput` (fenced/prose/object/BOM; whole-parse-first rejects top-level array, then scans all balanced spans, skips invalid schema-echo) + strict `parseWeeklyReportProviderOutput` with safe content-free reason tokens as `errorMessage`; no raw output exposed; invalid stays uncharged; §7f strengthened; no schema/deps; +13 tests; backend 1758/1758) → **WEEKLY-REPORT-PLAINTEXT-FALLBACK-1 / BL-198r** ✅ done 2026-06-10 (second real smoke — 1 UI job `cmq7vk301…` — reached provider and FAILED SAFELY: 3/3 `no_json_object`, no charge → provider returned PLAIN TEXT not JSON; fix = `buildWeeklyReportPlaintextFallback` triggered only on `no_json_object`: strips BOM+fence, accepts contentful prose as the `summary` with empty detail arrays; conservative rejects empty/too-short/provider-error/HTML/secret with safe reason tokens; sanitized summary only, raw output never exposed; other JSON failures still fail hard uncharged; on success normal SUCCEEDED→READY→charge-once→cost path; dashboard unchanged; no schema/deps; +13 tests; backend 1771/1771) → **TINY-WEEKLY-REPORT-PROVIDER-SMOKE-1 ✅ PASS 2026-06-10** (Run #3, staging UI, 1 job `cmq7w2r5…`: SUCCEEDED 1/3 ~8.0s → ai_insights READY → 5 credits charged → AiUsageLedger row → chargedLedgerId set → **providerCostUsd $0.0055 stored & visible in admin finance** [sonnet-4-6, 326/300 tok, ≈0.49 ₽] → dashboard cached, no duplicate render-charge → admin linkage correct; full billable loop proven against the real provider; docs-only) → **WEEKLY-REPORT-RESULT-RENDERING-1 / BL-198s** ✅ done 2026-06-10 (frontend-only: the widget rendered `insight.content` directly but a successful report's content/summary can arrive as a JSON string → raw braces; fix = NEW pure `weeklyReportContent.ts` normalizer accepting object / JSON-string / double-encoded summary / plain text, `JSON.parse`-only, never throws, never shows raw braces for parseable input, normalizes string[] & `{title,text}[]` lists, metrics → safe badges; widget renders sections + metrics + soft hint; CSS wraps long text; no regressions; no backend/schema/deps; +3 contract assertions + 9-case normalizer check; backend 1774/1774) → **FRONTEND-STATUS-1** ✅ done 2026-06-10 (user-facing AI job status UX: `aiJobStatus.ts` maps all 7 `AiJobStatus` values + safe error copy; `AiJobStatusBadge` + `AiJobProgressNotice` timeline/attempt/timeout; widget shows queued/processing/terminal, job `result` never exposed; frontend-only; +10 tests; backend 1789/1789) → **AI-RUNTIME-ROLLOUT-CHECKLIST-1 / DOCS-1** ✅ done 2026-06-10 (docs-only operating runbook [`ai-workspace/qa/ai-runtime-production-rollout-checklist.md`](../qa/ai-runtime-production-rollout-checklist.md): proven status / safety model / staging cleanup / prod preflight / step-by-step enablement [1 job first] / rollback [config-only gates] / monitoring / demo script / caveats / next backlog). **AI Runtime is now staging-validated end-to-end (real paid weekly_report smoke PASS); production rollout is NOT done — prod gates stay OFF until the owner runs the §E enablement; no production provider traffic has been run.** **Recommended next: AI-RUNTIME-PROD-ROLLOUT-1.** **⚠️ staging cleanup still owner-gated:** unset `LOAD_TEST_BYPASS_IPS`, return AI gates to false, rotate exposed token. → **ADMIN-AI-RUNTIME-CONTROLS-1** ✅ done 2026-06-10 (soft, admin-level runtime/worker/emergency-stop switches ON TOP of the hard env gates — admin can only NARROW; additive `ai_runtime_control` table; `createJob` 503 `AI_RUNTIME_ADMIN_DISABLED` when soft-off; worker per-tick soft-pause gate; admin panel + audited PATCH; +19 tests; backend 1808/1808) → **STAGING-AI-CONTROLS-SMOKE-1** 🟡 prepared/owner-run (runbook ready) → **AI-CONTROLLER-DOCS-1** ✅ done 2026-06-10 (NEW [`ai-workspace/architecture/ai-controller-architecture.md`](../architecture/ai-controller-architecture.md): AI block checklist, target **AI Controller** admin section [Overview/Runtime Controls/Queue/Provider Budget/AI Finance/Insights/Users-Blocks/Models-Policies/Prompts/Audit/Rollout], platform rules for new AI features, recommended order, minimum "sellable wow" package).

**AI platform direction (см. `architecture/ai-controller-architecture.md`):** the AI block grows as a platform — every new AI feature is per-feature/user/model/tariff/taskType, routed through AI Runtime, and eventually managed from one admin section "AI Controller". Recommended order: STAGING-AI-CONTROLS-SMOKE-1 → AI-CONTROLLER-DOCS-1 ✅ → ADMIN-AI-CONTROLLER-SHELL-1 ✅ → WEEKLY-REPORT-V2-PROMPT-QUALITY-1 ✅ → AI-MODEL-POLICY-1 → USER-AI-POLICY-1 → AI-FINANCE-MARGIN-1 → AI-LEAD-ANALYSIS-1 → AI-FOLLOW-UP-SUGGESTIONS-1 → AI-RUNTIME-PROD-ROLLOUT-1.

**Telegram AI Operator — приоритетное направление (см. `architecture/telegram-ai-operator-architecture.md`):** Telegram = быстрый операционный интерфейс Comisio CRM (не отдельный чат-бот): голос/текст/фото/форвард → структурный черновик → confirm-before-save → безопасная запись в CRM; биллинговые/генеративные задачи идут через AI Runtime; web CRM — источник истины. Волны: **Wave 0 docs ✅ (TELEGRAM-AI-OPERATOR-DOCS-1)** → Wave 1 (text-to-task / add-note / parse forwarded lead / confirm-before-save) → Wave 2 (voice + property-from-photos + 3 описания + показ/выезд + travel buffer) → Wave 3 (matching + daily digest + follow-up) → Wave 4 (Telegram AI в AI Controller + Model/User/Cost Policy + margin + audit). Существующий синхронный Telegram `lead_parsing` не меняется. Model Policy / User AI Policy обслуживают оба трека (web + Telegram).
12. Optional/backlog: `LOAD-TEST-AUTH-FIX-1` (BL-227), `RATE-LIMIT-TUNING-2` (BL-224). ⚠ Owner after the load-test window: unset `LOAD_TEST_BYPASS_IPS` on staging Coolify + rotate/remove the staging token.
10. **RATE-LIMIT-TUNING-2** ⏸ optional / backlog (Later).
11. → **AI Runtime planning** (after AUTH-ENABLED-CRM-LOAD-TEST-1 green) → **BACKEND-PERFORMANCE-FIXES-1** (conditional) → optional **PROD-TINY-READONLY-SMOKE-1** (owner-approved).

**Later milestones (stay deferred — do NOT mix into operational validation):**
- **Security hardening:** AVITO-TOKEN-ENCRYPT-AT-REST-1, APIKEY-HASH-AT-REST-1.
- **AI Runtime planning + implementation:** AI-RUNTIME-QUEUE-READINESS-PLAN-1 (BL-198, planning-only), Redis/Arq/worker runtime, AI Runtime.
- **Schema:** BL-174 PROPERTY-LISTING-CATEGORY-PERSISTENCE-1.
- **Second-wave hardening:** Telegram, Settings, Deals, Clients, Properties, Admin.
- **Frontend follow-ups:** EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1 (owner approval).

- **Phase 4 (текущая, стабилизация):** ARCHITECTURE-AUDIT-1 ✅ → **1A..1F ✅** → **1G.1..1G.7 ✅ (Block 1 complete)** → **FLOW-QA-1 ✅** → **FLOW-FIX-1A..1D ✅** → **DEAL/CLIENT/PROPERTY-EDIT-POLISH-1 ✅** → **MOBILE-PASS-1 ✅** → **MOBILE-FIX-1A ✅** → **AUTH-VISUAL-POLISH-1 ✅** → **MOBILE-FIX-1C ✅** → **MOBILE-FIX-1B audit ✅** → **MOBILE-FIX-1B.2-trim ✅** → **PERF-1 ✅** → **PERF-2 ✅** → **PROPERTY-QUICKVIEW-1 ✅** → **CREATE-DEAL-FROM-PROPERTY-1 ✅** → **NEW-PAGES-POLISH-1 ✅** → **CONFIRM-DIALOG-ADOPTION-1 ✅** → **CONFIRM-DIALOG-ADOPTION-1B ✅** → **TELEGRAM-MINIAPP-POLISH-1 ✅** → **SMALL-VISUAL-TOKEN-CLEANUP-1 ✅** → **ADMIN-TOKEN-POLISH-1 ✅** → **LANDING-POLISH-1 ✅** → **REAL-DEVICE-QA-1 🟡 prep-only** → **ADMIN-AI-FINANCE-QA-1 ✅** → **PROPERTY-RELATED-DEALS-1 ✅ 2026-06-03 (BL-134)** → **CALENDAR-INTERACTION-FIX-1 ✅ 2026-06-04 (BL-167)** → **CALENDAR-EVENT-UX-FIX-1 ✅ 2026-06-04 (BL-168)** → **FRONTEND-ARCHITECTURE-GUARD-1 ✅ 2026-06-04 (BL-169)** → **PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1 ✅ 2026-06-04 (BL-170)** → **PROPERTY-QUICKVIEW-PHOTO-VIEWER-1 ✅ 2026-06-04 (BL-171)** → **TASKS-MOBILE-CHECKBOX-FIX-1 ✅ 2026-06-04 (BL-172)** → **PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1 ✅ 2026-06-04 (BL-173)** → **PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1 ✅ 2026-06-04 (BL-175)** → **PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-1 ⚠️ ineffective 2026-06-04 (BL-176 wrong theory)** → **PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-2 ⚠️ ineffective 2026-06-04 (BL-177 CSS-only absolute on img — CSS shipped but rendered img still didn't fill due to button-direct-child quirk)** → **PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3 ✅ 2026-06-04 (BL-178 supersedes BL-176+BL-177: escape hatch — `<span class="pqv-thumb-frame">` wrapper inside button. Minimal JSX (2 wrappers) + CSS (new shared class, simplified img rules, cleaned mobile @540 leftovers). 21 tests updated in place; backend 675/675; staging owner re-smoke pending)** → **TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1 ✅ 2026-06-04 (BL-179)** → **TELEGRAM-MINIAPP-UI-FIX-1 ✅ 2026-06-04 (BL-180)** → **TASK-CREATE-MODAL-1 ✅ 2026-06-04 (BL-181)** → **CLIENT-CREATE-MODAL-1 ✅ 2026-06-04 (BL-182: NEW small CreateClientModal wraps existing ClientForm in ModalShell. ClientsListPage primary `<Link>`→`<button>` + EmptyState + render gated; FAB onCreateClient prop with deep-link fallback. **DashboardLayout intentionally NOT wired per prompt's bundle hygiene caution** — main bundle +0.06 kB only; modal on lazy chunk +4.48 kB. 15 source-scan tests with ClientForm/ClientNewPage regression guards. Backend 728/728)** → **DASHBOARD-ACTION-OVERLAP-FIX-1 ✅ 2026-06-05 (BL-183: owner smoke — на Dashboard CTA action arrow ("Все →") в правом верхнем углу draggable-блока перекрыт desktop drag-grip (`absolute top-2.5 right-2.5 z-20`, 28×28). Geometry: grip's left edge ≈ 38px от внешнего края блока, action's right edge ≈ 22px (`.dash-liquid-card` padding-right) → overlap ≈ 16px на hover. **Fix (CSS-only, scoped):** 2 marker-class в DashboardPage.tsx (`dash-grid-block` на wrapper draggable-блока, `dash-card-head` на CHead row); 1 правило в dashboard.css `@media (min-width: 1024px) { .dash-grid-block .dash-card-head { padding-right: 36px } }` (28px grip + 8px breathing). Mobile (<1024px) не затронут — grip там `hidden lg:block`. DnD handlers (`onDragStart`/`onDragEnd`/`onDragOver`) и grip position byte-for-byte preserved; AI Command Strip + KPI rows используют CHead но без `.dash-grid-block` wrapper — fix не протекает. 10 source-scan tests + BL-181/BL-182 carry-over guards. Main bundle 202.40 kB unchanged. Backend 738/738)** → **AI-ICON-CONSISTENCY-1 ✅ 2026-06-05 (BL-184: owner smoke — AI иконка визуально inconsistent across surfaces. InsightBanner (shared, 7 страниц) renderил filled 5-point star; AI Command Strip на Dashboard — lightning bolt polygon; AdminPage AI Финансы nav — heart-rate/pulse polyline. **Fix (frontend-only, ~30 net lines):** NEW shared primitive `@/components/comisio/AiIcon.tsx` рендерит canonical filled 5-point star с `fill="currentColor"` (caller controls size + colour); barrel re-export; InsightBanner replaces inline SVG → `<AiIcon />`; AICommandStrip replaces lightning bolt → `<AiIcon className="h-3.5 w-3.5" />`; AdminPage AI Финансы nav replaces pulse polyline → `<AiIcon className="h-4 w-4" />`. Container chrome (.dk-ai-mark rotating circle, .ai-cs-dot squircle, AdminNavItem box) preserved. AiCoinExplain 🪙 intentionally untouched (Coin currency ≠ AI agent — pinned by test). 15 source-scan tests + BL-181/BL-182/BL-183 carry-over guards. Main bundle 202.40 → 202.59 kB (+0.19 kB primitive), DashboardPage −0.21 kB, AdminPage −0.05 kB → net ≈ 0. Backend 738 → **753/753** (+15).)** → **BROWSER-UI-SMOKE-1-FINALIZE ✅ 2026-06-05 (BL-185: docs/QA closure — 16 owner findings closed by BL-164..BL-184; 0 open; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 explicitly deferred. **BROWSER-UI-SMOKE-1 code-level closed.** 0 code changes.)** → **PROD-ROLLOUT-READINESS-1 ✅ READY 2026-06-05 (BL-186: production rollout readiness audit. Owner manually проверил продукт достаточно и **decided to defer REAL-DEVICE-QA-1 (BL-128)** — physical session не выполнена, mobile/device issues после rollout будут отдельными fix-blocks (не closed; owner-deferred). Git: `dev` синхронизирован, 164 commits впереди `main`, working tree clean. Validation: backend 753/753, gateway 31/31, builds clean, predeploy ✅. 1 additive Prisma migration (`add_task_client_id`). No P0/P1 blockers. Verdict: **READY** pending owner approval.)** → **PROD-ROLLOUT-1 v2 ✅ COMPLETED 2026-06-05 (BL-187: owner explicitly approved; agent side ✅ — preflight + final validation (backend 753/753, gateway 31/31, builds clean, predeploy ✅) + fast-forward merge `dev → main` (`6987116 → ea851f2`, 165 commits) + push `origin/main`. **Owner side ✅:** Coolify deploy ✅ (API uptime reset); production Prisma migration executed on prod backend from `/app/backend` via `./node_modules/.bin/prisma` (no destructive commands; `migrate status` before/after "Database schema is up to date"; `migrate deploy` "No pending migrations to apply" — schema already applied); production smoke passed; rollback не понадобился. `REAL-DEVICE-QA-1` остаётся owner-deferred; `PROPERTY-THUMBNAIL-RAIL-DEFERRED-1` deferred (не блокер).)** → **BACKEND-REFACTOR-PLAN-1 ✅ planning 2026-06-05 (10-block sequence, tests-first per owner decision)** → **BACKEND-TEST-GAPS-2 ✅ 2026-06-05 (BL-188: tests-only behavior safety net. 4 mirror+source-scan test files = +88 tests; backend 753 → 841/841; API key sha256 + cron timing literals pinned as regression guards; 0 src/ changes; gateway 31/31; builds clean; predeploy ✅.)** → **TASKS-SERVICE-EXTRACT-1 ✅ 2026-06-05 (BL-189: first real backend refactor. NEW `services/tasks.service.ts` (147 LOC: shared constants + exported mapTask + CRUD methods; semantic errors). Controller thin (140 → 78 LOC, 0 prisma, 0 ownership imports). API byte-for-byte preserved. F3 RESOLVED in backend-contract-hardening (ALLOWED_DIRECT_PRISMA shrunk to {auth.controller.ts}). Backend 841 → 876/876 (+35).)** → **TASKS-VALIDATOR-EXTRACT-1 ✅ 2026-06-05 (BL-190: refactor 3/10. NEW `validators/tasks.validator.ts` (~70 LOC, re-uses schemas.ts, exports TaskValidationError + validateCreate/UpdateTaskBody). Routes drop `validate()` middleware. Controller imports + calls helpers, catches TaskValidationError, emits byte-for-byte identical 400 envelope. Service unchanged (defensive TITLE_REQUIRED kept). Backend 876 → 901/901 (+25).)** → **CONTROLLER-ERROR-ENVELOPE-1 ✅ 2026-06-05 (BL-191: refactor 4/10. NEW `utils/respond-error.ts` (~70 LOC, `respondError` + `respondValidationError`). Adopted в tasks.controller only — wire format byte-for-byte preserved; NO global middleware introduced. Other 6 controllers documented as remaining scope. Backend 901 → 916/916 (+15).)** → **GLOBAL-ERROR-MIDDLEWARE-1 ✅ 2026-06-05 (BL-192: refactor 5/10. NEW `middleware/error.middleware.ts` (~50 LOC, exports `errorMiddleware`, reuses BL-191 `respondError`, NEW defensive `headersSent → next(err)` guard, logger preserved). app.ts inline catch-all replaced with `app.use(errorMiddleware)` mounted last. Wire format byte-for-byte preserved. Controllers untouched. Backend 916 → 934/934 (+18).)** → **ERROR-CATCH-CLEANUP-1 ✅ 2026-06-05 (BL-193: refactor 6/10, tasks.controller only. Option B helper `handleUnexpectedTaskError(res, message, err)` collapses 4 duplicated catch tails; no `next(err)` (would change per-handler texts). Wire format byte-for-byte preserved; semantic branches and errorMiddleware untouched. Backend 934 → 955/955 (+21).)** → **ANALYTICS-SERVICE-AUDIT-1 ✅ 2026-06-05 (BL-194: refactor 7/10, tests-only. Extended analytics.behavior.test.ts 17 → 42 (+25). Behavior + shape + ownership + graceful-degradation + controller + routes pins. Documented inconsistency (emptyAnalytics revenueChart 2-key vs 3-key) pinned not fixed → future EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1. Backend 955 → 980/980 (+25).)** → **SCHEDULER-UNIT-TESTABILITY-1 ✅ 2026-06-05 (BL-195: refactor 8/10. NEW `services/scheduler.service.ts` (~140 LOC) — 3 named async jobs extracted from cron callbacks. `scheduler.ts` rewritten cron wiring only (118 → 33 LOC). Cron literals preserved. Backend 980 → 994/994 (+14).)** → **AVITO-SERVICE-SPLIT-PLAN-1 ✅ planning 2026-06-05 (BL-196: 0 code, planning-only audit. Produced 12-block split sequence + tests-first plan.)** → **AVITO-TEST-GAPS-1 ✅ 2026-06-05 (BL-197: 0 source runtime changes. 5 new test files = +126 tests covering XML escape + feed XML shape + controller behavior + import mappers + stats helpers. 6 documented quirks pinned. Backend 994 → 1120/1120 (+126).)** → **AVITO-TOKEN-TEST-GAPS-1 ✅ 2026-06-06 (BL-199: 0 source runtime changes. Single cohesive file `test/avito-token.behavior.test.ts` = +57 tests covering env accessors + fetchAvitoToken + refreshAccessToken (incl. `new || old` rotation + in-place mutation) + avitoFetch retry-once contract + OAuth connect URL shape + handleOAuthCallback positional sequence + token-leak prevention + security deferrals (AVITO-TOKEN-ENCRYPT-AT-REST-1 stays planning-only). Avito coverage now 208 tests. Backend 1120 → 1177/1177 (+57).)** → **AVITO-INGEST-TEST-GAPS-1 ✅ 2026-06-06 (BL-200: 0 source runtime changes. Single cohesive file `test/avito-messages.behavior.test.ts` (~720 LOC, 11 sections) = +74 tests covering input type + controller→service mapping + account lookup (is_active=true + 404 quirk) + property/publication fallback (tenant-scoped) + findOrCreateClient phone-first reuse + client defaults byte-for-byte (synthetic email avito-{customerId||chatId}@rieltcrm.local BL-179 family + Russian notes template) + conversation upsert (13 fields, onConflict avito_chat_id, **CRITICAL user_id: account.user_id security pin**, unread_count: 1 documented quirk) + **message upsert idempotency contract** (onConflict: external_message_id, direction: incoming, raw_payload: input) + sentAt reuse + return shape + 7 source-stability carry-overs (no services/avito + no token-encrypt + no queue + BL-197 webhook-auth-before-body + BL-199 token-isolation in ingest body). **Avito tests-only safety net COMPLETE at 282 tests total** (25+16+21+31+31+27+57+74). Backend 1177 → 1251/1251 (+74).)** → **AVITO-XML-EXTRACT-1 ✅ 2026-06-06 (BL-201: first real Avito source extraction; minimal-by-design — moved only the pure `escapeXml` helper (8 LOC) out of avito.service.ts. NEW `backend/src/services/avito/avito-xml.utils.ts` (8 LOC, byte-for-byte 5-replace chain, non-idempotent quirk Q1 preserved) + NEW `backend/src/services/avito/index.ts` (barrel re-exports only escapeXml). avito.service.ts adds 1 import + 1-line pointer comment, keeps all other 14+ exports/private functions. 7 buildFeedXml interpolation call sites unchanged. 5 affected tests updated (xml.behavior mirror retargeted + 4 new BL-201 pins; contract test source-scan retargeted; token/messages directory-absent pins relaxed to allowlist; feed.behavior unchanged). **Avito split progress: 1/9 extraction blocks done.** Backend 1251 → 1256/1256 (+5).)** → **AVITO-FEED-EXTRACT-1 ✅ 2026-06-06 (BL-202: second extraction — moved feed XML generation. NEW `backend/src/services/avito/avito-feed.service.ts` (~108 LOC: `export async buildFeedXml(feedToken)` body byte-for-byte + private `async getAccountByFeedToken(feedToken)` single-caller helper moved alongside + 2 inlined private helpers `supabase()` + `text()` with documented rationale why inlining beats shared module at 2 extractions). Feed module imports escapeXml from BL-201 utils. avito.service.ts removes both function bodies + escapeXml import + adds top-of-file `export { buildFeedXml } from './avito/avito-feed.service'` back-compat re-export so controllers see no change. Barrel `services/avito/index.ts` now exports {escapeXml, buildFeedXml} (16 banned identifiers + 6 banned `./avito-*` paths pinned in tests). XML wire format byte-for-byte preserved — 21-test avito-feed.behavior safety net + 7 NEW BL-202 positive pins guard the move. 3 tests modified, 2 unchanged (token + messages — already extraction-tolerant). Net +8 pins. **Avito split progress: 2/9 extraction blocks done.** Backend 1256 → 1264/1264 (+8).)** → **AVITO-IMPORT-MAPPER-EXTRACT-1 ✅ 2026-06-06 (BL-203A: third extraction — pure mapper helpers only. Splits broader AVITO-IMPORT-EXTRACT-1 into two safer halves. NEW `backend/src/services/avito/avito-import.mapper.ts` (~90 LOC: 3 inlined private helpers + 4 exported mappers byte-for-byte — `propertyTypeFromAvito` keyword priority дом\|house → зем\|land → офис\|коммер\|commercial → apartment default; `listingCategoryFromAvito` аренд\|rent wins over коммер → residential; `collectImageUrls` 3 keys from images + 2 from photos + Set dedup; `normalizeAvitoItem` 14-key result with `bathrooms: null` + `status: 'active'` hardcoded + fallback chains + `raw: item`). avito.service.ts removes 4 mapper bodies + adds 1 import; importItems body unchanged. Barrel `services/avito/index.ts` grew from 2 to 6 exports (across 3 source modules). 3 tests updated (+7 net pins). **Avito split progress: 3/9 extraction blocks done (now ~3/10 with BL-203 split).** Backend 1264 → 1271/1271 (+7).)** → **AVITO-IMPORT-SERVICE-EXTRACT-1 ✅ 2026-06-06 (BL-203B: fourth extraction — completes import path split. NEW `backend/src/services/avito/avito-shared.ts` (~30 LOC, 5 helpers byte-for-byte: `supabase()`/`text()`/`numberOrZero()`/`toIsoOrNow()`/`toArray()`) lands at the 3-modules-share-helpers threshold. NEW `backend/src/services/avito/avito-import.service.ts` (~140 LOC): exports `importItems(userId, deps)` + `upsertPublication` + private `replacePropertyPhotos`; exports `ImportDeps` type. **DI factory pattern** — service-side 3-line wrapper injects `{ requireActiveAccount, avitoFetch }` so OAuth-coupled privates stay in service. avito.service.ts removes ~117 LOC (3 function bodies) + adds 2-name import. avito-feed.service.ts + avito-import.mapper.ts refactored to import from shared (deduplicates BL-202 + BL-203A inlined copies). Barrel unchanged (6 static exports). 3 tests modified (+5 net pins). **Avito split progress: 4/10 extraction blocks done.** Backend 1271 → 1276/1276 (+5).)** → **AVITO-PUBLICATIONS-EXTRACT-1 ✅ 2026-06-06 (BL-204: fifth extraction — publication-flow surfaces. NEW `backend/src/services/avito/avito-publications.service.ts` (~110 LOC) exports `publishProperty(userId, propertyId, apiBaseUrl, deps)` + `syncPropertyPrice(userId, propertyId, deps)` + `getPropertyPublication(userId, propertyId)` (no deps, standalone) + `PublicationsDeps` type alias. Re-uses BL-203B `upsertPublication` from import.service + `supabase`/`text` from shared. Function bodies copied byte-for-byte; Avito API endpoints (`/autoload/v1/accounts/.../upload` + `/core/v1/items/.../update_price`) and feed URL template preserved verbatim. avito.service.ts removes 3 function bodies (~83 LOC) + now-unused `upsertPublication` import; adds 3-name import; replaces bodies with **3 thin wrappers** (DI for publish/syncPrice; passthrough for getPublication). Barrel unchanged (6 static exports). NEW `test/avito-publications.behavior.test.ts` with **28 source-scan pins** across 6 sections including 5 banned OAuth identifiers in PublicationsDeps + 2-throw guarantee on AVITO_PUBLICATION_NOT_FOUND + return-shape pins. **Avito split progress: 5/10 extraction blocks done.** Backend 1276 → 1304/1304 (+28).)** → **AVITO-STATS-EXTRACT-1 ✅ 2026-06-06 (BL-205: sixth extraction — stats sync function. NEW `backend/src/services/avito/avito-stats.service.ts` (~100 LOC) exports `syncPropertyStats(userId, propertyId, periodDays, deps)` + `StatsSummary` type (7 keys all `number`) + `StatsDeps` type alias mirroring BL-203B/BL-204 patterns. Re-uses BL-203B shared helpers. Function body copied byte-for-byte; Avito API endpoint `/stats/v1/accounts/${avito_user_id}/items` + POST body `{item_ids, period}` + StatsSummary 7-key build with defensive `numberOrZero` wrapping + 3-step stat selection fallback + onConflict `publication_id,stat_date` preserved verbatim. avito.service.ts removes StatsSummary type (8 LOC) + syncPropertyStats body (~65 LOC); adds 1 import + 3-line DI wrapper preserving public signature. Barrel unchanged (6 static exports). 16 source-scan tests retargeted on the new module + 11 new BL-205 pins (exports + StatsDeps with 5 banned OAuth identifiers + shared imports + 3 negative pins on service-side body fragments + DI wrapper shape + barrel non-re-export + 9 service-side surfaces stay). **Avito split progress: 6/10 extraction blocks done.** Backend 1304 → 1315/1315 (+11).)** → **AVITO-MESSAGES-EXTRACT-1 ✅ 2026-06-06 (BL-206: seventh extraction — incoming-message ingest. NEW `backend/src/services/avito/avito-messages.service.ts` (~125 LOC) exports `ingestIncomingMessage(input)` + `AvitoIncomingMessageInput` type (3 required + 8 optional) + private `findOrCreateClientForIncomingMessage`. **No DI factory** — ingest is webhook-driven; uses its own `avito_accounts.eq('avito_user_id', ...)` lookup; does NOT call requireActiveAccount/avitoFetch. The 3-line wrapper in service.ts is purely for back-compat + to keep contract-test export count stable. Imports `supabase`/`toIsoOrNow` from BL-203B shared + `clientsService` from `../clients.service`. Function bodies copied byte-for-byte; idempotency contract (`onConflict: 'external_message_id'`), unread_count: 1 overwrite quirk (Q7), synthetic email family, AVITO_ACCOUNT_NOT_CONFIGURED throw, and userId-from-account security invariant all preserved. avito.service.ts removes type + 2 function bodies (~111 LOC) + the now-unused `clientsService` import; adds 2-name import + 3-line back-compat wrapper. Barrel unchanged (6 static exports). 4 tests updated (+10 net pins) covering exports, helper privacy, shared/clientsService imports, 4 negative pins on service-side body absence, DI wrapper shape, barrel non-re-export, BL-201..BL-205 source-of-truth, OAuth/account surfaces stay. **Avito split progress: 7/10 extraction blocks done.** Backend 1315 → 1325/1325 (+10).)** → **AVITO-ACCOUNT-EXTRACT-1 ✅ 2026-06-06 (BL-207: eighth extraction — account status + disconnect. NEW `backend/src/services/avito/avito-account.service.ts` (~45 LOC) exports `getAccountStatus(userId)` + `disconnectAccount(userId)` + private inlined `getAccountByUserId` (Option A — service-side copy stays for requireActiveAccount DI; both bodies pinned byte-for-byte equal). Imports supabase + text from BL-203B shared. Function bodies copied byte-for-byte; 5-key getAccountStatus return shape preserved; **token-leak prevention** pinned negatively (return literal must NOT emit access_token/refresh_token); disconnectAccount UPDATE shape preserved. avito.service.ts removes 2 function bodies (~25 LOC) + adds 2-name import + 2 thin wrappers. Barrel unchanged. NEW `avito-account.behavior.test.ts` with **24 pins** across 5 sections + 4 carry-over tests updated. **Avito split progress: 8/10 extraction blocks done.** Backend 1325 → 1349/1349 (+24).)** → **AVITO-OAUTH-EXTRACT-1 ✅ 2026-06-06 (BL-208: ninth extraction — OAuth connect/callback. **Security-sensitive**. 2-module split: NEW `backend/src/services/avito/avito-oauth.config.ts` (~28 LOC, pure config: AVITO_OAUTH_URL + getClientId/getClientSecret/getOAuthRedirectUri env-var accessors byte-for-byte) + NEW `backend/src/services/avito/avito-oauth.service.ts` (~110 LOC: getOAuthConnectUrl + handleOAuthCallback + OAuthDeps type). DI factory for handleOAuthCallback (injects fetchAvitoToken from service). AVITO_API duplicated byte-for-byte (pinned). Function bodies copied byte-for-byte; OAuth scope literal byte-for-byte preserved (owner-forbidden change); state generation crypto.randomBytes(24) preserved; 15-min state TTL preserved; profile-fetch endpoint preserved; 7-field upsert + onConflict: 'user_id' preserved; return `{userId, avitoUserId, profileName}` only (no token leak). avito.service.ts removes consts + 4 function bodies (~91 LOC) + orphaned `import crypto` + adds 4 named imports + 2 thin wrappers; refreshAccessToken still imports getClientId/getClientSecret from config. Barrel unchanged (6 static exports). 6 tests modified (+13 net BL-208 pins in token test §10). **Avito split progress: 9/10 extraction blocks done.** Backend 1349 → 1362/1362 (+13).)** → **AVITO-TOKEN-EXTRACT-1 ✅ 2026-06-06 (BL-209: tenth and FINAL extraction — Avito split COMPLETE. NEW `backend/src/services/avito/avito-token.service.ts` (~95 LOC) exports fetchAvitoToken + refreshAccessToken + avitoFetch byte-for-byte. AVITO_API duplicated byte-for-byte across token.service + oauth.service (pinned). avito.service.ts removes const + 3 bodies (~77 LOC) + BL-208 oauth.config import (refresh moved out); adds 2-name token import. 5 wrappers unchanged — `{ fetchAvitoToken }` for handleOAuthCallback + `{ requireActiveAccount, avitoFetch }` for 4 DI factories. requireActiveAccount + getAccountByUserId remain in service (DI scaffolding). service.ts shrinks ~265 LOC → ~125 LOC. Barrel unchanged. 9 tests modified (+10 BL-209 pins in token.behavior §11). **🎉 Avito BL-196 split sequence COMPLETE: 10/10 extraction blocks done.** Backend 1362 → 1372/1372 (+10).)** → **BACKEND-ARCHITECTURE-GUARD-2 ✅ 2026-06-07 (BL-211: final tests-only closure block — backend refactor phase #1 CLOSED. NEW `backend/test/backend-architecture-guard.contract.test.ts` (~470 LOC, +41 tests across 9 sections): §1 Avito split anti-regression (avito.service.ts MUST NOT exist; barrel = canonical surface; 11 public surfaces exported; composition-only with 10 banned business-logic substrings); §2 Avito module boundaries (each of 11 modules owns its declared exports — token/OAuth/account/messages/stats/publications/import-service/import-mapper/feed/xml bodies live ONLY in their owner module); §3 controller → service architecture (no `@prisma/client` direct imports; `utils/prisma` outside allowlist `{auth.controller.ts}` flagged; avito.controller does NOT reach into per-module Avito paths); §4 scheduler architecture (wiring-only; 3 cron literals preserved); §5 error handling architecture (errorMiddleware mount count = 1; respond-error helper + tasks.controller adoption pinned); §6 no accidental security phase (project-wide sweep for 8 token-encryption helpers + 5 banned migration columns + 4 API-key cipher columns); §7 no accidental queue/AI Runtime phase (project-wide sweep for 8 queue libs + no `workers/` + no runAiTask/promptRegistry/schemaRegistry definitions); §8 no direct AI provider calls from controllers (6 banned imports across all 11 controllers); §9 Prisma/migration sanity (no `encryptedToken`/`tokenCipher`/`cipherText` model surfaces; controllers outside allowlist do NOT call `prisma.<model>.<crud>(`). Where a guard duplicates an earlier per-block test (BL-191/192/195/210), the duplication is intentional — high-level architecture gate closing BL-188..BL-210 sequence. **0 runtime source changes; no new dependencies; uses existing node:test + assert.** Backend 1375 → **1416/1416** (+41), gateway 31/31, frontend build clean 606ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Backend refactor phase #1 CLOSED.**)** → **AVITO-BARREL-CLEANUP-1 ✅ 2026-06-07 (BL-210: mechanical cleanup — Avito BL-196 split sequence FINALIZED. Deleted god-object `avito.service.ts` (Option A from prompt; ~189 LOC after BL-209 shrinkage). Widened `services/avito/index.ts` into canonical public surface (8 → ~90 LOC): same 6 pure re-exports (BL-201/202/203A) + 10 composition wrappers for service surface + AvitoIncomingMessageInput type re-export. Consolidated `requireActiveAccount` + private `getAccountByUserId` into `avito-account.service.ts` (BL-207 Option-A duplicate gone). Controller import path changed to `'../services/avito'`; all call sites unchanged. 11 tests retargeted (10 obsolete BL-207..BL-209 interim invariants flipped to BL-210 reality) + 3 new BL-210 guard tests (anti-zombie + canonical controller import + no-business-logic-in-barrel). Original 846-LOC god-object **gone**; new public path = `import * as avitoService from 'services/avito'`. Backend 1372 → 1375/1375 (+3).)** → AVITO-TOKEN-ENCRYPT-AT-REST-1 (security hardening, owner-gated; pinned-deferral now ready to land cleanly on dedicated avito-token.service.ts + avito-oauth.service.ts surfaces) → ... rest of 10-block backend framework sequence ... → **AI-RUNTIME-QUEUE-READINESS-PLAN-1 ⬜ queued (BL-198: planning-only after backend framework. Owner requirement 2026-06-05 — keep AI execution queue-ready без implementing Redis/Arq now. Properties to design: taskType-based prompt registry + external prompts + schema registry + unified `runAiTask` interface + sync-now/async-queue-later + ledger every task + future Redis/Arq workers + idempotency keys + retries/timeouts + job status + no direct AI calls from controllers. 0 deps; 0 Redis/Arq install; 0 schema change; 0 Coin policy change.)** → BL-174 PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 (Block 3 schema change) → MOBILE-FIX-1B.1/1B.3 после device. **MOBILE-PASS-1 + MOBILE-FIX-1B audit статус: все code-confirmed mobile bugs закрыты (M1+M2+M3+M4+M5+U1) + M6 (Vite warning) полностью закрыт через PERF-1+PERF-2 + Block 2.3 PROPERTY-QUICKVIEW-1 закрыт. Остались только hypotheses требующие device verification (K1/U2/U3/U4/S1/S2).**
- **Phase 5 (после стабилизации, рост):** SEO foundation + 30 landing-страниц через reusable template + REFERRAL foundation/MVP.
- **Phase 6 (после Phase 5):** product strength audit, монетизация, расширение интеграций.

---

## Легенда

| Статус | Значение |
|---|---|
| `planned` | Понятно что делать, нет task-файла |
| `design-only` | Требует дизайн-задачи перед реализацией |
| `in progress` | Активная работа |
| `done` | Завершено |
| `postponed` | Отложено с причиной |

| Приоритет | Значение |
|---|---|
| P0 | Блокирует работу / безопасность |
| P1 | Важно для продукта — следующий шаг |
| P2 | Нужно, не срочно |
| Later | Хорошая идея |

---

## P0.1 — Ребрендинг Comisio

Внутри кода всё остаётся RieltCRM. Rebrand = публичные тексты, домен, PWA, маркетинг.

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| R0 | Стратегия ребрендинга — ADR + решения | design-only | P1 | planned | BL-001; что меняем, что нет, порядок |
| R1 | UI тексты: RieltCRM → Comisio (публичные) | implementation | P1 | planned | Только visible strings, без переименования переменных |
| R2 | Домен comisio.ru — DNS + Coolify | deployment | P1 | planned | Зависит от R9 |
| R3 | Логотип и фирменные цвета | design-only | P1 | planned | Нужен дизайн-файл / ресурсы |
| R4 | PWA manifest: имя, иконки | implementation | P1 | planned | Только manifest.json + иконки |
| R5 | Лендинг redesign под Comisio | design-only | P2 | planned | BL-011; сначала дизайн |
| R6 | Email sender noreply@comisio.ru | deployment | P2 | planned | Настройка nodemailer + домен |
| R7 | Telegram bot rename @ComisioBot | deployment | P2 | planned | BotFather + обновление env |
| R8 | GitHub repo rename | infra | Later | planned | Низкий риск, низкий приоритет |
| R9 | Coolify domains plan | deployment | P1 | planned | Архитектура доменов dev/staging/prod |
| R10 | Упоминания в коде — ревизия | implementation | Later | planned | Не blind global rename; только осмысленные |

**Зависимости:** R0 → R1, R2, R3, R5, R10. R9 → R2.

---

## P0.5 — Оставшаяся безопасность

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| S6 | SSH: только key-based auth, отключить пароль | infra | P1 | planned | Checklist в security/ |
| S7 | Cloudflare Proxy — DDoS защита + WAF | infra | P1 | planned | Для comisio.ru |
| S8 | npm audit в CI — финализация | security | P1 | planned | GitHub Actions step |

---

## P4 — Telegram bot (продолжение)

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| T4 | Команды /mydeals, /stats, /add_client — E2E тест | test-fix | P0 | done | E2E проверено 2026-05-25 через staging |
| T5 | Settings: Telegram connection end-to-end | test-fix | P0 | done | Полный flow проверен 2026-05-25 |
| infra | telegram-bot-staging в Coolify, ADR-009, lightweight Dockerfile | infra | P0 | done | dev ветка → staging.evometr.ru |
| TG-UX-1 | /lead professional flow (skip, cancel, confirm) | implementation | P0 | done | |
| TG-UX-2 | /lead missing-phone draft fix | implementation | P0 | done | |
| TG-UX-3 | /rent compact list → select → detail → back | implementation | P0 | done | BL-021 готовится |

---

## P4.1 — Telegram UX (следующая волна)

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| TG-HARD | Preprod P1 hardening: F-01..F-05 | implementation | P1 | done | BL-025; выполнено 2026-05-25 |
| TG-UX-5 | Качество текстов ошибок | implementation | P1 | done | BL-022; getUserFriendlyError + isPhoneError |
| TG-UX-6 | Telegram MVP финальный E2E чек-лист | test-fix | P1 | done | BL-023; manual staging E2E пройден 2026-05-25 — все PASS |
| TG-UX-4 | Open Comisio deep links | implementation | P1 | done | BL-021; все 10 точек с /app/deals/:id — выполнено 2026-05-25 |
| TG-APP-1 | Telegram Mini App architecture plan | architecture | P1 | done | BL-026; ADR-011 создан 2026-05-25 |
| TG-APP-2 | Frontend `/tg/*` shell (5 роутов) | implementation | P1 | done | BL-028; 2026-05-25; staging verified |
| TG-APP-3 | Backend auth: `POST /api/auth/telegram-miniapp` (HMAC) | implementation | P1 | done | BL-027; реализовано 2026-05-25 |
| TG-APP-4 | Mini App dashboard MVP (`/tg/dashboard`, `/tg/deals/:id`) | implementation | P1 | done | BL-029; реализовано 2026-05-25 |
| TG-APP-5 | Bot `web_app` кнопки + BotFather menu button | implementation | P2 | done | BL-030; реализовано 2026-05-25 |
| Bot Studio | Admin panel для управления текстами бота | design-only | Later | planned | BL-024; после стабилизации MVP |

---

## P3.0 — Infrastructure: EU AI Gateway + Security Hardening 🔴 P0

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| INFRA-AI-TUNNEL-PROOF | Доказательство: RU IP блокирован Anthropic | infra-diagnostics | P0 | done | BL-067; 2026-05-27; RU=403, EU Amsterdam=200 |
| INFRA-EU-AI-GATEWAY | RU Core + EU AI Gateway — comprehensive arch + security + migration | architecture | P0 | done | BL-068; `ru-core-eu-ai-gateway-architecture.md` v2 2026-05-27 |
| AI-GATEWAY-1 | EU gateway сервис (Fastify, HMAC, TLS, Dockerfile) | implementation | P0 | done | BL-069; eu-gateway/; Amsterdam VPS; stateless proxy |
| AI-GATEWAY-2 | RU backend → gateway (claude.service.ts, AI_PROVIDER_MODE env) | implementation | P0 | done | BL-070; 144 тестов pass; build clean |
| SEC-GATEWAY-1 | MVP security: timestamp anti-replay + toBodyString fix + 31 тест | security | P0 | done | BL-072; done 2026-05-28; 31/31 gateway tests pass; E2E staging confirmed |
| AI-REDACTION-1 | PII redaction перед EU gateway (local extraction + merge) | implementation | P1 | planned | BL-071; required before broad prod use (152-ФЗ) |
| SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening на EU VPS | security | P1 | planned | BL-074; зависит от SEC-GATEWAY-1 |
| SEC-SECRETS-1 | Secret rotation runbook + staging/prod key separation docs | security | P1 | planned | BL-076 |
| SEC-OBS-1 | Monitoring + uptime alerts + spend anomaly detection | infra | P1 | planned | BL-077 |
| SEC-LEGAL-1 | Cross-border AI/ПД legal review + DPA с Anthropic | legal | P1 | planned | BL-078 |
| AI-GATEWAY-STRUCTURED | Structured /ai/lead-parse endpoint (post-redaction) | implementation | P2 | planned | BL-073; зависит от BL-071 + BL-072 |
| SEC-GATEWAY-3 | mTLS research / stronger service-to-service auth | research | P3 | idea | BL-075 |

**Факт:** `POST api.anthropic.com/v1/messages` из Timeweb/RU → 403. Из EU Amsterdam → 200.  
**Решение:** EU stateless proxy. `ANTHROPIC_API_KEY` на EU; RU получает `AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET`.  
**Staging domain:** `ai-gateway.evometr.ru` → Amsterdam VPS (развёрнут, работает). **Prod domain:** `ai-gateway.comisio.ru`.  
**E2E статус (2026-05-28):** `/health` → 200 ✅; `POST /v1/messages status=200 latencyMs=265` ✅; Telegram лид → `🤖 Распознано AI` → `/ai_balance` -1 ✅.  
**Security:** SEC-GATEWAY-1 ✅ — HMAC timestamp anti-replay, toBodyString fix, 31 тест pass.  
**Блокер снят (2026-05-28):** AI-FINANCE-2 (BL-058..062) и ADMIN-AI-FINANCE-1 (BL-079) — выполнены. Следующий шаг: PROD-ROLLOUT-1 (BL-080).  
**Privacy:** AI-REDACTION-1 required before broad production — трансграничная передача ПД по 152-ФЗ.

---

## P3.1 — Production Rollout + Domain Migration

| Шаг | Код | Задача | Тип | Статус | Примечание |
|---|---|---|---|---|---|
| pre | AI-FINANCE-2 | Provider usage/cost persistence | implementation | done | BL-058..062; done 2026-05-28; 187 тестов pass |
| pre | ADMIN-AI-FINANCE-1 | Admin AI Finance dashboard + CSV export | implementation | done | BL-079; done 2026-05-28; 29 тестов pass |
| **1** | **PROD-ROLLOUT-1** | **Production rollout checklist** | **deployment** | **✅ done** | **BL-080; comisio.ru LIVE 2026-05-29** |
| 2 | R9 | Coolify domains plan (staging/prod separation) | deployment | planned | BL-001; R9 → R2 |
| 3 | R2 | DNS comisio.ru + Coolify production domains | deployment | planned | DNS A-records + env update only |
| 4 | GW-PROD | Gateway migration: ai-gateway.comisio.ru | deployment | planned | New GATEWAY_SHARED_SECRET; new Let's Encrypt cert |
| 5 | ENV-PROD | Production env: FRONTEND_URL, CORS, TELEGRAM_MINI_APP_URL | deployment | planned | Env-only change, no code |
| 6 | TG-BOT | Telegram BotFather menu button URL → comisio.ru | deployment | planned | BotFather + env update |

**PROD-ROLLOUT-1 завершён (2026-05-29):** comisio.ru LIVE. API, Telegram bot, Mini App, AI Finance — все на production.  
**Следующий шаг:** `npx prisma migrate deploy` на staging → проверить → explicit product owner approval → `git merge dev → main`.  
**Rule:** Migration requires DNS + env only. No hardcoded domains in runtime code.  
**Checklist:** `ru-core-eu-ai-gateway-architecture.md` раздел 13.

---

## P4.2 — AI Features & Credits

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| AI-ARCH-1 | Архитектура AI credits, лимитов, Intake Router | architecture | P1 | done | BL-034; расширен 2026-05-25; `ai-usage-credits-architecture.md` |
| AI-PARSE-1 | Lead parsing hardening: model + phone + UX | implementation | P1 | done | BL-035; реализовано 2026-05-25 |
| AI-LIMITS-1 | Ledger + AiCreditAccount в Prisma | implementation | P1 | done | BL-036; реализовано 2026-05-26; 4 модели + $transaction + 15 тестов |
| AI-LIMITS-2 | Comisio Coins: CRM dropdown + Mini App + bot /ai_balance | implementation | P1 | done | BL-037; реализовано 2026-05-26 |
| AI-PARSE-2 | Lead parsing → spendAiCredits (charge on success, free on fallback) | implementation | P1 | done | BL-056; реализовано 2026-05-26; logAiCall fire-and-forget fix |
| AI-INTAKE-1 | Intake Router: текст + forwarded message | implementation | P1 | done | BL-040; реализовано 2026-05-27; ai-intake.service.ts + bot handleIntakeLead |
| AI-INTAKE-1b | Safer fallback: suspicious names, «Черновик по шаблону», low-data warning | implementation | P1 | done | Реализовано 2026-05-27 как часть AI-INTAKE-1 sprint |
| MODEL-ROUTER-1 | AI model router: resolveModel(actionType, plan) | implementation | P1 | done | Реализовано 2026-05-27; resolveModel + env routing + 12 тестов |
| AI-PROVIDER-E2E | E2E тест AI парсинга через EU gateway на staging | test | P1 | done | Done 2026-05-28; health ✅; latencyMs=265 ✅; 🤖 AI + /ai_balance -1 ✅ |
| AI-ACTIONS-1 | AI-рекомендации в /today и карточке сделки | implementation | P2 | planned | BL-038; зависит от AI-INTAKE-1 ✅ |
| BILLING-1 | Credit top-up пакеты + YooKassa webhook | implementation | P2 | planned | BL-039; зависит от AI-LIMITS-1 ✅ |
| AI-INTAKE-2 | Intake Router: скриншот / vision parse | implementation | P2 | planned | BL-041; зависит от AI-INTAKE-1 ✅ |
| AI-INTAKE-3 | Intake Router: голосовая записка / STT | implementation | P3 | planned | BL-042; зависит от AI-INTAKE-2 |

| AI-FINANCE-2 | Provider cost persistence: migration + aiProviderCost + both spend paths | implementation | P0 | done | BL-058..062; done 2026-05-28; 187 тестов pass; pending prisma migrate deploy |
| ADMIN-AI-FINANCE-1 | Admin AI Finance dashboard + CSV export | implementation | P1 | done | BL-079; done 2026-05-28; 3 endpoints + AdminAiFinanceSection.tsx + 29 тестов |

**Зависимости:** AI-ARCH-1 → AI-PARSE-1 ✅ → AI-LIMITS-1 ✅ → AI-LIMITS-2 ✅ → AI-PARSE-2 ✅ → AI-INTAKE-1 ✅ → MODEL-ROUTER-1 ✅ → AI-FINANCE-2 ✅ → ADMIN-AI-FINANCE-1 ✅ → PROD-ROLLOUT-1 ✅ → CRM-UX-1 🔄 → AI-INTAKE-2 → AI-INTAKE-3.

---

## P5.0 — Тарифная архитектура (Monetization foundation)

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| TARIFF-ARCH-1 | Финальная модель тарифов, AI кредитов, top-up, маржа | architecture | P1 | done | BL-053; `pricing-ai-credits-architecture.md` 2026-05-25 |
| AI-LIMITS-1 | Prisma AI credit account + ledger + ai-credits.service.ts | implementation | P1 | done | BL-036; реализовано 2026-05-26 |
| AI-LIMITS-2 | Comisio Coins visibility: CRM + Mini App + bot | implementation | P1 | done | BL-037; реализовано 2026-05-26 |
| AI-PARSE-2 | Lead parsing → Comisio Coins ledger | implementation | P1 | done | BL-056; реализовано 2026-05-26 |
| ADMIN-PLAN-1 | Admin: plan assignment + Comisio Coins management | implementation | P1 | done | BL-056; реализовано 2026-05-27 |
| BILLING-CREDITS-1 | Top-up пакеты (100/300/800 кр) + YooKassa webhook | implementation | P2 | planned | BL-054; зависит от ADMIN-PLAN-1 |
| REF-ARCH-1 | Реферальные монеты — детальная архитектура | architecture | P2 | planned | BL-055; зависит от BILLING-CREDITS-1 |

**Тарифы (финал из TARIFF-ARCH-1):** Free (0кр) / Trial 14д (100кр) / Pro 1290₽ (250кр/мес) / Business 3990₽ (1000кр/мес)  
**Top-up:** pack_100 (490₽/92.9% margin), pack_300 (1190₽/91.2%), pack_800 (2490₽/88.8%)  
**Зависимости:** TARIFF-ARCH-1 ✅ → AI-LIMITS-1 ✅ → AI-LIMITS-2 ✅ → AI-PARSE-2 ✅ → ADMIN-PLAN-1 ✅ → BILLING-CREDITS-1 → REF-ARCH-1

---

## P5 — Монетизация (legacy tasks, superseded by P5.0)

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| B1 | Тарифные планы в БД: Starter/Pro/Enterprise | design-only | P1 | postponed | Заменён TARIFF-ARCH-1 |
| B2 | Middleware лимитов по тарифу | implementation | P1 | planned | Зависит от AI-LIMITS-1 |
| B3 | YooKassa интеграция | implementation | P2 | planned | Заменён BILLING-CREDITS-1 |
| B4 | Страница /app/billing | frontend | P1 | planned | Зависит от AI-LIMITS-2 |
| B5 | Онбординг после регистрации | implementation | P2 | planned | UX flow + welcome email |

**Зависимости:** AI-LIMITS-1 → B2. AI-LIMITS-2 → B4.

---

## P5.5 — Smart client workflows

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| F1 | Расширить модель Client: budgetMin/Max, propertyType, districts, rooms, urgency, deadline, source | design-only | P1 | planned | Schema change — нужен ADR |
| F2 | Алгоритм matching клиент–объект | design-only | P1 | planned | BL-006; design first |
| F3 | Hot/warm/cold статус — полировка | implementation | P1 | done | BL-005 закрыт 2026-05-22; 005a + 005b реализованы |
| F4 / TODAY-1 | /today аудит + дизайн «что горит» | audit | P2 | done | BL-031; аудит 2026-05-25 |
| TODAY-2a | Backend: расширить getTodayForChat | implementation | P2 | done | BL-032; реализовано 2026-05-25 |
| TODAY-2b | Bot: переписать handleToday | implementation | P2 | done | BL-033; реализовано 2026-05-25 |
| F5 | Lead parsing через Claude API | implementation | P2 | planned | BL-007 частично |
| F6 | Channel onboarding: Avito → TG → сайт | design-only | Later | planned | |
| F7 | Первое smart-уведомление «wow moment» | implementation | P2 | planned | |

---

## P5.6 — Custom dashboard

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| D1 | react-grid-layout drag/drop виджеты | implementation | P2 | planned | Новая зависимость — нужен ADR |
| D2 | Библиотека виджетов 10+ | implementation | P2 | planned | Зависит от D1 |
| D3 | Сохранение layout в БД | implementation | P2 | planned | Schema change |
| D4 | Виджет быстрых действий | implementation | P2 | planned | |
| D5 | Виджет Avito/Cian inbox | implementation | Later | planned | Зависит от AV1/AV2 |

---

## P4.4 — Security & Operations Layer

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| SEC-OPS-1 | Product Safety & Ops — архитектура | architecture | P1 | done | BL-048; `product-safety-ops-architecture.md` 2026-05-25 |
| SEC-AUDIT-1 | Иммутабельный audit log (platform_audit_log, Prisma) | implementation | P1 | done | BL-049; реализовано 2026-05-25; Prisma migration + audit-log.service.ts |
| SEC-FLAGS-1 | Feature flags + kill switches (feature_flags) | implementation | P1 | planned | BL-050; зависит от SEC-AUDIT-1 |
| SEC-RISK-1 | Risk scoring (AI + referral + payment + spam) | implementation | P2 | planned | BL-051; зависит от SEC-AUDIT-1 + AI-LIMITS-1 |
| BILLING-LEDGER-1 | Payment ledger + webhook safety | implementation | P2 | planned | BL-052; зависит от SEC-AUDIT-1 |
| ADMIN-OPS-1 | Owner ops dashboard (health + billing + security) | implementation | P2 | planned | зависит от SEC-AUDIT-1 + BILLING-LEDGER-1 |

**Зависимости:** SEC-OPS-1 → SEC-AUDIT-1 → SEC-FLAGS-1. SEC-AUDIT-1 → SEC-RISK-1, BILLING-LEDGER-1 → BILLING-1, ADMIN-OPS-1.

---

## P4.3 — AI Admin Control Center

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| ADMIN-AI-1 | AI Admin Control Center — архитектура | architecture | P1 | done | BL-043; `ai-admin-control-center-architecture.md` 2026-05-25 |
| ADMIN-PLAN-1 | Admin: план + Comisio Coins управление (grant/revoke/block) | implementation | P1 | done | BL-056; реализовано 2026-05-27; adminBilling.service.ts + 8 endpoints + UI вкладка |
| ADMIN-AI-2 | Read-only AI admin dashboard (/admin/ai) | implementation | P1 | planned | BL-044; зависит от AI-LIMITS-1 ✅ |
| ADMIN-AI-3 | Ручные корректировки кредитов + блокировка (Supabase) | implementation | P1 | postponed | BL-045; заменён ADMIN-PLAN-1 (Prisma) |
| ADMIN-AI-4 | Action/model config management без деплоя | implementation | P2 | planned | BL-046; зависит от ADMIN-PLAN-1 |
| ADMIN-AI-5 | Kill switches + abuse monitoring + auto-block | implementation | P2 | planned | BL-047; зависит от ADMIN-AI-4 |

**Зависимости:** AI-LIMITS-1 ✅ → ADMIN-PLAN-1 ✅ → ADMIN-AI-2 → ADMIN-AI-4 → ADMIN-AI-5.

---

## P4.5 — AI Finance Reporting

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| AI-FINANCE-1 | AI cost & margin reporting — архитектура | architecture | P1 | done | BL-057; `ai-finance-reporting-architecture.md` 2026-05-27 |
| AI-FINANCE-2 | `durationMs + callStatus` migration + price list + both spend paths | implementation | P0 | done | BL-058..062; done 2026-05-28; 187 тестов; migration pending `migrate deploy` |
| ADMIN-AI-FINANCE-1 | Admin AI Finance dashboard + CSV export (объединяет AI-FINANCE-3..6) | implementation | P1 | done | BL-079; done 2026-05-28; 29 тестов |
| ~~AI-FINANCE-3~~ | ~~aiProviderCost.service.ts~~ | implementation | P1 | done | BL-059; включён в AI-FINANCE-2 |
| ~~AI-FINANCE-4~~ | ~~aiFinanceReport.service.ts + admin endpoints~~ | implementation | P1 | done | BL-060; включён в ADMIN-AI-FINANCE-1 |
| ~~AI-FINANCE-5~~ | ~~Admin UI — «AI Финансы» вкладка~~ | implementation | P2 | done | BL-061; включён в ADMIN-AI-FINANCE-1 |
| ~~AI-FINANCE-6~~ | ~~CSV export endpoint~~ | implementation | P2 | done | BL-062; включён в ADMIN-AI-FINANCE-1 |

**Провайдерский прайс-лист (2026-05):** opus-4-7 ($15/$75/MTok) · sonnet-4-6 ($3/$15/MTok) · haiku-4-5 ($0.80/$4/MTok)  
**Revenue model:** creditsSpent × `AI_COIN_SELL_PRICE_RUB` (default 1 RUB/кр) · курс `AI_USD_RUB_RATE` (default 90)  
**Зависимости:** MODEL-ROUTER-1 ✅ → AI-FINANCE-1 ✅ → AI-FINANCE-2 ✅ → ADMIN-AI-FINANCE-1 ✅ → PROD-ROLLOUT-1 ✅ → CRM-UX-1 🔄

---

## P4.6 — Admin Integrations Management

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| ADMIN-INTEGRATIONS-ARCH-1 | Platform integrations — архитектура | architecture | P1 | done | BL-063; `admin-integrations-architecture.md` 2026-05-27 |
| ADMIN-INTEGRATIONS-1 | Read-only integration status page + `/test` endpoint | implementation | P1 | planned | BL-064; env-based status, masked keys, rate-limited tests, audit log |
| ADMIN-RBAC-1 | Role-based access: owner/admin/support (granular admin roles) | implementation | P1 | planned | BL-066; dependency для ADMIN-INTEGRATIONS-2; расширяет ADMIN_EMAILS механизм |
| ADMIN-INTEGRATIONS-2 | Encrypted IntegrationSecret table + UI editing | implementation | P2 | planned | BL-065; AES-256-GCM; owner-only; зависит от ADMIN-RBAC-1 |

**Env vars inventory (платформенные интеграции):**

| Интеграция | Env vars | Секрет? | Safe to show |
|---|---|---|---|
| Anthropic | `ANTHROPIC_API_KEY`, `CLAUDE_PARSING_MODEL`, `CLAUDE_BUSINESS_PARSING_MODEL` | key — да | model names — да, key — маска first6+last4 |
| Telegram Bot | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, `TELEGRAM_BOT_USERNAME` | token — да | username — да |
| Email/SMTP | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | pass — да | host, port, from — да |
| YooKassa | `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY` | secret — да | shop_id — да |
| OpenAI | `OPENAI_API_KEY` | да | маска first6+last4 |
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | keys — да | url — да |

**Безопасность:** никогда не логировать/возвращать полные значения; test endpoint sanitizes ошибки; rate limit 1/provider/min; PlatformAuditLog на каждый test  
**RBAC dependency:** secret editing из UI заблокировано → 501 до ADMIN-RBAC-1  
**Зависимости:** ADMIN-INTEGRATIONS-ARCH-1 ✅ → ADMIN-INTEGRATIONS-1 → ADMIN-RBAC-1 → ADMIN-INTEGRATIONS-2

---

## P4.7 — ARCH-REFACTOR-1: Global Architecture Checkpoint 🔴 Required before final main rollout

**Статус: 🔄 разбит на 6 подблоков (1A..1F) после завершения PAGE-POLISH-1 / Comisio 2.0 rollout.**

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| **ARCHITECTURE-AUDIT-1** | Read-only архитектурный аудит — карта дублей, файлов >500 строк, modal stack, CSS-зон, утилит | architecture | **P0** | planned | BL-096; первая задача после Comisio 2.0 rollout |
| ARCHITECTURE-AUDIT-1 | Read-only архитектурный аудит — дубли, файлы >500 строк, CSS-зоны, modal stack, API contracts | architecture | **P0** | ✅ done 2026-05-31 | BL-096 |
| ARCH-REFACTOR-1A | Shared page primitives — `PageHead`, `GlassControlCluster`, `KpiStrip`/`KpiCube`, `InsightBanner`, `FilterTabs`, `ViewSwitch` в `frontend/src/components/comisio/`. 7 страниц мигрированы | architecture | **P0** | ✅ done 2026-06-01 | BL-097 |
| ARCHITECTURE-DOCS-1 | Frontend architecture document (`ai-workspace/architecture/comisio-frontend-architecture.md`, 17 sections) + AGENTS.md operational summary | documentation | **P0** | ✅ done 2026-06-01 | BL-112 |
| DEV-HANDBOOK-1 | Practical developer handbook (`ai-workspace/architecture/comisio-developer-handbook.md`, 22 sections: repo map, setup, env, workflows, QA, debugging) + AGENTS.md handbook reference | documentation | **P0** | ✅ done 2026-06-01 | BL-113 |
| ARCH-REFACTOR-1B | `ModalShell` with stack-aware topmost ESC/backdrop + refcounted body scroll lock + `ConfirmDialog`/`ActionSheet` exports + all 10 target modals migrated (GoogleSync, CreateEvent, ScheduleShowing, CreateTask, 4 QuickViews, CreateDealModal, CreatePropertyModal). Focus trap, return-focus, broad `confirm()`/`ActionSheet` adoption — deferred | architecture | **P0** | ✅ done 2026-06-01 | BL-098 |
| ARCH-REFACTOR-1C | Утилиты и константы — `utils/{money,numbers,text,date}` + feature `constants.ts` (status/stage label maps + dedup) | architecture | P1 | ✅ done 2026-06-01 | BL-099 |
| ARCH-REFACTOR-1D | Token unification — app shell `#2D5BFF` removed (DashboardLayout / Spinner / ErrorBoundary / LanguageSwitcher / AppSectionPage / PhotoUpload / Button primary); CSS literal в `.mms-avatar` swapped в 1F.4 | architecture | P1 | ✅ done 2026-06-01 | BL-100 |
| ARCH-REFACTOR-1E | UI primitives — 9 primitives в `components/comisio/` (StatusBadge + NoticeBanner canary migrated; остальные exported, broad adoption deferred) | architecture | P1 | ✅ done 2026-06-01 | BL-101 |
| ARCH-REFACTOR-1F | CSS split + heavy component extraction + dead-CSS cleanup — `index.css` → 50-line import hub; 6 `styles/*.css` + 9 `features/*/<feature>.css`; 6 components extracted; `.deal-modal*`/`.dm-header*`/`.dv-modal`/`App.css` deleted; last CSS `#2D5BFF` swapped | architecture | P1 | ✅ done 2026-06-02 | BL-102 |
| ARCH-REFACTOR-1G | QA / testing contracts. **1G.1 ✅** QA contracts doc. **1G.2 ✅** 53 Zod tests. **1G.3 ✅** 25 deals ownership tests. **1G.4 ✅** 45 clients/tasks/properties + P0 fix. **1G.5 ✅** 30 Telegram intake contracts. **1G.6 ✅ done 2026-06-02** — 26 AI ledger invariant tests (spend/refund/grants/topup/updateLedger row shape + sign + audit discipline; backend 367→396). **1G.7 ✅ done 2026-06-02** — lightweight `scripts/pre-deploy.sh` + `npm run predeploy:local`; no runtime/Prisma/Telegram/gateway changes. Playwright route smoke and Husky hooks still need explicit approval. | architecture | P1 | ✅ done / Block 1 complete | BL-111 |
| ARCH-REFACTOR-1 | Зонтичная задача — общий чекпоинт после завершения 1A..1G | architecture | P1 | 🔄 разбита на 1A..1G | BL-085 |

**Миссия:** перед финальным крупным `dev → main` production rollout — выполнить полный архитектурный обзор и очистку **всего проекта**. Цель: реальный разработчик должен уметь добавить кнопку, модал, API route, или Telegram bot behavior без переписывания половины приложения.

**Это не косметическая уборка. Это инженерный safety checkpoint.**

**Покрываемые области:**

| Область | Ключевые action items |
|---|---|
| **Frontend** | Shared UI primitives → `components/ui/` (ComisioButton, ComisioCard, ComisioBadge, ComisioModal, ComisioInput, EmptyState, SectionHeader). Feature components → `features/<feature>/components/`. Форматтеры → `utils/`. `index.css` только для токенов и app-level primitives. Нет файлов >500 строк mixed concerns. |
| **Backend** | Thin routes. Focused services. Admin endpoints защищены isAdminMiddleware. Нет дублированных helpers. Нет секретов в логах. |
| **Prisma/DB** | Обзор схемы и истории миграций. Только additive изменения. Нет деструктивных операций без одобрения. |
| **Telegram bot** | Env gotchas задокументированы: CRM_API_URL включает /api; CRM_APP_URL указывает на frontend; NODE_OPTIONS=--dns-result-order=ipv4first; TOKEN не логируется. |
| **EU AI Gateway** | ANTHROPIC_API_KEY только на EU VPS. AI finance поля сохранены во всех spend paths. RU backend использует gateway mode. |
| **Deployment/env** | dev→staging; main→prod. Нет hardcoded доменов. Нет force-push main. |
| **Tests** | Backend tests pass. Frontend build clean. Нет broken scripts. Явно задокументировать gap-тесты (frontend unit, e2e, gateway integration). |
| **Docs** | AGENTS.md актуален. Planning docs отражают текущую реальность. Production gotchas задокументированы. |
| **Security** | Нет секретов в логах. Admin protected. Ownership checks. Нет technical emails в user-facing UI. |

**Acceptance criteria:**
- Разработчик понимает структуру репо за 30 минут
- Новый модал использует shared ModalShell, не copy-paste
- Новый API route следует route/controller/service паттерну
- Новое Prisma поле создаётся через safe additive migration
- Новый Telegram bot behavior имеет чёткие env/API границы
- Docs отражают текущую реальность
- Все тесты/builds pass

**Предупреждение:** Fast AI-assisted development на `dev` допустимо и нужно. Но `main/prod` не должен получать крупный UI/product rollout, пока architecture debt не проверен. Не позволяй agent-созданному коду накапливаться в unmaintainable spaghetti.

**Зависимости:** CRM-UX-1 (BL-081) основные фазы завершены → ARCH-REFACTOR-1 → финальный dev→main rollout

---

## P4.8 — FOUNDER-LAB-v0.1: Founder-only visual sandbox

**Статус: ✅ v0.1 реализован (2026-05-30)**

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| FOUNDER-LAB-v0.1 | Founder-only visual sandbox (me@samirgb.ru) | implementation | Later | ✅ done | BL-086; реализован 2026-05-30 |

Реализовано: `frontend/src/components/internal/FounderVisualSandbox.tsx`. 8 ползунков (card radius, glass opacity, blur, border, shadow, density, font scale, risk softness). Гейты: `VITE_ENABLE_FOUNDER_LAB=true` + email `me@samirgb.ru`. ⌘⇧D shortcut. localStorage auto-save. CSS `[data-founder-lab="on"]` overrides в `index.css`.

**Зависимости:** CRM-UX-1 (BL-081) основные фазы → FOUNDER-LAB-v0.1 ✅

---

## P4.9 — MODAL-FIRST COMMAND CENTER

**Статус: ✅ complete — Deal/Client/Task/Showing/Property quickviews — все 5 сущностей закрыты (PROPERTY-QUICKVIEW-1 ✅ 2026-06-03)**

> **Основной продуктовый принцип Comisio.** Не отдельная фича — это системное направление, которое определяет UX всех CRM-сущностей.

### Принцип

Для ежедневной CRM-работы взаимодействие по умолчанию:

```
клик по сущности → контекстный quick-view/edit модал → действие → остаться в контексте
```

Полные страницы вторичны: для глубокого редактирования, bulk-управления, аналитики, сложных workflows.

### Поведение сущностей по умолчанию

| Сущность | Действие по умолчанию |
|---|---|
| Deal клик | Deal Quick View модал |
| Client клик | Client Quick View модал |
| Task клик | Task Quick View/Edit модал |
| Showing клик | Showing Quick View/Edit модал |
| Property клик | Property Quick View модал |

### Что должен содержать каждый quick-view модал

- Компактное резюме сущности
- Ключевой контекст (статус, контрагент, даты)
- Связанные быстрые действия
- Последняя активность (если доступна)
- Кнопка «Открыть полную карточку →» → переход на полную страницу

### Почему это важно

Comisio — command center, а не набор страниц:
- **Telegram** — захват лидов и уведомления
- **Dashboard** — живой обзор и быстрая навигация
- **Модалы** — ежедневные быстрые действия (80% случаев)
- **Полные страницы** — глубокая работа (20% случаев)

### Задачи

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| ~~DEAL-QUICKVIEW-1~~ | ~~Deal Quick View модал~~ | implementation | P0 | done | Часть CRM-UX-1 LIQUID-GLASS-1, 2026-05-30 |
| CLIENT-QUICKVIEW-1 | Client quick-view модал | implementation | P1 | done | BL-087; реализован 2026-05-30 (LIQUID-GLASS-1) |
| TASK-QUICKVIEW-1 | Task quick-view/edit модал | implementation | P1 | done | BL-088; реализован 2026-05-30 (LIQUID-GLASS-1) |
| SHOWING-QUICKVIEW-1 | Showing quick-view/edit модал | implementation | P1 | done | BL-089; реализован 2026-05-31 |
| PROPERTY-QUICKVIEW-1 | Property quick-view модал (read-only, ModalShell, открывается из PropertyCard/`.pr-row`) — MODAL-FIRST для всех 5 сущностей complete | implementation | P2 | ✅ done | BL-090; 2026-06-03 |

### Порядок реализации

1. ~~Deal Quick View~~ — ✅ done (CRM-UX-1, 2026-05-30)
2. ~~CLIENT-QUICKVIEW-1~~ — ✅ done (2026-05-30)
3. ~~TASK-QUICKVIEW-1~~ — ✅ done (2026-05-30)
4. ~~SHOWING-QUICKVIEW-1~~ — ✅ done (2026-05-31)
5. PROPERTY-QUICKVIEW-1 — следующий (меньше ежедневных кликов)

Не реализовывать все сразу. Один за другим — убедиться что shared ModalShell достаточно гибкий.

### Предупреждение для агентов

Не заменять каждую полную страницу на модал. Страницы остаются важными. Принцип: **modal-first для быстрых ежедневных действий, page-second для глубоких workflows**. Не удалять полные страницы «для простоты» — вместо этого обеспечить что quick-view modal закрывает 80% случаев.

**Зависимости:** CRM-UX-1 (BL-081) core → Deal QV ✅ → CLIENT-QUICKVIEW-1 ✅ → TASK-QUICKVIEW-1 ✅ → SHOWING-QUICKVIEW-1 ✅ → PROPERTY-QUICKVIEW-1 (next)

---

## P6 — Admin panel

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| A1 | Реальные метрики обзора | implementation | P2 | planned | Убрать хардкод |
| A2 | Управление пользователями: блок, роли | implementation | P2 | planned | |
| A3 | Audit log — лог действий | implementation | P2 | planned | Schema change |
| A4 | Управление тарифами пользователей | implementation | P2 | planned | Зависит от B1 |
| A5 | Micro changes через UI | implementation | Later | planned | |
| A6 | Support tickets | implementation | Later | planned | |

---

## P7 — Platform integrations

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| AV1 | Avito: листинги + лиды + статистика | implementation | P2 | planned | BL-010 частично; ADR нужен |
| AV2 | Cian интеграция | design-only | Later | planned | API сложнее Avito |
| AV3 | Bayut / Property Finder | design-only | Later | postponed | Международный рынок |
| AV4 | Krysha.kz | design-only | Later | postponed | Казахстан |
| AV5 | Sahibinden | design-only | Later | postponed | Турция |
| AV6 | Idealista / Rightmove | design-only | Later | postponed | Европа |

---

## P8 — Product polish

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| P1 | Глобальный поиск — реальный | implementation | P2 | planned | Сейчас заглушка |
| P2 | Экспорт PDF/Excel | implementation | Later | planned | |
| P3 | i18n — все страницы | implementation | Later | planned | Фундамент есть |

---

## P9 — Mobile app

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| MOB1 | Брендированные PWA иконки | implementation | P1 | planned | Часть R4 |
| MOB2 | Offline mode | implementation | Later | planned | Service worker |
| MOB3 | React Native / Capacitor | design-only | Later | postponed | После PWA готова |

---

## P10 — Landing и маркетинг

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| L1 | Реальные скриншоты продукта | marketing | P1 | planned | Для лендинга и BL-011 |
| L2 | SEO: title, description, OG, sitemap | implementation | P1 | planned | |
| L3 | Yandex Metrica | implementation | P2 | planned | |
| L4 | Marketing plan: VC.ru, TG группы, outreach | marketing | P2 | planned | |

---

## P11 — Enterprise subdomains

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| E1 | Multi-tenancy архитектура | design-only | Later | planned | Большой ADR |
| E2 | Авто-создание subdomain после Enterprise | implementation | Later | planned | Зависит от E1 |
| E3 | Agency branding: логотип/цвета | implementation | Later | planned | Зависит от E1 |
| E4 | White-label | design-only | Later | planned | |

---

## P3.5 — Comisio 2.0 Visual System (выполнено)

**Статус: ✅ done (2026-05-31). Зонтик над PAGE-POLISH-1A..G + VISUAL-STANDARD-1.**

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| VISUAL-STANDARD-1 | Founder-approved purple/indigo ambient canvas → `.app-ambient-canvas` shared across all `/app/*` | implementation | P1 | ✅ done | BL-095 |
| PAGE-POLISH-1A | `/app/deals` — Comisio 2.0 (page-head + KPI + AI banner + liquid kanban/list, DealQuickView/CreateDealModal preserved) | implementation | P1 | ✅ done | часть BL-094 |
| PAGE-POLISH-1B | `/app/clients` — Comisio 2.0 (ClientQuickView/search/filter/sort preserved) | implementation | P1 | ✅ done | часть BL-094 |
| PAGE-POLISH-1C | `/app/tasks` — Comisio 2.0 (TaskQuickView/status update/CreateTaskPanel preserved) | implementation | P1 | ✅ done | часть BL-094 |
| PAGE-POLISH-1D | `/app/integrations` — Comisio 2.0 (Telegram + Avito поведение preserved, без фейков) | implementation | P1 | ✅ done | часть BL-094 |
| PAGE-POLISH-1E | `/app/properties` — Comisio 2.0 (CreatePropertyModal + Avito импорт + edit/delete/search preserved) | implementation | P1 | ✅ done | часть BL-094 |
| PAGE-POLISH-1F | `/app/calendar` — Comisio 2.0 (month/week + events + CreateEventModal + GoogleSync preserved) | implementation | P1 | ✅ done | часть BL-094 |
| PAGE-POLISH-1G | `/app/settings` — Comisio 2.0 (7 табов + Save/password/notifications/team/API key preserved, sensitive tokens preserved) | implementation | P1 | ✅ done | часть BL-094 |

**Принципы зафиксированы в `AGENTS.md`:**
- `COMISIO 2.0 VISUAL STANDARD` — ambient canvas, token-based surfaces, liquid cards, status color semantics
- `PAGE POLISH STANDARD` — стандартная анатомия страницы (page-head → ctrl-row → KPI → AI banner → tabs → liquid cards/list → mobile)
- Полная история — `completed-work.md` раздел «Comisio 2.0 Main App Visual Rollout»

---

## Блок 3 — Backend foundation hardening (started 2026-06-03)

**Старт:** BACKEND-ARCHITECTURE-AUDIT-1 ✅ done 2026-06-03 (audit-only, 0 runtime изменений).  
**Прогресс:** **10/10 blocks закрыто; Block 3 закрыт.** DEPLOY-HARDENING-1 ✅ R2 / BACKEND-ARCHITECTURE-DOCS-1 ✅ living rules / SETTINGS-CONTRACT-1 ✅ R3 / AVITO-INTEGRATION-QA-1 ✅ R1 / TELEGRAM-BACKEND-QA-1 ✅ R4 / SECURITY-HARDENING-**1A** ✅ logger + posture audit (1B+ deferred) / BACKEND-CONTRACT-HARDENING-1 ✅ R5 / BACKEND-TEST-GAPS-1 ✅ R6+R12 / BACKEND-DEVELOPER-HANDBOOK-1 ✅ R15+BL-157 / **BLOCK-3-BACKEND-SNAPSHOT ✅**. Backend 520/520 pass; gateway 31/31; +114 tests за Block 3.

**Owner-facing summary:** [`ai-workspace/reports/block-3-backend-snapshot.md`](../reports/block-3-backend-snapshot.md) — 11 секций: execution tree (10 blocks), risk closure map (8 closed + 1 partial + 14 deferred), test protection growth (406→520), before/after reliability matrix (14 areas), main-merge readiness, Option A beta path (рекомендуется) vs Option B refactor path.

**Final staging smoke (upgraded):**
- `FINAL-BETA-SMOKE-1 🟡 partial 2026-06-04` — HTTP/infrastructure verified. Артефакт: [`ai-workspace/qa/final-beta-smoke-1-report.md`](../qa/final-beta-smoke-1-report.md).
- **`INTERACTIVE-STAGING-SMOKE-1 ✅ done 2026-06-04`** (upgrade) — HTTP/API interactive smoke с реальным admin credentials: auth + 13 reads + 5 entities CRUD (Smoke Client/Property/Deal/Task/Showing with cleanup) + deals CSV (BOM + 9 columns + 0 secrets — BACKEND-TEST-GAPS-1 verified live) + admin AI Finance (17-column CSV + 0 secrets — ADMIN-AI-FINANCE-QA-1 verified live) + Telegram backend (link-token + Mini App auth fake initData → 401 INVALID_TELEGRAM_INIT_DATA — TELEGRAM-BACKEND-QA-1 SAFE_INIT_DATA_ERRORS verified live) + AI balance. **0 P0/P1/P2 findings**, 4 P3 documented, 0 runtime fixes, credentials wiped. **Backend верифицирован LIVE ready к main-merge на code level.** Артефакт: [`ai-workspace/qa/interactive-staging-smoke-1-report.md`](../qa/interactive-staging-smoke-1-report.md) — 19 секций, ~580 строк.
- **`FRONTEND-DEPENDENCY-AUDIT-FIX-1 ✅ done 2026-06-04`** (BL-166) — closed Quality pipeline GHSA-2j2x-hqr9-3h42 (react-router open redirect, moderate). Surgical `react-router-dom 6.30.3 → 6.30.4` only; v7 NOT upgraded. `npm audit --omit=dev` → 0 vulns. PERF-1/PERF-2 intact.
- **`PROPERTY-PHOTO-SAVE-500-FIX-1 ✅ done 2026-06-04`** (BL-165) — owner re-smoke follow-up к BL-164. Root cause: Express body limit `'2mb'` слишком мал для property submit с data URL photo (~2.67MB single photo). Minimal fix: `'2mb'` → `'10mb'` + 8 new regression tests + handbook Section 12 size math. Backend 536/536. **Combined с BL-164 — photo flow полностью работает (upload не 404 + save не 500).** Staging verify pending next dev push.
- **`PROPERTY-PHOTO-UPLOAD-404-FIX-1 ✅ done 2026-06-04`** (BL-164) — first real bug found by owner browser smoke. Fixed: photo upload через `FileReader.readAsDataURL` (matches avatar data URL pattern); backend никогда не имел `/upload` route. 8 new contract tests + handbook Section 12 documents data-URL-at-rest pattern. Backend 528/528. Staging verify pending next dev push.
- **`BROWSER-UI-SMOKE-1 ⬜ BLOCKED 2026-06-04`** (BL-163) — CLI среда не имеет browser; prep doc создан как **ready-to-execute UI checklist** (22 TASKs разложены на step items: Auth/Nav/Dashboard/CRUD × 5/QuickViews × 5/ConfirmDialog × 14/CSV/Admin/Responsive/Console). Owner manual session ~30 мин. Артефакт: [`ai-workspace/qa/browser-ui-smoke-1-report.md`](../qa/browser-ui-smoke-1-report.md). **Не fake testing.**
- Remaining до production beta: ✅ TODO browser UI smoke (~30 мин manual) + ✅ TODO Telegram interactive + **REAL-DEVICE-QA-1 (BL-128) STILL OPEN** + owner approval.

Артефакты:
- **Audit snapshot:** [`ai-workspace/reports/backend-architecture-audit-1.md`](../reports/backend-architecture-audit-1.md) — backend map + risk register (18 risks: 5 P1 + 9 P2 + 4 P3) + recommended sequence
- **Living architecture rules:** [`ai-workspace/architecture/comisio-backend-architecture.md`](../architecture/comisio-backend-architecture.md) — 18 секций включая 10-step checklist «How to add a backend feature»

**Top P1 risks:** ~~R2 CORS staging mismatch~~ ✅ closed by DEPLOY-HARDENING-1 / ~~R3 Settings tests~~ ✅ closed by SETTINGS-CONTRACT-1 / ~~R1 Avito tests~~ ✅ closed by AVITO-INTEGRATION-QA-1 / ~~R4 Telegram webhook design~~ ✅ closed by TELEGRAM-BACKEND-QA-1. **Все 4 P1 закрыты.**

**Recommended next blocks:** ~~DEPLOY-HARDENING-1~~ ✅ → ~~BACKEND-ARCHITECTURE-DOCS-1~~ ✅ → ~~SETTINGS-CONTRACT-1~~ ✅ → ~~AVITO-INTEGRATION-QA-1~~ ✅ → ~~TELEGRAM-BACKEND-QA-1~~ ✅ → ~~SECURITY-HARDENING-**1A**~~ ✅ → ~~BACKEND-CONTRACT-HARDENING-1~~ ✅ → ~~BACKEND-TEST-GAPS-1~~ ✅ → ~~BACKEND-DEVELOPER-HANDBOOK-1~~ ✅ → **SECURITY-HARDENING-1B** (CSP wildcard) ИЛИ **APIKEY-HASH-AT-REST-1** / **AVITO-TOKEN-ENCRYPT-AT-REST-1** (schema-first, owner approval) ИЛИ **TASKS-SERVICE-EXTRACT-1** → LEGACY-SUPABASE-CLEANUP-1 → EMAIL-AUDIT-1 → BLOCK-3-BACKEND-SNAPSHOT.

---

## Блок 2 — Product Flow QA + стабилизация (normalized)

**Статус: Block 2 closed на уровне кода (28 ✅ + 1 🔍 partial + 1 ⬜ open). Единственный OPEN P1 — REAL-DEVICE-QA-1 (physical-device session).**

**Полный owner-facing визуальный обзор:** [`ai-workspace/reports/block-2-visual-structure-summary.md`](../reports/block-2-visual-structure-summary.md) — 12 sections с before/after, дерево подблоков, measurable wins, copy-paste handoff для агента.

> Исходный план Блока 2 был верхнеуровневой картой («проверить flow», «мобильный пас», «PropertyQV», «визуальные баги»). После QA он был разложен на конкретные исправления — это не отклонение от плана, а декомпозиция верхнеуровневой цели на исполнимые подблоки. Детальный лог каждого подблока — в P4.10 ниже и в `completed-work.md`.

### Маппинг original → actual

| # | Original | Actual decomposition | Status |
|---|---|---|---|
| 2.1 | FLOW-QA-1 — проверить путь lead → client → deal → task → showing → result | **FLOW-QA-1 ✅** (audit) → **FLOW-FIX-1A ✅** (dead actions) + **1B ✅** (auth UX) + **1C ✅** (onboarding + empty states) + **1D ✅** (AI Coins explanation) | ✅ closed |
| 2.2 | MOBILE-PASS-1 — довести mobile header, BottomNav, modals, calendar, settings, forms | **MOBILE-PASS-1 ✅** (audit) → **MOBILE-FIX-1A ✅** (M1+M3+M5) + **AUTH-VISUAL-POLISH-1 ✅** (M2) + **MOBILE-FIX-1C ✅** (M4 calendar) + **MOBILE-FIX-1B ✅** (audit + code-deep review) + **MOBILE-FIX-1B.2-trim ✅** (PhotoUpload ✕ U1) | ✅ code-confirmed bugs closed; реальный device-test (K1/U2/U3/U4/S1/S2) **всё ещё pending** |
| 2.3 | PROPERTY-QUICKVIEW-1 — клик по объекту → QuickView, не сразу edit page | **PROPERTY-QUICKVIEW-1 ✅** — read-only PropertyQuickView на ModalShell; PropertyCard/`.pr-row` теперь открывают QV вместо navigate; PropertyCard/EditPage/PhotoUpload/propertiesApi байт-в-байт сохранены | ✅ closed 2026-06-03 |
| 2.4 | VISUAL-BUG-PASS-1 — точечно поправить шероховатости после рефактора | **DEAL-EDIT-POLISH-1 ✅** + **CLIENT-EDIT-POLISH-1 ✅** + **PROPERTY-EDIT-POLISH-1 ✅** + **NEW-PAGES-POLISH-1 ✅** + **CONFIRM-DIALOG-ADOPTION-1+1B ✅** + **SMALL-VISUAL-TOKEN-CLEANUP-1 ✅** (auth links + calendar bg-blue + form focus rings + router spinners). Deferred carry-overs: LANDING-POLISH-1, ADMIN-POLISH-1, DEAL-STAGE-PALETTE-1 (новые) | ✅ closed |
| 2.5 | (new — добавлено из M6 находки MOBILE-PASS-1) | **PERF-1 ✅** — route-level lazy split, main 953→581 kB | ✅ closed |
| 2.6 | (new — закрытие остаточного Vite warning) | **PERF-2 ✅** — vendor manualChunks, main 581→194 kB; Vite warning УСТРАНЕН; cumulative −80% | ✅ closed |
| 2.7 | TELEGRAM-MINIAPP-POLISH-1 — Mini App mobile/theme polish | **TELEGRAM-MINIAPP-POLISH-1 ✅** — 12 `#2D5BFF` literals в 5 Tg pages заменены на token-based `.tg-*` namespace (new telegram.css); legacy Tg tokens preserved per AGENTS.md; auth/redirect/API flows байт-в-байт. Real-device Tg WebView QA → REAL-DEVICE-QA-1 (BL-128) | ✅ closed 2026-06-03 (code-level) |

### Производительность — итог

- Main JS chunk: **953.88 kB → 193.93 kB (−80%)**
- Gzip: **258.40 kB → 54.84 kB (−79%)**
- Vite `>500 kB` warning: **УСТРАНЕН**
- Vendor chunks (react/forms/i18n) теперь cacheable отдельно — большой выигрыш для repeat visitors и slow networks
- PERF backlog исчерпан

### Что осталось открытым после Блока 2

| ID | Тип | Приоритет | Зависимость |
|---|---|---|---|
| REAL-DEVICE-QA-1 (BL-128) | qa | P1 | 🟡 prep-only 2026-06-03 — создан `qa/real-device-qa-1-report.md` с honest NOT-TESTED disclosure + step-by-step чеклистом; **остаётся OPEN** до реальной QA-сессии. Нужен owner action: physical iPhone+Android+Telegram |
| MOBILE-FIX-REAL-1A / 1B / 1C (new placeholders) | qa+impl | P1/P2 | после device-сессии |
| TELEGRAM-MINIAPP-FIX-1 / LANDING-MOBILE-FIX-1 (new placeholders) | impl | P2/P3 | после device-сессии |
| ~~TELEGRAM-MINIAPP-POLISH-1 (BL-133, 2.7)~~ ✅ closed 2026-06-03 (code-level; real-device → REAL-DEVICE-QA-1) | impl | P2 | done |
| ~~ADMIN-AI-FINANCE-QA-1 (BL-146)~~ ✅ closed 2026-06-03 — 0 P0/P1/P2 finding-ов; 2 P3 cosmetic future candidates; admin layer production-ready | qa | P2 | done |
| ADMIN-AI-FINANCE-CSV-ISO-1 (new F1 candidate) | impl | P3 | future, ISO date if accountant prefers |
| ADMIN-AI-FINANCE-CSV-LIMIT-1 (new F2 candidate) | impl | P3 | future, chunked/streaming export when volume >50% cap |
| ~~NEW-PAGES-POLISH-1 (BL-132)~~ ✅ closed 2026-06-03 | architecture | P3 | done — ClientNew full rewrite + DealNew/PropertyNew shell polish |
| ~~CONFIRM-DIALOG-ADOPTION-1 (BL-131)~~ ✅ closed 2026-06-03 | impl | P3 | done — 12/13 native confirm() заменены; prompt → BL-136 deferred |
| ~~AUTH-LINKS-POLISH-1 (BL-129) / CALENDAR-COLORS-POLISH-1 (BL-130)~~ ✅ closed 2026-06-03 в SMALL-VISUAL-TOKEN-CLEANUP-1 | impl | P3 | done |
| ~~LANDING-POLISH-1 (BL-138)~~ ✅ closed 2026-06-03 — ~40 #2D5BFF brand hex → token; 6 carry-overs documented (1 hero neutral gradient + 5 SVG infographic attrs) | impl | P3 | done |
| ~~ADMIN-POLISH-1 (BL-139)~~ ✅ closed 2026-06-03 в ADMIN-TOKEN-POLISH-1 batch | impl | P3 | done |
| ~~DEAL-STAGE-PALETTE-1 (BL-140)~~ ✅ closed 2026-06-03 в ADMIN-TOKEN-POLISH-1 batch (offer/documents stages → accent token, semantic-aligned со STAGE_COLORS) | impl | P3 | done |
| PROPERTY-RELATED-DEALS-1 (new) | impl | P3 | требует backend filter `propertyId` |
| ~~CREATE-DEAL-FROM-PROPERTY-1~~ ✅ closed 2026-06-03 (BL-135) | impl | P3 | done — `defaultPropertyId` + footer button «Создать сделку» |
| ~~PROPERTY-RELATED-DEALS-1 (BL-134)~~ ✅ closed 2026-06-03 — client-side filter strategy; PropertyQuickView показывает related deals (loading/error/empty/filled); refresh после CreateDealModal | impl | P3 | done |
| PROPERTY-RELATED-DEALS-2-BACKEND-FILTER (new BL-149 candidate) | impl | P3 | future — if scale grows beyond ~500 deals/user, swap client-side filter → backend `?propertyId=` |

**Recommendation:** следующий блок — **REAL-DEVICE-QA-1** (BL-128). Это последний P1 в Блоке 2. После него — MOBILE-FIX-1B.1/1B.3 targeted fixes на основании device findings. Альтернатива — параллельный NEW-PAGES-POLISH-1 (низкорисковый mechanical block по тому же паттерну что Edit-pages).

См. также: `next-execution-plan.md` секцию «Блок 2 — нормализованная структура» и `completed-work.md` запись «BLOCK-2-ROADMAP-SYNC».

---

## P4.10 — FLOW-QA-1: End-to-end realtor workflow QA ✅ done 2026-06-02

**Статус: ✅ done 2026-06-02 (audit-only)**

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| FLOW-QA-1 | E2E QA рабочих сценариев риэлтора + dead actions + onboarding + auth + Telegram/Mini App + AI Coins + mobile | qa | P1 | ✅ done | BL-103; артефакт: [`ai-workspace/qa/flow-qa-1-report.md`](../qa/flow-qa-1-report.md); 0 runtime changes |
| FLOW-FIX-1A | Dead actions cleanup: bot `/unlink` + `/help` matchers; `defaultModules.reports` flipped → nav скрывает `/app/reports`; notification bells removed; `PropertyEditPage` `alert()` → `setServerError`; landing `href="#"` → `/` | qa+impl | P1 | ✅ done | BL-114; 2026-06-02 |
| FLOW-FIX-1B / AUTH-UX-1 | Стабильные backend error-коды (EMAIL_TAKEN / INVALID_CREDENTIALS / RESET_TOKEN_INVALID / RESET_TOKEN_EXPIRED / INVALID_CURRENT_PASSWORD / SERVER_ERROR / VALIDATION_ERROR) добавлены аддитивно ко всем auth-ответам и `validate()`-middleware. Фронт ветвится по `code` (fallback на HTTP-статус); русские сообщения по ТЗ; ломкий string-match убран; мёртвая ветка `pending_confirmation` удалена; ResetPasswordPage показывает явное сообщение. Лёгкие подсказки: forgot link при INVALID_CREDENTIALS, login link при EMAIL_TAKEN, новый subtitle «После входа вы сможете…». 10 новых source-scan тестов, backend 396 → 406. **0 изменений в password hashing, JWT, cookie, middleware, ownership, Prisma, EU gateway, AI ledger.** | qa+impl | P1 | ✅ done | BL-114; 2026-06-02 |
| FLOW-FIX-1C / ONBOARDING-1 + EMPTY-STATES-1 | Dashboard `OnboardingCard` рефактор: 3 шага по ТЗ (Telegram → клиент → сделка) + dismiss-кнопка + `localStorage('comisio.onboarding.seen.v1')` sticky-флаг. `EmptyState` расширен опциональным secondary CTA. RU copy + dual CTA обновлены на 5 empty-state экранах (Clients/Deals/Tasks/Properties/Calendar). Все CTA → существующие реальные роуты. **0 backend / Prisma / auth / AI ledger / Telegram bot / EU gateway изменений.** Frontend bundle +2 kB. | qa+impl | P1 | ✅ done | BL-114; 2026-06-02 |
| FLOW-FIX-1D / AI-HINTS-1 | Новый `frontend/src/components/comisio/AiCoinExplain.tsx` (варианты card + compact, pure-presentational) → 4 frontend surfaces (DashboardLayout user-dropdown, IntegrationsPage Telegram card, SettingsPage Telegram connected + disconnected branches); bot copy: `/ai_balance` + `buildLeadCardLines` fallback ветка. **FLOW-FIX-1 (BL-114) полностью закрыт.** 0 изменений в `spendAiCredits` / AI ledger / провайдере / парсинге. | qa+impl | P1 | ✅ done | BL-114; 2026-06-02 |
| DEAL-EDIT-POLISH-1 | Legacy `DealEditPage` (628 строк raw Tailwind, `bg-blue-*` / `bg-[#F4F6FB]` и т.п.) переписан на Comisio 2.0 primitives (PageHead + KpiStrip + StatusBadge + NoticeBanner + GlassControlCluster) + ~160 строк новых `.de-*` token-based feature CSS в `deals.css`. Поведение байт-в-байт сохранено (все `dealsApi.*`, `statusFromStage` mapping, `window.prompt`/`confirm`, ScheduleShowingModal). 0 backend / Prisma / AI ledger / Telegram / auth изменений. JS bundle −3.7 kB. | architecture | P1 | ✅ done | BL-115; 2026-06-02 |
| CLIENT-EDIT-POLISH-1 | `ClientEditPage` (397 строк raw Tailwind, 6 хардкод-литералов `#2D5BFF`, custom avatar gradient) переписан на Comisio 2.0 primitives (PageHead + KpiStrip + StatusBadge + NoticeBanner + GlassControlCluster) + ~140 строк новых `.ce-*` token-based feature CSS в `clients.css`. Поведение байт-в-байт сохранено (clientsApi/dealsApi, `?mode=edit`, `addComment` format, `tg://`/`tel:` deeplinks, `confirm`, CreateDealModal). 0 backend / Prisma / AI ledger / Telegram / auth изменений. JS bundle −0.87 kB. | architecture | P1 | ✅ done | BL-116; 2026-06-02 |
| PROPERTY-EDIT-POLISH-1 | `PropertyEditPage` (563 строки raw Tailwind, 5 blue-Tailwind, hero blue-gradient) переписан на Comisio 2.0 primitives (PageHead + KpiStrip + StatusBadge + NoticeBanner + GlassControlCluster) + ~180 строк новых `.pe-*` token-based feature CSS в `properties.css`. **PropertyForm + PhotoUpload не тронуты — обёртка `.pe-edit-card` стилизована.** Поведение байт-в-байт (propertiesApi/avitoApi, photos mapping, 4 tabs, OAuth redirect, confirm). 0 backend / Prisma / AI ledger / Telegram / auth изменений. JS −2.16 kB. **Все ключевые legacy edit-страницы Phase 4 закрыты.** | architecture | P1 | ✅ done | BL-117; 2026-06-03 |
| MOBILE-PASS-1 | Audit-only mobile QA всего полированного `/app/*` surface (390/430/768). Code inspection + CSS scans + devtools simulation. Артефакт `mobile-pass-1-report.md`. 0 P0; 3 P2 + 3 P3 + 3 NOT TESTED (требуют real-device). 0 runtime изменений. | qa | P1 | ✅ done | BL-118; 2026-06-03 |
| MOBILE-FIX-1A | Закрыты M1 (tasks 24→36px) + M3 (kanban scroll hint) + M5 (dashboard drag-drop note) — CSS-only batch с 2 hint-копиями. 0 backend/Prisma/auth/ledger/Telegram изменений. CSS +0.5 kB, JS +0.45 kB. | qa+impl | P1 | ✅ done | BL-119; 2026-06-03 |
| AUTH-VISUAL-POLISH-1 | Закрыт M2: `@media (max-width: 639px)` блок в `auth.css` (`.auth-layout` 1-col + `.auth-brand` hidden + compact form padding). LoginPage/RegisterPage — aside скрыт на <640px, форма видна сверху. 0 JSX/backend/auth-логики изменений. CSS +0.14 kB. | qa+impl | P1 | ✅ done | BL-120; 2026-06-03 |
| MOBILE-FIX-1B | Audit-only / code-deep review (real-device session не выполнена; нет доступа к устройствам). Code-confirmed P1 U1 (PhotoUpload ✕ button невидим на touch). Hypotheses K1/U2/U3/S1 + NOT TESTED U4/S2/M10. 0 runtime изменений. | qa | P1 | 🔍 partial | BL-121; 2026-06-03 |
| MOBILE-FIX-1B.2-trim | Закрыт P1 U1: PhotoUpload remove ✕ button className change (touch-visible, hover-only на ≥lg) + size 20→32px (WCAG 2.5.5) + `aria-label`. PhotoUpload контракт сохранён байт-в-байт. 0 backend/Prisma/auth/payload изменений. | qa+impl | P1 | ✅ done | BL-123; 2026-06-03 |
| MOBILE-FIX-1B.1 | После real-device QA: ModalShell `92vh` → `92dvh` (K1) | qa+impl | P1 | ⬜ todo | BL-124 |
| MOBILE-FIX-1B.3 | После real-device QA: Spotlight mobile (S1) | qa+impl | P2 | ⬜ todo | BL-125 |
| MOBILE-FIX-1C | Закрыт M4: `.cal-week-hint` + WeekView Fragment/`<p>` копия «Проведите вбок, чтобы увидеть всю неделю.» | qa+impl | P3 | ✅ done | BL-122; 2026-06-03 |
| PERF-1 | Route-level code splitting в `frontend/src/router/index.tsx`: 18 page imports → `React.lazy` + `<Suspense fallback={<RouteFallback />}>`. **Main chunk 953.88 → 581.71 kB (−39%); gzip 258.40 → 175.49 kB (−32%); 22 route chunk-а.** Eager: Landing+Auth+DashboardLayout+inline placeholders. 0 изменений в page exports / route paths / guards / API / backend / Prisma / AI ledger / Telegram / payload / зависимостях. Vite warning остаётся (vendor + shell ≈ 581 kB), не fatal — PERF-2 кандидат. **Closes M6 partially.** | impl | P2 | ✅ done | BL-126; 2026-06-03 |
| PERF-2 | Vendor manualChunks split в `vite.config.ts`: `react-vendor` (react+dom+router+scheduler 247.76 kB), `forms-vendor` (react-hook-form+@hookform/resolvers+zod 99.81 kB), `i18n-vendor` (i18next+react-i18next 47.81 kB). **Main 581.71 → 193.93 kB (−67%, gzip −69%); Vite warning УСТРАНЕН** — все chunks <500 kB. Cumulative PERF-1+PERF-2: main 953.88 → 193.93 kB (−80%). Vendor chunks cacheable отдельно. 0 backend/Prisma/AI ledger/Telegram/auth/payload/dependency/route/page-code изменений. **Closes M6 fully.** | impl | P2 | ✅ done | BL-127; 2026-06-03 |
| PROPERTY-QUICKVIEW-1 | Block 2.3 закрыт — read-only `PropertyQuickView.tsx` на ModalShell. Хедер (address + StatusBadge + type/category), hero photo (с tone-aware gradient fallback), 4-up metric grid (Цена/Площадь/₽/м²/Фото), details list, description если present. Footer: «Закрыть» + «Открыть карточку →» → `/app/properties/:id`. PropertyCard в grid и `.pr-row` в list открывают QV вместо navigate. **PropertyCard/EditPage/CreatePropertyModal/PhotoUpload/propertiesApi/avitoApi — байт-в-байт сохранены.** Read-only — никаких форм, Avito-actions, или CreateDeal-from-property. No extra API fetch. CSS +1.83 kB; PropertiesListPage chunk +4.57 kB (PQV в lazy chunk); main unchanged. **MODAL-FIRST COMMAND CENTER complete для всех 5 сущностей** (Deal/Client/Task/Showing/Property). 0 backend/Prisma/auth/dependency изменений. | product | P2 | ✅ done | BL-090; 2026-06-03 |
| CREATE-DEAL-FROM-PROPERTY-1 | Small follow-up к PROPERTY-QUICKVIEW-1: `CreateDealModal` получил `defaultPropertyId?: string` prop (по аналогии с `defaultClientId`); preselect property + auto-fill amount при наличии. PropertyQuickView получил кнопку «Создать сделку» (между «Закрыть» и «Открыть карточку →»), открывающую CreateDealModal nested через ModalShell stack (PropertyQuickView остаётся открытой позади). Existing callers CreateDealModal (DashboardPage/DealsKanbanPage/ClientEditPage/ClientQuickView) — без изменений. CSS unchanged; main +3.26 kB (CreateDealModal hoisted в main shell — раньше duplicated в 4 chunks, теперь shared между 5). 0 backend/Prisma/payload/dependency изменений. | impl | P3 | ✅ done | BL-135; 2026-06-03 |
| CALENDAR-INTERACTION-FIX-1 | Owner browser smoke fix: Calendar task/showing/deal event chips теперь открывают существующие `TaskQuickView` / `ShowingQuickView` / `DealQuickView`; future empty month/week больше не скрывает сетку, а показывает compact `.cal-period-empty` внутри `.cal-shell`. Month/week switching, APIs, payloads, routes, event colors preserved. Добавлен predeploy source-scan invariant. 0 backend/Prisma/schema/dependency изменений. | qa+impl | P1 | ✅ done | BL-167; 2026-06-04 |
| CALENDAR-EVENT-UX-FIX-1 | Follow-up к owner re-check: event chips стали semantic buttons; month day cells теперь `div role="button"` + Enter/Space; добавлены safe route fallbacks. Длинные task/showing/deal chips компактно обрезаются через `minmax(0,1fr)`, `.cal-event-title`, `min-width:0`, `max-width:100%`, fixed compact height и ellipsis. NEW source-scan `calendar-ui.contract.test.ts`. Empty future grid preserved. 0 backend runtime/Prisma/schema/deps. | qa+impl | P1 | ✅ done | BL-168; 2026-06-04 |
| FRONTEND-ARCHITECTURE-GUARD-1 | Docs + source-scan guard для Block 2 frontend refactor. `comisio-frontend-architecture.md` обновлён как living guard handbook; NEW `backend/test/frontend-architecture-guard.contract.test.ts` pins no native dialogs, ModalShell/ConfirmDialog, 5 QuickViews, token color discipline, lazyRoute, `/app`+`/tg` lazy routes, PERF-2 manualChunks, CSS namespaces, doc guard. 0 runtime/schema/dependency изменений. | architecture+test | P1 | ✅ done | BL-169; 2026-06-04 |
| PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1 | Owner browser smoke fix: «Добавить жильё» / `CreatePropertyModal` JSX переведён с raw Tailwind oversized sizes (`h-12`/`text-base font-semibold`/`text-lg font-extrabold`/`border-slate-200`/`shellStyle maxWidth: 880`) на новый scoped `.pcm-*` namespace в `properties.css` (~110 строк) + footer на shared `.dm-btn .dm-btn-ghost`/`.dm-btn-primary` + `.dm-footer-right` (36px вместо 48). ModalShell `size="xl" shellStyle=880` → `size="lg"` (720px token). `.pcm-grid-2` коллапсится в 1-col на ≤540px. Submit payload, PhotoUpload (BL-164/165 flow), PropertyForm, PropertyEditPage, PropertyNewPage, propertiesApi — не тронуты. NEW `backend/test/property-create-modal-ui.contract.test.ts` (18 source-scan tests) + oversized Tailwind regression guard. Backend 555 → 573/573, gateway 31/31, frontend build clean, predeploy ✅. Staging owner verification pending. | qa+impl | P2/P3 | ✅ done | BL-170; 2026-06-04 |
| PROPERTY-QUICKVIEW-PHOTO-VIEWER-1 | Owner browser smoke fix: PropertyQuickView показывал фото только как hero+count chip, без способа открыть фото в большом viewer-е. Добавлены local `viewerOpen`/`viewerIndex` state + handlers (`openPhotoViewer` / `closePhotoViewer` / `showPrevPhoto` / `showNextPhoto` wrap-around) + `viewablePhotos` derive (`publicUrl ?? storagePath` fallback + filter). Hero становится `<button class="pqv-hero-button">` с onClick={() => openPhotoViewer(0)} когда есть фото; добавлен опциональный thumb rail `.pqv-thumb-rail` под hero (gated N>1). Viewer modal — новый nested ModalShell (z-index 240) с counter `i+1/N`, prev/next arrows (gated N>1), image `object-fit: contain` max-height 72vh, нижний thumbnail rail с `.is-active` highlight. Document-level keydown listener для ArrowLeft/ArrowRight (gated viewerOpen, cleanup). ESC + backdrop close через ModalShell stack. CSS ~155 строк нового `.pqv-viewer-*` namespace в properties.css + mobile @540 block. CreateDealModal flow / related deals / openFull / PhotoUpload (BL-164/165) / propertiesApi / PropertyForm / PropertyEditPage / PropertyNewPage / CreatePropertyModal не тронуты. NEW `backend/test/property-quickview-photo-viewer.contract.test.ts` (23 source-scan tests). Backend 573 → 596/596, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 218.34 → 222.42 kB +4.08 kB), predeploy ✅. Staging owner verification pending. | qa+impl | P2/P3 | ✅ done | BL-171; 2026-06-04 |
| CLIENT-CREATE-MODAL-1 | Owner browser smoke: "Новый клиент" navigated to heavy `/app/dashboard/clients/new` (ClientNewPage with verbose progress UX) instead of opening modal. Three entry points affected: ClientsListPage primary `<Link>`, EmptyState button, mobile FAB. **No existing CreateClientModal** (unlike BL-181 task case) — but shared `ClientForm` (RHF+Zod, used by ClientEditPage) is the right primitive. **Fix (frontend-only):** (1) NEW `CreateClientModal` (~80 lines) — wraps existing ClientForm in ModalShell, uses clientsApi.create with byte-for-byte same ClientFormData payload as ClientNewPage (including email lowercase normalization), saving-state close guard. (2) ClientsListPage primary `<Link>`→`<button setCreateOpen>`, EmptyState onButtonClick→setCreateOpen, render gated with `onCreated`: close + setNotice('Клиент создан') + bump existing `reloadKey` (existing refetch useEffect reused — no new wiring). (3) FAB `onCreateClient?: () => void` prop mirroring onCreateDeal/onCreateTask; client action `onCreateClient ? onCreateClient() : navigate('/app/dashboard/clients/new')` (deep-link fallback). **(4) DashboardLayout intentionally NOT wired** per prompt's explicit bundle hygiene caution — main bundle stays effectively unchanged (+0.06 kB only from FAB prop); modal weight on lazy ClientsListPage chunk (10.87 → 15.35 kB +4.48 kB). (5) `/app/dashboard/clients/new` route + ClientNewPage preserved as deep-link fallback. **Reuses everything** — ClientForm, clientsApi.create, ModalShell, reloadKey refetch pattern, setNotice + NoticeBanner. NEW `backend/test/client-create-modal.contract.test.ts` (15 source-scan tests): CreateClientModal + ModalShell + ClientForm reuse; clientsApi.create + email normalization; ClientForm shape preserved (ClientEditPage regression guard); ClientsListPage primary `<button>` not `<Link>` (regression guard against route hop); EmptyState modal wiring; FAB onCreateClient + deep-link fallback; **FAB task + deal regression guards** (BL-181 carry-over); Router preserved; ClientNewPage not modified; no native dialogs/console; backend not modified. **0 backend / Prisma / API / payload / dependency / data mutation изменений; 0 new patterns; 0 new test infrastructure.** Backend 713 → 728/728, gateway 31/31, frontend build clean (main 202.34 → 202.40 kB +0.06 kB; ClientsListPage chunk +4.48 kB on lazy chunk — **main bundle hygiene preserved**), predeploy ✅. Staging owner verification pending. | qa+impl | P2/P3 | ✅ done | BL-182; 2026-06-04 |
| TASK-CREATE-MODAL-1 | Owner browser/mobile smoke: FAB "Новая задача" navigated к `/app/tasks` (route hop) вместо открытия modal in-place. **Diagnosis:** TasksPage primary "Новая задача" button уже opens `<CreateTaskPanel>` (ModalShell). DealQuickView/ClientQuickView/Calendar также modal-first. **Single outlier:** `FloatingActionButton.tsx:32` task action — `navigate('/app/tasks')`. **Fix (frontend-only, mirrors `onCreateDeal` pattern exactly):** (1) `FloatingActionButton` получил `onCreateTask?: () => void` prop + ternary `onCreateTask ? onCreateTask() : navigate('/app/tasks')` (deep-link fallback); (2) `DashboardLayout` добавил host state + lazy-fetches clients on first open via existing `clientsApi.getAll` pattern + `createTaskFromHostModal` calls `tasksApi.create` с **byte-for-byte same payload as TasksPage** + dispatches `tasks-changed` event (TasksPage already listens → automatic refresh) + on-error `showToast`, wires `onCreateTask` callback to FAB, renders `<CreateTaskPanel>`. **Reuses everything** — existing CreateTaskPanel (ModalShell), tasksApi, showToast, tasks-changed event, clientsApi.getAll pattern. **0 new components / 0 new patterns / 0 backend / Prisma / API / payload / data mutation / dependency изменений.** All existing surfaces (TasksPage page-button, DealQuickView, ClientQuickView, Calendar) preserved байт-в-байт. `/app/tasks` route + page-level button deep-link safety preserved. NEW `backend/test/task-create-modal.contract.test.ts` (15 source-scan tests): CreateTaskPanel + ModalShell + title; FAB callbacks (with regression guard on deal action); DashboardLayout imports + state mirror + lazy-fetch + payload shape pinned + tasks-changed dispatch + both callbacks wired + CreateTaskPanel render gated; **TasksPage regression guard** + tasks-changed listener; no native dialogs/console; backend not modified. Backend 698 → 713/713, gateway 31/31, frontend build clean (main 198.35 → 202.34 kB +4 kB — CreateTaskPanel+clientsApi wired into eager layout bundle), predeploy ✅. Staging owner verification pending. | qa+impl | P2/P3 | ✅ done | BL-181; 2026-06-04 |
| TELEGRAM-MINIAPP-UI-FIX-1 | Owner mobile smoke: Mini App action buttons squeezed on narrow Telegram WebView widths (320–360 px iPhone SE-class). Long Russian labels вроде "Открыть полную карточку в Comisio" + icon crash inside fixed 48-px `.tg-primary-btn`. **Root cause:** `.tg-primary-btn { height: 48px; padding: 0 20px }` — fixed height + zero vertical padding + no built-in gap/line-height/text-align defaults. **Fix (scoped CSS-only, `.tg-*` namespace):** (1) `height: 48px` → `min-height: 48px` (preserves WCAG 2.5.5 tap target, allows growth); (2) `padding: 0 20px` → `padding: 6px 20px` (vertical breathing); (3) baked `gap: 8px` default (consumers no longer need inline `gap-2`); (4) `line-height: 1.25` (multi-line readable); (5) `text-align: center` (explicit); (6) same pattern на `.tg-primary-btn-sm` (40 px). **JSX (TgDashboardPage, TgDealPage, TgClientPage, TgNotLinkedPage, TelegramLayout) NOT touched** — pure CSS-only. WCAG tap target + accent token + box-shadow + hover/active transitions + TelegramLayout safe-area / 100dvh — все preserved. **BL-179 formatEmail filter in TgDealPage preserved** (regression guard pinned). NEW `backend/test/telegram-miniapp-ui.contract.test.ts` (10 source-scan tests): min-height defenses + regression guards `!height: 48px/40px` через negative-lookbehind `(?<!min-)`, vertical padding > 0 + `!padding: 0 Npx`, gap/line-height/text-align defaults, JSX usages preserved, TelegramLayout safe-area, **BL-179 regression guard**, .tg-* token discipline, no native dialogs/console. **0 backend / Prisma / API / payload / data mutation / dependency изменений.** Backend 688 → 698/698, gateway 31/31, frontend build clean (main 198.35 kB unchanged), predeploy ✅. Staging owner verification pending. | qa+impl | P2 | ✅ done | BL-180; 2026-06-04 |
| TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1 | Owner browser smoke fix: Telegram Mini App deal detail exposed synthetic technical emails (`telegram-…@rieltcrm.local`) raw to users. **Diagnosis:** existing canonical `formatEmail()` helper в `frontend/src/utils/formatContact.ts` already returns null для всех synthetic patterns (@rieltcrm.local, @comisio.local, telegram-prefix). 6/7 client/deal email render surfaces already use this helper. **Single outlier:** TgDealPage.tsx:226 rendered `{deal.client.email && <Row label="Email" value={deal.client.email} />}` raw. **Fix (frontend-only, 1 import + 4-line JSX):** import formatEmail; route via IIFE; render Row only when truthy. In Mini App context Telegram source already implicit — silently hide row (no placeholder needed). Matches established pattern. **Scope intentionally minimal:** SpotlightSearch has local duplicate isTechnicalEmail (functionally equivalent), explicitly deferred as "while-I'm-here" scope creep. NEW `backend/test/telegram-synthetic-email-display.contract.test.ts` (13 source-scan tests): formatContact shape + 3 synthetic patterns, TgDealPage fix + regression guard, carry-over regression guards on 6 other surfaces, telegram.service.ts generator preserved, no native dialogs/console. **0 backend / Prisma / API contract / payload / data mutation изменений** — synthetic emails remain in storage; only display layer filters. Backend 675 → 688/688, gateway 31/31, frontend build clean (main 198.35 kB unchanged), predeploy ✅. Staging owner verification pending. | qa+impl | P2/P3 | ✅ done | BL-179; 2026-06-04 |
| PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3 | Real fix superseding BL-176 + BL-177 (both CSS-only attempts didn't work due to button-element direct-child img browser quirk). Owner DevTools screenshot from staging after BL-177 deploy showed button correctly sized 48×48, img valid src, BL-177 CSS `.pqv-thumb-img { position: absolute; inset: 0 }` present in compiled bundle — but img renders as tiny diagonal/strip inside the 48×48 box. **Real root cause:** `<img>` as DIRECT child of `<button>` has its `position: absolute` declaration silently overridden by button-element UA content layout (Safari/WebKit). CSS ships correctly, rendered img falls back to button-content flow. No CSS-only fix on img alone solves this. **Real fix (JSX + CSS minimal, escape hatch suggested by prompt):** (1) wrap each `<img>` in `<span class="pqv-thumb-frame">` inside button — span is normal element where absolute positioning works reliably; img inside span fills normally. (2) CSS new `.pqv-thumb-frame { position: absolute; inset: 0; display: block; overflow: hidden }` — single shared class for both `.pqv-thumb` and `.pqv-viewer-thumb` (no duplication). (3) `.pqv-thumb-img` + `.pqv-viewer-thumb-img` simplified — dropped position: absolute (wrapper handles). (4) Mobile @540 cleanup — removed BL-176 leftover img min-* (redundant). Click bubbles through span. Button onClick/role/aria-label/`.is-active` highlight preserved. JSX `PropertyQuickView.tsx` minimal change — 2 `<span>` wrappers added (1 per rail). BL-175 hero invariants all preserved (regression guards intact). UPDATED `backend/test/property-quickview-thumbnail-rail.contract.test.ts` (in place) — 21 tests (was 19; +2 wrapper assertions): new `.pqv-thumb-frame` test, JSX wrapper test (both rails). Regression guards: `.pqv-thumb-img` must NOT have `position: absolute` (wrapper handles), mobile @540 img min-* must NOT be re-added. BL-175+BL-173+BL-171 tests all green. Validation: backend 673 → 675/675, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.43 → 223.36 kB −0.07 kB net), predeploy ✅. Staging owner verification pending. | qa+impl | P1 | ✅ done | BL-178; 2026-06-04 |
| PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-2 | Real fix superseding BL-176 (wrong theory). Owner staging re-smoke after BL-176 confirmed thumbnails still broken. **Why BL-176 failed:** `.pqv-thumb` was never `display: flex/grid` container — adding `display: block` was no-op in flex children; `min-*` floors on img don't kick in because `<img>` direct child of `<button>` is sized via intrinsic baseline through button content-area before min-* applies. **Real root cause:** `<img>` direct child of `<button>` with `height: 100%` cannot reliably resolve % against button content-area. **Real fix (CSS-only, ~8 net lines, reuses existing project pattern):** `.pqv-thumb { position: relative }` + `.pqv-thumb-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block }` — absolute fill bypasses button content-area entirely. **Same proven pattern already in project:** `.pr-hero-empty` (line 88), `.pe-hero-placeholder` (line 469), `.pqv-viewer-stage` (line 1405). Same fix preventively applied to `.pqv-viewer-thumb` / `.pqv-viewer-thumb-img`. JSX `PropertyQuickView.tsx` NOT touched. BL-175 hero invariants preserved (regression guards intact). UPDATED `backend/test/property-quickview-thumbnail-rail.contract.test.ts` (in place, no new file) — 19 tests now pin actual real structure. Validation: backend 673/673 (count unchanged — tests updated in place), gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.41 → 223.43 kB +0.02 kB net), predeploy ✅. Staging owner verification pending. | qa+impl | P1 | ✅ done | BL-177; 2026-06-04 |
| PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-1 | Owner staging re-smoke после BL-175 — main hero photo fixed, но thumbnail rail под hero показывает thumbnails как тонкие horizontal strips. **Root cause:** identical Safari `<button>` content-area quirk как BL-175 hero, scaled к thumb dimensions. `.pqv-thumb` (`<button>` 56×56) с `<img height: 100%>` — Safari не пробрасывает explicit button height в % basis → коллапсируется к intrinsic baseline ~3-6px. **Preventive scope:** `.pqv-viewer-thumb` (внутри viewer modal) — same pattern, preventive same-pattern fix. **Fix (CSS-only, mirrors BL-175 на thumb scale, ~30 lines):** (a) `.pqv-thumb` + `appearance: none` + `display: block` + `min-width: 56px; min-height: 56px`; (b) `.pqv-thumb-img` + `min-width: 56px; min-height: 56px`; (c) `.pqv-viewer-thumb` + same preventive pattern на 64×48; (d) `.pqv-viewer-thumb-img` + min-* 64×48; (e) mobile @540 extended с min-* overrides matching bumped sizes (.pqv-thumb 48×48, .pqv-viewer-thumb 56×42). JSX `PropertyQuickView.tsx` НЕ тронут. BL-175 hero invariants все preserved (regression guards). NEW `backend/test/property-quickview-thumbnail-rail.contract.test.ts` (19 source-scan tests). BL-175 16 tests все ещё green. Validation: backend 654 → 673/673, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.06 → 223.41 kB +0.35 kB), predeploy ✅. Staging owner verification pending. | qa+impl | P1 | ✅ done | BL-176; 2026-06-04 |
| PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1 | Owner staging re-smoke после BL-173 — hero для «Казань Мамадышский тракт 8» по-прежнему thin blue/purple strip, click открывает viewer корректно (data + viewer logic работают). **Root cause (двойной — BL-173 не закрыл):** (1) Primary: `.pqv-hero { display: flex }` применяется к `<button>`; Safari long-standing quirk — `<button>` ignores `display: flex/grid`, native button-content algorithm выбирает intrinsic image baseline ~5-15px → thin strip. PropertyCard `.pr-hero` (тоже button) использует `display: block` без проблем. (2) Secondary (BL-173 regression): `.pqv-hero-button { min-height: inherit }` cascade-overrides `.pqv-hero { min-height: 180px }` (same specificity, later wins; inherit от parent .cm-shell-body без явного min-height = 0). **Fix (CSS-only, ~10 lines):** (a) `.pqv-hero { display: flex; align-items/justify-content: center }` → `display: block` (mirrors `.pr-hero`); (b) `.pqv-hero-empty` → `position: absolute; inset: 0; display: grid; place-items: center` чтобы placeholder home icon центрировался без flex parent; (c) `.pqv-hero-button { min-height: inherit }` удалён. JSX `PropertyQuickView.tsx` НЕ тронут — photo viewer (BL-171 nested ModalShell + ArrowLeft/Right + counter + thumb rail), heroPhotoSrc fallback chain (BL-173), count chip, alt с address, CreateDealModal/related deals/openFull preserved. PropertyCard/PropertyForm/PropertyEditPage/PropertyNewPage/CreatePropertyModal/PhotoUpload/propertiesApi/backend/routes/validator/auth/AI ledger/Telegram/EU gateway/dependencies — не тронуты. NEW `backend/test/property-quickview-hero-preview.contract.test.ts` (16 source-scan tests). BL-173 24 tests все ещё green. Validation: backend 638 → 654/654, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.13 → 223.06 kB), predeploy ✅. Staging owner verification pending. | qa+impl | P1 | ✅ done | BL-175; 2026-06-04 |
| PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1 | Owner browser smoke — 2 real bugs. **(Bug 1)** Property `Жилая` появлялась под «Коммерция» вкладкой; counts identical. **Root cause (backend):** `properties.service.ts:listProperties` silently dropped validated `listingCategory` query param. **Fix (6 lines, no schema):** добавлен `listingCategory` → `where.type` mapping (commercial → commercial, residential → { not: commercial }, rent → sentinel → empty by design; explicit type wins). **(Bug 2)** PropertyQuickView photo count = 3 но hero показывал thin strips. **Root cause (CSS regression from BL-171):** `.pqv-hero-button { display: block }` overrides `.pqv-hero { display: flex }` → Safari schлопывает button content-area без min-height chain. **Fix:** `.pqv-hero-button` `display: block` дропнут, `.pqv-hero` + `.pqv-hero-img` получили `min-height: 180px` defensive floor (150px on @540). Frontend defense: новые `matchesCategory`/`matchesStatus`/`getPhotoSrc` helpers; PropertiesListPage применяет единый `visibleProperties` для cards/stats/pagination/empty-state — no drift. PropertyQuickView viewablePhotos через `.map(getPhotoSrc).filter(non-null)`, новый `heroPhotoSrc` fallback chain, img alt включает address. CreateDealModal/related deals/openFull/photo viewer (BL-171)/PropertyCard/PropertyForm/PropertyEditPage/PropertyNewPage/CreatePropertyModal/PhotoUpload (BL-164)/propertiesApi/backend routes/validator/auth/AI ledger/Telegram/EU gateway/dependencies — не тронуты. NEW `backend/test/property-filter-and-photo-visibility.contract.test.ts` (24 source-scan tests). Backend 614 → 638/638, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.02 → 223.13 kB +0.11 kB), predeploy ✅. **Documented follow-up:** BL-174 PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 (schema change для rent persistence). Staging owner verification pending. | qa+impl | P1 | ✅ done | BL-173; 2026-06-04 |
| TASKS-MOBILE-CHECKBOX-FIX-1 | Owner mobile/browser smoke fix: task checkbox/cards выглядели сжатыми в вертикальные прямоугольники на phone; overdue cards cramped. **CSS-only fix** в `tasks.css`. Square invariant guards на base `.tk-check` + `.tk-act-btn` (`min-width`/`min-height` ≡ explicit width/height, `aspect-ratio: 1 / 1`, `flex-shrink: 0`, `flex-grow: 0`). Mobile `@media (max-width: 639px)` extended: `.tk-check` 24→32 + SVG 14→16 + min-width/min-height 32 (visual balance с .tk-act-btn 36×36, остаётся one step меньше для hierarchy); `.tk-act-btn` mobile получил explicit min-width:36/min-height:36 (MOBILE-FIX-1A не регрессирует); `.tk-row.tk-row-overdue` mobile padding-left 12→15 (room для 3px rose stripe). NEW `@media (max-width: 430px)` narrow-phone block: `.tk-main` padding 14→10, `.tk-row` 11→10 + gap 10→8, overdue padding-left 13, `.tk-meta` gap 5→4, `.tk-actions` gap 4→2, `.tk-context` gap 6→4, `.tk-badge` 22→20 height. **TasksPage.tsx NOT touched** — card click→TaskQuickView, checkbox stopPropagation+onStatus, edit/delete stopPropagation+handlers, ConfirmDialog для destructive delete (CONFIRM-DIALOG-ADOPTION-1), tasksApi/TaskStatus/TaskPriority/CreateTaskPanel/TaskQuickView/group filters — байт-в-байт preserved. NEW `backend/test/tasks-mobile-ui.contract.test.ts` (18 source-scan tests). Backend 596 → 614/614, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 222.42 → 223.02 kB +0.59 kB), predeploy ✅. Staging owner verification pending. | qa+impl | P2/P3 | ✅ done | BL-172; 2026-06-04 |
| LANDING-POLISH-1 | BL-138 закрыт — last major visual-token debt. Публичная LandingPage (984 строки) переведена с hardcoded brand hex literals на token-based equivalents. **~40 hits replaced:** `bg-[#2D5BFF]` × 12 / `text-[#2D5BFF]` × 10 / `border-[#2D5BFF]` × 5 / `hover:bg-[#1f43c7]` × 2 → `hover:opacity-90` (base now token) / `bg-[#E6ECFF]` × 4 → `var(--c-accent-soft)` / avatar gradient `from-[#C4CDF5] to-[#2D5BFF]` → token / hero CTA section gradient (3 stops `#1a3fc7`/`#2D5BFF`/`#4d77ff`) → `var(--c-accent-2)` + `var(--c-accent)` stops. **6 carry-overs documented:** 1 hero radial+linear gradient `#DEE6FF` interleaved с neutrals (coordinated palette decision требуется); 5 inline SVG infographic chart attributes (SVG не поддерживает CSS variables; chart artwork, не UI chrome). **Pure neutrals не тронуты** (`#F4F6FB`/`#EFF2F8`/`#E6E9F0`/`#F1F3F8`/`#EEF1F8`/`#8A93A6` — separate landing neutral palette decision). CTA destinations (`to="/auth/login"`/`to="/auth/signup"` × 2) / section anchors (#features/#kanban/#pricing/#faq) / copy / layout / dragging demo / pricing tiers — байт-в-байт; auth flow / routing / global tokens / dependencies / backend — нулевые изменения; LandingPage остаётся eager в main bundle per PERF-1. CSS −0.84 kB (Tailwind JIT больше не emit unused #2D5BFF arbitrary values); main +0.38 kB (var() строки длиннее); net −0.46 kB. **Все visual-token cleanup blocks завершены, Block 2.4 окончательно closed** (AUTH-LINKS ✅ + CALENDAR-COLORS ✅ + FORM-TOKENS ✅ + router spinner ✅ + ADMIN ✅ + DEAL-STAGE-PALETTE ✅ + LANDING ✅). | impl | P3 | ✅ done | BL-138; 2026-06-03 |
| ADMIN-TOKEN-POLISH-1 | BL-139 + BL-140 закрыты одним P3 batch. **Admin section (~11 hits, 3 файлов)**: AdminPage.tsx (planBadgeClass `pro` + Kpi tone + tenant avatar gradient + table plan pill + chart bars + callout border), AdminUserBillingDrawer.tsx (planBadgeClass + usage bar + 2× action buttons), AdminAiFinanceSection.tsx (KPI `blue:` tone) — все на arbitrary-value Tailwind tokens (`bg-[var(--c-accent)]` / `bg-[var(--c-accent-soft)]` / `text-[var(--c-accent)]` / `border-[var(--c-accent-soft)]` / token gradient). **Deal stage palette (3 hits, 2 файла)**: deals/constants.ts SALES_COLUMNS `offer` + RENT_COLUMNS `documents` stage `dot+badge` `bg-blue-600 text-white` → `bg-[var(--c-accent)] text-white` (semantic consistency: STAGE_COLORS уже маппит на cm-tone-accent); DealsKanbanPage.tsx SHOWING_RESULT_STYLES.offer → token. Admin route guards / isAdmin checks / admin API / AI Finance calc / CSV export / user drawer behavior — без изменений; deal pipeline logic / stage IDs/labels / statusFromStage / drag-drop / CreateDealModal pills / SHOWING_RESULT semantics — без изменений; STAGE_COLORS/SHOWING_RESULT_COLORS token maps preserved; других категориальных Tailwind anchors preserved; **LandingPage не тронут** (→ BL-138 LANDING-POLISH-1). CSS −0.69 kB (Tailwind JIT больше не emit unused blue); AdminPage chunk +0.26 kB; net −0.38 kB. 0 backend/Prisma/AI ledger/Telegram/auth/dependency изменений. | impl | P3 | ✅ done | BL-139+BL-140; 2026-06-03 |
| SMALL-VISUAL-TOKEN-CLEANUP-1 | BL-129 + BL-130 + новый FORM-TOKENS-POLISH-1 candidate + router spinners закрыты в одном P3 batch — 21 active hits заменены token-based equivalents across 12 файлов. **AUTH-LINKS-POLISH-1:** new `.auth-link` class в `auth.css` (var(--c-accent) + hover underline + active opacity); 5 hits `text-blue-600 hover:underline` в Login/Register/ForgotPasswordPages заменены. **CALENDAR-COLORS-POLISH-1:** 3 hits в `features/calendar/utils.ts` — PRIORITY_COLORS.medium + DEAL_STATUS_COLORS.inquiry + eventColor fallback с `bg-blue-500/400 text-white` → `bg-[var(--c-accent)] text-white` (другие категориальные Tailwind anchors red/orange/yellow/green/slate/purple/amber preserved). **FORM-TOKENS-POLISH-1:** 11 hits `focus:ring-blue-500` / `focus:border-blue-300 focus:ring-blue-50` → token-based в `components/ui/Input.tsx` + `Select.tsx` + `PropertyForm.tsx` + `DealForm.tsx` (inputClass constant) + `ClientForm.tsx` + `CreatePropertyModal.tsx` (7 inputs). **Router spinners:** 2× `border-blue-600` → `border-[var(--c-accent)]` в PrivateRoute/AdminRoute. **Deferred (~50+ hits documented):** landing brand zone (~41) → LANDING-POLISH-1; admin section (~10) → ADMIN-POLISH-1; base.css:329 global dark-mode coercion (intentional); deals/constants.ts stage palette `bg-blue-600` → DEAL-STAGE-PALETTE-1; telegram.css comments (documentation). Auth submit/error/AUTH-UX-1 hints / calendar logic / GoogleSync / form validation / payloads / route guards / PhotoUpload / shared primitives API — все байт-в-байт preserved. CSS +0.04 kB; main −0.07 kB. 0 backend/Prisma/AI ledger/Telegram/auth/dependency изменений. | impl | P3 | ✅ done | BL-129+BL-130; 2026-06-03 |
| TELEGRAM-MINIAPP-POLISH-1 | BL-133 + M10 (из MOBILE-PASS-1) закрыты — 12 hardcoded `#2D5BFF` literals + 1 spinner border заменены в 5 Telegram Mini App pages (TgAuthPage 6 swaps, TgDashboardPage 2, TgNotLinkedPage/TgClientPage/TgDealPage по 1 каждый) на token-classes из нового scoped CSS `frontend/src/features/telegram/telegram.css` (~85 строк, `.tg-*` namespace: `tg-primary-btn` + variants, `tg-accent-square` + variants, `tg-spinner`). Token-based через `var(--accent)` + `color-mix(in oklab, var(--accent) 55%, transparent)` для shadow (auto-adapts на Telegram theme switches). **Все legacy Telegram tokens** (`--bg-primary/--text-*/--accent/--info-soft/--warning-soft/--border-default/--bg-secondary`) preserved per AGENTS.md spec. TelegramLayout safe-area + 100dvh + legacy tokens — не тронут. Telegram WebApp init data handling + `/api/auth/telegram-miniapp` fetch + redirect logic + всё analyticsApi/dealsApi/tasksApi/aiApi calls — без изменений. **Real-device Telegram WebView QA НЕ выполнена** — code-level visual cliff fix; physical Tg Mini App тест (iOS/Android Telegram, Light/Dark themes) в **REAL-DEVICE-QA-1** (BL-128). CSS +0.28 kB; 5 Tg chunks net −1.07 kB JS saving (token-классы короче inline literals); main unchanged. Total net −0.79 kB. 0 backend/Prisma/AI ledger/Tg bot runtime/EU gateway/auth/dependency изменений. | impl | P2 | ✅ done | BL-133; 2026-06-03 (code-level) |
| CONFIRM-DIALOG-ADOPTION-1B | BL-136 закрыт — last `window.prompt('Причина отказа')` в DealEditPage:308 (rent reject flow) заменён на inline ModalShell-based text-input modal. Подход: local ModalShell (single callsite); state `rejectDialogOpen + rejectReason`; `runRentAction('reject')` теперь early-returns в open dialog; новый `confirmReject()` extracts existing API-call body байт-в-байт (empty handling `reason.trim() \|\| 'Отказ арендатора'` preserved). Title «Причина отказа», textarea «Комментарий», footer «Отмена» / «Сохранить отказ»; onClose blocked during quickActionSaving===reject. Other rent actions/ConfirmDialog/dealsApi/payload — без изменений. 0 backend/Prisma/AI ledger/dependency изменений. DealEditPage chunk +1.38 kB; CSS/main unchanged. **Zero native browser dialogs в product code.** Phase 4 CRM-UX-1 cleanup полностью закрыт по ветке confirm/prompt. | impl | P3 | ✅ done | BL-136; 2026-06-03 |
| CONFIRM-DIALOG-ADOPTION-1 | BL-131 закрыт — все 12 `window.confirm()` callsites в product code заменены на shared `<ConfirmDialog>` primitive (был exported из ARCH-REFACTOR-1B, не adopted). Затронуты 9 страниц: PropertiesListPage, TasksPage, ClientsListPage, PropertyEditPage, ClientEditPage, DealsKanbanPage, DealEditPage, SettingsPage (3 confirms через discriminated union state), IntegrationsPage (2 confirms). Pattern: split existing handler на `requestX()` + `confirmX()` + state (`pendingDeleteId` / `confirmDeleteOpen` / discriminated union); single ConfirmDialog в конце render с tone=danger. **Deferred:** `window.prompt('Причина отказа')` в DealEditPage:307 — отдельный CONFIRM-DIALOG-ADOPTION-1B (BL-136) для text-input modal (материально другой структура). Все 12 API calls/payloads/notices/navigations — байт-в-байт; никаких backend/Prisma/AI ledger/Telegram/auth/dependency/route изменений. CSS unchanged; bundle ~+5.8 kB total (9 page chunks + main shell, ConfirmDialog hoisted в main как shared между 9). | impl | P3 | ✅ done | BL-131; 2026-06-03 |
| NEW-PAGES-POLISH-1 | 3 legacy New-страницы → Comisio 2.0. **ClientNewPage** (active, 438 строк raw Tailwind + 6× `[#2D5BFF]` + raw status-dots) → full rewrite на PageHead+GlassControlCluster+NoticeBanner+StatusBadge + `.cn-*` namespace в clients.css (~225 строк); side aside «Прогресс» (live counter) + «Дальше» (3 steps). **DealNewPage** (effectively orphaned — FAB всегда передаёт onCreateDeal) + **PropertyNewPage** (orphaned — нет ни одного UI-link): light shell polish (PageHead + back-button + glass shell), **DealForm/PropertyForm/PhotoUpload не тронуты**. Все validation/payload/redirects байт-в-байт. CSS +2.04 kB; ClientNewPage JS −2.51 kB (net saving — token-классы вместо raw Tailwind); main +0.04 kB. **Comisio 2.0 visual standard теперь покрывает 100% authenticated `/app/*` страниц** (Dashboard/Clients×3/Deals×3/Properties×3/Calendar/Tasks/Settings/Integrations/Admin). 0 backend/Prisma/AI ledger/Telegram/auth/dependency изменений. | architecture | P3 | ✅ done | BL-132; 2026-06-03 |

**Что найдено в аудите:** baseline `predeploy:local` прошёл (396 backend tests + 31 gateway tests, builds clean). Top P1: bot `/unlink` не реализован но advertised в IntegrationsPage (✅ закрыто в 1A); 3 placeholder routes `/app/reports`+`/help`+`/notifications` (✅ 1A: reports скрыт из nav default, notifications bells removed, `/help` остаётся orphan-route без UI-выхода); legacy edit/new страницы — raw Tailwind (deferred к polish blocks); нет onboarding (→ 1C); AI Coins explanation отсутствует в 5+ surfaces (→ 1D); auth errors generic (→ 1B). Подробности → `flow-qa-1-report.md`.

**Цель FLOW-FIX-1 split:** разбить на 1A/1B/1C/1D чтобы каждый block оставался small, scoped, низкорисковый. 1A ✅ закрыл самую видимую дыру (dead actions). 1B/1C/1D можно делать независимо в любом порядке.

---

## P12 — Growth foundation (после стабилизации)

**Статус: 📋 planned — после ARCH-REFACTOR-1 core + FLOW-QA-1**

### P12.1 SEO

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| SEO-BASE-1 | Foundation: meta/title/description, sitemap.xml, robots.txt, OG-теги, structured data, Yandex Metrica | implementation | P2 | planned | BL-105 |
| SEO-LANDING-TEMPLATE-1 | Reusable `<SeoLanding>` template (hero/features/pricing/faq slots), MDX/JSON-driven content | implementation | P2 | planned | BL-106; после SEO-BASE-1 |
| SEO-PAGES-1 | Первые 10 landing-страниц по сегментам/городам (новостройки / вторичка / коммерция / агентство / частный риэлтор / Москва / СПб / ...) | implementation | P2 | planned | BL-107 |
| SEO-PAGES-2 | Расширение до 30 landing-страниц — внутренние ссылки, sitemap update | implementation | P2 | planned | BL-108 |

### P12.2 Referral

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| REFERRAL-FOUNDATION-1 | Архитектура: Prisma модель `Referral`/`ReferralRedemption`, генерация кодов, tracking источника, защита от self-referral | architecture | P2 | planned | BL-109; без UI |
| REFERRAL-MVP-1 | UI «Пригласи друга» в Settings, `/r/:code` landing, начисление Coins, admin-обзор | implementation | P2 | planned | BL-110; после REFERRAL-FOUNDATION-1 |

### P12.3 Product strength (после Growth)

| Код | Задача | Тип | Приоритет | Статус | Примечание |
|---|---|---|---|---|---|
| PRODUCT-STRENGTH-AUDIT-1 | Полный продуктовый аудит — конкуренты, фичи, конверсия onboarding, ретеншн, монетизация | product | P1 | idea | BL-104; после core стабилизации и роста |

---

## Связанные документы

- [completed-work.md](../history/completed-work.md) — архив выполненного
- [next-execution-plan.md](next-execution-plan.md) — ближайшие 15 задач
- [backlog.md](backlog.md) — BL-001..BL-020
- [architecture-decisions.md](../decisions/architecture-decisions.md) — ADR лог
