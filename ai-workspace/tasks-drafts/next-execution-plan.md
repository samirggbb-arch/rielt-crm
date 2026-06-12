# Execution Plan — следующие задачи

**Обновлён:** 2026-06-06
**Горизонт:** ближайший sprint / 1-2 сессии
**Источник порядка:** PAGE-POLISH-1 ✅ → QUALITY-FIX-1A/B/C ✅ → **ARCHITECTURE-AUDIT-1 ✅** → **ARCH-REFACTOR-1A..1F ✅** → **1G.1..1G.7 ✅ (Block 1 complete)** → **FLOW-QA-1 ✅** → **FLOW-FIX-1A..1D ✅** → **DEAL/CLIENT/PROPERTY-EDIT-POLISH-1 ✅** → **MOBILE-PASS-1 ✅** → **MOBILE-FIX-1A ✅** → **AUTH-VISUAL-POLISH-1 ✅** → **MOBILE-FIX-1C ✅** → **MOBILE-FIX-1B (audit, partial) ✅** → **MOBILE-FIX-1B.2-trim ✅** → **PERF-1 ✅** → **PERF-2 ✅** → **BLOCK-2-ROADMAP-SYNC ✅** → **PROPERTY-QUICKVIEW-1 ✅** → **CREATE-DEAL-FROM-PROPERTY-1 ✅** → **NEW-PAGES-POLISH-1 ✅** → **CONFIRM-DIALOG-ADOPTION-1 ✅** → **CONFIRM-DIALOG-ADOPTION-1B ✅** → **TELEGRAM-MINIAPP-POLISH-1 ✅** → **SMALL-VISUAL-TOKEN-CLEANUP-1 ✅** → **ADMIN-TOKEN-POLISH-1 ✅** → **LANDING-POLISH-1 ✅** → **REAL-DEVICE-QA-1 🟡 prep-only** → **ADMIN-AI-FINANCE-QA-1 ✅** → **PROPERTY-RELATED-DEALS-1 ✅ 2026-06-03** → **PROPERTY-PHOTO-UPLOAD-404-FIX-1 ✅ 2026-06-04 (BL-164)** → **PROPERTY-PHOTO-SAVE-500-FIX-1 ✅ 2026-06-04 (BL-165)** → **CALENDAR-INTERACTION-FIX-1 ✅ 2026-06-04 (BL-167)** → **CALENDAR-EVENT-UX-FIX-1 ✅ 2026-06-04 (BL-168)** → **FRONTEND-ARCHITECTURE-GUARD-1 ✅ 2026-06-04 (BL-169)** → **PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1 ✅ 2026-06-04 (BL-170)** → **PROPERTY-QUICKVIEW-PHOTO-VIEWER-1 ✅ 2026-06-04 (BL-171)** → **TASKS-MOBILE-CHECKBOX-FIX-1 ✅ 2026-06-04 (BL-172)** → **PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1 ✅ 2026-06-04 (BL-173)** → **PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1 ✅ 2026-06-04 (BL-175)** → **PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-1 ⚠️ ineffective 2026-06-04 (BL-176 wrong theory)** → **PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-2 ⚠️ ineffective 2026-06-04 (BL-177 — CSS-only `position: absolute; inset: 0` on `.pqv-thumb-img`; CSS shipped correctly but rendered img still didn't fill due to `<img>`-direct-child-of-`<button>` browser quirk — UA button content layout silently overrides absolute on direct-child img)** → **TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1 ✅ 2026-06-04 (BL-179)** → **CLIENT-CREATE-MODAL-1 ✅ 2026-06-04 (BL-182: no existing CreateClientModal — created small one wrapping shared ClientForm в ModalShell; ClientsListPage `<Link>`→`<button>` + EmptyState + render gated с reloadKey bump; FAB `onCreateClient` prop с deep-link fallback; **DashboardLayout intentionally NOT wired per prompt's bundle hygiene caution** — main bundle stays +0.06 kB only; modal weight on lazy ClientsListPage chunk +4.48 kB. 15 source-scan tests с ClientForm/ClientNewPage regression guards + FAB BL-181 carry-over guards. Backend 728/728)** → **TASK-CREATE-MODAL-1 ✅ 2026-06-04 (BL-181: FAB "Новая задача" navigated to /app/tasks — single outlier; rest of CRM already modal-first. Fix mirrors existing `onCreateDeal` pattern exactly: FAB gains `onCreateTask` prop with `/app/tasks` fallback; DashboardLayout adds host state + lazy-fetches clients + reuses CreateTaskPanel + tasksApi.create + tasks-changed event + showToast. 0 new components / 0 new patterns. 15 source-scan tests + regression guards on TasksPage/FAB deal action. Backend 713/713; main bundle +4 kB)** → **TELEGRAM-MINIAPP-UI-FIX-1 ✅ 2026-06-04 (BL-180: Mini App action button squeeze fix on narrow Telegram WebView. Scoped CSS-only: `.tg-primary-btn` height: 48px → min-height: 48px + padding: 6px 20px + gap: 8px + line-height: 1.25 + text-align: center; same on `.tg-primary-btn-sm` at 40px. JSX (4 Mini App pages + TelegramLayout) NOT touched. WCAG tap target preserved; accent token + shadow + transitions intact; BL-179 formatEmail regression guard pinned. 10 source-scan tests. Backend 698/698)** → **PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3 ✅ 2026-06-04 (BL-178 supersedes BL-176+BL-177: escape hatch suggested by prompt — `<span class="pqv-thumb-frame">` wrapper inside button. Span is normal element where absolute positioning works; img inside span fills normally. Shared wrapper class for both rails. Minimal JSX (2 wrappers) + CSS (new class, simplified img rules, cleaned mobile @540). Click bubbles through span. Button onClick/role/aria-label/active highlight preserved. 21 tests updated in place; backend 675/675. CSS −0.07 kB net.)** → **DASHBOARD-ACTION-OVERLAP-FIX-1 ✅ 2026-06-05 (BL-183: owner browser smoke — на Dashboard action arrow "Все →" в правом верхнем углу draggable-блока перекрыт desktop drag-grip (`absolute top-2.5 right-2.5 z-20`, 28×28). Geometry: grip's left edge ≈ 38px, action's right edge ≈ 22px (`.dash-liquid-card` padding-right) → overlap ≈ 16px на hover. **CSS-only fix:** 2 marker-class (`dash-grid-block` на wrapper draggable-блока, `dash-card-head` на CHead row) + scoped rule `@media (min-width: 1024px) { .dash-grid-block .dash-card-head { padding-right: 36px } }` (28 grip + 8 breathing). Mobile (<1024px) не затронут — grip там `hidden lg:block`. DnD handlers + grip position byte-for-byte preserved; AI Command Strip + KPI rows используют CHead но без wrapper class — fix scope leak-proof. 10 source-scan tests + BL-181/BL-182 carry-over guards. Main bundle 202.40 kB unchanged. Backend 738/738)** → **AI-ICON-CONSISTENCY-1 ✅ 2026-06-05 (BL-184: owner smoke — AI иконка визуально inconsistent across surfaces. InsightBanner (shared, 7 страниц) renderил filled 5-point star; AI Command Strip на Dashboard — lightning bolt polygon; AdminPage AI Финансы nav — heart-rate/pulse polyline. **Fix:** NEW shared primitive `@/components/comisio/AiIcon.tsx` (canonical filled 5-point star, `fill="currentColor"`) + barrel re-export; InsightBanner / AICommandStrip / AdminPage AI Финансы nav replace inline SVGs with `<AiIcon />`. Container chrome preserved. AiCoinExplain 🪙 intentionally untouched (Coin ≠ AI agent). 15 source-scan tests + BL-181/BL-182/BL-183 carry-over guards. Main bundle 202.40 → 202.59 kB (+0.19 kB primitive); DashboardPage / AdminPage chunks shrink → net ≈ 0. Backend 738 → 753/753. **BROWSER-UI-SMOKE-1 fully closed.**)** → **BROWSER-UI-SMOKE-1-FINALIZE ✅ 2026-06-05 (BL-185: docs/QA closure — 16 owner findings closed by BL-164..BL-184; 0 open; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 explicitly deferred (hero + viewer работают, не блокер); code-level closed.)** → **PROD-ROLLOUT-READINESS-1 ✅ READY 2026-06-05 (BL-186: production rollout readiness audit. Owner вручную проверил продукт достаточно в браузере и **решил отложить REAL-DEVICE-QA-1 (BL-128)** — physical session не выполнена, mobile/device issues после rollout будут отдельными fix-blocks (не closed; owner-deferred). Git: `dev` синхронизирован с `origin/dev` (0/0), 164 commits впереди `main`, working tree clean. Validation: backend **753/753**, gateway 31/31, frontend build clean (676ms), backend build clean (tsc), predeploy ✅, `git diff --check` clean. 1 Prisma migration в dev не в main (`20260531062404_add_task_client_id` — additive nullable `clientId` на `deal_tasks` + index + FK ON DELETE SET NULL). No P0/P1 blockers. Telegram bot env gotchas зафиксированы: `CRM_API_URL` обязан содержать `/api`. Verdict: **READY** for PROD-ROLLOUT-1 v2 pending owner approval. 0 code changes — docs/QA/audit only.)** → **PROD-ROLLOUT-1 v2 ✅ COMPLETED 2026-06-05 (BL-187: owner explicitly approved; agent side ✅ — preflight + final validation (backend 753/753, gateway 31/31, builds clean, predeploy ✅) + fast-forward merge `dev → main` (`6987116 → ea851f2`, 165 commits) + push `origin/main` + curl health checks 4×200. **Owner side ✅:** Coolify deploy completed (API uptime reset); production Prisma migration executed on prod backend from `/app/backend` via `./node_modules/.bin/prisma` (no destructive commands; `migrate status` before/after "Database schema is up to date"; `migrate deploy` "No pending migrations to apply" — auto-applied; DATABASE_URL exists); production smoke passed (no issues). Rollback не понадобился.)** → **BACKEND-REFACTOR-PLAN-1 ✅ planning 2026-06-05** (10-block sequence, tests-first per owner decision) → **BACKEND-TEST-GAPS-2 ✅ 2026-06-05 (BL-188: tests-only behavior safety net. 4 mirror+source-scan files = +88 tests; backend 753 → 841/841; API key sha256 + cron timing pinned as regression guards; 0 src/ changes; gateway 31/31; builds clean; predeploy ✅.)** → **TASKS-SERVICE-EXTRACT-1 ✅ 2026-06-05 (BL-189: first real backend refactor block. NEW `backend/src/services/tasks.service.ts` (147 LOC: shared constants TASK_INCLUDE/TASK_ORDER_BY/PRIORITY_VALUES + exported mapTask + listTasks/createTask/updateTask/deleteTask; throws semantic Error('TITLE_REQUIRED'|'DEAL_NOT_OWNED'|'CLIENT_NOT_OWNED'|'TASK_NOT_FOUND')). Controller thin (140 → 78 LOC, 0 prisma calls, 0 ownership imports): parse req → tasksService.<method>(...) → respond + HTTP mapping. `completeTask` omitted (no separate endpoint in live API — status='done' toggle via updateTask, ambiguity preserved). API surface byte-for-byte preserved (routes/payloads/shapes/status codes/500 messages/Prisma semantics). F3 RESOLVED in backend-contract-hardening (ALLOWED_DIRECT_PRISMA shrunk from {tasks,auth} to {auth}). Tests: NEW tasks.service.test.ts 34 + UPDATED tasks.ownership.test.ts 15→17 + UPDATED tasks.controller.test.ts mapTask now import from service + UPDATED backend-contract-hardening F3 PINNED → RESOLVED. Backend 841 → **876/876 (+35)**; gateway 31/31; frontend build clean 500ms (untouched); backend build clean tsc; predeploy ✅; `git diff --check` clean.)** → **TASKS-VALIDATOR-EXTRACT-1 ✅ 2026-06-05 (BL-190: backend refactor 3/10. NEW `backend/src/validators/tasks.validator.ts` (~70 LOC, re-uses CreateTaskSchema/UpdateTaskSchema from schemas.ts, exports TaskValidationError + validateCreateTaskBody/validateUpdateTaskBody). Routes drop `validate()` middleware. Controller imports + calls validator helpers, catches TaskValidationError, emits byte-for-byte identical 400 envelope `{error, code: VALIDATION_ERROR, details}`. `tasks.service` unchanged (defensive TITLE_REQUIRED check kept as belt-and-braces). Hybrid pattern documented — tasks uses Zod-native validator (carrying `details`) instead of clients/deals/properties' `throw Error('FIELD_INVALID')` to preserve wire-format envelope per constraint. Tests: NEW tasks.validator.test.ts 22 + UPDATED tasks.service.test.ts 34→37 (+3 import/safeParse/envelope pins) + UPDATED tasks.ownership.test.ts route test rewritten in place. Backend 876 → **901/901 (+25)**, gateway 31/31, frontend build clean 627ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **CONTROLLER-ERROR-ENVELOPE-1 ✅ 2026-06-05 (BL-191: backend refactor 4/10. NEW `backend/src/utils/respond-error.ts` (~70 LOC, exports `respondError(res, status, message, opts?: { code? })` + `respondValidationError(res, details: string[])`). Adopted в `tasks.controller.ts` only (smallest safe scope per prompt — другие 6 controllers documented as remaining scope). Wire format byte-for-byte preserved — all 7 hand-written `res.status(NNN).json({ error: ... })` calls → helper, два validation paths → `respondValidationError(res, err.details)`. **NO global error middleware introduced** — existing single catch-all at app.ts:171 preserved (pinned by test as exactly 1 four-arg `app.use((err,req,res,next))`). controller try/catch structure unchanged. tasks.service / tasks.validator untouched. Other 6 controllers (clients/deals/properties/auth/telegram/avito) intentionally untouched — clients/deals/properties wait for BL-191B (need `validationMessage()` reconciliation); auth/telegram/avito are do-not-touch constraints. Tests: NEW controller-error-envelope.contract.test.ts 15 + UPDATED tasks.service.test.ts + tasks.ownership.test.ts (0 net counts; regex pins refreshed). Backend 901 → **916/916 (+15)**, gateway 31/31, frontend build clean 657ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **GLOBAL-ERROR-MIDDLEWARE-1 ✅ 2026-06-05 (BL-192: defensive backend error-handling foundation, refactor 5/10. NEW `backend/src/middleware/error.middleware.ts` (~50 LOC, exports `errorMiddleware`; reuses BL-191 `respondError`; NEW defensive `headersSent → next(err)` guard; logger.error preserved verbatim). app.ts inline 9-line catch-all replaced with `app.use(errorMiddleware)` mounted last (после static + SPA fallback); now-unused `Request/Response/NextFunction` express imports dropped. Wire format byte-for-byte preserved (`500 { error: 'Внутренняя ошибка сервера' }`). **Controllers untouched** — try/catch structure preserved across all 11 controller files (pinned: each must have ≥1 try + ≥1 catch). Tasks BL-191 helper adoption preserved. Tests: NEW global-error-middleware.contract.test.ts 18 + UPDATED controller-error-envelope (4-arg pin now counts BOTH inline + named-middleware forms, total=1) + UPDATED backend-contract-hardening + properties-photo-save anchor relocations. Backend 916 → **934/934 (+18)**, gateway 31/31, frontend build clean 643ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **ERROR-CATCH-CLEANUP-1 ✅ 2026-06-05 (BL-193: small controlled cleanup в tasks.controller.ts only, refactor 6/10. Strategy: **Option B (helper, no `next(err)`)** per prompt — routing 500s через errorMiddleware would change per-handler text into generic envelope. NEW local helper `handleUnexpectedTaskError(res, message, err)` (10 LOC inside tasks.controller) collapses 4 duplicated `logger.error + respondError(500)` catch tails. Wire format byte-for-byte preserved. Semantic branches (TaskValidationError, TITLE_REQUIRED, DEAL/CLIENT/TASK_NOT_FOUND) untouched. errorMiddleware (BL-192) untouched. 10 other controllers untouched. Tests: NEW error-catch-cleanup.contract.test.ts 21 + UPDATED 2 BL-191/192 pins (accept both direct + helper-wrapped forms). Backend 934 → **955/955 (+21)**, gateway 31/31, frontend build clean 641ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **ANALYTICS-SERVICE-AUDIT-1 ✅ 2026-06-05 (BL-194: tests-only audit block, refactor 7/10. 0 runtime source changes. Extended `test/analytics.behavior.test.ts` 17 → 42 (+25): behavior pins на avgDeal/avgDays/dealStage/funnel/revenueChart bucketing; top-level "exactly 3 keys" shape pins; documented inconsistency pin (empty=2-key vs build=3-key revenueChart entry — recorded не fixed per constraint); signature pin; ownership pins on both Supabase + Prisma branches; graceful degradation pins (isMissingSchemaFeature retry, Monday week math, viewingsWeek=0 fallback); controller pins (defensive empty-state, zero 4xx/5xx); routes pins. Documented follow-up: EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1 (requires frontend audit + owner approval). Backend 955 → **980/980 (+25)**, gateway 31/31, frontend build clean 767ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **SCHEDULER-UNIT-TESTABILITY-1 ✅ 2026-06-05 (BL-195: backend testability refactor, refactor 8/10. NEW `services/scheduler.service.ts` (~140 LOC) exports 3 async `Promise<void>` jobs — `sendShowingRemindersJob` + `sendNoContactRemindersJob` + `sendPropertyMatchingJob`. Each owns try/catch + identical `logger.error('[cron] <job> failed', err)` prefix. Bodies byte-for-byte copy. `scheduler.ts` rewritten cron wiring only (118 → 33 LOC, −85): drops prisma + telegram imports; imports 3 extracted jobs; registers 3 cron via `cron.schedule('<literal>', <jobName>)` reference-form (no inline arrow). Cron literals preserved `'0 * * * *'`/`'0 10 * * *'`/`'0 9 * * *'`. Tests: UPDATED test/scheduler.behavior.test.ts 22 → 36 (+14): mirror tests stay; cron literal pins stay on scheduler.ts; 7 body pins migrate to scheduler.service; try/catch test strengthened (per-job error prefix verbatim); +14 BL-195 source-scan pins (wiring + extraction invariants + no queue dependency negative pin per BL-198). Backend 980 → **994/994 (+14)**, gateway 31/31, frontend build clean 613ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **AVITO-SERVICE-SPLIT-PLAN-1 ✅ planning 2026-06-05 (BL-196: planning/audit only, 0 code/0 docs. Produced 24-row service map + 11-route controller usage map + 12-block future split sequence + tests-first recommendations + 8-item security deferral list + recommended next block AVITO-TEST-GAPS-1. Owner answered all 8 follow-up questions.)** → **AVITO-TEST-GAPS-1 ✅ 2026-06-05 (BL-197: Avito tests-first safety block per BL-196 plan. 0 source runtime changes. 5 new test files = +126 tests. avito-xml.behavior (16) + avito-feed.behavior (21) + avito-controller.behavior (31) + avito-import.behavior (31) + avito-stats.behavior (27). 6 documented quirks pinned as carry-overs (escapeXml not idempotent; feedXml 404 text/plain; getAccount never errors; ingest 404 vs 409 discrepancy; toArray preserves nested arrays; avito.controller does NOT adopt respondError). 4 source-stability negative pins (no split started; no avito/ dir; no token encryption; no queue client). Backend 994 → **1120/1120 (+126)**, gateway 31/31, frontend build clean 623ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **AVITO-TOKEN-TEST-GAPS-1 ✅ 2026-06-06 (BL-199: Avito OAuth/token/refresh tests-first safety block per BL-196 plan. 0 source runtime changes. Single cohesive test file `backend/test/avito-token.behavior.test.ts` (~600 LOC, 9 sections, +57 tests). Sections: §1 endpoint constants + §2 env accessors (mirror+source-scan) + §3 fetchAvitoToken POST shape + §4 refreshAccessToken contract (incl. `new || old` refresh-token rotation + in-place mutation) + §5 avitoFetch retry-once (incl. negative pin: `_retry` referenced in exactly 2 places + pure-decision mirror 5 corners) + §6 getOAuthConnectUrl (randomBytes(24) + 5 URLSearchParams keys + scope literal verbatim + state INSERT before URL return) + §7 handleOAuthCallback positional sequence test (lookup → check → DELETE → exchange → profile → upsert) + §8 token-leak prevention (scan all throw/logger/redirect calls) + §9 security deferrals (AVITO-TOKEN-ENCRYPT-AT-REST-1 stays planning-only; no Redis/Arq queue; no token-encryption migrations; services/avito/ still absent; avito.service.ts still owns 5 core OAuth/token exports). Avito coverage now 208 tests total (25+16+21+31+31+27+57). Backend 1120 → **1177/1177 (+57)**, gateway 31/31, frontend build clean 648ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean.)** → **AVITO-INGEST-TEST-GAPS-1 ✅ 2026-06-06 (BL-200 — last queued tests-only Avito block; Avito tests-only safety net COMPLETE at 282 tests across 8 files) → AVITO-XML-EXTRACT-1 ✅ 2026-06-06 (BL-201 — first real Avito source extraction; minimal-by-design; moved only `escapeXml` (8 LOC) into `services/avito/avito-xml.utils.ts` + barrel `services/avito/index.ts` re-exports only escapeXml; avito.service.ts adds import + 1-line pointer comment, keeps all other functions; 5 affected tests updated, +5 net; backend 1251 → 1256/1256) → AVITO-FEED-EXTRACT-1 ✅ 2026-06-06 (BL-202 — second extraction; moved `buildFeedXml` + private `getAccountByFeedToken` into NEW `services/avito/avito-feed.service.ts` (~108 LOC, 2 inlined helpers `supabase()` + `text()`); `avito.service.ts` adds top-of-file `export { buildFeedXml } from './avito/avito-feed.service'` back-compat re-export, removes `escapeXml` import (no longer needed), removes ~83 LOC; barrel now exports {escapeXml, buildFeedXml}; controller untouched; XML wire format byte-for-byte preserved; 3 tests updated (+8 net pins); backend 1256 → 1264/1264) → AVITO-IMPORT-MAPPER-EXTRACT-1 ✅ 2026-06-06 (BL-203A — third extraction; pure mapper helpers only. Moved 4 leaf-pure helpers (`propertyTypeFromAvito`/`listingCategoryFromAvito`/`collectImageUrls`/`normalizeAvitoItem`) into NEW `services/avito/avito-import.mapper.ts` (~90 LOC, 3 inlined private helpers); `avito.service.ts` removes 4 mapper bodies (~68 LOC) + adds 1 import; importItems body unchanged; barrel grew from 2 to 6 exports; 3 tests updated (+7 net pins); backend 1264 → 1271/1271) → AVITO-IMPORT-SERVICE-EXTRACT-1 ✅ 2026-06-06 (BL-203B — fourth extraction; completes import path split. NEW `services/avito/avito-shared.ts` (~30 LOC) finally lands at the 3-modules-share-helpers threshold; exports `supabase`/`text`/`numberOrZero`/`toIsoOrNow`/`toArray`. NEW `services/avito/avito-import.service.ts` (~140 LOC): exports `importItems(userId, deps)` + `upsertPublication` + private `replacePropertyPhotos`; exports `ImportDeps` type. **DI factory pattern** — importItems wrapper in service.ts injects `{ requireActiveAccount, avitoFetch }` so OAuth-coupled privates stay in service. avito.service.ts adds `import { importItems as importItemsImpl, upsertPublication }` (upsertPublication re-imported for publishProperty), removes 3 function bodies (~117 LOC), keeps 3-line wrapper. feed + mapper refactored to use shared helpers. Barrel unchanged (still 6 static exports). 3 tests modified (+5 net pins). backend 1271 → 1276/1276) → AVITO-PUBLICATIONS-EXTRACT-1 ✅ 2026-06-06 (BL-204 — fifth extraction; publication-flow surfaces. NEW `services/avito/avito-publications.service.ts` (~110 LOC) exports publishProperty(userId, propertyId, apiBaseUrl, deps) + syncPropertyPrice(userId, propertyId, deps) + getPropertyPublication(userId, propertyId) + PublicationsDeps type. Re-uses BL-203B upsertPublication + shared helpers. avito.service.ts removes 3 bodies (~83 LOC) + the now-unused upsertPublication import; adds 3-name import + 3 thin wrappers (DI for publish/syncPrice, passthrough for getPublication). Barrel unchanged. NEW `test/avito-publications.behavior.test.ts` with 28 source-scan pins across 6 sections. backend 1276 → 1304/1304) → AVITO-STATS-EXTRACT-1 ✅ 2026-06-06 (BL-205 — sixth extraction; stats sync function. NEW `services/avito/avito-stats.service.ts` (~100 LOC) exports syncPropertyStats(userId, propertyId, periodDays, deps) + StatsSummary type (7 keys) + StatsDeps type. Re-uses BL-203B shared helpers (`supabase`/`text`/`numberOrZero`/`toArray`). avito.service.ts removes StatsSummary type (8 LOC) + syncPropertyStats body (~65 LOC); adds 1 import + 3-line DI wrapper. Barrel unchanged. 16 source-scan tests retargeted + 11 NEW BL-205 pins. AVITO_PUBLICATION_NOT_FOUND count tightened from `>= 2` to `=== 2`. backend 1304 → 1315/1315) → AVITO-MESSAGES-EXTRACT-1 ✅ 2026-06-06 (BL-206 — seventh extraction; incoming-message ingest. NEW `services/avito/avito-messages.service.ts` (~125 LOC) exports ingestIncomingMessage(input) + AvitoIncomingMessageInput type + private findOrCreateClientForIncomingMessage. **No DI factory** — ingest is webhook-driven (does own avito_accounts lookup by avito_user_id; no requireActiveAccount/avitoFetch calls). avito.service.ts removes type + 2 function bodies (~111 LOC) + unused `clientsService` import; adds 2-name import (function alias + type) + 3-line back-compat wrapper. Barrel unchanged. 4 tests updated (+10 net pins). backend 1315 → 1325/1325) → AVITO-ACCOUNT-EXTRACT-1 ✅ 2026-06-06 (BL-207 — eighth extraction; account status + disconnect. NEW `services/avito/avito-account.service.ts` (~45 LOC) exports `getAccountStatus(userId)` + `disconnectAccount(userId)` + **private inlined `getAccountByUserId`** (Option A — service-side copy stays for requireActiveAccount DI; both bodies pinned byte-for-byte equal). Imports supabase/text from BL-203B shared. avito.service.ts removes 2 function bodies (~25 LOC) + adds 2-name import + 2 thin wrappers. Barrel unchanged. NEW `avito-account.behavior.test.ts` with **24 tests** across 5 sections (module shape + service wrappers + getAccountStatus 6 pins + disconnectAccount 3 pins + shared/barrel/source-stability carry-overs). 4 carry-over tests updated (xml directory allowlist; publications "no avito-* yet" trimmed; messages §11 pin relaxed; contract sb.from threshold + disconnectAccount retarget). backend 1325 → 1349/1349) → AVITO-OAUTH-EXTRACT-1 ✅ 2026-06-06 (BL-208 — ninth extraction; OAuth connect/callback. Security-sensitive. 2-module split: NEW `services/avito/avito-oauth.config.ts` (~28 LOC, pure config: AVITO_OAUTH_URL + 3 env-var accessors) + NEW `services/avito/avito-oauth.service.ts` (~110 LOC: getOAuthConnectUrl + handleOAuthCallback + OAuthDeps type). DI factory for handleOAuthCallback (injects fetchAvitoToken). avito.service.ts removes consts + bodies (~91 LOC) + orphaned `import crypto` + adds 4 named imports + 2 thin wrappers; refreshAccessToken still imports getClientId/getClientSecret from config. AVITO_API duplicated byte-for-byte across both files (pinned). Barrel unchanged. 6 tests modified (+13 net BL-208 pins). backend 1349 → 1362/1362) → AVITO-TOKEN-EXTRACT-1 ✅ 2026-06-06 (BL-209 — tenth and **FINAL** extraction; Avito split COMPLETE 10/10. NEW `services/avito/avito-token.service.ts` (~95 LOC) exports fetchAvitoToken + refreshAccessToken + avitoFetch byte-for-byte. AVITO_API duplicated byte-for-byte across token.service + oauth.service (pinned). avito.service.ts removes AVITO_API const + 3 function bodies (~77 LOC) + BL-208 oauth.config import (refresh moved out); adds 2-name token import. 5 wrappers unchanged — `{ fetchAvitoToken }` for handleOAuthCallback + `{ requireActiveAccount, avitoFetch }` for 4 DI factories; only resolution path changed. requireActiveAccount + getAccountByUserId remain in service (DI scaffolding for 4 wrappers). service.ts shrinks from ~265 LOC → ~125 LOC. Barrel unchanged. 9 tests modified (+10 net pins in token.behavior §11). backend 1362 → 1372/1372) **🎉 Avito BL-196 split sequence COMPLETE: 10/10 extraction blocks done.** → AVITO-BARREL-CLEANUP-1 ✅ 2026-06-07 (BL-210 — mechanical cleanup: deleted god-object `avito.service.ts`, widened `services/avito/index.ts` into canonical public surface, moved `requireActiveAccount` + `getAccountByUserId` into `avito-account.service.ts`, updated controller import к `'../services/avito'`. 10 wrappers composed inline в the barrel with DI deps from token + account modules. 11 tests retargeted + 3 new BL-210 guard tests (anti-zombie + canonical controller import + no-business-logic-in-barrel). backend 1372 → 1375/1375). **🎉 Avito BL-196 split sequence FINALIZED.** → **BACKEND-ARCHITECTURE-GUARD-2 ✅ 2026-06-07 (BL-211 — final tests-only closure block для backend refactor phase #1. NEW `backend/test/backend-architecture-guard.contract.test.ts` (~470 LOC, +41 tests across 9 sections): §1 Avito split anti-regression (avito.service.ts MUST NOT exist; barrel = canonical surface; controller uses barrel only; 11 public surfaces exported; composition-only — 10 banned business-logic substrings; no body redefinitions); §2 Avito module boundaries (each of 11 modules owns its declared exports; cross-module body redefinition flagged для token/OAuth/account/messages/stats/publications/import-service/import-mapper/feed/xml); §3 controller → service architecture (no `@prisma/client` direct imports; `utils/prisma` outside allowlist `{auth.controller.ts}` flagged; avito.controller does NOT reach into per-module Avito paths); §4 scheduler architecture (wiring-only; no prisma/telegram imports; 3 cron literals preserved); §5 error handling architecture (errorMiddleware mount count `app.use(errorMiddleware)` exactly once; respond-error helper + tasks.controller adoption pinned); §6 no accidental security phase (project-wide sweep для 8 token-encryption helpers + 5 banned migration columns + 4 API-key cipher columns); §7 no accidental queue/AI Runtime phase (project-wide sweep для 8 queue libs + no `workers/` + no runAiTask/promptRegistry/schemaRegistry definitions); §8 no direct AI provider calls from controllers (6 banned imports); §9 Prisma/migration sanity (no `encryptedToken`/`tokenCipher`/`cipherText` model surfaces; controllers outside allowlist do NOT call `prisma.<model>.<crud>(`). Where a guard duplicates an earlier per-block test (BL-191/192/195/210), the duplication is intentional — high-level architecture gate closing BL-188..BL-210 sequence. **0 runtime source changes; no new dependencies; uses existing node:test + assert.** backend **1375 → 1416/1416 (+41)**, gateway 31/31, frontend build clean 606ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Backend refactor phase #1 CLOSED.**)** Next: **AVITO-TOKEN-ENCRYPT-AT-REST-1** (security hardening, owner-gated; pinned-deferral теперь ready к land cleanly на dedicated `avito-token.service.ts` (refresh UPDATE site) + `avito-oauth.service.ts` (callback upsert site))** → CONTROLLER-ERROR-ENVELOPE-1 → GLOBAL-ERROR-MIDDLEWARE-1 → ERROR-CATCH-CLEANUP-1 → ANALYTICS-SERVICE-AUDIT-1 → SCHEDULER-UNIT-TESTABILITY-1 → AVITO-SERVICE-SPLIT-PLAN-1 → CONTROLLER-DELEGATION-CHECK-1 → **AI-RUNTIME-QUEUE-READINESS-PLAN-1 ⬜ queued (BL-198: planning-only after backend framework blocks. Owner requirement 2026-06-05 — backend refactor must keep AI execution queue-ready без implementing Redis/Arq now. Required runtime properties: taskType-based prompt registry + external prompt files + schema registry + unified `runAiTask` interface + sync now/async queue later + ledger for every AI task + future Redis/Arq worker-based execution + idempotency keys + retries/timeouts + job status tracking + no direct AI calls from controllers. Output: `ai-workspace/architecture/comisio-ai-runtime-plan.md` + 5-7 follow-up implementation blocks. **0 deps; no Redis/Arq install; no Prisma schema change; no Coin policy change.**)** → REAL-DEVICE-QA-1 (BL-128, owner-deferred — будет re-opened если появятся mobile issues post-rollout) → MOBILE-FIX-1B.1/1B.3 (после device) → BL-174 PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 (Block 3, requires schema approval) → Playwright route smoke (после approval) → growth foundation (SEO + referral)

> Этот файл фокусируется на 3-5 ближайших задачах.
> Полный бэклог — в `backlog.md`. История выполненного — в `completed-work.md`.
>
> **Перед любой code-задачей** прочитать [comisio-developer-handbook.md](../architecture/comisio-developer-handbook.md) (как работать с кодом) + [comisio-frontend-architecture.md](../architecture/comisio-frontend-architecture.md) (architecture rules).
> **Любая refactor-задача должна следовать [agent execution protocol](../architecture/comisio-frontend-architecture.md#15-agent-execution-protocol).** Перед стартом — git status / branch dev / inspect / short plan. Никаких "while I'm here" изменений.

---

## Статусы

| Статус | Значение |
|---|---|
| `⬜ todo` | Не начато |
| `🔄 in progress` | Активная работа |
| `✅ done` | Завершено, закоммичено |
| `⏸️ blocked` | Ждёт зависимости |

---

## Telegram pending-flow cancel-or-replace ✅ (2026-06-12)

`TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1` ✅ — when a clarification flow (showing-date) is active and the user sends a
NEW actionable request, the bot asks replace/continue instead of looping «Не понял дату». NEW pure
`telegram-bot/src/pendingFlowGuard.js` + `pending:` callbacks; replace_confirm clears old flow + replays the new
message through the single-owner router. Deterministic (no AI); conflict state in-memory (durable = future). telegram-bot
206→217. §16 QA-doc.

---

## Frontend SWR cached-first data layer — foundation ✅ (2026-06-11)

`FRONTEND-SWR-DATA-LAYER-1` ✅ foundation + key migrations. SWR added (`src/lib/swr.ts` + `src/hooks/useResources.ts`,
`<SWRConfig>` at root). Migrated cached-first: AdminTelegramLogsSection + Property detail (`useProperty`). **Property
create → new object opens instantly** (detail-cache seed + list invalidate). Remaining (hooks ready, deferred for
runtime QA): Properties-list / Clients-list / Tasks list-state SWR migration. QA: `ai-workspace/qa/frontend-swr-cache-qa.md`.

---

## Telegram production runtime — LIVE 🎉 (2026-06-11)

**Status:** Production EU Telegram bot is **live and healthy**. `DEV-TO-MAIN-PROD-ROLLOUT-1` ✅,
`TELEGRAM-BOT-PROD-EU-RUNTIME-DEPLOY-1` ✅, `TELEGRAM-DUPLICATE-POLLING-DIAGNOSTICS-1` ✅,
`TELEGRAM-409-RUNTIME-RECHECK-1` ✅ — all 2026-06-11. `main` @ `bcd2ffb` (= dev = origin). Prod bot
`comisio-telegram-bot-prod` (@Comisio_bot, :3002, `https://comisio.ru/api`) + staging `comisio-telegram-bot-staging`
(@rielt_crm_bot, :3001) both healthy; old RU duplicate pollers stopped (`restart=no`, MUST stay stopped). Backend
endpoints return 401 (not 404). Operational docs: `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md` §2b +
`telegram-409-runtime-recheck-1.md` + `telegram-duplicate-polling-diagnostics-1.md`.

**Next recommended Telegram product tasks** (queued; full descriptions in `backlog.md`):
- ✅ **TELEGRAM-INBOUND-LEAD-FROM-TEXT-1** — done 2026-06-11. Deterministic draft-confirm lead intake (`telegram-bot/src/textToLead.js` + `leadIntent.js`, `parse_lead` intent); reuses the existing bot-secret `/telegram/bot/leads` endpoint (no new endpoint/migration); provider/Coin/ledger-free. telegram-bot 78/78, backend 1860/1860.
- ✅ **TELEGRAM-ADD-NOTE-1** — done 2026-06-11. Deterministic draft-confirm note intake (`telegram-bot/src/textToNote.js` + `noteIntent.js`, `add_note` intent); NEW minimal bot-secret `POST /telegram/bot/notes` appends to existing Client/Deal `notes` (no Note model/migration); reuses ambiguity foundation (client MVP); provider/Coin/ledger-free. telegram-bot 100/100, backend 1868/1868.
- ✅ **TELEGRAM-CREATE-SHOWING-1** — done 2026-06-11. Deterministic draft-confirm showing intake (`telegram-bot/src/textToShowing.js` + `showingIntent.js`, `create_showing` intent); deal-centric — resolves a deal by client via NEW read-only `GET /telegram/bot/deals/search`, REUSES the existing `POST /telegram/bot/showings` write path (no write change/migration); reuses ambiguity foundation (`entityType:'deal'`); provider/Coin/ledger-free. telegram-bot 123/123, backend 1877/1877.
- ✅ **TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1** — done 2026-06-11. Deterministic draft-confirm client update (`telegram-bot/src/textToClientUpdate.js` + `clientUpdateIntent.js`, `update_client` intent); safe structured fields (phone/budget/status) + appended note via NEW minimal bot-secret `POST /telegram/bot/clients/update` (only existing columns, no migration); reuses ambiguity foundation; provider/Coin/ledger-free. telegram-bot 151/151, backend 1885/1885.
- ✅ **TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1** — done 2026-06-11. Strict single-owner text routing (NEW pure `telegram-bot/src/textRouter.js` `runTextPipeline`): first deterministic handler to return true owns the message; AI intake runs ONLY as fallback when all decline; a thrown handler terminates without AI. Order: task → lead → note → showing → update_client → AI. Fixes the deterministic-draft-AND-AI-card double response. telegram-bot 163/163, backend 1888/1888.
- ✅ **TELEGRAM-STAGING-DUPLICATE-AI-AND-DRAFT-EXPIRED-DIAGNOSTICS-1** — diagnosed 2026-06-11. Root cause = STALE staging container (not a current-dev bug): current dev `d96e71e` has `handleIntakeLead` only as `aiFallback` (no AI path after `runTextPipeline`), 165/165 tests → the double «Создать лида?»+«Распознано AI» can't happen on current code ⇒ staging runs old pre-`82134d7` code. «Черновик не найден или устарел» = expected in-memory draft loss on restart / >30-min TTL (future: TELEGRAM-DRAFT-PERSISTENCE-1). Fix = rebuild staging (§2 → `8d51a64`); +2 regression tests, no src change. Details: `ai-workspace/qa/telegram-product-layer-staging-smoke-1.md` §8.
- ✅ **TELEGRAM-STAGING-ONLY-DEPLOY-DEV-BOT-1** — done 2026-06-11. Owner-safe STAGING-ONLY rebuild runbook authored (probe → record-rollback → rebuild `-f telegram-bot/Dockerfile` → recreate preserving inspected options → verify → rollback) in `ai-workspace/qa/telegram-product-layer-staging-smoke-1.md` §2; **owner executed the staging rebuild manually** — after killing stray manual node processes and rebuilding from dev, staging health OK and the new product-layer files are present in the container. main/prod untouched.
- ✅ **TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-1** — CORE smoke PASSED 2026-06-11 (owner-verified on rebuilt staging): one deterministic lead draft, no duplicate draft, no «Распознано AI», fresh-draft «Создать» works; staging healthy (5 files present, 0 polling errors, webhook empty, no stray processes). Duplicate behavior was runtime/process-related, RESOLVED. **Extended A–J (B–J) is automated-proven but recommended as a manual pass before main/prod release** (not a blocker). Evidence: `ai-workspace/qa/telegram-product-layer-staging-smoke-1.md` §3/§4.
- ✅ **TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-COMPLETE-1** — done 2026-06-11. Recorded the owner's core staging-smoke evidence (above) in the QA doc with honest scoping (core passed / extended A–J recommended). Docs-only; no code change.

---

## Telegram — staging runtime incident (2026-06-11) + synced priority

**Incident (staging only; prod untouched):** during staging smoke the bot produced duplicate deterministic lead drafts
(and earlier AI duplicates). Root causes: (1) the staging **image was stale** before rebuild; (2) **extra manual
`node src/bot.js` / `npm start` processes were running outside Docker** on the EU server; (3) **`TELEGRAM_409`** while
multiple consumers polled the same staging bot token; (4) the **draft-expiry** message is expected with in-memory
drafts after restart/old-button/>TTL; (5) after **killing the manual node processes + rebuilding staging from dev**,
staging health became OK and the new product-layer files were present in the container. Single-owner routing
(`TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1`) already removes the in-app duplicate-AI path; the remaining duplicates were
runtime-level (multiple pollers), motivating the runtime guards below.

### Immediate priority order (Telegram runtime hardening) — updated 2026-06-11
> Staging core smoke is closed. Runtime guards address the *runtime-level* duplicate causes (multiple pollers / manual processes).
- ✅ **TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1** — done 2026-06-11. NEW pure `telegram-bot/src/runtimeGuard.js` (runtime self-ID; warns by default / hard-fails with `TELEGRAM_REQUIRE_CONTAINER=1` when a staging/prod runtime runs OUTSIDE a managed container) wired into startup; NEW non-destructive `telegram-bot/scripts/check-runtime-processes.sh`; pre-smoke checklist + no-manual-npm-start rule in the smoke QA doc §10; +9 tests (telegram-bot 165→174). Local/dev unaffected; no token exposure.
- ✅ **TELEGRAM-DUPLICATE-POLLING-GUARD-1** — done 2026-06-11. On `TELEGRAM_409` the runtime degrades + STOPS polling for this runtime (no aggressive retry, no double-processing) and stops the automation push interval (no duplicate user messages); health exposes `status:down · pollingActive:false · duplicatePollingDetected:true · pollingStoppedReason:duplicate_polling_consumer · lastError.code:TELEGRAM_409` (no secrets). `runtimeHealth.js` `recordDuplicatePolling()` + bot.js poll-loop gate. Operator recovery in smoke QA §11. +7 tests (telegram-bot 174→181). Distributed lock = LEASE-LOCK-1; draft persistence = DRAFT-PERSISTENCE-1.
- ✅ **TELEGRAM-DRAFT-PERSISTENCE-1** — done 2026-06-11. Draft Actions persisted in Postgres (`telegram_drafts`, additive migration) via bot-secret endpoints (NEW `telegram-draft.service.ts` + `draftClient.js`); confirm is atomic exactly-once (pending→confirmed claim) + executes server-side via the existing `*FromTelegram` services; survives bot restarts; chatId-scoped ownership; old in-memory ids fail safe. In-memory Map is now write-through cache only. +9 backend + +8 bot tests (backend 1888→1897, telegram-bot 181→189). Details: smoke QA §12.
- ✅ **TELEGRAM-DRAFT-AUDIT-FOUNDATION-1** — done 2026-06-11. Append-only `telegram_draft_events` (additive migration, model `TelegramDraftEvent`) records the full draft lifecycle (created/preview_sent/confirm_requested/confirm_claimed/crm_write_started|succeeded|failed/cancel_requested/cancelled/expired/already_processed/ownership_rejected/not_found). Best-effort (never breaks exactly-once/CRM write), secret-safe (sanitized errors, no token/PII), chatId-scoped. Bot reports `preview_sent` via a minimal allowlisted endpoint. +8 backend + +1 bot tests (backend 1897→1905, telegram-bot 189→190). Details: smoke QA §13.
- ✅ **TELEGRAM-INBOX-EVENT-LOG-1** — done 2026-06-11. Durable append-only `telegram_inbox_events` (additive migration, model `TelegramInboxEvent`) logs inbound activity + route ownership/outcome (handler + routeResult + draftId). Bot-secret `POST /telegram/bot/inbox-events` (userId resolved server-side, text/error sanitized, best-effort) + admin-only `GET /admin/users/:id/telegram-logs` + read-only «Telegram-логи» section in the admin user drawer. +7 backend + +8 bot tests (backend 1905→1912, telegram-bot 190→198); frontend build ✅. Details: smoke QA §14.
- ✅ **TELEGRAM-OUTBOX-RETRY-1** — done 2026-06-11. Durable outbound outbox (`telegram_outbox_messages`, additive migration) + bot-managed bounded retry. `send()` routes through `sendWithOutbox` (create→sending→sent / scheduleRetry[transient] / failed[permanent]; direct-send fallback if outbox down). Retry worker (`processOutboxRetries`, 60s, claim-before-resend, survives restarts, stops on degrade). Backoff 30s→2m→5m→15m→30m, maxAttempts 5. +5 backend + +8 bot tests (backend 1912→1917, telegram-bot 198→206). Details: smoke QA §15.
- ✅ **TELEGRAM-RUNTIME-LEASE-LOCK-1** — done 2026-06-12. DB-backed single-active-runtime lease (`telegram_runtime_leases`, additive migration `20260612120000`; race-safe acquire via unique `leaseKey`+conditional steal; renew same-holder+not-expired; holder-scoped release; TTL 90s/renew 30s). leaseKey `telegram-bot:<env>:<botUsername>`. Bot acquires before polling (FAIL CLOSED if backend unreachable), renews, stops on lease-lost, releases on SIGTERM/SIGINT; disabled local/dev, enabled staging/prod. Complements (≠ replaces) the 409 guard. Health `lease` secret-safe. +6 backend + +6 bot tests (backend 1917→1923, telegram-bot 217→223). Details: smoke QA §17.
- ✅ **LOCAL-DEV-TELEGRAM-ENV-1** — done 2026-06-12. Safe local dev loop: run backend+frontend+bot on localhost against a separate @BotFather dev bot + local Postgres (no deploy). NEW `*.env.local.example` templates (3) + pure `localConfigGuard.js` (local mode FAILs on comisio.ru/api.comisio.ru/*.evometr.ru CRM URLs or missing token, before any backend contact; staging/prod defers to runtimeGuard) wired into bot.js `poll()`. Root `dev:bot`/`dev:all`, bot `check:config`. Lease off-by-default local (documented). Mini App/tunnel + webhook out of scope. +12 bot tests (telegram-bot 223→235). Details: `qa/local-dev-telegram-env.md`.
- ✅ **TELEGRAM-PARSE-FORWARDED-LEAD-1** — done 2026-06-12. Deterministic forwarded/copied lead parsing (WhatsApp/Avito/Cian/Domclick/raw/TG-forward) → clean «Создать лида?» draft. NEW pure `forwardedLeadParser.js` (clean noisy text → reuse `parseLeadText` → source classification + name-before-phone + small-budget rent inference + unit-less budget salvage + source preview), folded into the SINGLE lead owner (no duplicate draft). Source label on the card; pending-flow now detects forwarded leads. NO AI/provider/ledger; bot-only (no backend/migration). +17 bot tests (telegram-bot 235→252). Details: smoke QA §18.
- 🟢 **DEV-TO-MAIN-TELEGRAM-RELIABILITY-ROLLOUT-1** — 2026-06-12, preflight GREEN, READY, awaiting owner «go». Read-only preflight done: dev `734f256` 22 ahead of main `ae33e37` (FF possible); all foundation commits committed; 5 additive migrations (drafts/draft_events/inbox_events/outbox_messages/runtime_leases), zero destructive; backend 1924/1924 + bot 255/255 + builds clean; staging + prod `/api/health` 200. NOT executed (owner-gated): merge, prod `prisma migrate deploy`, backend+bot deploy, prod smoke. Runbook + smoke A–F + rollback in `qa/telegram-production-rollout-1.md`. **Owner says «go» → execute Steps 1–5.**
- ✅ **TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1** — done 2026-06-12. Fixed 3 owner-found live issues (deterministic, no migration/env/runtime). (1) Admin Telegram logs empty → inbox list now ORs in this user's null-userId chat events + returns `telegramLinked` (UI: «Нет Telegram-связки» vs «Нет записей»); never widens to other users. (2) Forwarded lead intent: NEW `resolveForwardedIntent` — explicit purchase markers (куплю/ипотека) keep buy, `интересует` neutral, neutral+≤500k→rent, Avito≠sale → «Авито … 70 тыс» = Аренда. (3) Showing «Не разобрал показ» on short commands → specific client / date-time clarifications, reuse showing-date pending flow. telegram-bot 252→255, backend 1923→1924; builds clean. **Deploy note: if 2&3 still reproduce on staging, redeploy the bot container to HEAD (code already correct).** Details: smoke QA §20.
- 🟡 **TELEGRAM-BOT-LATENCY-AFTER-MOVE-1** — 2026-06-12, backend latency GREEN / live timings PENDING owner. Measured staging backend from dev/CI (30 samples/endpoint via NEW safe `qa/scripts/measure-telegram-latency.sh`): `/api/health` p50 379ms; bot-secret guard routes p50 ~360–378ms = identical → reliability middleware adds ~0 overhead; 0% errors. Connection breakdown shows the ~360ms is ~3 WAN RTTs from the remote probe; backend compute is single-digit ms (real bot is co-located in EU). PENDING owner: L-1 bot health `:3001`, L-2 text→draft, L-3 confirm→write (via `telegram_draft_events` deltas), L-4 replace, L-5 outbox sanity. Recommendation YELLOW (no structural risk; GREEN once L-2/L-3 < 4s). Details: `qa/telegram-latency-after-move-1.md`.
- 🟡 **TELEGRAM-STAGING-ROLLUP-SMOKE-AFTER-RELIABILITY-1** — 2026-06-12, preflight GREEN / live checklist PENDING owner. Dev/CI-side verified: staging `/api/health`→200; bot-secret routes (lease/outbox/inbox/leads)→401 guarded (subsystems live); 5 reliability migration files present; dev @ `33d532c`; tests/build re-certified (bot 252/252, backend 1923/1923, build exit 0). NOT reachable from dev/CI → owner checklist on staging: bot health `:3001` (lease.acquired/no 409), `docker ps` single-runtime, live scenarios A–H (Telegram chat + admin UI) — each mapped to passing automated coverage in smoke QA §19. Non-blocking: no backend `/api/health/telegram` (bot health on `:3001` by design) → optional follow-up TELEGRAM-BACKEND-BOT-HEALTH-PASSTHROUGH-1. **Gate dev→main on owner completing the §19 live checklist.**
1. **TELEGRAM-OUTBOX-ADMIN-VIEW-1** `⬜` — admin UI for outbox delivery status (per-user/failed queue). Storage + retry already in place.

Plus docs: **TELEGRAM-RUNTIME-RUNBOOK-NO-MANUAL-NPM-START-1** `⬜` — strict rule doc (started in smoke QA §10): the
bot runs ONLY via managed Docker containers; never manual `npm`/`node` background processes. **Recommended pre-release
gate:** run the extended A–J staging matrix (`telegram-product-layer-staging-smoke-1.md` §4 B–J) before any dev→main/prod release.

### Then — Telegram product continuation
- ✅ **TELEGRAM-PARSE-FORWARDED-LEAD-1** — done 2026-06-12 (see above).
- **TELEGRAM-PARSE-FORWARDED-LEAD-SCREENSHOT-1** — image/screenshot lead parsing (NOT in the text MVP; future).
- **TELEGRAM-TRAVEL-BUFFER-1** — travel-time buffer around showings.
- **TELEGRAM-PROPERTY-FROM-TEXT-1** — create a property from text (draft-confirm).
- **TELEGRAM-PROPERTY-LINKING-1** — safe property search/linking over the ambiguity foundation (needs `/bot/properties/search`).

> Full descriptions/statuses in `backlog.md`. NOT to be marked complete here: STAGING-SMOKE-PRODUCT-LAYER-1 (no A–J
> evidence yet), DRAFT-PERSISTENCE-1, DUPLICATE-POLLING-GUARD-1, RUNTIME-LEASE-LOCK-1, BOT-LATENCY-AFTER-MOVE-1 (unmeasured).

---

## Backend Refactor Phase #1 — CLOSED 🎉 (2026-06-07)

**Status:** Backend Refactor Phase #1 is **CLOSED** as of 2026-06-07 via `BACKEND-REFACTOR-CLOSURE-1`. Backend tests baseline **1416/1416** (+663 from the 753 pre-refactor baseline). Avito split finalized (avito.service.ts deleted; services/avito/index.ts canonical surface; 12 modules). Architecture guard tests installed (`backend/test/backend-architecture-guard.contract.test.ts`, 41 tests). Docs synchronized via BACKEND-DOCS-SYNC-2 ✅ 2026-06-07.

**Standalone closure report:** [`ai-workspace/history/backend-refactor-phase-1-closure.md`](../history/backend-refactor-phase-1-closure.md).

**Important:** This closure does NOT mean no future refactor. It records that the Phase #1 foundation pass is complete.

## Immediate sequence — operational validation (in order; do NOT reorder, do NOT skip ahead)

1. **STAGING-SMOKE-AFTER-REFACTOR-1** ✅ done 2026-06-07 — staging smoke after Phase #1 closure. Local validation 1416/1416 + 31/31 + builds + predeploy ✅; staging probes all ✅ (`/api/health` 200; SPA shell 4/4; canonical `smoke-check.sh` 5/5; 6 protected API endpoints clean 401; 3 Avito read-only endpoints clean 401 — canonical-barrel resolution path works at runtime). 0 🔴 bugs, 0 fix-blocks. 3 🟡 owner/manual items (authenticated UI nav; Telegram bot interactive; Coolify log inspection). Report: `ai-workspace/qa/staging-smoke-after-refactor-1-report.md`.
2. **AVITO-INTEGRATION-SMOKE-1** 🔵 **owner-deferred** — real Avito integration smoke. Requires real Avito test account; OAuth connect + feed XML fetch + listing publish + incoming-message webhook ingest end-to-end against avito.ru. **Owner decided to connect Avito later;** does NOT block the load-testing programme below.
3. **BACKEND-LOAD-TEST-PLAN-1** ✅ done 2026-06-07 — planning-only block. NEW `ai-workspace/qa/backend-load-test-plan-1.md` (13 sections): scope; environments (staging primary; prod = tiny owner-approved read-only smoke only); test-data; 8 scenario groups; 5 load profiles (Smoke 5–10 VU 1–2 min / Baseline 25–50 VU 5–10 min / Spike ramp 10→100 VU 1–3 min / Soak 25–50 VU 30–60 min / Production tiny smoke 1–5 VU read-only); metrics + pass/fail thresholds; 7 abort triggers; proposed `load-tests/k6/` folder structure (NOT created); execution order; reporting template; deferred-items boundary. 0 scripts; 0 k6 install; 0 runs.
4. **BACKEND-LOAD-TEST-HARNESS-1** ✅ done 2026-06-08 — safe-by-default k6 harness scaffolded. NEW `load-tests/k6/` (14 files: config + 2 utils + 6 scenarios + 4 profiles + README) + NEW `backend/test/load-test-harness.contract.test.ts` (+61 source-scan tests). Hard-blocks: production writes; banned Avito paths via HTTP wrappers; hardcoded credentials; DELETE in scenarios; k6 as npm dependency. Backend tests 1416 → 1477/1477 (+61). 0 npm deps; 0 k6 install; 0 load tests run; 0 production traffic; 0 credentials used.
5a. **BACKEND-LOAD-TEST-DRY-RUN-FINISH-1** ⏸ blocked 2026-06-08 — re-attempt to finish the partial DRY-RUN-1. Local validation re-run all green (backend 1477/1477; gateway 31/31; builds clean; predeploy ✅; 61 harness contract guards ✅). **k6 STILL not installed on CLI; per FINISH-1 hard constraint, no install attempted; `k6 inspect` ×4 and tiny 1 VU / 30 s public-only smoke ⏸ skipped.** **Owner action (single prerequisite):** install k6 externally (`brew install k6` or per docs); do NOT add to `package.json` — harness contract test will fail. **BACKEND-LOAD-TEST-RUN-1 NOT yet approved** — gated on dry-run finishing green.
5. **BACKEND-LOAD-TEST-DRY-RUN-1** ✅ done 2026-06-08 (partial — k6 install pending). Local validation 1477/1477 + gateway 31/31 + builds + predeploy ✅; 61 static harness contract guards ✅. **k6 not installed on CLI** — per block constraint, install NOT attempted; `k6 inspect` ×4 and the tiny 1 VU / 30 s public-only smoke deferred to owner-driven follow-up after k6 install. 0 🔴 bugs; 0 fix-blocks proposed; 0 load tests run; 0 production traffic; 0 real Avito ops; 0 credentials used. Pre-emptive note F9 (low): `smoke.js` ships with `vus:5/duration:1m`; if CLI override fails on first real run, open `LOAD-TEST-HARNESS-FIX-1` to add `__ENV.VUS`/`__ENV.DURATION` knobs. Report: `ai-workspace/qa/backend-load-test-dry-run-1-report.md` (9 sections).
6. **BACKEND-LOAD-TEST-RUN-1** 🔴 smoke FAILED at the gate 2026-06-08. k6 v2.0.0 installed externally; `k6 inspect` ×4 ✅; smoke profile (5 VU / 1 min / public-only) latency p(95) 119 ms ✅ + 0 5xx ✅ but `http_req_failed` 62.17 % ❌ crossed 5 % threshold. Root cause: backend's `express-rate-limit` (per-IP 300/window; `x-ratelimit-limit: 300` + `retry-after: ~450s` confirmed) returns 429 once the bucket empties; smoke produces 690 reqs/min from single IP ≈ 2× budget. **Baseline/Spike/Soak NOT run** per safety rule. **0 production traffic; 0 real Avito ops; 0 staging writes; 0 source/test/schema/dep changes; 0 fix attempted in block.** Report: `ai-workspace/qa/backend-load-test-run-1-report.md`. **AI Runtime planning stays deferred** until RUN-1 re-runs green after `RATE-LIMIT-TUNING-1`.
6a. **RATE-LIMIT-TUNING-1** ✅ done 2026-06-08 — scoped fix-block for the 429 storm. Chose env-driven IP bypass on the GLOBAL limiter only. NEW `backend/src/utils/load-test-bypass.ts` (pure helpers: parseLoadTestBypassIps + isLoadTestBypassIp; no I/O; exact match only; no substring; no CIDR). MOD `backend/src/app.ts` (+12 LOC): reads `LOAD_TEST_BYPASS_IPS` once; count-only startup log; `skip:(req)=>isLoadTestBypassIp(req.ip,…)` wired into the global `rateLimit({max:300})` only. **`authLimiter` (max:5) and `uploadLimiter` (max:20) NOT touched.** `trust proxy 1` preserved. NEW `backend/test/rate-limit-loadtest.contract.test.ts` (+29 tests across 5 sections — helper purity, NO-substring + NO-CIDR security pins, app.ts wire-up, production-default 300/5/20 pinned, no backdoor env, count-only log). MOD `backend/.env.example` (+10 LOC) + MOD `load-tests/k6/README.md` (new bypass workflow section). 0 deps; 0 schema; 0 frontend; production behaviour identical to today when env unset. Backend tests **1477 → 1506/1506 (+29)**.
6b. **BACKEND-LOAD-TEST-RUN-1-RERUN** ✅🟡 done 2026-06-08. Smoke + Baseline + Spike fully **GREEN** (0.00 % failed; p(95) 120/122/124 ms; 0 5xx; 0 429 across 33,444 requests). Soak (25 VU / 30 min — owner approved) **partial**: backend stayed healthy (0 5xx; p(95) 121 ms; healthy-response avg 113 ms identical to other profiles) but `http_req_failed = 56.84%` crossed `rate<0.01` due to **runner-side NAT egress-IP rotation** (carrier-grade NAT pool egressing through `185.77.216.0/24`; initial IP `.28` registered, rotated to `.16` mid-soak; confirmed via 3 IP services + curl spot-checks during soak). RATE-LIMIT-TUNING-1 bypass works correctly (exact-IP only by design); constraint is the runner's NAT environment. Report: `ai-workspace/qa/backend-load-test-run-1-rerun-report.md`.
6c. **LOAD-TEST-FOUNDATION-DECISION-1** ✅ recorded 2026-06-09 (owner; docs-only). Path 1 chosen: **public / SPA-shell load-test foundation ACCEPTED** (smoke/baseline/spike fully green; soak backend-side green; the soak threshold breach was a runner NAT-rotation artifact, not a backend regression). Consequences: `RATE-LIMIT-TUNING-2` → optional/backlog; AI Runtime gated behind a new required auth-enabled CRM load test.
7. **AUTH-ENABLED-CRM-LOAD-TEST-1** ✅ **PASS 2026-06-09 (bearer / Option B). 🔓 AI Runtime gate OPEN.** (Earlier same-day email/password re-entry was RED — sanity `POST /api/auth/login` 0/10 = 429 from authLimiter; harness logs-in-every-iteration F10 + CGNAT-shared IP F11; harness/env limitation, not a backend defect.) Owner supplied a staging JWT as `AUTH_TOKEN` via external env file (sourced inline; value never printed/committed). `canAuth()` true; auth mode **bearer** → no `POST /api/auth/login` → authLimiter untouched. **All four profiles GREEN:** sanity (1 VU / 30 s) 150/150 p95 159 ms; baseline (25 VU / 5 m) 33,210/33,210 p95 142 ms; spike (→100 VU) 34,524/34,524 p95 194 ms; soak (25 VU / 30 m, owner-approved) 197,460/197,460 p95 141 ms/p99 205 ms. **Combined 132,672 reqs, 0.00 % failed, 0 5xx, 0 429, 0 login calls.** All authenticated CRM reads 200 throughout; no token-expiry 401 loop; latency flat (no soak drift); 0 DB/Prisma/crash signals. 0 production / 0 writes / 0 real Avito / 0 backend defects / 0 source-test-schema-dep changes / 0 secrets printed-committed. Report (bearer-run section): `ai-workspace/qa/auth-enabled-crm-load-test-1-report.md`. ⚠ Owner: unset `LOAD_TEST_BYPASS_IPS` on staging Coolify + rotate/remove the staging token in the env file.
8. **AI-RUNTIME-QUEUE-READINESS-PLAN-1** (BL-198) ✅ **done 2026-06-09 (planning).** Plan: `ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md` (15 sections). Recommended: PRIMARY DB-backed `ai_jobs` queue + in-process SKIP-LOCKED worker; FALLBACK Redis/BullMQ behind the same adapter. Charge-on-success-only (`chargedLedgerId` latch); ledger correlation via existing `relatedEntity*` (no ledger schema change); idempotency `sha256(userId+taskType+inputHash)`; kill switch `AI_RUNTIME_ENABLED` default off keeps sync `lead_parsing` working. 10-block sequence + 6 open owner decisions. 0 runtime/schema/dep changes.
8a. **AI-RUNTIME-SCHEMA-1** ✅ done 2026-06-09 — additive `ai_jobs` + `ai_job_attempts` Prisma models + enums + migration `20260609103430_add_ai_runtime_jobs` (fully additive; no change to existing tables; `AiUsageLedger` unchanged — correlation via existing `relatedEntity*`). +20 schema contract tests; backend 1506 → 1526/1526; 0 runtime/deps/Redis/production-DB; `lead_parsing` stays sync. Owner applies migration on staging/prod via `prisma migrate deploy` when ready.
8b. **AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b** ✅ done 2026-06-09 — storage-agnostic AI job queue adapter at `backend/src/services/ai-runtime/` (6 files; types/errors/pure-policy/interface/db-adapter/index) over `ai_jobs`/`ai_job_attempts` (Option B; interface ready for Option C). enqueue (idempotent, no charge) / get / list / cancel (cooperative, no kill) / claimNextAiJob (atomic guarded transaction) / mark succeeded|failed-or-retrying|expired (chargedLedgerId stays null — charge is BL-198e) / attempt helpers. BL-211 §7 guard updated narrowly (getAiTaskStatus allowed; new §7b enforces adapter-only — no provider/EU-gateway/ledger-write/worker-loop). +37 tests; backend 1526 → 1563/1563; 0 deps/0 Redis/0 provider/0 ledger write; `lead_parsing` stays sync; no callers yet.
8c. **AI-RUNTIME-WORKER-SKELETON-1 / BL-198c** ✅ done 2026-06-09 — env-gated in-process worker skeleton (inert by default; needs `AI_RUNTIME_ENABLED` + `AI_RUNTIME_WORKER_ENABLED`). `worker-config.ts` + `worker-skeleton.ts`: pure echo exec (sanitized metadata; non-echo → `AI_TASK_UNSUPPORTED` terminal) / `runOneAiRuntimeTick` (claim→attempt→exec→finish→mark, never throws) / stoppable gated-`setInterval` poller + in-flight guard / `start/stop/maybeStart`. No provider/EU-gateway/ledger/charge/CRM logic; startup wiring DEFERRED (no callers). BL-211 §7b/§7c guard updated narrowly. +17 tests; backend 1563 → 1580/1580; 0 deps; `lead_parsing` stays sync; worker default-off.
8d. **AI-RUNTIME-JOB-API-1 / BL-198d** ✅ **done 2026-06-10** — thin authenticated `POST/GET/DELETE /api/ai/jobs` over the adapter (NEW `ai-jobs.controller.ts` + `ai-jobs.validator.ts`; routes in `ai.routes.ts`, **app.ts untouched**). All /jobs gated by `AI_RUNTIME_ENABLED` → **503 `AI_RUNTIME_DISABLED`** when off (no enqueue). taskType allow-list = only `worker_skeleton_echo` (rejects `weekly_report`); ownership → `req.userId` (cross-user 404); create-job limiter 30/15min; typed-error → HTTP (404/409/400). No provider/charge/ledger/worker-boot/frontend; 0 deps. BL-211 §8b added. +30 tests; backend 1580 → 1610/1610.
8e. **AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e** ✅ **done 2026-06-10** — billing/ledger layer ONLY (NEW `services/ai-runtime/billing.ts`): pricing (worker_skeleton_echo non-billable/0; weekly_report billable/5; unknown→non-billable), `checkAiJobBillingPreflight` (no charge; ai_blocked→403-ready, insufficient→402-ready), `chargeAiJobOnSuccess` (**charge-on-success exactly-once** via `spendAiCredits` + guarded `chargedLedgerId` latch + crash-recovery + refund-on-lost-race), `maybeChargeAiJobOnSuccess`. `ai-credits.service`/`AiUsageLedger` unchanged. **No real task, no worker boot, no API charge — all deferred.** BL-211 §7d added. +26 tests; backend 1610 → 1636/1636; 0 deps; no schema change; `lead_parsing` sync.
8f. **AI-INSIGHTS-LAZY-CACHED-1 / BL-198k** ✅ **done 2026-06-10** — backend AI insight cache contract/schema foundation (service-only; no frontend, no generation). Additive `ai_insights` model + 2 enums + migration; NEW `services/ai-runtime/insights.ts` (scope/type allow-lists, `computeInsightSourceHash`, `deriveReadState` MISSING/READY/STALE/GENERATING/FAILED/INVALIDATED, safe DTO, placeholder/system `isAiGenerated=false`, DI cache). **Page read never enqueues/charges; cache hit never charges.** Generate/Refresh API + frontend AI bars + `weekly_report` generation deferred. BL-211 §7e. +27 tests; backend 1636 → 1663/1663; 0 deps; additive migration only.
8g. **AI-RUNTIME-WEEKLY-REPORT-RUNNER-1 / BL-198l** ✅ **done 2026-06-10** — first real async AI task. NEW `services/ai-runtime/tasks/weekly-report-runner.ts` (sole provider carve-out): bounded count-only CRM context → `requestClaudeJson` (generic transport added to `claude.service`; `parseLeadText` untouched) → parse/sanitize → cache READY into `ai_insights`. Worker dispatches `weekly_report`→runner and charges **after** success via the `maybeChargeAiJobOnSuccess` finalizer (exactly-once; failure never charges). `weekly_report` enabled in `POST /api/ai/jobs` (allow-list + billing preflight 402/403; still `AI_RUNTIME_ENABLED`-gated, explicit-only). No app.ts/worker-boot; no frontend; no schema change; 0 deps. BL-211 §7b/§7d/§7f. +15 tests (DI mocks, no real provider); backend 1663 → 1678/1678.
8h. **AI-RUNTIME-WORKER-BOOT-WIRING-1 / BL-198m** ✅ **done 2026-06-10** — first AI-Runtime backend-boot integration. `app.ts` (the real entrypoint) calls `maybeStartAiRuntimeWorker()` after `listen` + `stopAiRuntimeWorker()` in the SIGTERM/SIGINT `shutdown()`. **DEFAULT-OFF** — starts only when `AI_RUNTIME_ENABLED` + `AI_RUNTIME_WORKER_ENABLED` are both true; no env changed; no provider/charge/loop in boot. BL-211 §7g. +2 tests; backend 1678 → 1680/1680; only `app.ts` + guard test touched.
8i. **AI-RUNTIME-LOAD-SMOKE-1 / BL-198h** ✅ **script/runbook done 2026-06-10** — NEW `load-tests/k6/ai-runtime-smoke.js` + `scenarios/ai-runtime-echo.js` (ECHO-ONLY, provider-free, charge-free; functional 2 VUs/1m + concurrency ramp→15 VUs/3m). Harness §8 guard; `k6 inspect` ✅; backend 1691/1691.
8i-exec. **AI-RUNTIME-LOAD-SMOKE-EXECUTION-1** ✅ **PASSED 2026-06-10 (real owner run on staging; rate-limit saturation caveat)** — both gates on + migrations applied + bearer token; k6 max 16 VUs/4m: **5xx/runtime_disabled/unexpected = 0/0/0**, POST p95 **130.63 ms**, created 30 / deduped 10 / rate_limited 18,773, checks 99.48%. **DB: 12 echo SUCCEEDED, 12 attempts, 0 stuck, 0 charged, 0 ledger, 0 insight.** Engine validated end-to-end under load; no provider/charge for echo. Caveat: create-limiter (30/15min/IP) saturated → effective 30 creates, partial list checks — acceptable for a first smoke; deeper concurrency = multi-IP/relaxed window later. Runbook §9 Attempt 2. (Attempt 1 in agent env was BLOCKED on missing auth — fail-closed verified.)
8j. **DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1** ✅ **done 2026-06-10** — first user-facing AI surface. NEW thin read `GET /api/ai/insights/dashboard/weekly-report` (authed, **NOT runtime-gated** — cache read is always safe; returns the safe DTO + `runtimeEnabled`; no enqueue/charge/provider) + `createJob` now `markAiInsightGenerating` on weekly_report enqueue (persistent GENERATING). NEW `frontend/.../WeeklyReportWidget.tsx` (states MISSING/GENERATING/READY/STALE/FAILED/DISABLED; explicit Generate/Refresh → `POST /ai/jobs` weekly_report; bounded polling; one job per click; 5-credit cost; 402/403 mapping; **never generates on render**). Old "AI · что важно" command strip was a non-AI computed heuristic mislabeled AI → **relabelled "Сводка · что важно"** (honest). NEW contract test + §8c guard + icon test update. backend 1691 → 1702/1702; frontend build clean; 0 deps; no schema change.
8k. **ADMIN-VISIBILITY-1** ✅ **done 2026-06-10** — admin AI queue observability/control. NEW `services/adminAiRuntime.service.ts` + `controllers/admin-ai.controller.ts` + 5 routes under `isAdminMiddleware` (jobs list w/ filters, detail w/ attempts + ledger/insight linkage, queue-health, retry, cancel). Safe DTO (scalars + derived only — no payload/result/secret). Cancel reuses adapter; **retry = guarded re-queue of FAILED/EXPIRED + uncharged → QUEUED** (worker→billing path; never double-charges). NEW `features/admin/AdminAiRuntimeSection.tsx` (health cards + table + filters + detail + retry/cancel via ConfirmDialog; read-only on render). §8d guard + contract test. backend 1702 → 1719/1719; frontend build clean; 0 deps; no schema change.
8l. **KILL-SWITCH-1** ✅ **done 2026-06-10** — formal AI safety rail. NEW `services/ai-runtime/safety.ts` (gates re-export + pure `evaluateProviderBudget` + DI `assertProviderBudgetAvailable`/`getAiRuntimeSafetyStatus`/`assertCanCreateAiJob`). **Provider budget guard** (env-gated, fail-closed) wired **immediately before the provider call** in the weekly_report runner → on block: terminal `AI_PROVIDER_BUDGET_EXCEEDED`, no provider/charge/READY-insight; runner now marks insight FAILED on failures. Admin retry rejects 503 when runtime off; admin queue-health + section show safety badges; dashboard shows disabled banner + Generate off when runtime off (cache still reads). `.env.example` documents the gates+budget (default OFF). No schema change (reuses `providerCostUsd`). +18 tests; backend 1719 → 1737/1737. Caveat: ai_job charges don't record `providerCostUsd` yet → effective weekly_report spend currently 0 (rail in place, fail-closed; cost-recording is a small follow-up).
8m. **AI-PROVIDER-COST-LEDGER-1 / BL-198p** ✅ **done 2026-06-10** — closes the 8l caveat: the provider budget guard is now **dollar-accurate**. `requestClaudeJson` already returned `providerCostUsd`/`providerCostRub`/tokens/model (computed by the existing `computeProviderCost` from token usage); the runner **discarded** it via a narrowed deps type. Now the runner **captures** `providerUsage: TaskProviderUsage` onto its success result → the worker **forwards** it (`chargeOnSuccess(jobId, providerUsage)`) → `chargeAiJobOnSuccess({ jobId, providerCostUsd, … })` threads it into the **single existing** `spendAiCredits(…, { providerCostUsd, … })` call, which already persists the ledger column. The safety guard's `getProviderSpendCents` now sums real cost. **`providerCostUsd` = infra cost metadata, NOT the user credit charge** (credits stay product pricing, weekly_report = 5). **Exactly-once preserved** — cost rides the one charge-path spend; already_charged/crash-recovery/latch-lost never re-spend → never double-count; echo non-billable → no row/cost; failed/cancelled/budget-blocked → no charge/cost. No schema/migration/deps change (`providerCostUsd` column + `SpendOptions.providerCostUsd` already existed). BL-211 §7d strengthened (worker forwards `providerCostUsd` but never touches `aiUsageLedger`). Tests: billing cost-threading + null + already-charged-no-recount + echo-no-cost + source-scan; runner/worker forwarding; **end-to-end** safety test (two charged $6 weekly_reports → $12 → guard blocks at $10/day). +8 tests; backend 1737 → 1745/1745; backend tsc clean; frontend build clean; gateway 31/31; 0 deps.
8n. **WEEKLY-REPORT-PROVIDER-OUTPUT-HARDENING-1 / BL-198q** ✅ **done 2026-06-10** — fixes the first real `weekly_report` provider smoke failure. **Staging (real, owner-observed):** 1 UI job (id `cmq7urdxw…`) **reached the provider and FAILED SAFELY** — 3/3 attempts, `invalid_provider_output`, **no charge / no ledger / insight FAILED** (logs `09:14:48.101Z`/`09:14:57.571Z`/`09:15:10.171Z`) → proved the engine end-to-end + safe-failure contract. **Root cause:** naive first-`{`/last-`}` extraction spliced two brace regions when the model wrapped JSON (fence / prose preamble / schema-echo). **Fix:** stronger JSON-only instruction; tolerant `extractJsonObjectFromModelOutput` (already-object / plain / fenced / prose / BOM; whole-parse first rejects top-level array, then scans ALL balanced `{…}` spans → first that parses to an object, skipping the invalid schema-echo); strict `parseWeeklyReportProviderOutput` with **content-free reason tokens** (`invalid_json`, `missing_required_field:summary`, `top_level_array`) stored as safe `errorMessage`, surfaced truncated in admin. No raw output logged/stored/exposed; invalid stays uncharged; `providerCostUsd` still threads on success; budget guard still blocks before provider. §7f strengthened. No schema/deps. +13 tests (no real provider call); backend 1745 → 1758/1758; tsc clean; frontend build clean; gateway 31/31. **⚠️ Cleanup (owner):** staging `LOAD_TEST_BYPASS_IPS` still active → unset; AI gates → false; rotate exposed token.
8o. **WEEKLY-REPORT-PLAINTEXT-FALLBACK-1 / BL-198r** ✅ **done 2026-06-10** — fixes the second real smoke failure. **Staging (real, owner-observed):** after the hardening deploy, 1 UI job (id `cmq7vk301…`) **reached the provider and FAILED SAFELY** — 3/3, `invalid_provider_output — no_json_object`, **no charge**. The hardened parser correctly found no JSON object: the provider returned a **plain-text** report. **Fix:** `parseWeeklyReportProviderOutput`, **only on `no_json_object`**, attempts `buildWeeklyReportPlaintextFallback(raw)` (strip BOM + fence, trim; accept contentful report as `{title, summary:<sanitized>, highlights:[], risks:[], nextActions:[], metrics:{}}`). **Conservative rejects** (safe reasons): `empty_output`, `output_too_short` (< 40 chars/letters), `provider_error_text`, `html_output`, `unsafe_content` (secret-like). Sanitized text stored only as `summary` (capped 2000); raw output never logged/stored/exposed. Other JSON failures still fail hard + uncharged. On success → SUCCEEDED → READY insight → charge once → `providerCostUsd` threads; on reject → FAILED, no charge/ledger/insight-READY, insight FAILED. Dashboard unchanged. Backend-only; no schema/deps. +13 tests (no real provider call); backend 1758 → 1771/1771; tsc clean; frontend build clean; gateway 31/31. **⚠️ Cleanup (owner, still outstanding):** unset staging `LOAD_TEST_BYPASS_IPS`; AI gates → false; rotate exposed token.
8p. **TINY-WEEKLY-REPORT-PROVIDER-SMOKE-1 ✅ PASS 2026-06-10** — real paid `weekly_report` provider path validated end-to-end. Run #3 (after the plaintext-fallback deploy), staging `https://staging.evometr.ru`, dashboard UI, **1 job** (id `cmq7w2r5…`): **SUCCEEDED, 1/3, ~8.0s** → `ai_insights` READY → **5 credits charged** → `AiUsageLedger` row → `chargedLedgerId` set → **`providerCostUsd` = $0.0055** stored & visible in admin finance (model `sonnet-4-6`, 326/300 tokens, ≈0.49 ₽, ~7.9s) → dashboard cached, no duplicate render-charge → admin linkage correct. Full billable loop proven against the real provider. Docs-only recording. **Follow-up:** WEEKLY-REPORT-RESULT-RENDERING-1 (raw-JSON rendering on dashboard). **⚠️ Cleanup (owner):** AI gates → false; remove `LOAD_TEST_BYPASS_IPS`; rotate exposed token.
8q. **WEEKLY-REPORT-RESULT-RENDERING-1 / BL-198s** ✅ **done 2026-06-10** — frontend-only fix for the smoke-PASS follow-up. **Root cause:** the widget rendered `insight.content` directly, but a successful report's `content` (or its `summary`) can arrive as a **JSON string** (object or double-encoded) → raw braces shown. **Fix:** NEW pure `weeklyReportContent.ts` `normalizeWeeklyReportContent(content, fallbackSummary)` — accepts structured object / JSON-string / double-encoded summary / plain text; `JSON.parse`-only (no eval); never throws (malformed → text); never returns raw braces for parseable input; normalizes `string[]` and `{title,text}[]` lists; metrics → safe label/value badges (nested skipped). Widget renders normalized title/summary/«Что важно»/«Риски»/«Что сделать дальше»/metrics + soft hint for summary-only; CSS wraps long text. No regressions. No backend/schema/deps. +3 source-scan contract assertions; normalizer verified across 9 cases; backend 1771 → 1774/1774; tsc clean; frontend build clean; gateway 31/31.
8s. **DASHBOARD-AI-WIDGET-POLISH-1** ✅ **done 2026-06-10** — demo-ready UI/UX polish on the cached `weekly_report` widget; **NO backend/provider/billing behaviour changed**. `WeeklyReportWidget.tsx` + `dashboard.css`: premium indigo/purple direction (accent top-border, gradient AI mark + "AI" pill, AI-summary card, risk/action accents, metric badges); **persuasive future-tense empty state** with coverage chips (сделки/клиенты/показы/просроченные задачи/риски/следующие шаги) + value-led CTA "Получить AI-анализ недели — 5 кредитов" + "списываются только при успешной генерации" hint (no pre-generation AI claim); **calm GENERATING** (spinner + shimmer skeleton, no duplicate click); **non-technical FAILED** preserving "Кредиты не списаны" + retry; **softened DISABLED** (cached report readable, Generate/Refresh off). **Old "Сводка · что важно" strip fully de-AI'd** — decorative AiIcon star → neutral overview glyph, unused AiIcon import dropped from `DashboardPage.tsx` (real-data summary + pills kept). Mobile: chips/metrics/actions wrap, full-width button, no overflow; respects `prefers-reduced-motion`. **No regression:** GET-cache-only on render, explicit Generate/Refresh, one job/click, bounded polling, runtime-off cached read, STALE refresh, 5-credit cost via `WEEKLY_REPORT_COST`, normalizer-only (never raw JSON). Real provider smoke already passed (8p). No schema/migration/deps/secret. `ai-icon-consistency` §C updated (strip de-AI'd) + 5 polish assertions in `dashboard-weekly-report-widget.contract.test.ts`. Backend 1779/1779; tsc clean; frontend build clean; gateway 31/31; `git diff --check` clean.
8t. **FRONTEND-STATUS-1** ✅ **done 2026-06-10** — user-facing AI job status UX for the dashboard weekly_report widget; **frontend-only, NO backend/provider/billing change**. NEW pure `aiJobStatus.ts` (maps all 7 `AiJobStatus` enum values → label/description/tone/polling/canRetry; `describeAiJobStatus`/`isTerminalAiJobStatus`/`formatAttemptText` «Попытка N из M»; `mapAiJobErrorCopy` for AI_RUNTIME_DISABLED/INSUFFICIENT_CREDITS/AI_BLOCKED/AI_PROVIDER_BUDGET_EXCEEDED/invalid_provider_output → default «Кредиты не списаны»). NEW `AiJobStatusBadge.tsx` + `AiJobProgressNotice.tsx` (badge + «Создано → В очереди → Обработка» timeline + safe attempt text + «Обычно занимает до 10–20 секунд.» + timeout copy). Widget tracks live `jobStatus`/`jobAttempts`/`timedOut` (queued vs processing) from the create response + each poll tick; terminal non-success (incl. CANCELLED/EXPIRED) → safe copy; failed refresh keeps the existing READY report visible. Frontend `AiJobStatusDto` gains optional `attemptsCount`/`maxAttempts`; **job `result` never read/exposed** (report still from cached insight). Bounded polling / no-POST-on-render / one-job-per-click / runtime-off / STALE / 5-credit / normalizer-only all preserved. NEW `ai-job-status.contract.test.ts` (+10). Backend 1779 → 1789/1789; tsc clean; frontend build clean; gateway 31/31. **Owner commits/pushes manually after review.**
8u. **AI-RUNTIME-ROLLOUT-CHECKLIST-1 / DOCS-1** ✅ **done 2026-06-10** — docs-only operating runbook for production enablement. NEW `ai-workspace/qa/ai-runtime-production-rollout-checklist.md` (A proven status, B safety model, C staging cleanup, D prod preflight, E step-by-step enablement [1 job first], F rollback [config-only gates], G monitoring, H demo script, I caveats, J next backlog). States clearly: **staging-validated end-to-end; production rollout NOT done; prod gates stay OFF until owner runs §E; no prod provider traffic.** Env names verified vs code; health `GET /api/health`. Workspace docs synced. No code/schema/provider/billing change; tests/builds/gateway green. Owner commits/pushes manually after review.
8v. **ADMIN-AI-RUNTIME-CONTROLS-1** ✅ **done 2026-06-10** — soft, admin-level AI Runtime switches ON TOP of the hard env gates (admin can only NARROW). Owner-approved additive `ai_runtime_control` single-row table + migration. NEW `runtime-control.service.ts` (effective = hardEnv && soft && !emergencyStop). `safety.ts` status extended (hard/soft/effective/emergencyStop). `createJob` → 503 `AI_RUNTIME_ADMIN_DISABLED` before preflight/enqueue when soft-off; worker per-tick `shouldProcess()` gate (live soft pause, no restart; queued jobs stay queued). Admin `GET`/`PATCH /api/admin/ai/runtime-controls` (isAdminMiddleware; audited). Admin UI "Управление AI Runtime (soft)" panel (read-only hard-env badges, soft toggles, emergency stop, warnings, ConfirmDialog). No provider/billing change; admin can never override hard env OFF. +19 tests; backend 1789 → 1808/1808; builds clean; gateway 31/31; predeploy ✅. Owner commits/pushes manually after review.
8w. **STAGING-AI-CONTROLS-SMOKE-1** 🟡 **PARTIAL PASS 2026-06-10** — owner-observed on staging `https://staging.evometr.ru` (controls committed `7661913`): **PASS** — `prisma migrate deploy` → "No pending migrations to apply" (17 found) → `ai_runtime_control` applied/up-to-date; Admin → AI Runtime soft-controls panel **visible** (hard env gates, soft runtime, soft worker, emergency stop, effective statuses). **PENDING owner verification:** safe provider-free soft-toggle behavior (soft runtime disable → `AI_RUNTIME_ADMIN_DISABLED`; soft worker pause via non-billable echo; emergency stop → both effective false). No production/provider/billable/load-test. Recorded in `ai-workspace/qa/staging-ai-controls-smoke-1-runbook.md` §H; docs synced.
8x. **AI-CONTROLLER-DOCS-1** ✅ **done 2026-06-10** — architecture/planning docs only. NEW `ai-workspace/architecture/ai-controller-architecture.md`: AI block checklist (shipped vs remaining), the target **AI Controller** admin section (11 sub-sections), platform rules for every new AI feature, recommended near-term order, minimum "sellable wow" package. Docs synced (current-status/backlog/roadmap/plan + handbook §3a pointer). Docs-only; tests/builds/gateway green. Owner commits/pushes manually after review.
8y. **ADMIN-AI-CONTROLLER-SHELL-1** ✅ **done 2026-06-10** — first centralized "AI Controller" admin shell (frontend/admin composition only; no backend/schema/runtime/billing/provider change). New left-nav "AI Controller" section + tabbed shell `frontend/src/features/admin/ai-controller/` reusing `AdminAiRuntimeSection` (Runtime/Queue/Budget) and `AdminAiFinanceSection` (Finance); Overview = safety model + section index; Roadmap = coming-soon placeholders (Model/User/Prompt policies, Finance-Margin, Audit, Rollout-Smoke). Read-only on open; no provider call on load; existing AI Финансы / AI Runtime sections retained. +6 contract tests; backend 1808 → 1814/1814; builds clean; gateway 31/31. Owner commits/pushes manually after review.
8z1. **WEEKLY-REPORT-V2-PROMPT-QUALITY-1** ✅ **done 2026-06-10** — realtor-specific weekly_report content (prompt + V2 structure + renderer); no runtime/billing/provider/schema change. Prompt V2 = action-oriented digest (где теряются сделки / кого забыли / что сделать завтра / где деньги), JSON-only, only provided counts, no inventing names. V2 content superset (opportunities/followUpNeeded/tomorrowActions/weekActions/weekScore/insufficientData/note) parsed alongside V1 (aliases tolerated, weekScore clamped, nextActions derived, summary required). Frontend renders the richer sections; old V1 cached reports still render (legacy «Что сделать дальше» gated on empty V2 lists); normalizer-only, no raw content/JSON. +9 tests; backend 1814 → 1823/1823; builds clean; gateway 31/31. Owner commits/pushes manually after review.
8z11. **TELEGRAM-BOT-PROD-RUNTIME-PLAN-1** ✅ **done 2026-06-11** — planning/docs-only prod EU runtime rollout plan `ai-workspace/qa/telegram-bot-prod-eu-runtime-plan.md` (staging-vs-prod separation, preflight, source-branch decision [A main / B dev w/ approval], deploy draft, placeholder env, health/smoke/rollback/failure, 409 = prod-token dup only, DO-NOT-TOUCH, secret handling). No deploy, no secrets, no runtime change. Linked from EU runbook. **Next (owner-executed): TELEGRAM-BOT-PROD-RUNTIME-DEPLOY-1.**
8z10. **TELEGRAM-BOT-ENV-DOCS-CLEANUP-1** ✅ **done 2026-06-11** — docs/example-only env cleanup. Rewrote `telegram-bot/.env.example` (full keys, staging/prod conventions, no secrets; removed obsolete `OPENAI_API_KEY`); updated `telegram-bot/README.md`; added "Environment files" section to the EU runtime runbook; resolved the stale-env note in the standalone runbook (NODE_OPTIONS ipv4first recommended for EU). Different tokens staging vs prod; `.env.telegram-bot.*` never committed. No runtime change. Owner commits/pushes manually after review.
8z9. **TELEGRAM-BOT-LATENCY-BASELINE-1** 🟡 **docs-only/partial 2026-06-11** — EU staging latency baseline report `ai-workspace/qa/telegram-bot-eu-latency-baseline.md` (owner-verified qualitative health PASS + exact commands; numeric cells OWNER-SUPPLIED, agent has no server access → not fabricated). Linked from the EU runtime runbook. Owner finalizes numbers from `npm run measure-latency` + curls on `ams-1-vm-3rua`. No runtime change.
8z8. **TELEGRAM-BOT-EU-RUNTIME-DOCS-1** ✅ **done 2026-06-11** — docs-only canonical runbook for the now-LIVE staging Telegram bot on the EU/Amsterdam server (`comisio-telegram-bot-staging` on `ams-1-vm-3rua`, health 127.0.0.1:3001, → staging.evometr.ru/api; old RU pollers stopped; health ok, instant). NEW `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md` (commands, healthy/bad logs, 409 handling, bot-vs-backend, DO-NOT-TOUCH incl. eu-ai-gateway, prod-future convention port 3002 separate token, cutover checklist). No code/runtime/backend/gateway/schema change; no secrets in git. **Next: TELEGRAM-BOT-PROD-RUNTIME-1** (separate prod token/container/port, parallel to staging). Owner commits/pushes manually after review.
8z7. **TELEGRAM-BOT-RUNTIME-PORTABILITY-1** ✅ **done 2026-06-10** — standalone runtime/deployment readiness for telegram-bot (docs + 1 safe startup warning log + safe latency probe; no product/backend/frontend/schema/AI/billing change). Verified bot is already standalone (only ./local + dotenv; no build; standalone Dockerfile exists). NEW runbook `ai-workspace/qa/telegram-bot-standalone-deployment-runbook.md` (readiness/env/network/latency/single-instance/deploy/rollback/smoke) + NEW `telegram-bot/scripts/measure-latency.js` (`npm run measure-latency`; read-only, never prints token). Env documented (TELEGRAM_BOT_TOKEN/SECRET req; CRM_API_URL canonical; CRM_APP_URL/NODE_ENV/BOT_HEALTH_PORT optional; `.env.example` stale → follow-up). IPv4-mandatory egress; long-poll → no webhook; single poller per BOT_TOKEN (409 if dup). telegram-bot 56/56; backend telegram contract 29/29. Follow-ups: OUTBOX-RETRY / INBOX-EVENT-LOG / RUNTIME-WATCHDOG / ACTIVE-PASSIVE-RUNTIME / EGRESS-FALLBACK / AI-CONTROLLER-TELEGRAM-RUNTIME-STATUS / MAX-*. Owner commits/pushes manually after review.
8z6. **TELEGRAM-RUNTIME-RELIABILITY-1** ✅ **done 2026-06-10** — Telegram bot reliability/diagnostics + non-silent fallbacks (bot-layer only; no provider/AI/tokens/ledger; no schema/backend-src/frontend change). NEW pure `telegram-bot/src/runtimeHealth.js` (in-memory health, safe error classification + token redaction, status ok/degraded/down) hooked into `tg()`/`crm()`/poll; startup diagnostics (getMe + backend /api/health, token masked); throttled polling-error logs; optional env-gated `GET /health` (`BOT_HEALTH_PORT`). State-aware fallback (pending ambiguity → re-prompt, blocks accidental AI Coin spend) + capability fallback for non-actionable messages. Owner Option A: existing AI free-text intake kept unchanged. +8 bot + 8 backend tests; telegram-bot 56/56; backend 1844 → 1852/1852. Follow-ups: TELEGRAM-PARSE-FORWARDED-LEAD-1, AI-CONTROLLER-TELEGRAM-RUNTIME-STATUS-1, Admin Bot Status card, watchdog. Owner commits/pushes manually after review.
8z5. **TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1** ✅ **done 2026-06-10** — reusable, entity-agnostic ambiguity resolution for Telegram Draft Actions (refactor; rules-based, no provider/tokens/ledger, no schema/backend change). NEW pure `telegram-bot/src/ambiguousLinking.js` (entityType client today; property/deal/lead/task/user mapped; namespaced `link:select|none|cancel` callbacks ≤64B; no silent wrong link; confirm guarded by `hasPendingAmbiguity`). text-to-task refactored onto it; old `chooseClientKeyboard`/`task:` wiring removed. Channel taxonomy documented (Telegram+MAX operational; WhatsApp/Instagram/Meta/website/Avito inbound; Bitrix/amoCRM separate sync). +14 bot + 7 backend tests; telegram-bot 48/48; backend 1837 → 1844/1844. Owner commits/pushes manually after review.
8z4. **TELEGRAM-TEXT-TO-TASK-1** ✅ **done 2026-06-10** — first real Telegram Draft Action intent: create CRM tasks from text (RULES-BASED — no provider/tokens/ledger; additive API only, owner-approved; no schema change). NEW pure `telegram-bot/src/textToTask.js` (deterministic parse: triggers/verb+date/time; Unicode-safe regexes; conservative client-name guess excluding addresses) + `telegram-bot/src/taskIntent.js` (create_task intent; executor writes only via injected crm after confirm). Owner-approved additive backend `POST /bot/tasks` (`createTaskFromTelegram`→`tasks.service.createTask`) + `GET /bot/clients/search` (masked) — bot-secret guarded. Client linking: 1 match → link; many → inline choose (never silent); none → no link. Finance: rules-based, not billable; future AI Telegram intents MUST go through AI Runtime with `source=telegram`. +7 backend + telegram-bot 34/34; backend 1830 → 1837/1837. Next: TELEGRAM-ADD-NOTE-1 → TELEGRAM-PARSE-FORWARDED-LEAD-1 → TELEGRAM-CREATE-SHOWING-1 → AI-CONTROLLER-TELEGRAM-USAGE-COSTS-1. Owner commits/pushes manually after review.
8z3. **TELEGRAM-DRAFT-ACTION-FLOW-1** ✅ **done 2026-06-10** — Telegram AI Operator Wave 1 foundation: reusable Draft Action confirm-before-save flow (bot-layer infra; no provider call / no CRM write / no schema). NEW pure `telegram-bot/src/draftActions.js` (intent registry + in-memory store + 30-min TTL + namespaced `draft:*` callbacks + lifecycle handlers + non-sensitive usage hook); wired into `bot.js` (draft callback branch + dev-gated `/draft_test_task` NO-OP demo). In-memory storage (matches bot architecture; persistent DraftAction model = documented follow-up). +15 bot unit tests + 7 backend contract tests; backend 1823 → 1830/1830; builds clean; gateway 31/31. Next: **TELEGRAM-TEXT-TO-TASK-1**. Owner commits/pushes manually after review.
8z2. **TELEGRAM-AI-OPERATOR-DOCS-1** ✅ **done 2026-06-10** — docs/architecture/product only. NEW `ai-workspace/architecture/telegram-ai-operator-architecture.md`: Telegram as the fast operational interface for Comisio CRM (confirm-before-save drafts; AI Runtime-routed billable/generative tasks; CRM = source of truth). Intent taxonomy + draft lifecycle + boundaries + cost/non-greedy UX + 5-wave roadmap (Wave 0 docs ✅). Now a **priority product direction**. No code/Telegram-runtime/schema change. Owner commits/pushes manually after review.
8z. **Recommended AI platform order (owner choice)** 🔵 — TWO tracks now run in parallel: **(web AI platform)** per `ai-controller-architecture.md` §4: STAGING-AI-CONTROLS-SMOKE-1 (🟡 partial) → AI-CONTROLLER-DOCS-1 ✅ → ADMIN-AI-CONTROLLER-SHELL-1 ✅ → WEEKLY-REPORT-V2-PROMPT-QUALITY-1 ✅ → **AI-MODEL-POLICY-1** → **USER-AI-POLICY-1** → **AI-FINANCE-MARGIN-1** → **AI-LEAD-ANALYSIS-1** → **AI-FOLLOW-UP-SUGGESTIONS-1** → **AI-RUNTIME-PROD-ROLLOUT-1**; **(Telegram AI Operator — priority)** per `telegram-ai-operator-architecture.md` §9: TELEGRAM-AI-OPERATOR-DOCS-1 ✅ → **Wave 1** (text-to-task, add-note, parse forwarded lead, confirm-before-save draft flow, unknown/clarification) → **Wave 2** (voice-to-task, property-from-photos, generate-3-descriptions, showing/visit, travel buffer) → **Wave 3** (matching + daily digest + follow-up) → **Wave 4** (Telegram AI in AI Controller + Model/User/Cost policy + margin + audit). Model Policy + User AI Policy serve BOTH tracks. **⚠️ staging cleanup still owner-gated:** unset `LOAD_TEST_BYPASS_IPS`, return AI gates to false, rotate exposed token.
8a. **LOAD-TEST-AUTH-FIX-1** (BL-227) ⏸ optional/backlog — harness per-VU session cache for email/password mode. Option B made it unnecessary for the auth gate; only needed if a future run must use email/password instead of a bearer token.
7a. **⚠ Owner action if auth run not imminent:** unset `LOAD_TEST_BYPASS_IPS` on staging Coolify and redeploy (currently active for the runner IP). Agent does NOT change Coolify env from code.
8. **RATE-LIMIT-TUNING-2** ⏸ optional / backlog (Later) — CIDR / multi-IP / static-IP runner / hybrid. Only if a future soak must be threshold-clean from a carrier-grade-NAT runner.
9. **⚠ Owner action after the rerun window:** unset `LOAD_TEST_BYPASS_IPS` on staging Coolify and redeploy (unless immediately proceeding to AUTH-ENABLED-CRM-LOAD-TEST-1, in which case keep it set for that run, then unset). Agent does NOT change Coolify env from code.
7. **BACKEND-PERFORMANCE-FIXES-1** 🔵 conditional — only if RUN-1 reveals concrete bottlenecks. Otherwise skipped.
8. **PROD-TINY-READONLY-SMOKE-1** 🔵 optional — 1–5 VUs / 1–2 min tiny read-only smoke against production. Strict §6 profile only. Owner-approved per run; off by default.

**Deferred (NOT immediate next — do NOT mix into closure):**
- **AVITO-TOKEN-ENCRYPT-AT-REST-1** — security hardening; owner-gated. Dedicated token + OAuth modules are ready; BL-211 §6 sweep + `security-hardening.contract.test.ts` PINNED DEFERRED remain the migration gates.
- **APIKEY-HASH-AT-REST-1** — settings API-key hashing migration.
- **AI-RUNTIME-QUEUE-READINESS-PLAN-1** (BL-198) — planning-only; queued separately from refactor closure.
- **Redis / Arq / worker runtime** — full AI Runtime implementation; out of scope for refactor closure.
- **AI Runtime** — out of scope for refactor closure.
- **Prisma schema changes** including BL-174 PROPERTY-LISTING-CATEGORY-PERSISTENCE-1.
- **Telegram / Settings / Deals / Clients / Properties / Admin second-wave hardening** — separate blocks, do NOT mix into closure.
- **EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1** — frontend audit + owner approval.

---

## Блок 3 — Backend foundation hardening (started 2026-06-03)

**Старт:** BACKEND-ARCHITECTURE-AUDIT-1 ✅ done 2026-06-03 (audit-only).

**Прогресс:** 10/10 blocks закрыто (DEPLOY-HARDENING-1 ✅ + BACKEND-ARCHITECTURE-DOCS-1 ✅ + SETTINGS-CONTRACT-1 ✅ + AVITO-INTEGRATION-QA-1 ✅ + TELEGRAM-BACKEND-QA-1 ✅ + SECURITY-HARDENING-**1A** ✅; 1B+ deferred + BACKEND-CONTRACT-HARDENING-1 ✅ R5 + BACKEND-TEST-GAPS-1 ✅ R6+R12 + BACKEND-DEVELOPER-HANDBOOK-1 ✅ R15/BL-157 + **BLOCK-3-BACKEND-SNAPSHOT ✅**).

**Block 3 закрыт.** Owner-facing summary: [`ai-workspace/reports/block-3-backend-snapshot.md`](../reports/block-3-backend-snapshot.md) — 11 секций (execution tree, risk closure map, test growth 406→520, before/after reliability, main-merge readiness, Option A beta path vs Option B refactor path).

**Recommended next (owner choice):**
- **Option A — beta readiness path:**
  - **FINAL-BETA-SMOKE-1 🟡 partial done 2026-06-04** — HTTP/infrastructure verified; interactive ⬜ NOT TESTED. Report: `ai-workspace/qa/final-beta-smoke-1-report.md`.
  - **FRONTEND-DEPENDENCY-AUDIT-FIX-1 ✅ done 2026-06-04** (BL-166) — closed Quality pipeline failure GHSA-2j2x-hqr9-3h42 (react-router open redirect, moderate). Surgical: `react-router-dom ^6.30.3 → ^6.30.4` only (3 packages including transitive @remix-run/router); v7 explicitly **NOT** upgraded per owner approval. `npm audit --omit=dev` → 0 vulns. Route paths preserved; PERF-1 lazy + PERF-2 manualChunks intact. Backend 536/536, gateway 31/31, builds clean, predeploy ✅. Closes BL-166.
  - **PROPERTY-PHOTO-SAVE-500-FIX-1 ✅ done 2026-06-04** (BL-165) — owner re-smoke nashёл save-with-photo still 500 после BL-164 (upload 404 closed but save still failing). Root cause: Express body limit `'2mb'` < 2.67MB single-photo data URL → PayloadTooLargeError → generic 500. **Minimal fix (1 line):** `'2mb'` → `'10mb'` + inline docstring. 8 new contract tests pin регрессию (body limit ≥ 5mb, parsePhotos accepts data URIs, frontend caps bounded, error handler still generic). Backend 528 → 536/536. Handbook Section 12 размерные расчёты updated. **Combined с BL-164 photo flow полностью работает.** Staging verify pending next dev push. Closes BL-165.
  - **PROPERTY-PHOTO-UPLOAD-404-FIX-1 ✅ done 2026-06-04** (BL-164) — owner нашёл photo upload 404 в browser smoke. Root cause: frontend вызывал `POST /api/properties/upload`, backend route никогда не существовал. **Minimal fix (Option F):** заменили axios call на `FileReader.readAsDataURL` (matches avatar data URL pattern). 8 new contract tests pin регрессию. 0 backend/schema changes. Backend 520 → 528/528. Architecture handbook Section 12 extended (data URL at-rest pattern + PROPERTY-PHOTO-STORAGE-BACKEND-1 future). Staging verify pending next dev push. Closes BL-164.
  - **CALENDAR-INTERACTION-FIX-1 ✅ done 2026-06-04** (BL-167) — owner browser smoke нашёл что Calendar events не открывают details/quickviews и future empty month выглядит broken. Frontend-only: MonthView/WeekView event chips теперь вызывают `onEventClick`, CalendarPage открывает существующие `TaskQuickView` / `ShowingQuickView` / `DealQuickView`; future empty month/week сохраняет сетку и показывает compact `.cal-period-empty` внутри `.cal-shell`. Routes/API/payloads/event colors/month-week switch preserved. Predeploy source-scan invariant добавлен. Frontend build ✅, backend 536/536 ✅, backend build ✅, gateway 31/31 ✅, predeploy ✅. Closes BL-167.
  - **CALENDAR-EVENT-UX-FIX-1 ✅ done 2026-06-04** (BL-168) — owner re-check follow-up: Calendar event chips are now semantic buttons, month day cells are `div role="button"` with keyboard handling, and long task/showing/deal chips are compact/truncated through scoped `.cal-*` CSS (`minmax(0, 1fr)`, `.cal-event-title`, `min-width:0`, `max-width:100%`, fixed compact height). Safe route fallbacks added; no backend/Prisma/deps; empty future grid preserved. NEW `backend/test/calendar-ui.contract.test.ts`. Staging owner re-check pending after dev deploy.
  - **FRONTEND-ARCHITECTURE-GUARD-1 ✅ done 2026-06-04** (BL-169) — docs + source-scan guard for Block 2 frontend refactor. Updated `ai-workspace/architecture/comisio-frontend-architecture.md`; added `backend/test/frontend-architecture-guard.contract.test.ts` (13 static tests: no native dialogs, ModalShell/ConfirmDialog, 5 QuickViews, token color guard, lazyRoute, /app+/tg lazy routes, manualChunks, CSS namespaces, doc guard). 0 runtime/schema/dependency changes. Does **not** close BROWSER-UI-SMOKE-1 or REAL-DEVICE-QA-1.
  - **BROWSER-UI-SMOKE-1 ⬜ BLOCKED 2026-06-04** (BL-163) — CLI среда не имеет browser; owner выбрал Option A через AskUserQuestion. Создан prep doc `ai-workspace/qa/browser-ui-smoke-1-report.md` (~620 строк, 21 sections) с ready-to-execute UI checklist (22 TASKs разложены на step items: Auth/Nav/Dashboard/Clients/Properties/Deals/Tasks/Showings/QuickViews × 5/ConfirmDialog × 14/CSV/Admin/Responsive 4 widths/Console-monitoring). 0 runtime изменений. **Owner action:** open https://staging.evometr.ru в браузере (~30 мин), заполнить Owner notes columns, прислать findings → создам targeted UI-FIX blocks для P0/P1 (если есть).
  - **INTERACTIVE-STAGING-SMOKE-1 ✅ done 2026-06-04** (upgrade BL-162) — HTTP/API interactive smoke с реальным admin credentials: login + cookie + 13 reads + 5 entities CRUD (client/property/deal/task/showing с cleanup) + deals CSV (DEPLOY-HARDENING-1 + BACKEND-TEST-GAPS-1 live) + admin AI Finance (ADMIN-AI-FINANCE-QA-1 live) + Telegram backend (link-token + Mini App auth fake initData → 401 INVALID_TELEGRAM_INIT_DATA — SAFE_INIT_DATA_ERRORS live) + AI balance. **0 P0/P1/P2 findings**, 4 P3 documented, 0 runtime fixes, credentials wiped, ~580-line report: `ai-workspace/qa/interactive-staging-smoke-1-report.md`. **Backend ready к main-merge на code level.**
  - **Owner remaining actions перед production beta:** (1) продолжить browser UI smoke в реальном браузере после staging deploy фиксов BL-164/165/167/168; (2) Telegram bot interactive в Telegram app (`/start`, button presses, Mini App rendering); (3) REAL-DEVICE-QA-1 physical session per `real-device-qa-1-report.md` Section 10 (~2-4 часа iPhone+Android+Mini App WebView); (4) после sessions без P0/P1 → dev→main decision → controlled beta. **REAL-DEVICE-QA-1 (BL-128) STILL OPEN** — не fabricated done.
- **Option B — backend refactor path:** TASKS-SERVICE-EXTRACT-1 → SETTINGS-NOTIFICATIONS-SCHEMA-1 → DEALS-SHOWING-SCHEMA-1 → SECURITY-HARDENING-1B (с approval) или APIKEY-HASH-AT-REST-1 (schema + approval).

**Полный audit + risk register + recommended sequence:** [`ai-workspace/reports/backend-architecture-audit-1.md`](../reports/backend-architecture-audit-1.md) (14 sections).  
**Backend architecture rules (living):** [`ai-workspace/architecture/comisio-backend-architecture.md`](../architecture/comisio-backend-architecture.md) (18 sections).

**Recommended order (do not all at once):**
1. **DEPLOY-HARDENING-1** ✅ done 2026-06-03 — R2 закрыт; CORS allowlist выровнен (test.evometr.ru → staging.evometr.ru + production safe defaults); smoke-check.sh default обновлён; `backend/.env.example` уточнён; 6 contract tests добавлено (412/412 backend pass). Retrospective: `completed-work.md` → «DEPLOY-HARDENING-1 ✅ 2026-06-03».
2. **BACKEND-ARCHITECTURE-DOCS-1** ✅ done 2026-06-03 — `comisio-backend-architecture.md` (~800 строк, 18 секций) — backend stack, lifecycle, route patterns, validation, ownership, auth, Prisma rules, AI ledger money-critical, integrations, error handling, tests, deploy assumptions, 10-step how-to-add-feature checklist, do-not-touch list, I1-I16 known inconsistencies. **0 runtime изменений.** Closes BL-159.
3. **SETTINGS-CONTRACT-1** ✅ done 2026-06-03 — R3 закрыт; 19 source-scan tests добавлено (431/431 backend pass) — auth/userId-scoping/reveal-once/team owner-protection/module+role whitelist/console-secrets. Known divergence (Prisma plaintext apiKey storage) задокументирована как APIKEY-HASH-AT-REST-1 кандидат — out of scope test-only блока. Retrospective: `completed-work.md` → «SETTINGS-CONTRACT-1 ✅ 2026-06-03». Closes BL-151.
4. **AVITO-INTEGRATION-QA-1** ✅ done 2026-06-03 — R1 закрыт; 25 source-scan tests добавлено (456/456 backend pass) — route boundaries (3 public + 8 auth), controller secret hygiene, OAuth state flow, webhook secret check, service userId-scoping (sliding-window + 10 whitelisted indirect patterns), `ingestIncomingMessage` server-resolved userId (type-level защита), feed XML escapeXml на 5 entities, logging hygiene. 3 P3 findings documented (F1 controller console.error → AVITO-LOGGER-MIGRATE-1; F2 plaintext tokens at-rest → AVITO-TOKEN-ENCRYPT-AT-REST-1 part of SECURITY-HARDENING-1; F3 feed_token rotation → future). 0 P0/P1, 0 runtime изменений. Retrospective: `completed-work.md` → «AVITO-INTEGRATION-QA-1 ✅ 2026-06-03». Closes BL-152.
5. **TELEGRAM-BACKEND-QA-1** ✅ done 2026-06-04 — R4 закрыт; 21 source-scan tests добавлено (477/477 backend pass) — webhook auth (другой header `x-telegram-bot-api-secret-token`), sendStatus(200)-before-async-handler anti-block pattern, handleBotWebhook @deprecated marker (ADR-009), rate-limit bypass design lock (app.ts mount order + explanatory comment), cross-tenant pending endpoints под bot secret + response shape whitelist, AI balance shape без provider secrets, Mini App auth controller (initData type guard + SAFE_INIT_DATA_ERRORS + server-resolved lookup), bot rent actions settings.userId resolution + closed BOT_RENT_ACTIONS enum, logging hygiene. 3 P3 findings documented (F1 controller 2× console.error → TELEGRAM-LOGGER-MIGRATE-1; F2 pending cross-tenant by trusted-server design → no fix; F3 mark-before-delivery idempotency → optional TELEGRAM-REMINDER-RETRY-1). 0 P0/P1, 0 runtime изменений. Avoided duplication с telegram-intake.contract.test.ts (28+ existing tests). Retrospective: `completed-work.md` → «TELEGRAM-BACKEND-QA-1 ✅ 2026-06-04». Closes BL-154.
6. **SECURITY-HARDENING-1A** ✅ done 2026-06-04 — audit posture (cookie/JWT/bcrypt/CORS/CSP/rate-limit all verified OK); 4 tiny logger migrations (analytics + avito + telegram × 2 controllers — все console.error → logger.error); 12 new contract tests + 2 tightened existing (≤N console.* → strict 0); 3 PINNED DEFERRED tests fail-when-regressed. Backend 477 → 490/490 pass. **0 schema/payload/auth изменений.** Closes часть BL-153. Retrospective: `completed-work.md` → «SECURITY-HARDENING-1A ✅ 2026-06-04».
7. **BACKEND-CONTRACT-HARDENING-1** ✅ done 2026-06-04 — R5 closed. 13 source-scan contract tests pin discipline для всех 61 mutating routes. Architecture handbook Section 6 + Section 17 расширены. Backend 490 → 503/503. Retrospective: «BACKEND-CONTRACT-HARDENING-1 ✅ 2026-06-04». Closes BL-160.
8. **BACKEND-TEST-GAPS-1** ✅ done 2026-06-04 — R6 + R12 closed. 17 source-scan contract tests для analytics endpoint (R6), deals CSV export (R12), property photo delete. **0 P0/P1 findings**, **3 P3 PINNED DEFERRED:** F1 csvEscape always-quote strategy → future DEALS-CSV-ESCAPE-EXPLICIT-1; F2 exportDealsCsv без row limit → future DEALS-CSV-EXPORT-LIMIT-1; F3 deletePhoto не cleanup external storage → future PROPERTY-PHOTO-STORAGE-CLEANUP-1. Backend 503 → 520/520. **0 runtime изменений**. Retrospective: «BACKEND-TEST-GAPS-1 ✅ 2026-06-04». Closes BL-155.
9. **BACKEND-DEVELOPER-HANDBOOK-1** ✅ done 2026-06-04 — closes R15 + BL-157. NEW `ai-workspace/architecture/comisio-backend-developer-handbook.md` (~1100 строк, 20 секций) — practical handbook (local setup, env tables, commands в 4 классах, Prisma workflow, 10-step add-endpoint checklist, how-to-add-test с 5 типов + templates, contract tests explanation, ownership/auth/AI ledger/integrations checklists, deploy flow, pre-commit checklist, forbidden top-list, troubleshooting table 15+ failures, copy-paste handoff). **3 documentation gaps** documented как "needs follow-up" (FU1 legacy ANTHROPIC_API_KEY в backend env example; FU2 AI_GATEWAY_ORIGIN/SHARED_SECRET не документированы; FU3 Telegram bot prod env gotchas только в handbook). Источник истины — verified package.json + */.env.example + existing architecture doc; никаких выдуманных commands/env vars. **0 runtime изменений.** Retrospective: «BACKEND-DEVELOPER-HANDBOOK-1 ✅ 2026-06-04». ← **NEXT recommended:** **SECURITY-HARDENING-1B** (CSP wildcard tightening — нужен test matrix) ИЛИ **APIKEY-HASH-AT-REST-1** / **AVITO-TOKEN-ENCRYPT-AT-REST-1** (schema-first, owner approval) ИЛИ **TASKS-SERVICE-EXTRACT-1** (F3 cleanup из CONTRACT-1) ИЛИ **LEGACY-SUPABASE-CLEANUP-1** (BL-156) ИЛИ **BLOCK-3-BACKEND-SNAPSHOT** (owner-facing visual summary всего Block 3).
9. **LEGACY-SUPABASE-CLEANUP-1** (R11 P2) — remove if confirmed unused
10. **BACKEND-DEVELOPER-HANDBOOK-1** (R15 P3) — natural follow-up к DOCS-1: one-off scripts inventory, env table, runbook
11. **EMAIL-AUDIT-1** (R7 P2)
12. **BLOCK-3-BACKEND-SNAPSHOT** — owner-facing summary в конце Block 3

**Backend rules** (do/approve/forbid/validate) — Section 17 нового [`comisio-backend-architecture.md`](../architecture/comisio-backend-architecture.md) (живая версия) + Section 12 audit report (snapshot momenta).

---

## Блок 2 — нормализованная структура (Product Flow QA + стабилизация)

**Статус: Block 2 closed на уровне кода (28 ✅ + 1 🔍 partial + 1 ⬜ open). Единственный OPEN P1 — REAL-DEVICE-QA-1.**

**Полный owner-facing визуальный обзор:** [`ai-workspace/reports/block-2-visual-structure-summary.md`](../reports/block-2-visual-structure-summary.md) — 12 sections (исходный план / реальное дерево / before/after / surface coverage / measurable wins / open items / next order / copy-paste handoff для агента).

> Исходный план Блока 2 был верхнеуровневой картой из 4 пунктов (2.1 FLOW-QA-1 / 2.2 MOBILE-PASS-1 / 2.3 PROPERTY-QUICKVIEW-1 / 2.4 VISUAL-BUG-PASS-1). После реальной QA каждый пункт раскрылся в серию scoped fix-блоков — это не отклонение от плана, а декомпозиция верхнеуровневой цели на исполнимые подблоки. Подробный лог — в `product-roadmap.md` секция «Блок 2 — Product Flow QA + стабилизация (normalized)» и в `completed-work.md`.

### Completed (Блок 2)

| # | Подблок | Покрывает | Статус |
|---|---|---|---|
| 2.1 | **FLOW-QA-1** ✅ + **FLOW-FIX-1A** ✅ + **1B** ✅ + **1C** ✅ + **1D** ✅ | Product flow audit + dead actions + auth UX + onboarding/empty states + AI Coins explanation | ✅ closed |
| 2.2 | **MOBILE-PASS-1** ✅ + **MOBILE-FIX-1A** ✅ + **AUTH-VISUAL-POLISH-1** ✅ + **MOBILE-FIX-1C** ✅ + **MOBILE-FIX-1B audit** ✅ + **MOBILE-FIX-1B.2-trim** ✅ | Mobile QA + touch targets + kanban hint + dashboard hint + auth aside + calendar scroll cue + code-deep review + PhotoUpload ✕ | ✅ code-confirmed bugs closed; real-device verification pending |
| **2.3** | **PROPERTY-QUICKVIEW-1 ✅** | PropertyQuickView read-only modal на ModalShell — клик по PropertyCard/`.pr-row` открывает QV вместо navigate. MODAL-FIRST для всех 5 сущностей now complete | ✅ closed |
| 2.4 | **DEAL-EDIT-POLISH-1** ✅ + **CLIENT-EDIT-POLISH-1** ✅ + **PROPERTY-EDIT-POLISH-1** ✅ | Visual cleanup deep edit pages | 🟡 partially done (см. open ниже) |
| 2.5 | **PERF-1** ✅ | Route-level lazy split (main 953→581 kB) | ✅ closed |
| 2.6 | **PERF-2** ✅ | Vendor manualChunks (main 581→194 kB; Vite warning УСТРАНЕН; cumulative −80%) | ✅ closed |

### Open Next (после Блока 2)

| Порядок | Приоритет | Блок | Тип | Зависимость |
|---|---|---|---|---|
| 1 | **P1 (recommended)** | **REAL-DEVICE-QA-1** (BL-128) + MOBILE-FIX-1B.1 (K1 dvh) / 1B.3 (S1 Spotlight) / 1B.2-expanded (U2/U3/U4) | qa+impl | требует физических iPhone/Android |
| ~~2~~ | ✅ done | ~~TELEGRAM-MINIAPP-POLISH-1~~ — закрыт 2026-06-03; 12 `#2D5BFF` literals в 5 Tg pages → `.tg-*` namespace; real-device Tg WebView QA → REAL-DEVICE-QA-1 | impl | BL-133 |
| ~~3~~ | ✅ done | ~~NEW-PAGES-POLISH-1~~ — закрыт 2026-06-03; ClientNew full rewrite + DealNew/PropertyNew shell polish; Comisio 2.0 покрывает 100% `/app/*` | architecture | BL-132 |
| ~~4~~ | ✅ done | ~~CONFIRM-DIALOG-ADOPTION-1~~ — закрыт 2026-06-03; 12/13 native confirm() заменены; prompt() → BL-136 deferred | impl | BL-131 |
| ~~5~~ | ✅ done | ~~AUTH-LINKS-POLISH-1 + CALENDAR-COLORS-POLISH-1~~ — закрыты 2026-06-03 в SMALL-VISUAL-TOKEN-CLEANUP-1 batch | impl | BL-129+BL-130 |
| 6 | P2 | **ADMIN-AI-FINANCE-QA-1** — QA для admin AI Finance section | qa | независим |
| ~~7~~ | ✅ done | ~~PROPERTY-RELATED-DEALS-1~~ — закрыт 2026-06-03; client-side filter strategy (без backend changes); PropertyQuickView показывает related deals + refresh после CreateDealModal | impl | BL-134 |
| ~~8~~ | ✅ done | ~~CREATE-DEAL-FROM-PROPERTY-1~~ — закрыт 2026-06-03; defaultPropertyId в CreateDealModal + «Создать сделку» в PropertyQuickView footer | impl | BL-135 |

**Recommendation:** следующий блок — **REAL-DEVICE-QA-1** (BL-128), это последний P1 в Блоке 2. После него — MOBILE-FIX-1B.1/1B.3 targeted fixes. Альтернатива — параллельный NEW-PAGES-POLISH-1 (низкорисковый, тот же паттерн что Edit-pages).

---

## Завершено 2026-06-01

| Код | Задача | Статус |
|---|---|---|
| ARCH-REFACTOR-1A (final) | DealsKanbanPage migrated (last of 7 pages) — PageHead, GlassControlCluster, KpiStrip×4, InsightBanner, FilterTabs (type), ViewSwitch (BL-097) | ✅ done |
| ARCH-REFACTOR-1A.6 | SettingsPage migrated — PageHead, KpiStrip status cubes, InsightBanner (label="Подсказка") | ✅ done |
| ARCH-REFACTOR-1A.5 | CalendarPage migrated — PageHead, KpiStrip, InsightBanner, ViewSwitch | ✅ done |
| ARCH-REFACTOR-1A.4 | IntegrationsPage migrated — PageHead, KpiStrip, InsightBanner | ✅ done |
| ARCH-REFACTOR-1A.3 | PropertiesListPage migrated — PageHead, KpiStrip, InsightBanner, FilterTabs (type+pill), ViewSwitch | ✅ done |
| ARCH-REFACTOR-1A.2 | TasksPage migrated — PageHead, KpiStrip, InsightBanner, FilterTabs | ✅ done |
| ARCH-REFACTOR-1A | Primitives created + ClientsListPage canary migrated — PageHead, GlassControlCluster, KpiStrip/KpiCube, InsightBanner, FilterTabs, ViewSwitch barrel | ✅ done |
| ARCHITECTURE-DOCS-1 | `ai-workspace/architecture/comisio-frontend-architecture.md` (17 sections) + AGENTS.md operational summary (BL-112) | ✅ done |
| DEV-HANDBOOK-1 | `ai-workspace/architecture/comisio-developer-handbook.md` (22 sections: practical guide — repo map, local setup, env vars, workflows, debugging, manual QA, agent protocol) + AGENTS.md handbook reference (BL-113) | ✅ done |

## Завершено 2026-05-31

| Код | Задача | Статус |
|---|---|---|
| P0-AUDIT-1 | Полный аудит кодовой базы — 14 разделов (git, build, routing, modal-first, API, privacy, founder lab, SW, CSS, perf, arch, security) | ✅ done |
| P0-1 | task-client relation: Prisma migration `20260531062404_add_task_client_id` + controller clientId + CreateTaskSchema clientId + 21 тест | ✅ done |
| P0-2 | Spotlight `tg:` privacy leak — `formatClientSubtitle` guards `tg:` prefix, показывает «Telegram» вместо цифр | ✅ done |
| P0-3 | `CreateDealModal` Escape + backdrop close — `useEffect` keydown + `onClick={onClose}` overlay + `stopPropagation` panel | ✅ done |
| SHOWING-QUICKVIEW-1 | `ShowingQuickView.tsx` modal — клик на показ с дашборда, статус update (planned/completed/cancelled), К сделке →, Escape/backdrop (BL-089) | ✅ done |
| DASHBOARD-COMPACT-1 | Compact lower row: leads(4cols) + showings(3cols) + recent(5cols) = 12; slice to 4 rows; modal-first buttons | ✅ done |
| APP-FOOTER-1 | `AppFooter.tsx` liquid-glass capsule in DashboardLayout — Comisio brand, nav links, scroll-to-top, mobile clearance | ✅ done |
| VISUAL-STANDARD-1 | Founder-approved purple/indigo ambient gradient → `.app-ambient-canvas` на `DashboardLayout <main>`. Shared visual standard для всех `/app/*` страниц (BL-095) | ✅ done |
| PAGE-POLISH-1A | `/app/deals` — Comisio 2.0: page-head + KPI cubes + AI banner + glass control cluster + liquid kanban/list (`dk-*`). Long AI-parsed notes clamped. DealQuickView/CreateDealModal/drag-drop preserved | ✅ done |
| PAGE-POLISH-1B | `/app/clients` — Comisio 2.0: KPI cubes (total/hot/avgBudget/active), AI banner, glass controls, liquid client cards (`cl-card`). ClientQuickView, поиск/фильтр/сортировка/pagination preserved | ✅ done |
| PAGE-POLISH-1C | `/app/tasks` — Comisio 2.0: task KPI cubes, AI banner, status tabs, grouped `tk-row` (overdue/today/soon/later) с soft rose treatment. TaskQuickView, status update, CreateTaskPanel, `tasks-changed` event preserved | ✅ done |
| PAGE-POLISH-1D | `/app/integrations` — Comisio 2.0: status cubes, system banner, категории (Мессенджеры/Порталы), glass `in-card` tiles. Telegram (token reveal) + Avito (OAuth/import/disconnect/feed token) поведение preserved. Никаких фейковых интеграций | ✅ done |
| PAGE-POLISH-1E | `/app/properties` — Comisio 2.0: KPI cubes per-category, AI banner, grid/list views, `pr-card` tiles с tonal hero/status pill/photo-count/₽/м² chip. CreatePropertyModal/Avito импорт/edit/delete/search/filters preserved | ✅ done |
| PAGE-POLISH-1F | `/app/calendar` — Comisio 2.0: month/week views переписаны через `cal-*` (glass `cal-shell`, tokenized event chips по type/status). Tasks/deals/showings event-loading, CreateEventModal, GoogleSyncModal preserved. Locked white layout → natural scroll | ✅ done |
| PAGE-POLISH-1G | `/app/settings` — Comisio 2.0: 7 табов preserved, glass sidebar + `st-card` cards + token inputs/toggles. Save/password/notifications/modules/team/API key хендлеры preserved. **Telegram token reveal + API key one-time display preserved (sensitive)** | ✅ done |

## Завершено 2026-05-30

| Код | Задача | Статус |
|---|---|---|
| CRM-UX-1 Phase 1 | Layout: sidebar удалён, floating pill nav, z-index лестница | ✅ done |
| CRM-UX-1 Phase 2 | Bottom Nav: 4 таба + «Ещё» dropdown, `lg:hidden` | ✅ done |
| CRM-UX-1 Phase 3 | Dashboard: перетаскиваемые блоки, localStorage `comisio.dashboard.order.v1`, мини-kanban | ✅ done |
| CRM-UX-1 Phase 4A | Theme selector: light/dark, CSS токены, `data-theme` на html | ✅ done |
| CRM-UX-1 Phase 4A-2 | Spotlight: Apple Spotlight редизайн; State A кружки; State B список; glass panel 700px; иконка-лупа | ✅ done |
| CRM-UX-1 Phase 4B-1 | Hero: compact command-center header; HeroChip компонент; summaryText; Обновить/+Новая сделка справа | ✅ done |
| CRM-UX-1 Spotlight privacy | isTechnicalEmail + formatPhoneForDisplay + formatClientSubtitle; telegram→«Telegram»; @rieltcrm.local скрывается | ✅ done |
| CRM-UX-1 LIQUID-GLASS-1 | Deal Quick View modal: Comisio glass shell, spring animation, z-index 200, deal modal design system (.dm-*) | ✅ done |
| CRM-UX-1 LIQUID-GLASS-2 | Dashboard glass: comisio-card dark mode, mk-col/mk-card upgrade, nlc-card/rdc-card glass, showing-row dark | ✅ done |
| CRM-UX-1 LIQUID-GLASS-3 | Hard visual pass: `.dash-liquid-card` shell, `.dlr`/`.dlr-list` cell row system, all 5 blocks + 4 row variants, overdue calm rose rail | ✅ done |
| FOUNDER-LAB-v0.1 | Founder Visual Sandbox: `FounderVisualSandbox.tsx` (8 sliders), CSS `[data-founder-lab="on"]` overrides, DashboardLayout wiring, ⌘⇧D shortcut | ✅ done |

## Завершено 2026-05-29

| Код | Задача | Статус |
|---|---|---|
| PROD-ROLLOUT-1 | Production rollout: `main` merge + Coolify deploy + prisma migrate deploy + E2E verify. comisio.ru LIVE (BL-080) | ✅ done |
| BOT-PROD-FIX-1 | Telegram-bot production env fix: `CRM_API_URL` + `CRM_APP_URL` + DNS/network gotcha | ✅ done |

## Завершено 2026-05-28

| Код | Задача | Статус |
|---|---|---|
| SEC-GATEWAY-1 | HMAC timestamp anti-replay + toBodyString fix + 31 тест (BL-072) | ✅ done |
| AI-PROVIDER-E2E | EU gateway deployed, E2E staging pass: `🤖 Распознано AI` → `/ai_balance` -1 | ✅ done |
| AI-FINANCE-2 | Prisma migration `durationMs`+`callStatus` + `aiProviderCost.service.ts` + `spendAiCredits` финансовые поля + оба spend-path исправлены (BL-058..062) | ✅ done |
| ADMIN-AI-FINANCE-1 | Admin AI Finance: 3 endpoints + `adminAiFinance.service.ts` + `AdminAiFinanceSection.tsx` + AdminPage + 29 тестов; builds clean (BL-079) | ✅ done |

**Факты по AI-PROVIDER-E2E:**
- `https://ai-gateway.evometr.ru/health` → `{"status":"ok"}` ✅
- Gateway logs: `POST /v1/messages status=200 latencyMs=265` и `latencyMs=2034` (от реального провайдера)
- ip=`217.18.60.125` (RU backend Timeweb) ✅
- Telegram лид → `🤖 Распознано AI` ✅ → `/ai_balance` -1 Coin ✅
- Unsigned requests → 401 ✅
- Gateway logs: тело запроса/ответа НЕ логируется ✅

---

## Завершено 2026-05-27

| Код | Задача | Статус |
|---|---|---|
| ADMIN-PLAN-1 | Admin: plan assign/revoke + Comisio Coins grant/revoke/block (BL-056) | ✅ done |
| AI-INTAKE-1 | Intake Router: текст + forwarded message, source detection, lead heuristic (BL-040) | ✅ done |
| AI-INTAKE-1b | Safer fallback UX: suspicious name filtering, «Черновик по шаблону», low-data warning | ✅ done |
| actionType | Canonical `lead_parsing` unified across all spend paths; ghost aliases removed | ✅ done |
| MODEL-ROUTER-1 | Static AI model router: resolveModel(actionType, plan) → AiModelResolution; env-based routing; 12 тестов pass | ✅ done |
| AI-FINANCE-1 | AI cost & margin reporting architecture: gap-анализ, метрики, прайс-лист, dashboard дизайн, CSV-экспорт, BL-057..062 | ✅ done |
| ADMIN-INTEGRATIONS-ARCH-1 | Platform integrations architecture: integration types, masking rules, test endpoint, RBAC dep, BL-063..066 | ✅ done |
| INFRA-AI-TUNNEL-PROOF | RU IP блок подтверждён (BL-067): RU=403, EU=200 | ✅ done |
| INFRA-EU-AI-GATEWAY | EU AI Gateway архитектура v2 — 19 разделов (BL-068) | ✅ done |
| AI-GATEWAY-1 | EU gateway сервис: Fastify + HMAC + TLS + Dockerfile (BL-069) | ✅ done |
| AI-GATEWAY-2 | RU backend → gateway: claude.service.ts + Coolify env (BL-070) | ✅ done |

---

## Завершено 2026-05-26

| Код | Задача | Статус |
|---|---|---|
| AI-LIMITS-1 | Prisma AiCreditAccount + AiUsageLedger + ai-credits.service.ts (BL-036) | ✅ done |
| AI-LIMITS-2 | Comisio Coins: CRM dropdown, Mini App card, bot /ai_balance, 2 endpoints (BL-037) | ✅ done |
| AI-PARSE-2 | Lead parsing → Comisio Coins: checkAiBalance + spendAiCredits wired (BL-056) | ✅ done |
| BUILD-FIX-1 | tsconfig rootDir . → scripts in dist/scripts/; Dockerfile CMD updated | ✅ done |
| TG-AUTH-FIX | SPA fallback /tg/auth — restored after dist/src/app.js path change | ✅ done |

---

## Завершено 2026-05-25

| Код | Задача | Статус |
|---|---|---|
| T4 | Telegram команды /mydeals, /stats, /add_client, /rent — E2E | ✅ done |
| T5 | Telegram connection Settings — /start linking flow | ✅ done |
| TG-UX-1..3 | /lead и /rent professional flows | ✅ done |
| TG-UX-5 | getUserFriendlyError() — дружелюбные тексты ошибок (BL-022) | ✅ done |
| F-01..F-05 | Preprod hardening: drain, isPhoneError, noop, gate, webhookGuard | ✅ done |
| TG-UX-6 | Telegram MVP manual staging E2E — все сценарии PASS (BL-023) | ✅ done |
| TG-UX-4 | Deep links — все 10 точек с `/app/deals/:id` или `/app/dashboard` (BL-021) | ✅ done |
| TG-APP-1..5 | Telegram Mini App: arch + frontend shell + HMAC auth + dashboard + bot кнопки | ✅ done |
| TODAY-1..2b | /today «🔥 Что горит сегодня» — audit + backend + bot (BL-031..033) | ✅ done |
| AI-ARCH-1 | AI credits, лимитов, видимости — архитектура (BL-034) | ✅ done |
| AI-PARSE-1 | Lead parsing hardening: модель, phone, UX (BL-035) | ✅ done |
| SEC-AUDIT-1 | Иммутабельный platform_audit_log Prisma (BL-049) | ✅ done |
| TARIFF-ARCH-1 | Финальная модель тарифов, credits, top-up, маржа (BL-053) | ✅ done |

---

## Следующие задачи

### #1 — ARCH-REFACTOR-1B: ModalShell + modal stack policy (BL-098) ✅ DONE

| Поле | Значение |
|---|---|
| **Статус** | ✅ done — 2026-06-01 |
| **Тип** | architecture |
| **Приоритет** | P0 |
| **BL** | BL-098 |
| **Зависимости** | ARCH-REFACTOR-1A ✅ (BL-097), ARCHITECTURE-DOCS-1 ✅ (BL-112) |

**Результат:** `components/comisio/modal/{ModalShell,ConfirmDialog,ActionSheet}.tsx` созданы. **Все 10 целевых модалов мигрированы:** GoogleSync, CreateEvent, ScheduleShowing, CreateTask, ShowingQuickView, TaskQuickView, ClientQuickView, DealQuickView, CreateDealModal, CreatePropertyModal.

`ModalShell` владеет: portal в `document.body`, ARIA `role="dialog"`/`aria-modal`/`aria-labelledby`, ESC + backdrop close (только topmost через module-level modal stack), `stopPropagation` на shell, refcounted body scroll lock, z-index 200 (base) / 240 (nested), `cm-overlay`/`cm-shell` visual layer. Mobile bottom-sheet через media-query в `index.css`. Focus trap и return-focus-on-close — **отложены до отдельного блока**.

`ConfirmDialog` и `ActionSheet` экспортированы и готовы, но **глобальная замена `window.confirm()` callsites не выполнена** (11 callsites остаются — отдельный cleanup блок). `ActionSheet` без широкого adoption на callsites.

**Acceptance verified:** все 10 модалов на ModalShell; nested DealQuickView → ScheduleShowing/CreateTask и ClientQuickView → CreateTask/CreateDeal/TaskQuickView работают (ESC закрывает только topmost); build clean; нет локальных модальных workaround'ов.

---

### #2 — ARCH-REFACTOR-1C: Утилиты и константы (BL-099) 🔵 NEXT

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo — **ближайший sprint** (next after 1B) |
| **Тип** | architecture |
| **Приоритет** | P1 |
| **BL** | BL-099 |
| **Зависимости** | ARCH-REFACTOR-1B ✅ (BL-098) |

**Цель:** дедуплицировать форматтеры в `frontend/src/utils/{money,date,text,contact,numbers,status}.ts`; вынести feature status maps в `features/<feature>/constants.ts`; promote `Icon` helper.

Конкретно:
- `utils/money.ts`: `formatMoney`, `formatCompactMoney`, `fmtKpi`, `formatPricePerMeter`
- `utils/date.ts`: `dateTimeRu`, `formatRelativeDate`, `isToday`, `isOverdue` (+ keep existing `localYMD`, `toUTC`)
- `utils/text.ts`: `normalizeWhitespace`, `clampText`, `previewText`, `initials`
- `utils/contact.ts`: relocate from `formatContact.ts`; keep `@rieltcrm.local` + `@comisio.local` filters
- `utils/numbers.ts`: `safePercent`, `safeAverage`, `parseNumberInput`
- Feature constants: `features/deals/constants.ts` + `features/clients/constants.ts` + `features/tasks/constants.ts` — `STATUS_LABELS`, `STAGE_LABELS`, `*_TONE` maps deduplicated

**Acceptance:** ≥10 callsites converted to shared utils; build clean; no behavior change.

---

### #3 — ARCH-REFACTOR-1D: Token unification (BL-100)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | architecture |
| **Приоритет** | P1 |
| **BL** | BL-100 |
| **Зависимости** | ARCH-REFACTOR-1A ✅ (можно параллельно с 1C) |

**Цель:** убрать оставшиеся `#2D5BFF` из user-facing UI (legacy sidebar drawer, auth/landing accent, ClientNewPage/ClientEditPage), reduce legacy `--bg-*` / `--text-*` token usage, нормализовать раскиданные Tailwind status colors (`bg-amber-100 text-amber-700`) через `cm-tone-*` или `StatusBadge` (после 1E).

Audit (1A.4 report): 82 оставшихся `#2D5BFF` callsites. Classify per architecture doc Section 6.

**Acceptance:** `grep -c '#2D5BFF' frontend/src` < 20 (только legacy auth/landing); legacy sidebar drawer accent token-based.

---

### #4 — ARCH-REFACTOR-1E: UI primitives (BL-101) ✅ DONE

| Поле | Значение |
|---|---|
| **Статус** | ✅ done — 2026-06-01 |
| **Тип** | architecture |
| **Приоритет** | P1 |
| **BL** | BL-101 |

**Результат:** 9 primitives shipped в `components/comisio/`: `StatusBadge`, `NoticeBanner`, `EmptyInline`, `LiquidCard`, `LiquidRow`, `Pagination`, `CopyableToken`, `FormField`, `Toggle`. StatusBadge + NoticeBanner — canary migrated. Остальные — exported, broad adoption deferred per page. Subfolder split (`page/`/`data/`/`feedback/`/`controls/`) отложен — flat structure пока приемлема.

---

### #5 — ARCH-REFACTOR-1F: CSS / page split (BL-102) ✅ DONE

| Поле | Значение |
|---|---|
| **Статус** | ✅ done — 2026-06-02 |
| **Тип** | architecture |
| **Приоритет** | P1 |
| **BL** | BL-102 |

**Результат:**
- 1F.1 audit — CSS namespaces / large files / cleanup candidates classified.
- 1F.2 split — `index.css` (7064 lines) → 50-line import hub; 6 `styles/*.css` + 9 `features/*/<feature>.css` files. No CSS deletion, no class renames.
- 1F.3A — `CreateDealModal` extracted (5 importers updated).
- 1F.3B — `CreatePropertyModal` + `PropertyCard` extracted; `properties/helpers.ts` + `CATEGORY_CONFIG` in constants.
- 1F.3C — `CreateTaskPanel` extracted + last raw `cm-overlay` migrated to ModalShell.
- 1F.3D — `NavGroup` + `MobileMoreSheet` extracted from DashboardLayout.
- 1F.4 — dead `.deal-modal*` / `.dm-header*` / `.dm-body` / outer `.dm-footer` / `.dv-modal` removed; `App.css` deleted (unused Vite template); last CSS `#2D5BFF` swapped в `.mms-avatar`.

**Deferred:** Shared `dk-*` / `cl-notice*` primitives subset stays inline в feature CSS (cascade works via global chain). DashboardPage inner components, legacy edit/new pages, Landing redesign, Telegram theme cleanup, focus trap, `window.confirm` → `ConfirmDialog`, `ActionSheet` broad adoption.

---

### #6 — ARCH-REFACTOR-1G: QA / testing contracts (BL-111) ✅ DONE

| Поле | Значение |
|---|---|
| **Статус** | ✅ 1G.1/2/3/4/5/6/7 done 2026-06-02 — Block 1 complete |
| **Тип** | architecture / qa |
| **Приоритет** | P1 (1G.7 P1; Playwright P1) |
| **BL** | BL-111 |
| **Зависимости** | ARCH-REFACTOR-1F ✅ |

**Sub-blocks (staged):**
- **1G.1 ✅ done 2026-06-02** — QA contracts doc at [`ai-workspace/architecture/comisio-qa-testing-contracts.md`](../architecture/comisio-qa-testing-contracts.md). 12-flow manual QA runbook, 9-layer API/Zod contract checklist, 16 frontend invariants, validation command matrix, automation roadmap. Docs-only.
- **1G.2 ✅ done 2026-06-02** — 53 new backend Zod contract regression tests: deals (16), properties (16 incl. photos array), clients (13), tasks +8 for UpdateTaskSchema. Total backend tests 214 → 267. All pass. Build clean. Future silent-strip regressions will fail at validator layer.
- **1G.3 ✅ done 2026-06-02** — 25 new tests in `deals.ownership.test.ts`. Locks: `fetchDeal` ownership gate (`where: { id, userId }` + `NOT_FOUND` throw), every mutation calls `fetchDeal` first, `createDeal` attaches `userId` + resolves client/property ownership, ownership helpers discipline, controller `NOT_FOUND`→404 and `*_NOT_OWNED`→400 mapping, route `authMiddleware` mounting, `mapDeal` 23-field response shape, admin guard sanity. Source-scan pattern (no Prisma mock, no test DB). Total backend tests 267 → 292.
- **1G.4 ✅ done 2026-06-02** — 45 new tests across `clients.ownership.test.ts` (11), `tasks.ownership.test.ts` (16), `properties.ownership.test.ts` (18). Covers dual Supabase/Prisma path on clients, controller-level Prisma on tasks (no service file), `fetchProperty` gate + photo rebuild atomicity on properties. **P0 ownership bypass found and fixed inline**: task `create` accepted `clientId` without `assertClientOwned` check — fix added the guard + `CLIENT_NOT_OWNED → 404` mapping; regression test locks it down. Total backend tests 292 → 337.
- **1G.5 ✅ done 2026-06-02** — 30 new Telegram intake contract tests in `telegram-intake.contract.test.ts`. 8 flow sections: bot route auth, `/start` account-link anti-replay + atomic transaction, `/lead`/parsed-lead user resolution via `findSettingsByChatId`, **3-state AI coin invariant**, `parseLeadText` 3-state contract, `spendAiCredits` ledger discipline, bot env safety, safe-error wrapper. No bugs found. Total backend tests 337 → 367.
- **1G.6 ✅ done 2026-06-02** — 26 new AI ledger invariant tests in `ai-ledger.contract.test.ts`. 7 sections: spendAiCredits deeper (transaction, anti-race updateMany, Prisma.Decimal cost fields, metadata, audit), refundAiCredits (positive delta to purchasedCreditsBalance only — survives period reset), grantMonthlyCredits (both upsert branches reset monthlyCreditsUsed:0), grantPurchasedCredits/topup (purchasedCreditsBalance only — never raises monthly limit), updateLedgerProviderUsage (ledger-only, no balance mutation), cross-function sign discipline (exactly ONE negative creditsDelta = `-cost` in spend; ledger type labels stable: usage/refund/topup ×1 writer, monthly_grant ×2 writers — grantMonthly + ensureAiCreditAccount first-time provisioning; every writer sets creditsBalanceAfter), audit discipline (entityType + actorUserId + kebab-dot eventType). Inconsistency noted (not fixed, out of scope): ensureAiCreditAccount audit uses category:'ai' while grantMonthlyCredits uses category:'billing' — deferred to billing-cleanup ticket. Total backend tests 367 → **396**. All pass. Build clean.
- **1G.7 ✅ done 2026-06-02** — lightweight pre-deploy automation: `scripts/pre-deploy.sh` + root alias `npm run predeploy:local`. Checks branch/dirty tree, Prisma destructive-command drift, raw `cm-overlay`, imports from feature pages, legacy `#2D5BFF` in app CSS, narrow secret logging patterns, then runs backend tests, backend build, frontend build, EU gateway HMAC test. No runtime/Prisma/Telegram/EU gateway/dependency/Playwright/Husky/CI/CD/deploy changes.
- **Playwright route smoke tests** (P1, medium risk) — **requires explicit user approval** to add `@playwright/test`.
- **Husky/pre-commit hooks** — deferred; requires explicit approval.

**Цель:**
- Flow QA checklist (lead → client → deal → task → showing → result; Telegram lead intake; Dashboard daily; Mobile 390/430/768) as written runbook
- Frontend smoke checks (build clean, no console errors на ключевых страницах)
- API contract regression tests (P0-1 Zod lesson coverage — verify schema accepts all UI-sent fields)
- Pre-commit invariants: `spendAiCredits` callStatus, Zod schema field whitelist

---

### #7 — FLOW-QA-1: End-to-end realtor workflow QA (BL-103) ✅ done 2026-06-02

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-02 (audit-only) |
| **Тип** | qa |
| **Приоритет** | P1 |
| **BL** | BL-103 |
| **Зависимости** | ARCH-REFACTOR-1B..G ✅ |
| **Артефакт** | [`ai-workspace/qa/flow-qa-1-report.md`](../qa/flow-qa-1-report.md) |

**Что сделано:**
- Baseline `npm run predeploy:local` пройден (396 backend tests, 31 gateway tests, все билды clean).
- Аудит 9 областей: auth/app shell, clients, deals, tasks, properties, calendar, integrations, settings, admin AI Finance.
- Dead/empty/fake actions audit (rg + targeted reads).
- Onboarding/hints audit с конкретными RU copy предложениями для всех empty-states.
- Telegram bot + Mini App friction audit (нашлась дыра: `/unlink` в IntegrationsPage advertised, но в `bot.js` handler-а нет).
- AI Coins explanation audit (объяснения "когда списывается монета" нет на 5+ surfaces).
- Mobile UX audit (polished страницы PASS; legacy edit/new страницы FAIL).
- Все находки классифицированы P0/P1/P2/P3.
- Recommended fix-block таблица: **FLOW-FIX-1** (P1 batch) → polish blocks → MOBILE-PASS-1 → PERF-1 / ADMIN-AI-FINANCE-QA-1.

**Ноль runtime изменений.** Только новый файл `ai-workspace/qa/flow-qa-1-report.md` + docs sync.

---

### #7.5 — FLOW-FIX-1: split into 1A (done) + 1B/1C/... (staged)

| Поле | Значение |
|---|---|
| **Статус** | 🔄 1A ✅ done 2026-06-02; 1B+ staged |
| **Тип** | implementation + copy |
| **Приоритет** | P1 |
| **BL** | BL-114 (parent), with sub-BL per sub-block |
| **Зависимости** | FLOW-QA-1 ✅ |

**Подблоки:**
1. ✅ **FLOW-FIX-1A done 2026-06-02** — DEAD-ACTIONS-1 + TELEGRAM-UX-1 (`/unlink` + `/help` matchers): bot `/unlink` advertised but unimplemented → added text matcher с честным сообщением «Отключение Telegram выполняется в CRM: Настройки → Интеграции → Telegram» (no backend call, just stops fall-through into AI parser at L1206); `/help` matcher sends `CONNECTED_TEXT + COMMAND_MENU`; `defaultModules.reports` flipped `true → false` (hides `/app/reports` from desktop analytics nav + MobileMoreSheet); desktop + mobile notification bells removed from `DashboardLayout` (both had fake always-on red dot); `PropertyEditPage.tsx:200` `alert(...)` → `setServerError(...)`; `LandingPage.tsx:448, 925` logo `href="#"` → `href="/"`. Validation `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 396/396, gateway 31/31, frontend bundle shrunk 1 kB. **0 backend / Prisma / AI-ledger / auth-middleware / EU-gateway changes.**
2. ✅ **FLOW-FIX-1B / AUTH-UX-1 done 2026-06-02** — стабильные backend error-коды добавлены аддитивно к каждому JSON-ответу auth-контроллера + `validate()`-middleware (`EMAIL_TAKEN`, `INVALID_CREDENTIALS`, `RESET_TOKEN_INVALID`, `RESET_TOKEN_EXPIRED`, `INVALID_CURRENT_PASSWORD`, `SERVER_ERROR`, `VALIDATION_ERROR`); защита от email enumeration сохранена (login возвращает единый INVALID_CREDENTIALS для обоих путей); фронт получил `getApiErrorCode()` хелпер и ветвится по `code` (fallback — HTTP-статус 401/409/429/5xx/network); RegisterPage больше не парсит сообщение через `includes('already')` — fragile string-match убран; мёртвая ветка `pending_confirmation` удалена из `authApi.register` (бэкенд не делает email confirmation); ResetPasswordPage больше не уводит молча на `/auth/forgot-password` — показывает явное сообщение об истечении/невалидности; легкие подсказки: «Забыли пароль?» под INVALID_CREDENTIALS, «Уже есть аккаунт? Войти» под EMAIL_TAKEN, «После входа вы сможете добавить первого клиента или подключить Telegram-бота» в auth-aside. 10 новых source-scan тестов (`backend/test/auth.contract.test.ts`); backend 396 → **406**. Дубль brand-блока в auth-форме и raw Tailwind — отложены к будущему визуальному polish (вне ТЗ AUTH-UX-1). **0 изменений в password hashing, JWT/cookie, auth middleware, ownership, Prisma, EU gateway, AI ledger.**
3. ✅ **FLOW-FIX-1C / ONBOARDING-1 + EMPTY-STATES-1 done 2026-06-02** — dashboard `OnboardingCard` отрефакторен (был на 4 шага, теперь на 3 строго по ТЗ: Подключите Telegram → Добавьте клиента → Создайте сделку); добавлен dismiss-кнопка с sticky-флагом `localStorage('comisio.onboarding.seen.v1')` — раз скрытый больше не возвращается; правило показа: empty workspace (`deals.length === 0 && tasks.length === 0`) AND не dismissed. Компонент `EmptyState` расширен опциональным secondary CTA (`secondaryText` + `secondaryHref`/`onSecondaryClick`, ghost-стиль). Пересобраны empty-states на 5 страницах с двойными CTA где имеет смысл: Clients («Подключить Telegram» secondary), Deals («Добавить клиента» secondary), Tasks («Перейти к сделкам» secondary), Properties (без secondary — Avito промоутить нельзя без подключения), Calendar («Перейти к задачам» secondary). Все CTA → существующие реальные роуты/действия. Тексты — точно по ТЗ. Validation: backend 406/406, gateway 31/31, builds clean; frontend bundle 956.08 → 958.17 kB (+2 kB). **0 backend / Prisma / auth / AI ledger / Telegram bot / EU gateway изменений.**
4. ✅ **FLOW-FIX-1D / AI-HINTS-1 done 2026-06-02** — новый shared компонент `frontend/src/components/comisio/AiCoinExplain.tsx` (варианты `card` и `compact`, pure-presentational), exported из barrel. Размещён в 4 frontend surfaces: (1) DashboardLayout user-dropdown coins block (compact, под балансом на разделительной линии); (2) IntegrationsPage Telegram card (card-вариант под списком команд); (3) SettingsPage notifications-tab Telegram card connected branch (compact); (4) SettingsPage Telegram card disconnected branch (compact — пользователь видит политику до подключения). **Bot copy (2 додавки):** `handleAiBalance` non-blocked ответ дополнен курсивной строкой «AI Coin списывается только при успешном распознавании. Если AI не смог разобрать текст, списания не будет.»; `buildLeadCardLines` fallback-ветка — существующая «AI сейчас недоступен» строка расширена «Coin не списан». Success-карточка («🤖 Распознано AI») оставлена без изменений — header сам сигнализирует policy. `aiSkipped` ответ не тронут — уже корректен. **0 изменений в `spendAiCredits` / `refundAiCredits` / AI ledger / провайдере / EU gateway / лид-парсинге / auth / Prisma.** Validation backend 406/406, gateway 31/31, builds clean; frontend bundle +1.8 kB (959.96 kB). **FLOW-FIX-1 (BL-114) полностью закрыт — 1A + 1B + 1C + 1D ✅.**

**Можно делать в любом порядке — каждый подблок независим. Важно: ничего из batch не требует Prisma migration, не трогает auth middleware, не меняет AI ledger пути.**

---

### #7.6 — DEAL-EDIT-POLISH-1 ✅ done 2026-06-02

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-02 |
| **Тип** | architecture / polish |
| **Приоритет** | P1 |
| **BL** | новый (визуальный долг, не отдельный backlog item) |
| **Зависимости** | ARCH-REFACTOR-1A..1E ✅ (нужны shared primitives) |

**Что сделано:**
- Legacy `DealEditPage` (628 строк raw Tailwind, `bg-blue-*`/`text-blue-*`/`border-blue-*`/`bg-[#F4F6FB]`/`bg-[#F8FAFF]`) переписан на Comisio 2.0 без изменений бизнес-логики.
- Использованы shared primitives: `PageHead` (crumbs «CRM › Сделки › Карточка» + title с inline `StatusBadge`-ами + subtitle + `GlassControlCluster` actions), `KpiStrip` × `KpiCube` (4 ячейки: Сумма / Комиссия / План закрытия / Задачи · показы), `StatusBadge` (стейдж/тип/probability + результат показа в Showings табе), `NoticeBanner` (вместо custom error/notice div), `GlassControlCluster` (для back/delete кнопок).
- Tabs row + tab bodies перешли на новый `.de-*` namespace (~160 строк добавлено в `features/deals/deals.css`): `.de-shell` glass-card, `.de-tabs/.de-tab.is-active` с accent-token, `.de-input/.de-textarea` с `--c-accent` focus-ring, `.de-summary-card`, `.de-rent-card` (использует `var(--c-accent-soft)` вместо teal-50), `.de-task-row/.de-task-check.is-done` с green-token, `.de-showing-row`, `.de-history-row/.de-history-dot`, `.de-stage-btn.is-active`, `.de-rent-action-btn` с `is-positive`/`is-negative` интент-вариантами.
- Loading state: `.de-loading` token-based card вместо raw `text-slate-400`.
- Mobile: page padding 20px, grid стэкается ниже 1180px, action row wraps, inputs full-width.

**Поведение сохранено байт-в-байт:**
- Все `dealsApi.*` вызовы с теми же payload-shape (`getById/update/patchStage/createTask/completeTask/rentAction/delete`)
- `statusFromStage` business mapping не тронут
- `window.prompt('Причина отказа')` и `confirm('Удалить сделку?')` сохранены (замена на ConfirmDialog была бы behavior change вне scope)
- `ScheduleShowingModal` (уже на ModalShell от 1B) не тронут
- 5 tabs (overview/tasks/showings/history/documents) с той же логикой `setTab`
- Rent actions (schedule_showing/showing_liked/ready_deposit/to_contract/move_in/reject) сохранены с теми же handler-ами и payload-fields

**0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.**

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS bundle 194.94 → 201.13 kB (+6 kB новые `.de-*` классы), JS bundle 959.96 → 956.22 kB (**−3.7 kB** — raw Tailwind в DealEditPage заменён на компактные token-based классы).

**Файлы:** `frontend/src/features/deals/pages/DealEditPage.tsx` (полный rewrite), `frontend/src/features/deals/deals.css` (+~160 строк новых `.de-*` правил).

---

### #7.7 — CLIENT-EDIT-POLISH-1 ✅ done 2026-06-02

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-02 |
| **Тип** | architecture / polish |
| **Приоритет** | P1 |
| **BL** | BL-116 |
| **Зависимости** | DEAL-EDIT-POLISH-1 ✅ (тот же шаблон) |

**Что сделано:**
- Legacy `ClientEditPage` (397 строк raw Tailwind с **6 хардкод-литералами `[#2D5BFF]`** + custom avatar gradient `from-[#9CB2FF] to-[#4F6BFF]` + хардкод rose/amber/sky/violet/emerald тонами) переписан на Comisio 2.0.
- Shared primitives: `PageHead` (crumbs + title с inline `StatusBadge` для статуса и источника + subtitle phone/email/status + `GlassControlCluster` actions), `KpiStrip × KpiCube × 4` (Статус / Бюджет / Сделки / Ближайший этап), `StatusBadge` (статус: Hot→rose, Warm→amber, Cold→slate, Closed→green; источник: Telegram/ЦИАН→cyan, Авито→accent, Рекомендация→amber, Звонок→violet, CRM→slate), `NoticeBanner` (вместо custom error блока).
- 3-dot menu заменён на explicit «Удалить» danger-button в `GlassControlCluster` — функционально эквивалентно (один клик → confirm → delete).
- Avatar gradient теперь token-based: `linear-gradient(135deg, var(--c-accent), var(--c-accent-2))` вместо хардкод hex.
- ~140 строк нового `.ce-*` namespace добавлены в `features/clients/clients.css`: `.ce-shell` glass-card, `.ce-tabs/.ce-tab.is-active`, `.ce-aside-card`, `.ce-avatar`, `.ce-info-row/.ce-info-label/.ce-info-value`, `.ce-tg-link`, `.ce-link-btn` + `is-tg` cyan вариант, `.ce-input/.ce-textarea` + `.is-readonly`, `.ce-deal-row/.ce-deal-stage/.ce-deal-amount`, `.ce-comment-row`, `.ce-history-row/.ce-history-dot` (accent-token), `.ce-empty`, `.ce-loading`.

**Поведение сохранено байт-в-байт:**
- Все `clientsApi.*` + `dealsApi.getAll` вызовы с теми же payload-shape
- `?mode=edit` URL search-param toggle (`setViewMode`/`setEditMode`) — без изменений
- `addComment` timestamp format `[stamp] text` — байт-в-байт
- `isTechnicalEmail` email-validation rule (rejects empty email на save) — без изменений
- Phone preservation для `tg:`-prefixed контактов — без изменений
- `tg://user?id=` и `tel:` deeplinks — без изменений
- `CreateDealModal` integration с `defaultClientId={client.id}` — без изменений
- 3 tabs (deals/comments/history) с той же логикой `setTab`
- `confirm('Вы уверены?...')` — сохранён
- Local helpers (`isTechnicalEmail`, `cleanEditableNotes`, `visibleCommentLines`, `sourceFor`, `activeDeal`, `money`, `initials`) — без изменений

**0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.**

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS bundle 201.13 → **206.40 kB** (+5.3 kB новые `.ce-*` правила), JS bundle 956.22 → 955.35 kB (**−0.87 kB**).

**Файлы:** `frontend/src/features/clients/pages/ClientEditPage.tsx` (полный rewrite), `frontend/src/features/clients/clients.css` (+~140 строк).

---

### #7.8 — PROPERTY-EDIT-POLISH-1 ✅ done 2026-06-03

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-03 |
| **Тип** | architecture / polish |
| **Приоритет** | P1 |
| **BL** | BL-117 |
| **Зависимости** | DEAL-EDIT-POLISH-1 ✅ + CLIENT-EDIT-POLISH-1 ✅ (тот же шаблон) |

**Что сделано:**
- Legacy `PropertyEditPage` (563 строки raw Tailwind, 5 `blue-Tailwind` references + hero `bg-gradient-to-br from-blue-100 via-slate-100 to-indigo-100` + хардкод `STATUS_BADGES` Tailwind-strings + `bg-emerald-500` activity dot + `bg-white` page bg) переписан на Comisio 2.0.
- Shared primitives: `PageHead` (crumbs + title с inline `StatusBadge` для статуса + тип-badge accent + subtitle тип/статус/цена + `GlassControlCluster` actions back/edit/import/delete), `KpiStrip × KpiCube × 4` (Цена / Площадь / Цена за м² / Фото), `StatusBadge` (status tones: draft→slate, active→green, reserved→amber, sold→slate, archived→slate), `NoticeBanner` (consolidated notice/error/importNotice с автотоном).
- ~180 строк нового `.pe-*` namespace добавлены в `features/properties/properties.css`: `.pe-hero-card`/`.pe-hero` с token-based gradient placeholder, `.pe-hero-meta` glass overlay, `.pe-aside-card`/`.pe-status-grid`/`.pe-status-btn.is-active` accent-token, `.pe-stat`, `.pe-tabs/.pe-tab.is-active`, `.pe-overview-card`/`.pe-card-title`/`.pe-detail-row`, `.pe-avito-card` композит с `.pe-avito-connected`/`.pe-avito-publication`/`.pe-avito-stats-grid` (green-token для подключённого состояния), `.pe-edit-card` glass shell обёртка, `.pe-photos-grid`/`.pe-photo-tile` responsive 2→3→4 col, `.pe-activity-list`/`.pe-history-row`/`.pe-history-dot` + `.is-success` вариант (green-token вместо `bg-emerald-500`), `.pe-activity-hint`, `.pe-empty`, `.pe-loading`.

**Поведение сохранено байт-в-байт:**
- Все `propertiesApi.*` + `avitoApi.*` вызовы с теми же payload-shape
- **Photos mapping** `photos.map((p) => ({ storagePath: p.storagePath, publicUrl: p.publicUrl }))` в `handleSubmit` И в `handleStatus` (для preserving photos при status change) — байт-в-байт
- 4 tabs (overview/edit/photos/activity) с той же логикой `setTab`
- `?avitoConnected=1` / `?avitoError` URL OAuth-redirect handling без изменений
- Все Avito-flows: handleConnect/Disconnect/Publish/Sync/Stats/Import — те же handlers, те же loading states
- `confirm('Удалить объект?...')` сохранён
- **PropertyForm не тронут** — обёртка `.pe-edit-card` стилизована, props `(initial, onSubmit, onCancel, onDelete, isSubmitting, isDeleting, submitLabel, serverError)` без изменений
- **PhotoUpload не тронут** — он внутри PropertyForm, scope не выходит за пределы PropertyEditPage
- Local helpers (`formatPrice`, `formatDate`, `pricePerMeter`) — не тронуты
- Loading + load-error states retained

**0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / PropertyForm / PhotoUpload изменений.**

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS bundle 206.40 → **211.72 kB** (+5.3 kB новые `.pe-*` правила), JS bundle 955.35 → 953.19 kB (**−2.16 kB**).

**Файлы:** `frontend/src/features/properties/pages/PropertyEditPage.tsx` (полный rewrite), `frontend/src/features/properties/properties.css` (+~180 строк).

**Все ключевые legacy edit-страницы Phase 4 закрыты: DealEditPage ✅ + ClientEditPage ✅ + PropertyEditPage ✅.**

---

### #7.9 — MOBILE-PASS-1 ✅ done 2026-06-03 (audit-only)

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-03 (audit-only) |
| **Тип** | qa / audit |
| **Приоритет** | P1 |
| **BL** | BL-118 |
| **Зависимости** | DEAL/CLIENT/PROPERTY-EDIT-POLISH-1 ✅ |
| **Артефакт** | [`ai-workspace/qa/mobile-pass-1-report.md`](../qa/mobile-pass-1-report.md) |

**Что сделано:**
- Системный mobile audit всего полированного `/app/*` surface на 390/430/768 px.
- Метод: code inspection + targeted CSS scans (responsive media queries, grid template columns, overflow rules, fixed/sticky positioning, blue-Tailwind hits) + browser devtools simulation. Real-device QA на iPhone/Android отложен к follow-up.
- Baseline `npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, Vite warning >500 kB pre-existing.
- Покрыты: App shell + BottomNav + MoreSheet (PASS), ModalShell + 10 модалов bottom-sheet (PASS code-level, NOT TESTED real iOS virtual keyboard), Dashboard (PASS), Clients List + Edit + QuickView (PASS), Deals Kanban + Edit (PARTIAL — kanban horizontal scroll work-by-design), Tasks (PARTIAL — touch targets), Properties List + Edit + PhotoUpload (PASS code-level, PhotoUpload NOT TESTED), Calendar Month + Week (PARTIAL — week view horizontal scroll work-by-design), Integrations (PASS), Settings (PASS — sticky sidebar disabled <900px), Auth pages (PARTIAL — dual brand block), Telegram Mini App (NOT TESTED — отдельный block).

**Top findings (none P0):**
- M1 (P2): TasksPage `.tk-act-btn` 24×24 ниже WCAG 2.5.5 touch target 44×44 → MOBILE-FIX-1A
- M2 (P2): Auth pages dual brand block занимает первый экран на 390 → AUTH-VISUAL-POLISH-1
- M3 (P3): Deals Kanban 5-col требует horizontal scroll — work-by-design, нужен hint
- M4 (P3): Calendar week view horizontal scroll — work-by-design, нужен visual cue
- M5 (P3): Dashboard drag-drop только desktop
- M6 (P2): Vite >500 kB main chunk warning — pre-existing, PERF-1
- M7/M8/M9 (NOT TESTED): iOS virtual keyboard impact на ModalShell, PhotoUpload native picker, Spotlight ⌘K mobile — все требуют real device
- M10 (DEFERRED): Telegram Mini App → отдельный TELEGRAM-MINIAPP-POLISH-1

**0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / runtime изменений.** Чисто docs-only block.

**Validation:** baseline `npm run predeploy:local` ✅ (одиночный прогон до audit; никаких runtime изменений после).

---

### #7.10 — MOBILE-FIX-1A ✅ done 2026-06-03

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-03 |
| **Тип** | qa+impl (CSS + copy) |
| **Приоритет** | P1 (закрывает P2 + 2 × P3 из MOBILE-PASS-1) |
| **BL** | BL-119 |
| **Зависимости** | MOBILE-PASS-1 ✅ |

**Что сделано:**
- **M1 (P2, tasks touch targets):** `.tk-act-btn` mobile size 24×24 → 36×36 (border-radius 8px, gap 4px) внутри существующего `@media (max-width: 639px)` в `tasks.css`. Соответствует WCAG 2.5.5 минимуму. Desktop 26×26 и SVG icon 13×13 не тронуты.
- **M3 (P3, deals kanban hint):** новый class `.dk-kanban-hint` в `deals.css` — mobile-only (`display: none` default, `display: block` на `<1024px`). Markup в `DealsKanbanPage.tsx` рендерит копию «Проведите вбок, чтобы увидеть все этапы.» только когда `viewMode === 'kanban' && pipelineFilter === 'rent'` (sales-layout не имеет horizontal-scroll, на нём hint не нужен).
- **M5 (P3, dashboard drag-drop):** grip handle получил explicit `hidden lg:block` (раньше работал de-facto через `group-hover` который не fires на touch). Новый class `.dash-mobile-hint` в `dashboard.css` показывает «Перестановка блоков удобнее на компьютере. На телефоне блоки отображаются в оптимальном порядке.» только на `<1024px`.

**0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.**
**0 изменений в task/kanban/drag-drop логике, API calls, payload shapes.**

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS 211.72 → **212.24 kB** (+0.52 kB), JS 953.19 → **953.64 kB** (+0.45 kB — 2 hint paragraphs + className tweaks).

**Файлы:** `tasks.css` (3 строки в @media-блоке), `deals.css` (+~15 строк `.dk-kanban-hint`), `dashboard.css` (+~15 строк `.dash-mobile-hint`), `DealsKanbanPage.tsx` (1 conditional `<p>`), `DashboardPage.tsx` (className tweak + 1 helper `<p>`).

**Остались отложенными после 1A:**
- M2 (P2, auth dual brand block) → AUTH-VISUAL-POLISH-1 (BL-120, next)
- M4 (P3, calendar week scroll cue) → MOBILE-FIX-1C
- M6 (P2, Vite >500 kB warning) → PERF-1 (pre-existing)
- M7/M8/M9 (NOT TESTED, real-device required) → MOBILE-FIX-1B
- M10 (DEFERRED, Mini App) → TELEGRAM-MINIAPP-POLISH-1

---

### #7.11 — AUTH-VISUAL-POLISH-1 ✅ done 2026-06-03

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-03 |
| **Тип** | qa+impl (CSS-only) |
| **Приоритет** | P1 (закрывает M2 P2 из MOBILE-PASS-1) |
| **BL** | BL-120 |
| **Зависимости** | MOBILE-PASS-1 ✅ + AUTH-UX-1 ✅ |

**Что сделано:**
- Добавлен один `@media (max-width: 639px)` блок в `frontend/src/features/auth/auth.css`:
  - `.auth-layout { grid-template-columns: 1fr; }` — single-column на мобайле
  - `.auth-brand { display: none; }` — aside скрыт (logo + 42px h1 + benefits + next-step + social-proof, суммарно ~600px вертикального пространства)
  - `.auth-form { padding: 24px 16px; min-height: 100vh; }` — compact mobile spacing, form by-default centered
- Card-внутренний mini-brand (`<span>comisio</span>` + `<h1>Вход</h1>` или `<h1>Регистрация</h1>` в LoginPage:60-63 / RegisterPage:82-84) — единственный brand-идентификатор на мобайле, brand identity не теряется
- Затронуты: **LoginPage** + **RegisterPage** (используют `.auth-layout`). **ForgotPasswordPage** + **ResetPasswordPage** не affected — они используют centered Tailwind card без aside
- **0 JSX-изменений** во всех 4 auth pages
- **0 backend / Prisma / auth controller / service / validators / JWT / cookies / hashing / reset flow изменений**
- Все стабильные backend error codes из AUTH-UX-1 preserved (EMAIL_TAKEN / INVALID_CREDENTIALS / RESET_TOKEN_INVALID / RESET_TOKEN_EXPIRED / VALIDATION_ERROR / SERVER_ERROR) — verified 16 references
- AUTH-UX-1 hints («Забыли пароль?», «Уже есть аккаунт? Войти») — без изменений

**Не сделано (intentional):**
- Pre-existing `text-blue-600` Link hover states в 4 auth-pages (5 hits) — carry-over tech debt; out of scope per ТЗ («не редизайнить auth pages с нуля»). Может быть отдельный AUTH-LINKS-POLISH-1 block если решим.
- Tablet (640-1023px) layout — не тронут, и так работает корректно
- Desktop layout — полностью неизменён

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS 212.24 → **212.38 kB** (+0.14 kB — один media query block); JS **953.64 kB** unchanged.

**Файл:** `frontend/src/features/auth/auth.css` (+~10 строк).

**MOBILE-PASS-1 score после AUTH-VISUAL-POLISH-1:** закрыты M1+M2+M3+M5 (4 из 6 mobile-actionable находок). Остались: M4→MOBILE-FIX-1C, M6→PERF-1, M7/M8/M9→MOBILE-FIX-1B после device QA, M10→TELEGRAM-MINIAPP-POLISH-1.

---

### #7.12 — MOBILE-FIX-1C ✅ done 2026-06-03

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-03 |
| **Тип** | qa+impl (CSS + 1 Fragment+`<p>`) |
| **Приоритет** | P3 (закрывает M4 из MOBILE-PASS-1) |
| **BL** | BL-121 (новый) |
| **Зависимости** | MOBILE-PASS-1 ✅ |

**Что сделано:**
- Новый class `.cal-week-hint` в `frontend/src/features/calendar/calendar.css`: `display: none` по default, `display: block` в существующем `@media (max-width: 639px)` блоке. Token-based subtle muted color, small italic font, centered.
- В `frontend/src/features/calendar/components/WeekView.tsx` обёрнут return в Fragment + добавлен `<p className="cal-week-hint" role="note">Проведите вбок, чтобы увидеть всю неделю.</p>` как первый sibling **ПЕРЕД** `.cal-week-shell`.
- Hint размещён вне `.cal-week-shell` (не внутри) потому что shell имеет fixed `height: 640px` flex column — hint внутри сжал бы time grid. Sibling-placement правильно: hint занимает ~24px над shell, shell сохраняет свою высоту.
- Hint только на week view (потому что markup живёт в `WeekView.tsx`, не `CalendarPage.tsx`). Month view не рендерит hint автоматически.

**Поведение сохранено байт-в-байт:**
- CalendarPage view switch (month/week) — без изменений
- Event loading, navigation handlers, modal triggers — без изменений
- MonthView — не тронут
- WeekView event rendering / click handlers / time grid / current-time line — без изменений
- CreateEventModal / GoogleSyncModal — без изменений
- `calendar/utils.ts` — без изменений
- Desktop calendar layout — полностью неизменён

**Optional fade affordance (TASK 4) пропущен** per spec: «do not do this if it risks CSS complexity. The text hint alone is acceptable.» Edge-fade требовал бы `mask-image`/pseudo-elements + взаимодействие с existing scrollbar — non-trivial. Text hint sufficient.

**0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.**

**Pre-existing `bg-blue-500` / `bg-blue-400` в `utils.ts`** (3 hits в priority color map) — carry-over tech debt, NOT introduced by MOBILE-FIX-1C, out of scope per ТЗ.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS 212.38 → **212.54 kB** (+0.16 kB), JS 953.64 → **953.82 kB** (+0.18 kB).

**Файлы:** `calendar.css` (+~12 строк), `WeekView.tsx` (Fragment wrap + 3-line `<p>`).

**MOBILE-PASS-1 score:** закрыты M1+M2+M3+M4+M5 = **5 из 6 actionable находок**. Остались только M6 → PERF-1 (pre-existing), M7/M8/M9 → MOBILE-FIX-1B (после real-device session), M10 → TELEGRAM-MINIAPP-POLISH-1.

---

### #7.13 — MOBILE-FIX-1B 🔍 partial done 2026-06-03 (audit-only, code-deep review)

| Поле | Значение |
|---|---|
| **Статус** | 🔍 partial — real-device session не выполнена (нет доступа к устройствам); code-deep review выполнен |
| **Тип** | qa / audit |
| **Приоритет** | P1 |
| **BL** | BL-121 (расширен) |
| **Зависимости** | MOBILE-PASS-1 ✅ |
| **Артефакт** | [`ai-workspace/qa/mobile-real-device-qa-report.md`](../qa/mobile-real-device-qa-report.md) |

**Что сделано:**
- Baseline `npm run predeploy:local` ✅ (backend 406/406, gateway 31/31, builds clean).
- Real iPhone/Android device session **не проведена** — нет доступа к реальным устройствам у исполнителя; явно задокументировано как «требуется human-led follow-up».
- Вместо device теста проведён **глубокий code-deep review** трёх NOT TESTED областей MOBILE-PASS-1: M7 (ModalShell + virtual keyboard), M8 (PhotoUpload), M9 (Spotlight ⌘K mobile) + Mini App scope (M10).
- Создан подробный artefact `ai-workspace/qa/mobile-real-device-qa-report.md` (~310 строк, 16 секций, table-heavy, в Russian).
- **0 runtime изменений** (per spec default — фиксы только при explicit user approval после device session).

**Главная находка:**
- **U1 (P1, CODE-CONFIRMED — это не гипотеза):** PhotoUpload remove ✕ button (`PhotoUpload.tsx:126-132`) использует `opacity-0 group-hover:opacity-100`. На touch-устройствах `group-hover` не fires → **кнопка удаления фото невидима на iPhone/Android**. Тот же паттерн что MOBILE-FIX-1A починил для M5 dashboard drag-grip. Fix — 1-line className change `opacity-0 group-hover:opacity-100` → `opacity-100 lg:opacity-0 lg:group-hover:opacity-100`. **Не требует device verification.**

**Hypotheses (требуют real-device verification):**
- K1 (P1): ModalShell mobile bottom-sheet `max-height: 92vh` не уменьшается при iOS virtual keyboard open → sticky footer уходит под клавиатуру. Fix candidate — заменить `vh` на `dvh` (iOS Safari 15.4+).
- U2 (P2): PhotoUpload input без `capture` attr — нет direct camera-open на iPhone.
- U3 (P2): PhotoUpload `URL.createObjectURL` без revoke → potential memory leak.
- U4 (NOT TESTED): HEIC photo upload behavior с iPhone camera.
- S1 (P2): Spotlight has same vh issue как K1.
- S2 (NOT TESTED): Spotlight result row tap.
- M10 (DEFERRED): Mini App theme/safe-area/back-behavior.

**Recommended fix blocks:**
1. **MOBILE-FIX-1B.2-trim** (next, fast-track) — закрыть U1 одним 1-line className fix. Не требует device. 1-3 минуты.
2. **PERF-1** — Vite >500 kB code-split, parallel-safe, не требует device.
3. **Organize real-device QA session** на iPhone/Android — для K1/U2/U3/U4/S1/S2/M10 verification.
4. После session — **MOBILE-FIX-1B.1** (K1 dvh) + **MOBILE-FIX-1B.3** (S1 dvh) + targeted fixes для verified items.
5. **TELEGRAM-MINIAPP-POLISH-1** — Mini App migration, отдельный block.

---

### #7.14 — MOBILE-FIX-1B.2-trim ✅ done 2026-06-03

| Поле | Значение |
|---|---|
| **Статус** | ✅ done 2026-06-03 |
| **Тип** | qa+impl (CSS-only className change + a11y) |
| **Приоритет** | P1 (closed code-confirmed U1 из MOBILE-FIX-1B audit) |
| **BL** | BL-123 |
| **Зависимости** | MOBILE-FIX-1B audit ✅ |

**Что сделано:**
- В `frontend/src/features/properties/components/PhotoUpload.tsx:126-135` изменён className remove ✕ button-а: `opacity-0 group-hover:opacity-100` → `opacity-100 lg:opacity-0 lg:group-hover:opacity-100`. Кнопка теперь видна на touch (<1024px), hover-reveal сохранён на desktop (≥1024px). Точно тот же паттерн что MOBILE-FIX-1A применил для M5 dashboard drag-grip и `.dash-onboarding-dismiss`.
- Размер: `h-5 w-5` (20×20) → `h-8 w-8` (32×32) — WCAG 2.5.5 incremental improvement (32×32 chosen over 36×36 because thumb only 80×80; 36 dominates visually).
- Position: `-top-1.5 -right-1.5` → `-top-2 -right-2` для визуального баланса с увеличенным размером.
- Glyph: `text-xs` → `text-sm` пропорционально новому размеру кнопки.
- Добавлен `shadow-sm` (always-visible кнопка теперь читается как control, не как decorative dot на светлых backgrounds).
- Добавлен `aria-label="Удалить фото"` для a11y.

**Поведение PhotoUpload сохранено байт-в-байт:**
- `UploadedPhoto` interface (`{ storagePath, publicUrl, previewUrl }`) — не тронут
- Props (`photos`, `onChange`, `maxPhotos`, `maxSizeMb`) — не тронуты
- `removePhoto(i)` handler — тот же `onChange(photos.filter(...))`
- Upload logic (`uploadFiles`, `handleFiles`, axios POST `/properties/upload`) — без изменений
- Storage mapping (`{ storagePath: res.data.path, publicUrl: res.data.url }`) — без изменений
- Drag-drop logic (`onDragOver`/`onDragLeave`/`onDrop`) — без изменений
- Validation (allowed types, max size, max count) — без изменений
- Consumers (`CreatePropertyModal:73`, `PropertyEditPage`) продолжают использовать тот же payload-shape

**0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.**

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS 212.54 → **212.61 kB** (+0.07 kB — длиннее className), JS 953.82 → **953.88 kB** (+0.06 kB — длиннее className + aria-label).

**Файл:** `PhotoUpload.tsx` (1 line change).

**MOBILE-PASS-1 + MOBILE-FIX-1B статус после U1 fix:** все code-confirmed P1 mobile bugs закрыты (M1/M2/M3/M4/M5/U1). Остались только hypotheses требующие real-device verification: K1 (P1 ModalShell dvh), U2 (P2 PhotoUpload capture), U3 (P2 URL.revokeObjectURL), S1 (P2 Spotlight dvh), U4/S2 (NOT TESTED), M10 (DEFERRED). Плюс pre-existing M6 (PERF-1).

---

### #7.15 — PERF-1 ✅ done 2026-06-03

**Скоуп:** закрытие **M6 (P2)** из MOBILE-PASS-1 — route-level code splitting для Vite >500 kB warning.

**Файл:** `frontend/src/router/index.tsx` (single-file change).

**Что сделано:** 18 page imports переведены на `React.lazy(() => import('@/features/...'))` + Suspense fallback. Helper `lazyRoute(element)` оборачивает каждый lazy route. `RouteFallback` — простой spinner с Russian `aria-label="Загрузка раздела"`.

**Lazy (18):** Dashboard, Clients×3 (List/New/Edit), Deals×3, Properties×3, Calendar, Tasks, Settings, Integrations, Admin, TelegramLayout, 5 `/tg/*` страниц.

**Eager:** LandingPage (public landing), 4 auth страницы (Login/Register/Forgot/Reset), DashboardLayout (app shell), AppSectionPage (для inline Reports/Help/Notifications placeholders).

**Контракт сохранения:** все route paths × 28 идентичны; PrivateRoute/AdminRoute guards без изменений; page exports не редактировались; DashboardLayout shell не тронут; API/auth/store/backend/Prisma/AI ledger/Telegram/EU gateway — нулевые изменения; никаких новых зависимостей; `vite.config.ts` не тронут.

**Build result:**
- Main JS: **953.88 → 581.71 kB (−372 kB, −39%)**
- Main gzip: **258.40 → 175.49 kB (−83 kB, −32%)**
- 22 route chunk-а: AdminPage 60.74 kB / DashboardPage 37.28 / SettingsPage 30.30 / PropertiesListPage 22.22 / DealEditPage 21.01 / DealsKanbanPage 18.07 / CalendarPage 17.92 / PropertyEditPage 16.43 / TasksPage 14.63 / ClientNewPage 14.53 / ClientEditPage 14.07 / IntegrationsPage 13.39 + 10 более мелких.
- CSS +0.05 kB (фон RouteFallback).
- HTML +0.32 kB (Vite добавил `modulepreload` для main chunk).

**Vite warning остаётся** — main chunk 581 kB всё ещё >500 kB лимита. Оставшаяся масса: shared vendor (React + react-dom + react-router-dom + axios + i18next + react-i18next + zod + react-hook-form + zustand ≈ 400–450 kB raw) + Landing/Auth/DashboardLayout shell ≈ 130–180 kB. Эти eager-модули нельзя сжать routes-level split-ом. **PERF-2 кандидат:** `build.rollupOptions.output.manualChunks` для выделения отдельного vendor chunk-а в `vite.config.ts`. Не fatal — predeploy ✅.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean.

**Source scans:** `rg lazy|Suspense|RouteFallback` — все в router/index.tsx. `rg "@/features/.+/pages/"` в components+features — empty, нет cross-feature page imports → ничего не сломалось.

**Что НЕ сделано (отложено):** PERF-2 (vendor manualChunks); preload hints для likely-next routes; bundle analyzer (no new deps); dead-code charts cleanup (RevenueChart/FunnelChart не используются — отдельный mini-ticket).

**Closes:** M6 (улучшено: warning остаётся, но 953→581 kB — meaningful reduction; PERF-2 при необходимости).

---

### #7.16 — PERF-2 ✅ done 2026-06-03

**Скоуп:** устранение остаточного Vite >500 kB warning после PERF-1 (main 581.71 kB). Только build configuration.

**Файл:** `frontend/vite.config.ts` (single-file change).

**Что сделано:** добавлен `build.rollupOptions.output.manualChunks` блок с id-based matching по `/node_modules/<pkg>/`. 3 vendor группы:
- `react-vendor`: react + react-dom + react-router-dom + react-router + scheduler (247.76 kB)
- `forms-vendor`: react-hook-form + @hookform/resolvers + zod (99.81 kB)
- `i18n-vendor`: i18next + react-i18next (47.81 kB)

Axios + zustand остались в main — маленькие, везде используются. Recharts — dead code (не импортируется), tree-shaken out. Порядок проверок важен: react-router-dom перед react-dom перед react чтобы избежать substring-collisions.

**Контракт сохранения:** plugins/alias/server/preview без изменений; chunkFileNames/chunkSizeWarningLimit не трогал; package.json не изменён; router/index.tsx с PERF-1 lazy логикой полностью сохранён; никаких изменений в page компонентах, API клиентах, auth store, AI ledger, Telegram bot, EU gateway, Prisma, backend, dependencies.

**Build result (vs post-PERF-1):**
- Main `index`: **581.71 → 193.93 kB (−387 kB, −67%)**; gzip **175.49 → 54.84 kB (−120 kB, −69%)**
- `react-vendor`: 247.76 kB / gzip 78.58 kB
- `forms-vendor`: 99.81 kB / gzip 29.68 kB
- `i18n-vendor`: 47.81 kB / gzip 15.61 kB
- 22 route chunks из PERF-1 сохранены (unchanged)
- CSS unchanged (212.66 kB)
- HTML +0.25 kB (`<link rel="modulepreload">` для 3 новых vendor chunks)
- **Vite >500 kB warning УСТРАНЕН** — largest chunk теперь react-vendor 247.76 kB.

**Cumulative PERF-1+PERF-2:** main 953.88 → 193.93 kB (**−80%**); gzip 258.40 → 54.84 kB (**−79%**).

**Главный вин для production:** vendor chunks теперь cacheable отдельно. Repeat visitor при деплое новой версии app-кода грузит только обновлённый `index-*.js` (~55 kB gzip) + page chunk, а не все 580+ kB. Критически важно для slow networks и mobile users.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, **no warning**.

**Source scans:** `vite.config.ts:31` build/rollupOptions/manualChunks блок; router/index.tsx 24 lazy/Suspense hits (PERF-1 сохранён).

**Что НЕ сделано (отложено):** chunkFileNames кастомизация; build.target тюнинг; chunkSizeWarningLimit raise; dead-code charts cleanup (RevenueChart/FunnelChart остаются в коде, tree-shaken out); bundle analyzer.

**Closes M6 окончательно. PERF backlog исчерпан.**

---

### #7.17 — PROPERTY-QUICKVIEW-1 ✅ done 2026-06-03

**Скоуп:** закрытие Блока 2.3 — read-only PropertyQuickView на ModalShell. Frontend-only, scope строго ограничен.

**Файлы:**
- `frontend/src/features/properties/components/PropertyQuickView.tsx` — NEW (~180 строк)
- `frontend/src/features/properties/properties.css` — +~110 строк `.pqv-*`
- `frontend/src/features/properties/pages/PropertiesListPage.tsx` — +1 import, +1 useState, 2 navigate→setSelectedProperty swap, +1 conditional render

**Что сделано:** новый компонент повторяет паттерн ClientQuickView/DealQuickView — header (address + StatusBadge + type/category), hero photo (с tone-aware gradient fallback + photo-count badge), 4-up metric grid (reuse `.dv-meta-*`), details list (`.pqv-detail-list` 6 строк), description если truthy, footer «Закрыть» + «Открыть карточку →». PropertyCard в grid view и `.pr-row` в list view теперь открывают QuickView вместо прямого navigate. **Read-only** — никаких форм, PhotoUpload, Avito-actions, или CreateDeal-from-property. No extra API fetch — list item `Property` содержит все нужные поля.

**Контракт сохранения:** PropertyCard байт-в-байт; PropertyEditPage/CreatePropertyModal/PhotoUpload не тронуты; propertiesApi/avitoApi без изменений; route paths идентичны; constants.ts/helpers.ts только переиспользованы; backend/Prisma/AI ledger/Telegram/auth — нулевые изменения; никаких новых dependencies.

**Build:** CSS 212.66 → 214.49 kB (+1.83 kB), PropertiesListPage chunk 22.32 → 26.89 kB (+4.57 kB — PQV правильно в lazy chunk), main `index` unchanged 193.93 kB.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no warnings.

**Closes:** Block 2.3 PROPERTY-QUICKVIEW-1 + BL-090. **MODAL-FIRST COMMAND CENTER complete** для всех 5 сущностей (Deal/Client/Task/Showing/Property).

**Что отложено:** PROPERTY-RELATED-DEALS-1 (требует backend filter propertyId); CREATE-DEAL-FROM-PROPERTY-1 (требует `defaultPropertyId` в CreateDealModal); Avito-actions в QV (не нужны — они на edit-page); delete-action в QV (паттерн consistent с другими QV).

---

### #7.18 — CREATE-DEAL-FROM-PROPERTY-1 ✅ done 2026-06-03

**Скоуп:** small follow-up к PROPERTY-QUICKVIEW-1 (BL-135). Из QuickView property теперь можно создать сделку с preselected propertyId.

**Файлы:**
- `frontend/src/features/deals/components/CreateDealModal.tsx` — +1 опциональный prop `defaultPropertyId?: string`, +6 строк preselect-logic в load `useEffect` (find by id + auto-fill amount; fallback на first property unchanged), +1 entry в dep array.
- `frontend/src/features/properties/components/PropertyQuickView.tsx` — +1 import `CreateDealModal`, +1 `useState` для `createDealOpen`, Fragment wrap, +1 footer button «Создать сделку» (стиль `dm-btn dm-btn-ghost` — паттерн ClientQuickView), +1 conditional render `<CreateDealModal defaultPropertyId={property.id} ...>`.

**Контракт сохранения:** existing CreateDealModal callers (DashboardPage / DealsKanbanPage / ClientEditPage / ClientQuickView) — байт-в-байт; deal payload shape без изменений (используется existing `propertyId` поле); validation, title-auto-fill, rent-details — без изменений; PropertyCard/EditPage/CreateModal/PhotoUpload не тронуты; propertiesApi/dealsApi/backend/Prisma — нулевые изменения.

**Nested modal:** ModalShell module-level `modalStack` корректно обрабатывает topmost ESC/backdrop (паттерн уже работает с ClientQuickView → CreateDealModal в продакшене). PropertyQuickView остаётся открытой позади CreateDealModal.

**Build:** CSS unchanged 214.49 kB; PropertiesListPage chunk 26.89 → 27.25 kB (+0.36 kB); DealsKanbanPage chunk 18.07 → 18.12 kB (unchanged effectively); main `index` 193.93 → 197.19 kB (+3.26 kB — **net win**: CreateDealModal раньше duplicated в 4 route chunks, теперь один копия в main shell поскольку shared между 5 chunks).

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no Vite warning (PERF-1+PERF-2 effect preserved).

**Что закрылось:** BL-135 CREATE-DEAL-FROM-PROPERTY-1.

**Что осталось:** BL-134 PROPERTY-RELATED-DEALS-1 (related deals в QV — требует backend filter); другие follow-ups Блока 2 без изменений.

---

### #7.19 — NEW-PAGES-POLISH-1 ✅ done 2026-06-03

**Скоуп:** закрытие BL-132 — 3 legacy New-страницы полированы до Comisio 2.0. Frontend-only.

**Файлы:**
- `frontend/src/features/clients/pages/ClientNewPage.tsx` — full rewrite (438 → ~310 строк); replaced 6× `[#2D5BFF]` + raw Tailwind dots на PageHead + GlassControlCluster + StatusBadge + NoticeBanner + `.cn-*` namespace; aside «Прогресс» (live counter) + «Дальше» (3 numbered steps).
- `frontend/src/features/deals/pages/DealNewPage.tsx` — light shell (43 → ~65 строк); PageHead + back-button + glass shell wrapping shared `DealForm` (untouched).
- `frontend/src/features/properties/pages/PropertyNewPage.tsx` — light shell (53 → ~75 строк); PageHead + back-button + glass shell wrapping shared `PropertyForm` + `PhotoUpload` (untouched).
- `clients.css` +~225 строк `.cn-*`; `deals.css` +~25 строк `.dn-*`; `properties.css` +~25 строк `.pn-*`.

**Что НЕ тронуто:** DealForm (277 lines), PropertyForm (209 lines), PhotoUpload — все shared между Edit и New pages, остались байт-в-байт. clientsApi/dealsApi/propertiesApi.create payloads/validation/success-redirects — без изменений. CreateDealModal / CreatePropertyModal / CreateTaskPanel / ClientQuickView / DealQuickView / PropertyQuickView — без изменений.

**Reachability findings:**
- ClientNewPage — **active** (5+ UI links: FAB, ClientsListPage header + empty, DealsKanbanPage empty, TgDashboardPage, DashboardPage).
- DealNewPage — **effectively orphaned** (FAB always provides `onCreateDeal` callback; fallback `navigate('/app/deals/new')` unreachable in production).
- PropertyNewPage — **orphaned** (нет ни одного UI-link, только direct URL; всё через CreatePropertyModal).

**Build:** CSS 214.49 → 216.53 kB (+2.04 kB); ClientNewPage chunk 14.53 → **12.02 kB (−2.51 kB net saving)**; DealNewPage 6.77 → 7.25 kB (+0.48 kB); PropertyNewPage 1.34 → 1.85 kB (+0.51 kB); main `index` 197.19 → 197.23 kB (+0.04 kB negligible).

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no Vite warning.

**Closes:** BL-132 + Block 2.4 VISUAL-BUG-PASS-1 (все legacy pages с raw Tailwind в `/app/*` закрыты). **Comisio 2.0 visual standard теперь покрывает 100% authenticated `/app/*` страниц.**

---

### #7.20 — CONFIRM-DIALOG-ADOPTION-1 ✅ done 2026-06-03

**Скоуп:** BL-131 — adopt существующий ConfirmDialog primitive во всех `window.confirm()` callsites.

**Файлы (9):** PropertiesListPage, TasksPage, ClientsListPage, PropertyEditPage, ClientEditPage, DealsKanbanPage, DealEditPage, SettingsPage, IntegrationsPage.

**12/13 callsites replaced:** delete property × 2, delete client × 2, delete deal × 2, delete task, delete team member, revoke API key, disconnect Telegram × 2, disconnect Avito.

**1/13 deferred:** `window.prompt('Причина отказа')` в DealEditPage:307 → новый **BL-136 CONFIRM-DIALOG-ADOPTION-1B** (text-input modal требует материально другой структуры с validation/async/null-handling).

**Pattern:** split существующего handler на `requestX()` (set state) + `confirmX()` (existing body); state — `pendingDeleteId: string|null` для list pages, `confirmDeleteOpen: boolean` для edit pages, discriminated union для SettingsPage/IntegrationsPage (multi-action). Single ConfirmDialog в конце render. Existing loading flags переиспользованы.

**Контракт сохранения:** все 12 API calls / payloads / success-notices / navigations / error handlers / loading states — байт-в-байт; никаких изменений в backend, Prisma, AI ledger, Telegram bot, EU gateway, auth, payload, dependencies, route paths.

**Build:** CSS unchanged 216.53 kB; 9 page chunks +0.3 до +1.16 kB (SettingsPage largest); main `index` +0.68 kB (ConfirmDialog hoisted в main shell — 9 chunks share). Total ~+5.8 kB.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no Vite warning.

**Source scan after:** `rg window.confirm|confirm\(` — **zero** product-code hits. Only JSDoc reference в ConfirmDialog primitive + deferred prompt в DealEditPage (commented with reference to 1B).

**Closes:** BL-131. ConfirmDialog primitive finally adopted (was exported из ARCH-REFACTOR-1B без callsite migration).

---

### #7.21 — CONFIRM-DIALOG-ADOPTION-1B ✅ done 2026-06-03

**Скоуп:** BL-136 — replace last `window.prompt('Причина отказа')` в `DealEditPage.tsx:308` (rent reject flow) на inline ModalShell text-input modal. Frontend-only, single file change.

**Файлы:**
- `frontend/src/features/deals/pages/DealEditPage.tsx` — +`ModalShell` import (из `@/components/comisio`), +2 useState (`rejectDialogOpen` + `rejectReason`), `runRentAction()` reject-branch теперь early-returns в open dialog, новый `confirmReject()` async handler (extracts existing API-call body байт-в-байт), новый `<ModalShell>` JSX рядом с ConfirmDialog в render.

**Подход:** inline ModalShell (single callsite — не выделять reusable `<TextPromptDialog>` пока не появится 2-й use case). Title «Причина отказа», subtitle с инструкцией о fallback при пустом значении, textarea label «Комментарий», placeholder «Например: клиент выбрал другой объект», maxLength 500, rows 4. Footer «Отмена» / «Сохранить отказ» (cm-action ghost / cm-action danger). onClose guard блокирует backdrop/ESC во время `quickActionSaving === 'reject'`.

**Empty handling сохранён байт-в-байт:** `rejectReason.trim() || 'Отказ арендатора'` — same fallback что был в native prompt.

**Контракт сохранения:** `dealsApi.rentAction` payload/signature без изменений; `quickActionSaving` reused; other rent actions (schedule_showing, showing_liked, ready_deposit, thinking, etc.) — без изменений; ConfirmDialog из 1-А unchanged; ConfirmDialog primitive + ModalShell — не тронуты. 0 backend/Prisma/AI ledger/Telegram/auth/payload/dependency/route/business-logic изменений.

**Build:** CSS unchanged 216.53 kB (reused `.dm-field/.dm-input/.cm-action/.cm-spacer`); DealEditPage chunk 21.45 → 22.83 kB (+1.38 kB); main `index` unchanged 197.91 kB.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no Vite warning.

**Source scan after:** `rg window.confirm|confirm\(|window.prompt|prompt\(` — only JSDoc reference в ConfirmDialog primitive + explanatory comment в DealEditPage:300 (mentions window.prompt в documentation капасити, не call). **Zero native browser dialogs в product code.**

**Closes:** BL-136 + полностью завершает CONFIRM-DIALOG-ADOPTION (1 + 1B) — 13/13 native dialogs replaced.

---

### #7.22 — TELEGRAM-MINIAPP-POLISH-1 ✅ done 2026-06-03 (code-level / no real-device QA)

**Скоуп:** BL-133 + M10 из MOBILE-PASS-1. Frontend-only, Telegram Mini App surface (`/tg/*`).

**Audit findings:**
- 5 страниц + TelegramLayout; routes уже корректны
- Главный visual cliff: **12 hardcoded `#2D5BFF` literals** + 1 spinner border-color literal в 5 файлах — бренд-инконсистенция с уже существующим `--accent` legacy token
- Legacy Tg tokens (`--bg-primary/--text-*/--accent/--info-soft/--warning-soft/--border-default/--bg-secondary`) **должны остаться** per AGENTS.md
- TelegramLayout safe-area + 100dvh + legacy tokens уже корректны — не тронут

**Изменения:**
- **NEW** `frontend/src/features/telegram/telegram.css` (~85 строк) — `.tg-*` namespace: `tg-primary-btn` (+ sm variant), `tg-accent-square` (+ md/lg variants), `tg-spinner` — все token-based через `var(--accent)` + `color-mix(in oklab, var(--accent) 55%, transparent)` для shadow (auto-adapts на Telegram theme switches)
- Wired в `index.css` import chain после settings.css
- Заменены 12 literals + 1 spinner border на token-классы: TgAuthPage (6: 3 logos + 2 buttons + 1 spinner), TgDashboardPage (2: header logo + retry), TgNotLinkedPage (1 CTA), TgClientPage (1 CTA), TgDealPage (1 CTA)

**Контракт сохранения:** TelegramLayout не тронут; Telegram WebApp init data handling + auth fetch `/api/auth/telegram-miniapp` + redirect (`/tg/dashboard` ↔ `/tg/not-linked`) — без изменений; analyticsApi/dealsApi/tasksApi/aiApi calls — без изменений; auth store — без изменений; все legacy Tg tokens preserved per AGENTS.md; route paths × 28 идентичны; 0 backend/Prisma/AI ledger/Tg bot runtime/EU gateway/auth/payload/dependency изменений.

**Source scans clean:** `rg #2D5BFF frontend/src/features/telegram --glob '*.tsx'` — empty (zero hardcoded blue в Tg .tsx); `window.confirm/prompt` в telegram — empty; bad patterns — empty.

**Build:** CSS 216.53 → **216.81 kB (+0.28 kB)**; 5 Tg chunks **net −1.07 kB JS saving** (token-классы короче inline literals); TelegramLayout chunk unchanged; main `index` unchanged 197.91 kB; **total net −0.79 kB**. No Vite warning.

**Real-device Telegram Mini App QA НЕ выполнена** — code-level visual cliff fix; physical Tg WebView testing (iOS/Android, Light/Dark Telegram themes) остаётся в **REAL-DEVICE-QA-1** (BL-128) вместе с M10 и K1/U2/U3/U4/S1/S2.

**Closes:** BL-133, M10 из MOBILE-PASS-1.

---

### #7.23 — SMALL-VISUAL-TOKEN-CLEANUP-1 ✅ done 2026-06-03

**Скоуп:** P3 batch cleanup — закрыты AUTH-LINKS-POLISH-1 (BL-129) + CALENDAR-COLORS-POLISH-1 (BL-130) + FORM-TOKENS-POLISH-1 (новый mini-block) + router spinners. Замена legacy blue Tailwind classes на token-based equivalents.

**21 active hits replaced across 12 files:**
- **AUTH-LINKS:** `.auth-link` class в auth.css (var(--c-accent) + hover underline); 5× `text-blue-600 hover:underline` swaps в LoginPage/RegisterPage/ForgotPasswordPage
- **CALENDAR-COLORS:** 3× `bg-blue-500/400 text-white` → `bg-[var(--c-accent)] text-white` в `features/calendar/utils.ts` (PRIORITY_COLORS.medium + DEAL_STATUS_COLORS.inquiry + eventColor fallback)
- **FORM-TOKENS:** 11× `focus:ring-blue-500` / `focus:border-blue-300 focus:ring-blue-50` → token-based в `components/ui/Input.tsx` + `Select.tsx` + `PropertyForm.tsx` + `DealForm.tsx` + `ClientForm.tsx` + `CreatePropertyModal.tsx` (7 inputs)
- **Router spinners:** 2× `border-blue-600` → `border-[var(--c-accent)]` в PrivateRoute/AdminRoute loading states

**~50+ deferred hits (documented):** landing brand zone (~41 `#2D5BFF` — `LANDING-POLISH-1` candidate), admin section (~10 — `ADMIN-POLISH-1` candidate), base.css:329 global dark-mode coercion (intentional), deals/constants.ts stage palette `bg-blue-600` (semantic taxonomy — `DEAL-STAGE-PALETTE-1` candidate), telegram.css comments (documentation).

**Контракт сохранения:** auth submit/error/redirect/AUTH-UX-1 hints — без изменений; calendar event logic / GoogleSync / categories — без изменений; form validation / payloads / state — без изменений; shared Input/Select primitive props API — unchanged; CreatePropertyModal API call/payload/photos mapping — unchanged; PhotoUpload не тронут; route guards / route paths — unchanged; 0 backend/Prisma/AI ledger/Telegram/auth/dependency изменений.

**Build:** CSS 216.81 → 216.85 kB (+0.04 kB — `.auth-link`); main `index` 197.91 → 197.84 kB (−0.07 kB). No Vite warning.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean.

**Closes:** BL-129, BL-130, new FORM-TOKENS-POLISH-1 candidate. **Новые deferred candidates:** LANDING-POLISH-1, ADMIN-POLISH-1, DEAL-STAGE-PALETTE-1.

---

### #7.24 — ADMIN-TOKEN-POLISH-1 ✅ done 2026-06-03

**Скоуп:** P3 batch — закрытие BL-139 ADMIN-POLISH-1 + BL-140 DEAL-STAGE-PALETTE-1 в одном проходе. **LandingPage НЕ тронут** (→ BL-138 LANDING-POLISH-1, отдельный brand zone).

**14 active hits replaced (5 files):**
- **Admin (~11 hits, 3 files):** AdminPage.tsx 6 swaps (planBadge `pro` + Kpi tone + tenant avatar gradient + table plan pill + chart bars + callout border); AdminUserBillingDrawer.tsx 4 swaps (planBadge `pro` + usage bar + 2× action button via replace_all); AdminAiFinanceSection.tsx 1 swap (KPI `blue:` tone). Все через arbitrary `bg-[var(--c-accent)]` / `bg-[var(--c-accent-soft)]` / `text-[var(--c-accent)]` / `border-[var(--c-accent-soft)]` / `from-[var(--c-accent-soft)] to-[var(--c-accent)]`.
- **Deal stage palette (3 hits, 2 files):** deals/constants.ts — `SALES_COLUMNS.offer` + `RENT_COLUMNS.documents` stage `dot+badge` `bg-blue-600 text-white` → `bg-[var(--c-accent)] text-white` (semantic consistency: `STAGE_COLORS` уже маппит эти stages на `cm-tone-accent`); DealsKanbanPage.tsx SHOWING_RESULT_STYLES.offer → token.

**Контракт сохранения:** admin route guards (`isAdminMiddleware` + `AdminRoute`) / isAdmin checks / admin API calls / AI Finance calculations (provider cost, revenue, exchange rate) / CSV export / user drawer behavior — без изменений; deal pipeline business logic / stage IDs/labels / `statusFromStage()` / drag-drop / CreateDealModal stage pills / DealsKanbanPage filters/view switch / SHOWING_RESULT semantics — без изменений; `STAGE_COLORS` / `SHOWING_RESULT_COLORS` token maps не тронуты; других категориальных Tailwind anchors (slate/amber/violet/cyan/indigo/emerald/rose) preserved; 0 backend/Prisma/AI ledger/Telegram/auth/payload/dependency изменений; LandingPage не тронут.

**Build:** CSS 216.85 → **216.16 kB (−0.69 kB)** — Tailwind JIT больше не emit unused `bg-blue-*` classes; AdminPage +0.26 kB; DealsKanbanPage +0.02 kB; main +0.03 kB. **Net −0.38 kB.** No Vite warning.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean.

**Source scan after:** `rg "#2D5BFF|bg-blue|text-blue|border-blue|ring-blue|from-blue|to-blue|via-blue" frontend/src/features/admin frontend/src/features/deals` — **empty** (zero active hits в scope).

**Closes:** BL-139, BL-140. Остался только **BL-138 LANDING-POLISH-1** из visual-token cleanup tree.

---

### #7.25 — LANDING-POLISH-1 ✅ done 2026-06-03

**Скоуп:** BL-138 — последний крупный visual-token debt. LandingPage `~40 #2D5BFF` brand hex literals → token-based.

**~40 hits replaced:** `bg-[#2D5BFF]` × 12 / `text-[#2D5BFF]` × 10 / `border-[#2D5BFF]` × 5 / `hover:bg-[#1f43c7]` × 2 / `bg-[#E6ECFF]` × 4 / avatar gradient `from-[#C4CDF5] to-[#2D5BFF]` / hero CTA section gradient (3 stops `#1a3fc7`/`#2D5BFF`/`#4d77ff`) — все на `var(--c-accent)` / `var(--c-accent-2)` / `var(--c-accent-soft)` через arbitrary Tailwind values.

**6 carry-overs deferred:** 1× hero radial+linear gradient `#DEE6FF` interleaved с pure neutrals `#EEF1F8`/`#F4F6FB` (isolated swap нарушил бы color harmony, требует coordinated landing neutral palette decision); 5× inline SVG infographic chart attrs (`<stop stopColor>` / `<path stroke>` / `<g fill stroke>` / `<circle fill>` — SVG attributes не поддерживают CSS variables, technical limitation; chart artwork, не UI chrome).

**Pure neutrals не тронуты:** `#F4F6FB` / `#EFF2F8` / `#E6E9F0` / `#F1F3F8` / `#EEF1F8` / `#8A93A6` — separate landing neutral palette decision.

**Контракт сохранения:** CTA destinations (`to="/auth/login"`, 2× `to="/auth/signup"`) — без изменений; section anchor IDs (#features/#kanban/#pricing/#faq) — без изменений; copy / layout / responsive classes / component structure / dragging demo / pricing tiers — байт-в-байт; auth flow / routing / global tokens / dependencies / backend / Prisma / AI ledger / Telegram bot / EU gateway — нулевые изменения; LandingPage остаётся eager-loaded в main bundle per PERF-1.

**Build:** CSS 216.16 → **215.32 kB (−0.84 kB)** — Tailwind JIT больше не emit unused `#2D5BFF` arbitrary values; main `index` 197.87 → 198.25 kB (+0.38 kB — var() строки немного длиннее). **Net −0.46 kB.** No Vite warning.

**Validation:** `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean.

**Closes:** BL-138 + **Block 2.4 VISUAL-BUG-PASS-1 окончательно closed**. All visual-token cleanup blocks завершены: AUTH-LINKS ✅ + CALENDAR-COLORS ✅ + FORM-TOKENS ✅ + router spinner ✅ + ADMIN ✅ + DEAL-STAGE-PALETTE ✅ + LANDING ✅.

---

### #7.26 — REAL-DEVICE-QA-1 🟡 prep-only 2026-06-03 (NOT yet completed on physical devices)

**Скоуп:** physical-device QA для K1/U2/U3/U4/S1/S2/M10 + Telegram Mini App real WebView + Landing real mobile sanity. **Реальное тестирование на физических устройствах НЕ выполнено** — отсутствует доступ к iPhone Safari, Android Chrome, Telegram-аккаунту привязанному к staging CRM, и Telegram Mini App. **Owner явно одобрил** approach «honest checklist + NOT TESTED» (не fabrication).

**Что сделано:**
- ✅ Baseline validation passed: backend 406/406, gateway 31/31, builds clean, no Vite warning
- ✅ Code-level cross-check гипотез K1/U2/U3/U4/S1/S2/M10/Landing — **static observations, НЕ tests**:
  - K1: `styles/modals.css:600,604` всё ещё `max-height: 92vh` / `calc(92vh - 140px)` — гипотеза валидна (CSS не менялся)
  - U2: `PhotoUpload.tsx:98` `<input accept="image/jpeg,image/png,image/webp">` без `capture` — confirmed code-level
  - U3: `PhotoUpload.tsx:61` `URL.createObjectURL` есть, но `URL.revokeObjectURL` отсутствует — memory leak risk confirmed code-level
  - U4: HEIC не в `accept` — гипотеза валидна
  - S1: `styles/layout.css:158` `.spotlight-overlay { padding: 11vh ... }` — нужен device test
  - S2: no obvious code issue, device verify нужен
  - M10: code-level Telegram polish done, real WebView visual не verified
  - Landing: code-level polish done, real mobile не verified
- ✅ **Создан** `ai-workspace/qa/real-device-qa-1-report.md` (~250 строк) — prep-doc с честным NOT-TESTED disclosure + step-by-step чеклистом для тестировщика с реальными devices (Section 10: ~80 step items для iPhone Safari, Android Chrome, Telegram Mini App iOS+Android, iPad)

**Что НЕ сделано:** реальное тестирование на iPhone/Android/Telegram WebView. **0 runtime изменений** в этом блоке (per spec default).

**BL-128 REAL-DEVICE-QA-1 остаётся ⬜ OPEN** — будет закрыт только после реальной QA-сессии на физических устройствах.

**Файлы:** `qa/real-device-qa-1-report.md` (NEW), `current-status.md` / `next-execution-plan.md` / `product-roadmap.md` / `backlog.md` / `completed-work.md` (sync).

**Validation:** baseline predeploy passed.

**Closes:** ничего — prep-only, BL-128 остаётся открытым.

---

### #7.27 — ADMIN-AI-FINANCE-QA-1 ✅ done 2026-06-03 (QA-only)

**Скоуп:** BL-146 — comprehensive QA admin AI Finance layer.

**Architecture:** `ai-credits.service.ts` (single ledger) + `adminAiFinance.service.ts` (admin queries) + 3 admin routes (`/summary`, `/usage`, `/export.csv`) all double-guarded (`authMiddleware` + `isAdminMiddleware`) + `AdminAiFinanceSection.tsx` (519 lines: 7 KPI cards + filters + paginated table + CSV button с legacy fallback).

**CSV QA:** 17 columns, no secrets/prompts/rawText (verified `rg`), UTF-8 safe, escaping correct for commas/quotes/newlines/null. Frontend CSV download uses `URL.revokeObjectURL` (no leak).

**UI QA:** legacy null rows show «нет данных» через `<LegacyCell>` под guard `isLegacy = callStatus == null`; filters preserved; no console.log/alert/dead handlers.

**AI ledger invariants:** **86 tests** combined (29 ledger contract + 35 admin service + 22 ai-credits unit) — no coverage gap.

**Findings:** **0 P0/P1/P2.** 2 P3 cosmetic (future candidates):
- F1: CSV `createdAt` → `String(date)` locale-dependent (не ISO) — existing test prescribes — future `ADMIN-AI-FINANCE-CSV-ISO-1` if accountant prefers
- F2: CSV `take: 10_000` silent truncate — future `ADMIN-AI-FINANCE-CSV-LIMIT-1` when volume approaches cap

**Validation:** backend 406/406, gateway 31/31, builds clean, no Vite warning.

**Closes:** BL-146 (new). Admin AI Finance layer **production-ready** для owner reliance.

**Файлы:** `qa/admin-ai-finance-qa-1-report.md` (NEW, ~340 lines), 5 docs sync. **0 runtime изменений.**

---

### #7.28 — PROPERTY-RELATED-DEALS-1 ✅ done 2026-06-03

**Скоуп:** BL-134 — PropertyQuickView показывает связанные сделки для выбранного объекта.

**Strategy decision: Option C (client-side filter)** — для consistency с ClientQuickView pattern (которая уже использует `dealsApi.getAll().filter(d => d.clientId === client.id)`); zero backend changes; dataset bounded user ownership. If scale grows >500 deals/user — follow-up BL-149 PROPERTY-RELATED-DEALS-2-BACKEND-FILTER.

**Файлы:**
- `frontend/src/features/properties/components/PropertyQuickView.tsx` — +3 imports (Deal type, STAGE_COLORS/STAGE_LABELS_COMPACT, dealsApi, formatMoney), +4 useState (`relatedDeals`/`dealsLoading`/`dealsError`/`dealsReloadKey`), useEffect (depends on `[property.id, dealsReloadKey]`) fetches + filters, +openDeal callback, new «Связанные сделки» section render (loading/error/empty/filled states; up to 5 deals + «ещё N» если больше), CreateDealModal `onCreated` triggers refetch
- `frontend/src/features/properties/properties.css` — +~80 lines `.pqv-deal-*` namespace (empty states, list, row с hover, main/meta layout, amount, ellipsis truncation)

**Контракт сохранения:** PropertyCard click → PropertyQuickView (unchanged); edit/delete buttons (unchanged); CreateDealModal `defaultPropertyId` flow + onCreated теперь refreshes (additive); other dealsApi.getAll() consumers (DealsKanbanPage, ClientQuickView, etc.) — unchanged; **0 backend/Prisma/payload/dependency/route изменений**.

**Build:** CSS 215.32 → 216.43 kB (+1.11 kB); PropertiesListPage chunk 27.62 → 29.55 kB (+1.93 kB); main unchanged 198.25 kB. No Vite warning.

**Validation:** backend 406/406 (unchanged), gateway 31/31, builds clean.

**Closes:** BL-134. **Object-centered CRM flow strengthened** (object → deals → clients → showings pipeline теперь visible inside QuickView).

---

### #7.29 — Open next options (требуют owner action)

- **🔴 OWNER ACTION: physical-device QA session** — пройти чеклист из Section 10 отчёта `real-device-qa-1-report.md` на реальных iPhone + Android + Telegram. После прохождения — заполнить Section 5/6/7/9 (results + findings).
- **MOBILE-FIX-REAL-1A** (после K1 device-теста) — `92vh` → `92dvh` в `styles/modals.css`
- **MOBILE-FIX-REAL-1B** (после U2/U3/U4 device-тестов) — PhotoUpload `capture` + `revokeObjectURL` + HEIC accept
- **MOBILE-FIX-REAL-1C** (после S1/S2 device-тестов) — Spotlight mobile fixes
- **TELEGRAM-MINIAPP-FIX-1** (после M10 real-WebView теста) — targeted Telegram WebView fixes
- **LANDING-MOBILE-FIX-1** (после landing mobile теста) — targeted landing mobile fixes

**Альтернативы (не требуют devices):**
- **ADMIN-AI-FINANCE-QA-1** — P2 internal QA для admin AI Finance section
- **PROPERTY-RELATED-DEALS-1** (BL-134) — требует backend filter, P3

---

### #8 — Growth foundation (после core stabilization)

| Код | Задача | Приоритет | Статус |
|---|---|---|---|
| SEO-BASE-1 (BL-105) | SEO foundation: meta/sitemap/robots/OG/structured data/Yandex Metrica | P2 | 📋 planned |
| SEO-LANDING-TEMPLATE-1 (BL-106) | Reusable `<SeoLanding>` template (hero/features/pricing/faq) | P2 | 📋 planned |
| SEO-PAGES-1 (BL-107) | Первые 10 landing-страниц по сегментам/городам | P2 | 📋 planned |
| SEO-PAGES-2 (BL-108) | Расширение до 30 страниц | P2 | 📋 planned |
| REFERRAL-FOUNDATION-1 (BL-109) | Архитектура реферальной программы (Prisma модель, коды) | P2 | 📋 planned |
| REFERRAL-MVP-1 (BL-110) | Referral UI «Пригласи друга» + `/r/:code` + начисление Coins | P2 | 📋 planned |

---

### Историческая запись — CRM-UX-1 / Beta-ready UI (BL-081)

CRM-UX-1 phases (Layout, Bottom Nav, Dashboard blocks, Theme, Spotlight redesign, Hero, Quickviews, Dashboard compact, Footer, **PAGE-POLISH-1A..G**, **VISUAL-STANDARD-1**) — выполнены. Остающиеся под зонтом BL-081:
- MOBILE-PASS-1 (BL-093) — финальный мобильный пас, тапы, clearance — выполнять **после ARCH-REFACTOR-1A** (новые примитивы)
- PROPERTY-QUICKVIEW-1 (BL-090) — последний modal-first quickview
- Финальный staging-тест Comisio 2.0 → merge в main только после explicit approval product owner

---

### ARCH-REFACTOR-1 общий зонт (BL-085)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo — после CRM-UX-1 core |
| **Тип** | architecture |
| **Приоритет** | P1 — обязательно до крупного main rollout |
| **BL** | BL-085 |
| **Зависимости** | CRM-UX-1 основные фазы (модалки, страницы, мобильный пас) |

**Миссия:** до финального крупного `dev → main` rollout — выполнить полный архитектурный обзор всего проекта: frontend, backend, Prisma, Telegram bot, EU AI Gateway, deployment/env, docs, tests, security.

**Предупреждение:** Fast AI-assisted development on `dev` — допустимо. Но `main/prod` не должен получать крупный rollout, пока architecture debt не проверен. Не позволяй agent-созданному коду накапливаться в unmaintainable spaghetti.

**Ключевые action items:**
- Frontend: shared UI primitives в `components/ui/`; feature components в `features/<feature>/components/`; нет файлов >500 строк mixed concerns; новые модалы — через shared ModalShell
- Backend: thin routes; focused services; admin routes protected; нет секретов в логах
- Prisma: additive-only; review migration history; нет деструктивных операций без одобрения
- Telegram: env gotchas documented; CRM_API_URL с /api; TOKEN не в логах
- EU Gateway: ANTHROPIC_API_KEY только на EU; AI finance поля сохранены во всех spend paths
- Deployment: dev→staging, main→prod; нет hardcoded доменов
- Docs: AGENTS.md и planning docs актуальны
- Security: ownership checks, admin protected, нет technical emails в UI

**Полный scope:** backlog BL-085 и product-roadmap ARCH-REFACTOR-1

---

### #3 — AI-REDACTION-1: PII redaction перед EU gateway (BL-071)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **BL** | BL-071 |
| **Зависимости** | AI-GATEWAY-2 ✅, SEC-GATEWAY-1 ✅ |

**Цель:** не передавать ПД (телефоны, имена) на EU gateway → Anthropic до подписания DPA (152-ФЗ).

**Что сделать:**
- `redactLeadText(text)` → `{ redacted: string, map: Record<'PHONE_1'|'NAME_1'..., string> }`
- `mergeRedactedResult(parsed, map)` → восстановить реальные значения в parsed объект
- Вызывать redact в RU backend **до** `JSON.stringify` для gateway; merge **после** получения parsed JSON
- Mapping живёт только в памяти одного request — gateway stateless, никакого хранения
- Тесты: `redactLeadText` заменяет phone/name; `mergeRedactedResult` восстанавливает

---

### #4 — SEC-GATEWAY-2: IP allowlist + firewall + SSH hardening (BL-074)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | security |
| **Приоритет** | P1 |
| **BL** | BL-074 |
| **Зависимости** | SEC-GATEWAY-1 ✅ (BL-072) |

**Что сделать:**
- EU VPS: `PasswordAuthentication no`, `PermitRootLogin no` в `/etc/ssh/sshd_config`
- UFW: allow port 80/443 + allow port 22 от admin IPs only
- Gateway: `ALLOWED_BACKEND_IPS` env var (comma-separated) → если задан, проверять `x-forwarded-for`; иначе → 403

---

### #4 — CRM-UX-1: CRM UX polish (BL-081)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P2 — после PROD-ROLLOUT-1 |
| **BL** | BL-081 |
| **Зависимости** | PROD-ROLLOUT-1 (#1) — после стабилизации production |

**Цель:** улучшить UX ключевых CRM-экранов: клиенты, сделки, задачи.

**Что сделать:**
- Клиенты: улучшить фильтрацию, сортировку, bulk-действия
- Сделки: kanban-вид или улучшенный list-вид с drag-and-drop стадий
- Задачи: улучшить группировку по дате (просроченные / сегодня / будущие)
- Показы: календарный вид + быстрое создание
- Общее: улучшить мобильную адаптацию ключевых экранов

**Scope:** только frontend, не менять схему, не добавлять новые backend endpoints без необходимости

---

## Отложено / Следующий горизонт

| Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|
| ADMIN-INTEGRATIONS-1 | Read-only integration status page + test endpoint (BL-064) | implementation | P1 | ⬜ todo |
| SEC-SECRETS-1 | Secret rotation runbook + staging/prod key separation (BL-076) | security | P1 | ⬜ todo |
| SEC-OBS-1 | Monitoring + uptime alerts + spend anomaly (BL-077) | infra | P1 | ⬜ todo |
| SEC-LEGAL-1 | Cross-border AI/privacy legal review (BL-078) | legal | P1 | ⬜ todo |
| F-06/07/08 | P2 cleanup в bot.js | code-quality | P2 | ⬜ todo |
| AI-INTAKE-2 | Intake Router — скриншот / vision parse (BL-041) | implementation | P2 | ⬜ todo |
| AI-INTAKE-3 | Intake Router — голосовая записка / STT (BL-042) | implementation | P3 | ⬜ todo |
| BILLING-CREDITS-1 | Top-up пакеты + YooKassa webhook (BL-054) | implementation | P2 | ⬜ todo |
| SEC-FLAGS-1 | Feature flags + kill switches (BL-050) | implementation | P1 | ⬜ todo |
| ADMIN-AI-2 | Read-only AI admin dashboard (BL-044) | implementation | P1 | ⬜ todo |
| AI-GATEWAY-STRUCTURED | Structured /ai/lead-parse endpoint (BL-073) | implementation | P2 | ⬜ todo |
| SEC-GATEWAY-3 | mTLS research (BL-075) | research | P3 | 💡 idea |
| **FOUNDER-LAB-1** | **Founder-only visual sandbox (me@samirgb.ru) — шрифты, цвета, glow, radius (BL-086)** | **implementation** | **Later** | **💡 idea — не реализовывать в рамках обычных задач** |
| CLIENT-QUICKVIEW-1 | Client quick-view модал — MODAL-FIRST принцип (BL-087) | implementation | P1 | ✅ done (2026-05-30, LIQUID-GLASS-1) |
| TASK-QUICKVIEW-1 | Task quick-view/edit модал — MODAL-FIRST принцип (BL-088) | implementation | P1 | ✅ done (2026-05-30, LIQUID-GLASS-1) |
| SHOWING-QUICKVIEW-1 | Showing quick-view/edit модал (BL-089) | implementation | P1 | ✅ done (2026-05-31) |
| DASHBOARD-COMPACT-1 | Compact lower dashboard row (BL-091) | implementation | P1 | ✅ done (2026-05-31) |
| APP-FOOTER-1 | Premium liquid-glass footer (BL-092) | implementation | P1 | ✅ done (2026-05-31) |
| MOBILE-PASS-1 | Финальный мобильный пас (BL-093) — после ARCH-REFACTOR-1A | implementation | P1 | 📋 planned |
| PAGE-POLISH-1 | Comisio 2.0 main app visual rollout (Deals/Clients/Tasks/Integrations/Properties/Calendar/Settings + ambient canvas) (BL-094) | implementation | P1 | ✅ done 2026-05-31 |
| PROPERTY-QUICKVIEW-1 | Property quick-view модал (BL-090) — после MOBILE-PASS-1 | implementation | P2 | 📋 planned |

---

## Сводная таблица

| # | Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|---|
| — | ARCHITECTURE-AUDIT-1 | Read-only архитектурный аудит перед refactor (BL-096) | architecture | P0 | ✅ done 2026-05-31 |
| — | ARCH-REFACTOR-1A | Shared page primitives: PageHead/GlassControlCluster/KpiStrip/KpiCube/InsightBanner/FilterTabs/ViewSwitch (BL-097) | architecture | P0 | ✅ done 2026-06-01 |
| — | ARCHITECTURE-DOCS-1 | `comisio-frontend-architecture.md` + AGENTS.md operational summary (BL-112) | documentation | P0 | ✅ done 2026-06-01 |
| — | DEV-HANDBOOK-1 | `comisio-developer-handbook.md` (practical codebase guide — repo map, setup, env, workflows, QA, debugging) (BL-113) | documentation | P0 | ✅ done 2026-06-01 |
| — | ARCH-REFACTOR-1B | ModalShell + stack-aware topmost behavior + ConfirmDialog/ActionSheet exports + 10 modal migration (BL-098) | architecture | P0 | ✅ done 2026-06-01 |
| **P1** | **ARCH-REFACTOR-1C** | **Утилиты и константы: `utils/{money,date,text,contact,numbers}` + feature `constants.ts` (BL-099)** | **architecture** | **P1** | **⬜ todo — next** |
| P1 | ARCH-REFACTOR-1D | Token unification: убрать `#2D5BFF` из user-facing UI, нормализовать Tailwind status colors (BL-100) | architecture | P1 | ⬜ todo |
| — | ARCH-REFACTOR-1E | UI primitives: 9 primitives shipped (StatusBadge/NoticeBanner canary migrated) (BL-101) | architecture | P1 | ✅ done 2026-06-01 |
| — | ARCH-REFACTOR-1F | CSS split (15 files) + heavy component extraction (CreateDealModal/CreatePropertyModal/PropertyCard/CreateTaskPanel/NavGroup/MobileMoreSheet) + dead CSS cleanup (BL-102) | architecture | P1 | ✅ done 2026-06-02 |
| ✅ | ARCH-REFACTOR-1G | 1G.1 ✅ QA contracts doc; 1G.2 ✅ Zod (53); 1G.3 ✅ deals ownership (25); 1G.4 ✅ clients/tasks/properties (45 + P0 fix); 1G.5 ✅ Telegram intake (30); 1G.6 ✅ AI ledger invariants (26 — sign + audit discipline locked, total 396 tests); 1G.7 ✅ local pre-deploy automation. | architecture | P1 | ✅ Block 1 complete 2026-06-02 |
| ✅ | FLOW-QA-1 | E2E realtor workflow audit (BL-103) — 9 areas + dead actions + onboarding + auth + Telegram/Mini App + AI Coins + mobile. Артефакт: [`ai-workspace/qa/flow-qa-1-report.md`](../qa/flow-qa-1-report.md). 0 runtime changes. | qa | P1 | ✅ done 2026-06-02 (audit-only) |
| ✅ | FLOW-FIX-1A | Dead-actions + Telegram /unlink + /help: bot text matchers; nav hides /app/reports; notification bells removed; alert→toast; landing href="#" → "/" | qa+impl | P1 | ✅ done 2026-06-02 |
| ✅ | FLOW-FIX-1B / AUTH-UX-1 | Стабильные backend error-коды для auth (EMAIL_TAKEN/INVALID_CREDENTIALS/RESET_TOKEN_INVALID/RESET_TOKEN_EXPIRED/INVALID_CURRENT_PASSWORD/SERVER_ERROR/VALIDATION_ERROR) + ветвление по `code` на фронте + RU копии + лёгкие подсказки (forgot link при INVALID_CREDENTIALS, login link при EMAIL_TAKEN). 10 новых backend тестов. 0 изменений безопасности. | qa+impl | P1 | ✅ done 2026-06-02 |
| ✅ | FLOW-FIX-1C / ONBOARDING + EMPTY-STATES | Dashboard onboarding card (3 шага + dismiss + localStorage) + двойные CTA на empty Clients/Deals/Tasks/Properties/Calendar. EmptyState расширен secondary CTA. 0 backend/Prisma/auth изменений. | qa+impl | P1 | ✅ done 2026-06-02 |
| ✅ | FLOW-FIX-1D / AI-HINTS-1 | Новый `<AiCoinExplain>` shared component (card + compact) в 4 frontend surfaces + 2 bot copy додавки. 0 изменений в AI ledger / spendAiCredits / провайдере / парсинге / auth / Prisma. **FLOW-FIX-1 (BL-114) полностью закрыт.** | qa+impl | P1 | ✅ done 2026-06-02 |
| ✅ | DEAL-EDIT-POLISH-1 | Legacy `DealEditPage` переписан на Comisio 2.0 primitives (PageHead + KpiStrip + StatusBadge + NoticeBanner + GlassControlCluster) + ~160 строк новых `.de-*` token-based feature CSS в `deals.css`. Поведение байт-в-байт сохранено (все API-вызовы, payload-shape, `statusFromStage` mapping, `window.prompt`/`confirm`). 0 backend / Prisma / AI ledger / Telegram / auth изменений. JS bundle −3.7 kB. | architecture | P1 | ✅ done 2026-06-02 |
| ✅ | CLIENT-EDIT-POLISH-1 | `ClientEditPage` (397 строк raw Tailwind, 6 хардкод-литералов `#2D5BFF`, custom avatar gradient) переписан на Comisio 2.0 primitives + ~140 строк `.ce-*` token-based feature CSS. **Поведение байт-в-байт сохранено** (clientsApi/dealsApi, `?mode=edit`, `addComment` format, `tg://`/`tel:` deeplinks, `confirm`). 0 backend/Prisma/AI ledger/Telegram/auth изменений. JS −0.87 kB. | architecture | P1 | ✅ done 2026-06-02 |
| ✅ | PROPERTY-EDIT-POLISH-1 | `PropertyEditPage` (563 строки raw Tailwind, 5 blue-Tailwind references, hero blue-gradient) переписан на Comisio 2.0 primitives + ~180 строк `.pe-*` token-based feature CSS. **PropertyForm + PhotoUpload не тронуты — оборачивающая `.pe-edit-card` стилизована, контракт сохранён.** Поведение байт-в-байт (propertiesApi/avitoApi, photos mapping в handleSubmit/handleStatus, 4 tabs, OAuth redirect, confirm). 0 backend/Prisma/AI ledger/Telegram/auth изменений. JS −2.16 kB. | architecture | P1 | ✅ done 2026-06-03 |
| ✅ | MOBILE-PASS-1 | Audit-only mobile QA: 390/430/768 viewports, code inspection + CSS scans + devtools. Артефакт `mobile-pass-1-report.md`. 0 P0; 3 P2 + 3 P3 + 3 NOT TESTED. 0 runtime изменений. | qa | P1 | ✅ done 2026-06-03 (audit-only) |
| ✅ | MOBILE-FIX-1A | Закрыты M1 + M3 + M5 из MOBILE-PASS-1: tasks `.tk-act-btn` 24→36px (WCAG 2.5.5); DealsKanbanPage mobile hint «Проведите вбок…» (rent kanban only); Dashboard drag-grip `hidden lg:block` + mobile-only note про desktop-first reorder. 0 backend/Prisma/auth/AI ledger/Telegram изменений. CSS +0.5 kB, JS +0.45 kB. | qa+impl | P1 | ✅ done 2026-06-03 |
| ✅ | AUTH-VISUAL-POLISH-1 | Закрыт M2: `@media (max-width: 639px)` блок в `auth.css` (`.auth-layout` 1-col + `.auth-brand` hidden + compact `.auth-form` padding). LoginPage/RegisterPage — aside скрыт на <640px. ForgotPasswordPage/ResetPasswordPage не aff. 0 JSX/backend/auth-логики изменений. CSS +0.14 kB. | qa+impl | P1 | ✅ done 2026-06-03 |
| ✅ | MOBILE-FIX-1C | Закрыт M4: `.cal-week-hint` CSS (display:none → block на <640px) + WeekView Fragment+`<p>` копия. Hint вне `.cal-week-shell` (fixed height). 0 calendar logic/backend изменений. CSS +0.16 kB, JS +0.18 kB. | qa+impl | P3 | ✅ done 2026-06-03 |
| 🔍 | MOBILE-FIX-1B | Audit-only / code-deep review. Real-device session не выполнена (нет доступа); вместо этого глубокий code-review M7/M8/M9. **Code-confirmed P1 U1:** PhotoUpload remove ✕ button невидим на touch (same pattern что M5). Hypotheses K1/U2/U3/S1 + NOT TESTED U4/S2/M10. Артефакт: `mobile-real-device-qa-report.md`. 0 runtime изменений. | qa | P1 | 🔍 partial 2026-06-03 |
| ✅ | MOBILE-FIX-1B.2-trim | Закрыт P1 U1: PhotoUpload remove ✕ button className change (touch-visible, hover-only на ≥lg) + size 20→32px (WCAG 2.5.5) + `aria-label`. PhotoUpload контракт сохранён байт-в-байт. 0 backend/Prisma/auth/payload изменений. | qa+impl | P1 | ✅ done 2026-06-03 |
| ✅ | PERF-1 | Route-level code splitting в `router/index.tsx`: 18 страниц переведены на `React.lazy` + `<Suspense fallback={<RouteFallback />}>`. **Main chunk 953.88 → 581.71 kB (−39%); gzip 258.40 → 175.49 kB (−32%).** 22 новых route chunk-а (AdminPage 60.74 kB, DashboardPage 37.28 kB и т.д.). Eager: Landing+Auth+DashboardLayout+inline placeholders. **0 изменений** в page exports / route paths / guards / API / backend / Prisma / AI ledger / Telegram / payload / зависимостях. Vite warning остаётся (581>500 kB; vendor + shell), не fatal — PERF-2 кандидат. Closes M6 partially. | impl | P2 | ✅ done 2026-06-03 |
| ✅ | PERF-2 | Vendor manualChunks split в `vite.config.ts`: `react-vendor` (react/react-dom/router/scheduler 247.76 kB), `forms-vendor` (react-hook-form/@hookform/resolvers/zod 99.81 kB), `i18n-vendor` (i18next/react-i18next 47.81 kB). **Main 581.71 → 193.93 kB (−67%, gzip −69%); Vite warning УСТРАНЕН — все chunks <500 kB.** Cumulative PERF-1+PERF-2: main 953.88 → 193.93 kB (−80%). Vendor chunks теперь cacheable отдельно (огромный win для repeat visitors). 0 backend/Prisma/AI ledger/Telegram/auth/payload/dependency/route/page-code изменений. Closes M6 fully. | impl | P2 | ✅ done 2026-06-03 |
| **P1** | **real-device QA session** | **Организовать iPhone/Android тест для K1/U2/U3/U4/S1/S2/M10 verification → MOBILE-FIX-1B.1/1B.3 + MOBILE-FIX-1B.2 expanded.** | qa | P1 | **⬜ todo — следующий (recommended)** |
| P1 | MOBILE-FIX-1B.1 | После real-device QA: ModalShell `92vh`→`92dvh` (K1) + verified fixes для M7 | qa+impl | P1 | ⬜ todo (после device QA) |
| P2 | MOBILE-FIX-1B.3 | После real-device QA: Spotlight mobile (S1 dvh) + verified S2/M9 | qa+impl | P2 | ⬜ todo (после device QA) |
| Later | PRODUCT-STRENGTH-AUDIT-1 | Полный продуктовый аудит — после refactor/QA (BL-104) | product | P1 | 💡 idea — позже |
| Later | SEO-BASE-1 | SEO foundation: meta/sitemap/OG (BL-105) | implementation | P2 | 📋 planned |
| Later | SEO-LANDING-TEMPLATE-1 | Reusable landing template (BL-106) | implementation | P2 | 📋 planned |
| Later | SEO-PAGES-1 | Первые 10 landing-страниц (BL-107) | implementation | P2 | 📋 planned |
| Later | SEO-PAGES-2 | Расширение до 30 landing-страниц (BL-108) | implementation | P2 | 📋 planned |
| Later | REFERRAL-FOUNDATION-1 | Архитектура реферальной программы (BL-109) | architecture | P2 | 📋 planned |
| Later | REFERRAL-MVP-1 | Referral MVP UI + начисление Coins (BL-110) | implementation | P2 | 📋 planned |
| **—** | **PAGE-POLISH-1** | **Comisio 2.0 main app visual rollout: Deals/Clients/Tasks/Integrations/Properties/Calendar/Settings (BL-094)** | **implementation** | **P1** | **✅ done 2026-05-31** |
| — | VISUAL-STANDARD-1 | Founder-approved purple/indigo ambient canvas → `.app-ambient-canvas` (BL-095) | implementation | P1 | ✅ done 2026-05-31 |
| | CRM-UX-1 | Beta-ready UI — Phase 1-4D + Quickviews + Compact dashboard + Footer + PAGE-POLISH-1A..G ✅; остаётся MOBILE-PASS-1 + PROPERTY-QUICKVIEW-1 (BL-081) | implementation | P0 | 🔄 in progress |
| | ARCH-REFACTOR-1 | Global architecture checkpoint — зонтичная задача, разбита на 1A..1F (BL-085) | architecture | P1 | 🔄 разбита на 1A..1F |
| 3 | AI-REDACTION-1 | PII redaction перед EU gateway (BL-071) | implementation | P1 | ⬜ todo |
| 4 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening EU VPS (BL-074) | security | P1 | ⬜ todo |
| — | ADMIN-AI-FINANCE-1 | Admin AI Finance dashboard + CSV export (BL-079) | implementation | P1 | ✅ done |
| — | AI-FINANCE-2 | Provider cost persistence: migration + `aiProviderCost` + both spend paths (BL-058..062) | implementation | P0 | ✅ done |
| — | SEC-GATEWAY-1 | HMAC timestamp anti-replay + toBodyString fix (BL-072) | security | P0 | ✅ done |
| — | AI-PROVIDER-E2E | EU gateway deployed, staging E2E: 🤖 AI → /ai_balance -1 | test/deploy | P0 | ✅ done |
| — | AI-GATEWAY-1 | EU gateway сервис: Fastify + HMAC + TLS + Dockerfile (BL-069) | implementation | P0 | ✅ done |
| — | AI-GATEWAY-2 | RU backend → gateway: claude.service.ts + Coolify env (BL-070) | implementation | P0 | ✅ done |
| — | AI-FINANCE-1 | AI cost & margin reporting architecture (BL-057) | architecture | P1 | ✅ done |
| — | ADMIN-INTEGRATIONS-ARCH-1 | Platform integrations architecture (BL-063) | architecture | P1 | ✅ done |
| — | MODEL-ROUTER-1 | Static AI model router: resolveModel(actionType, plan); 12 тестов | implementation | P1 | ✅ done |
| — | AI-INTAKE-1 | Intake Router — текст + forwarded message (BL-040) | implementation | P1 | ✅ done |
| — | ADMIN-PLAN-1 | Admin plan + Comisio Coins management (BL-056) | implementation | P1 | ✅ done |
| — | AI-LIMITS-1 | Ledger + AiCreditAccount Prisma (BL-036) | implementation | P1 | ✅ done |
| — | AI-LIMITS-2 | Comisio Coins: CRM + Mini App + bot (BL-037) | implementation | P1 | ✅ done |
| Later | ADMIN-INTEGRATIONS-1 | Read-only integration status page (BL-064) | implementation | P1 | ⬜ todo |
| Later | SEC-SECRETS-1 | Secret rotation runbook (BL-076) | security | P1 | ⬜ todo |
| Later | SEC-OBS-1 | Monitoring + spend alerts (BL-077) | infra | P1 | ⬜ todo |
| Later | SEC-LEGAL-1 | Cross-border AI/privacy legal review (BL-078) | legal | P1 | ⬜ todo |
| Later | AI-INTAKE-2 | Intake Router — скриншот / vision parse (BL-041) | implementation | P2 | ⬜ todo |
| Later | BILLING-CREDITS-1 | Top-up пакеты + YooKassa webhook (BL-054) | implementation | P2 | ⬜ todo |
| Later | FOUNDER-LAB-1 | Founder-only visual sandbox me@samirgb.ru — шрифты/цвета/glow/radius (BL-086) | implementation | Later | 💡 idea — после стабилизации CRM-UX-1 |
| — | CLIENT-QUICKVIEW-1 | Client quick-view модал — MODAL-FIRST (BL-087) | implementation | P1 | ✅ done 2026-05-30 |
| — | TASK-QUICKVIEW-1 | Task quick-view/edit модал — MODAL-FIRST (BL-088) | implementation | P1 | ✅ done 2026-05-30 |
| — | SHOWING-QUICKVIEW-1 | Showing quick-view/edit модал (BL-089) | implementation | P1 | ✅ done 2026-05-31 |
| — | DASHBOARD-COMPACT-1 | Compact lower dashboard row (BL-091) | implementation | P1 | ✅ done 2026-05-31 |
| — | APP-FOOTER-1 | Premium liquid-glass footer (BL-092) | implementation | P1 | ✅ done 2026-05-31 |
| Next | MOBILE-PASS-1 | Финальный мобильный пас (BL-093) | implementation | P1 | 📋 planned |
| Next | PAGE-POLISH-1 | Полировка страниц: Сделки/Клиенты/Задачи/Показы (BL-094) | implementation | P1 | 📋 planned |
| Later | PROPERTY-QUICKVIEW-1 | Property quick-view модал (BL-090) | implementation | P2 | 📋 planned |

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
