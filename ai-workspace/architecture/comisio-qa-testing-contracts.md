# Comisio QA / Testing Contracts

**Version:** 1.1 (ARCH-REFACTOR-1G complete / Block 1 closure — 2026-06-02)
**Owner:** frontend + backend agents
**Scope:** What to verify before merging code, before deploying, and before declaring a refactor "done". Central reference for QA discipline after the 1A–1F architecture stabilization.

> The 1A–1F blocks rebuilt the frontend foundation (primitives, modals, utils, tokens, UI primitives, CSS split, component extraction). This document is the **contract** that keeps that foundation intact going forward.

---

## 0. Quick navigation

- [1. Status & scope](#1-status--scope)
- [2. Discovered build/test scripts](#2-discovered-buildtest-scripts)
- [3. Manual QA runbook — 12 product flows](#3-manual-qa-runbook--12-product-flows)
- [4. API / Zod contract checklist](#4-api--zod-contract-checklist)
- [5. Frontend architecture invariants](#5-frontend-architecture-invariants)
- [6. Validation command matrix](#6-validation-command-matrix-by-change-type)
- [7. Automated testing plan (1G.2 ✅ / 1G.3 ✅ / 1G.4 ✅ / 1G.5 ✅ / 1G.6 ✅ / 1G.7 ✅)](#7-automated-testing-plan-1g2-1g7-complete)
- [8. Anti-patterns to catch in review](#8-anti-patterns-to-catch-in-review)

---

## 1. Status & scope

**ARCH-REFACTOR-1G status:** complete. 1G.1 created this QA contracts runbook, 1G.2–1G.6 added backend regression coverage, and 1G.7 added lightweight local pre-deploy automation. **Block 1 is complete as of 2026-06-02.**

**Still out of scope / deferred after Block 1**:
- Adding Playwright / Cypress / Vitest (heavy frameworks require explicit approval).
- Writing E2E tests / Playwright route smoke.
- Implementing Husky / pre-commit hooks.
- Changing CI/CD configuration.
- Modifying any runtime code.

**In scope**:
- The 12-flow manual QA runbook (Section 3).
- The 9-layer API/Zod contract checklist (Section 4) — codifies the P0-1 Zod lesson.
- 16 frontend architecture invariants (Section 5).
- Validation command matrix by change type (Section 6).
- Completed automation plan 1G.2–1G.7 (Section 7).

---

## 2. Discovered build/test scripts

Inventoried from `package.json` files on 2026-06-02:

### Root (`package.json`)
| Script | Command | Use case |
|---|---|---|
| `npm run dev` | `concurrently backend + frontend` | Local development (both servers, separate ports) |
| `npm run dev:backend` | `npm run dev --workspace backend` | Backend only |
| `npm run dev:frontend` | `npm run dev --workspace frontend -- --host 127.0.0.1` | Frontend only (127.0.0.1 lock for cookie parity) |
| `npm run build` | `npm run build --workspace backend && npm run build --workspace frontend` | Full build for deploy |
| `npm run build:backend` | backend only | |
| `npm run build:frontend` | frontend only | |
| `npm run start` | `npm run start --workspace backend` | Production server startup |
| `npm run dev:telegram` | `npm run dev --workspace telegram-bot` | Telegram bot only |
| `npm run predeploy:local` | `bash scripts/pre-deploy.sh` | Local pre-deploy validation: branch/dirty checks, architecture grep checks, backend tests/build, frontend build, EU gateway HMAC test |

### Frontend (`frontend/package.json`)
| Script | Command | Notes |
|---|---|---|
| `dev` | `vite` | Local dev server |
| `build` | `tsc -b && vite build` | **Type-check + bundle**. The only automated check we have for FE today. |
| `lint` | `eslint .` | ESLint (not gated; not in CI yet) |
| `preview` | `vite preview` | Local preview of `dist/` |

**Frontend has zero unit/integration tests. No Vitest/Jest/Playwright dependency.**

### Backend (`backend/package.json`)
| Script | Command | Notes |
|---|---|---|
| `dev` | `ts-node src/app.ts` | Local Express server |
| `test` | `node --test -r ts-node/register "test/**/*.test.ts"` | **Native Node test runner**. 13 test files in `backend/test/` covering AI credits, AI parsing, AI provider cost router, admin AI Finance, audit log, gateway signing, Telegram init data, tasks controller, frontend-dist serving. |
| `build` | `tsc` | Type-check + bundle to `dist/` |
| `start` | `node dist/src/app.js` | Production start |
| `db:migrate` | `prisma migrate dev` | Dev migration |
| `db:migrate:deploy` | `prisma migrate deploy` | Production migration (additive) |
| `db:generate` | `prisma generate` | Regenerate Prisma client (run by `postinstall` automatically) |
| `db:studio` | `prisma studio` | DB GUI |
| `db:push` | **Guarded with error exit** — "🚨 ЗАПРЕЩЕНО! `prisma db push` удаляет данные." | Safety net |
| `db:push:force-dev` | bash guard + `db push` | Local-only escape hatch behind guard script |

### Telegram bot (`telegram-bot/package.json`)
| Script | Command | Notes |
|---|---|---|
| `dev` / `start` | `node src/bot.js` | Plain Node, no TypeScript build step. **No tests.** |

### EU Gateway (`eu-gateway/package.json`)
| Script | Command | Notes |
|---|---|---|
| `dev` | `tsx src/index.ts` | Fastify dev server |
| `build` | `tsc` | Bundle |
| `start` | `node dist/index.js` | Production start |
| `test` | `node --import tsx/esm --test test/hmac.test.ts` | **1 test file** — HMAC signing roundtrip |

### What we have today (sufficient for QA contracts)
- Full root build: `npm run build` (catches type errors + bundle errors across backend + frontend).
- Backend tests: `npm run test --workspace backend` (396 tests documented after 1G.6/1G.7 validation, native Node test).
- EU gateway tests: `npm --prefix eu-gateway test` (1 file, HMAC; `eu-gateway` is not a root npm workspace).
- Frontend ESLint: `npm run lint --workspace frontend` (available but not gated).
- Local pre-deploy script: `npm run predeploy:local` (no migrations, no deploy, no Telegram calls, no env secrets).

### What is missing
- Frontend unit tests / component tests / smoke tests.
- E2E tests for any flow (no Playwright/Cypress).
- Frontend route-render smoke (compile-time only catches TS, not runtime errors).
- Telegram bot unit tests.
- Pre-commit hooks / Husky.
- Playwright route smoke tests (requires explicit approval).
- CI/CD expansion beyond the existing GitHub Actions workflows (`quality.yml`, `deploy.yml`) remains deferred.

---

## 3. Manual QA runbook — 12 product flows

For each flow: open in browser, perform the steps, verify the **Pass criteria**. Run before any PR that touches the relevant feature. Run all 12 before a production rollout.

### Flow 1 — Auth / app shell
**Steps:** logout → navigate to `/app/dashboard` → redirected to `/login` → login with valid credentials → land on dashboard → header pill shows nav links + clock + brand mark → BottomNav visible at <1024px → tap "Ещё" → MobileMoreSheet slides up → Spotlight ⌘K opens → ESC closes both.
**Pass criteria:** redirect works, login persists session via httpOnly cookie, dashboard renders KPI cubes, nav active state highlights current route, MobileMoreSheet ESC + backdrop close, Spotlight overlay renders above everything (z-index 400).

### Flow 2 — Clients
**Steps:** `/app/clients` loads → search box filters list → status tabs (Hot / Warm / Cold / Closed) toggle → KPI cubes show counts → click a client card → ClientQuickView opens (560px modal) → "Задача" button → CreateTaskModal opens above ClientQuickView → ESC closes only CreateTaskModal → ClientQuickView still open → "Сделка" button → CreateDealModal opens above (z-index 240) → ESC closes only CreateDealModal → "Открыть карточку →" → navigates to `/app/clients/:id`.
**Pass criteria:** filter logic preserved, nested modal stack works (ModalShell topmost only), `tasks-changed` event fires on task create (verify by re-opening client to see new task).

### Flow 3 — Deals
**Steps:** `/app/deals` loads → kanban renders → drag a card between columns → stage updates in DB and persists on reload → click "Новая сделка" → CreateDealModal opens → submit creates deal → click any deal card → DealQuickView opens → "Показ" → ScheduleShowingModal nested → ESC closes only ScheduleShowing → "Задача" → CreateTaskModal nested → same ESC behavior → switch view to table → switch to showings → search box filters.
**Pass criteria:** drag-drop persists via `dealsApi.patchStage`, rollback on error, DealQuickView size 620px, footer 4 buttons (Закрыть / Показ / Задача / Открыть карточку →), nested modal stack discipline.

### Flow 4 — Tasks
**Steps:** `/app/tasks` loads → filter tabs (Активные / Сегодня / Просрочено / В работе / Готово / Все) work → search filters → "+" button → CreateTaskPanel opens (now on ModalShell, 520px) → fill title → submit creates task → task appears in list grouped under correct due-date heading (overdue / today / soon / later / no-due) → toggle task done → TaskQuickView opens on row click → edit + save → dashboard shows the updated count.
**Pass criteria:** CreateTaskPanel ESC/backdrop close work (ModalShell-owned), payload `{title, description, priority, dueAt, clientId, status: 'open'}` byte-for-byte preserved, grouping logic intact (`isOverdue` / `isSameDay`), `tasks-changed` event dispatched.

### Flow 5 — Properties
**Steps:** `/app/properties` loads → 3 category tabs (Жилая / Аренда / Коммерция) switch counts → search + status filter → grid/list switch → "Новый объект" → CreatePropertyModal opens (880px) → upload 1 photo via PhotoUpload → preview thumbnail shows → submit → property prepended to list → click edit link → opens `/app/properties/:id` → click delete → `confirm()` dialog → property removed.
**Pass criteria:** photo upload payload `{storagePath, publicUrl}[]` preserved, `propertiesApi.create` payload byte-for-byte preserved, category-aware status labels ("Сдаётся" vs "Продаётся" etc.), `pr-card` grid layout responsive.

### Flow 6 — Calendar
**Steps:** `/app/calendar` loads → month / week view switch → click empty day cell → CreateEventModal opens (task creation with date prefilled) → submit creates task → task event appears in calendar → click GoogleSync icon → GoogleSyncModal opens → Google brand gradient in icon visible → close.
**Pass criteria:** task / deal / showing events render with correct colors, week view horizontal scroll inside `cal-shell` (no page-level overflow), `localYMD` + `toUTC` date utility correctness.

### Flow 7 — Integrations
**Steps:** `/app/integrations` loads → Telegram card shows current status (linked / not linked) → if not linked: "Создать токен" → token revealed once for 60 seconds → copy button works → page refresh hides token → if linked: "Отвязать" → `confirm()` → unlinks → Avito card → "Подключить Авито" opens OAuth URL → after callback: "Импорт" runs `avitoApi.importItems()` → notice "Импортировано: N" shows.
**Pass criteria:** token reveal lifetime never exceeded (no leaks in console, network logs, DOM after timeout), unlink calls `settingsApi.disconnectTelegram`, Avito OAuth flow URL constructed correctly.

### Flow 8 — Settings
**Steps:** `/app/settings` loads → sidebar tabs (Профиль / Уведомления / Модули / Команда / Интеграции / API ключи / Биллинг / Опасная зона) work → edit profile name → save → upload avatar → preview shows → toggle a module → save → API keys tab → "Создать ключ" → key shown ONCE (one-time display) → copy → refresh page → key now masked → revoke key → `confirm()` → key removed → Telegram tab inside settings → bot token reveal expiry visible.
**Pass criteria:** API key one-time display never re-renders the full token after the reveal window, no token appears in `console.log` / browser network history captions / DOM `data-*` attributes, `settingsApi.*` payloads unchanged, `confirm()` dialogs preserved (not migrated to ConfirmDialog yet).

### Flow 9 — Telegram intake
**Steps:** open `https://t.me/<bot> ?start=RIELT-XXXXX` → bot replies with linking confirmation → user account linked in DB → in Telegram, forward a lead message OR type `/lead Иван 89001234567 хочет 2-комнатную до 15млн` → bot replies "Создано: client + deal + task" → return to CRM → new client visible in `/app/clients`, new deal in `/app/deals`, new task in `/app/tasks` → admin AI Finance shows 1 coin spent with `actionType: 'lead_parse'` and `callStatus: 'success'` (or `fallback` if no API key) → raw parsed text available in deal/task notes if structured fields didn't fully extract.
**Pass criteria:** invariants — provider success → `aiUsed: true, 1 coin, callStatus: success`; no API key → `aiUsed: false, 0 coins, callStatus: fallback`; provider error → `aiUsed: false, 0 coins, callStatus: error`. `CRM_API_URL` env must include `/api` suffix on prod. `NODE_OPTIONS=--dns-result-order=ipv4first` on prod.

### Flow 10 — AI Finance / Admin
**Steps:** as admin user → `/admin` → AI Finance section loads → filters (date range, user, model, actionType, callStatus) work → table shows duration / tokens / providerCost / coinsSpent / callStatus per row → click user row → drawer with full billing details opens → CSV export downloads → CSV contains expected columns.
**Pass criteria:** `providerCost` / `callStatus` / `duration` / `tokens` fields present in every row (verify CSV header matches table columns), aggregation totals match sum of rows, admin guard rejects non-admin users.

### Flow 11 — Mobile
**Test viewports:** 390×844 (iPhone 14), 430×932 (iPhone 14 Pro Max), 768×1024 (iPad portrait).
**Steps for each:** dashboard loads → BottomNav visible and fits → tap "Ещё" → MobileMoreSheet → tap each tile → navigates → ModalShell snaps to bottom-sheet on <540px width → safe-area-inset-bottom honored on iOS notch → Calendar week view scrolls horizontally inside `cal-shell` (no `<html>` overflow) → Settings sidebar tabs scroll horizontally → no page-level horizontal scrollbar.
**Pass criteria:** no horizontal overflow at any viewport, ModalShell mobile bottom-sheet animation, tap targets ≥44px (`utilities.css` mobile min-heights), font sizes readable.

### Flow 12 — Visual consistency
**Steps:** open every `/app/*` page (Dashboard / Deals / Clients / Tasks / Properties / Calendar / Integrations / Settings) → toggle dark/light theme via theme switcher → verify:
- `.app-ambient-canvas` purple/indigo gradient consistent across all pages.
- `PageHead` (crumbs + h1 + actions cluster) renders the same on every page.
- `KpiStrip` 4-cube grid identical.
- `InsightBanner` AI banner identical (purple accent line on left).
- `FilterTabs` / `ViewSwitch` identical.
- `ModalShell` opens at consistent size / position / animation.
- No `RieltCRM` literal user-facing strings in app shell / auth / PWA manifest (landing/legacy edit pages excluded).
- No `#2D5BFF` literal in app shell CSS (only allowed in deferred-out-of-scope files).
- Dark theme: text on every page meets contrast (no white-on-white, no slate-on-slate); status badges still readable.
**Pass criteria:** zero visual drift between pages on the same primitive, theme switch never breaks layout, no broken images.

---

## 4. API / Zod contract checklist

**The P0 Zod lesson** (2026-05-31, P0-1 bug):
> Zod schemas with `.object({…})` **silently strip** unknown fields by default. Sending a new field from the UI without adding it to the backend Zod schema results in the field being dropped before reaching the service layer. The frontend build passes, the API responds 200, but the field never reaches Prisma. Symptom: "field sent from UI, not saved in DB."

**Mandatory 9-layer checklist for every new field on an entity:**

| # | Layer | What to verify | Catch tool |
|---|---|---|---|
| 1 | **Prisma schema** | Field exists in `backend/prisma/schema.prisma` with correct type/nullable/default | `npm run db:generate --workspace backend` |
| 2 | **Migration** | Additive only (no DROP COLUMN). Reviewed before merge. Never `db push`. | Migration file in `backend/prisma/migrations/` |
| 3 | **Backend Zod schema** | Body/query/params Zod schema in `backend/src/validators/<entity>.ts` includes the field | `npm run test --workspace backend` (if a controller test covers persistence) |
| 4 | **Service layer** | Field passed through from controller to Prisma `create`/`update` call | Unit test or manual end-to-end flow |
| 5 | **Response mapper** | Field included in API response (whether `select` clause OR raw return) | Frontend network tab |
| 6 | **Frontend API type** | TypeScript type in `frontend/src/types/<entity>.ts` includes the field | `npm run build --workspace frontend` |
| 7 | **Frontend form state** | New form state variable for the field | Manual QA Flow 2–8 |
| 8 | **Frontend submit payload** | Field included in payload object passed to `<entity>Api.create()` / `update()` | Network tab "Payload" pane |
| 9 | **Manual end-to-end** | Submit form → reload page → field persists | Flow 2–8 above |

**P0 Zod lesson reminder**: the failure mode is **silent**. Frontend build passes. Backend logs no error. API returns 200. Only Prisma is missing the data. Always test by reloading the page (or refetching).

**Extra rules**:
- **Ownership check** preserved (`where: { id, userId }`) on every mutation that touches user-owned data.
- **Admin guard** preserved on every `/admin/*` route (`isAdmin` middleware).
- **CSV / export** mappers updated only if the field is intended to be exported (avoid leaking internal fields).
- **API docs** updated if there's a separate OpenAPI / Postman collection (currently not maintained — relies on TypeScript types).
- **No silent strip from Zod**: when in doubt, set `.strict()` on the Zod schema to make unknown fields a 400 error instead of a silent drop.

---

## 5. Frontend architecture invariants

Sixteen invariants future agents must obey (verified by review, partially by `npm run build`):

| # | Invariant | Verification |
|---|---|---|
| 1 | New `/app/*` page uses `PageHead` / `KpiStrip` / `InsightBanner` / `FilterTabs` / `ViewSwitch` where relevant | Read PR diff — no inline `<div className="dk-page-head">` |
| 2 | New modals use `<ModalShell>` from `@/components/comisio` | grep `cm-overlay` in TSX — should be zero |
| 3 | No raw `<div className="cm-overlay">` in any TSX | `grep -rn 'className="cm-overlay\|className=\`cm-overlay' frontend/src --include="*.tsx"` → 0 hits |
| 4 | No component imports from `pages/*` | `grep -rn "from '@/features/.*/pages/" frontend/src --include="*.tsx"` → should only return page-to-page navigation, never component imports |
| 5 | New reusable UI lives under `components/comisio/` | File tree check |
| 6 | Feature components live under `features/<feature>/components/` | File tree check |
| 7 | Feature constants live under `features/<feature>/constants.ts` | grep new `const STATUS_LABELS:` in TSX — should not appear if a shared map exists |
| 8 | Shared utilities live under `utils/` (`money`, `numbers`, `text`, `date`, `formatContact`) | Don't re-define `formatMoney` / `parseNumberInput` / `initials` in components |
| 9 | `frontend/src/index.css` stays as 50-line `@import` hub only | `wc -l frontend/src/index.css` should stay <80 |
| 10 | New feature CSS goes to `features/<feature>/<feature>.css` | File tree check |
| 11 | System CSS goes to `styles/*.css` | File tree check |
| 12 | No `#2D5BFF` in new app UI (Landing/Telegram/legacy edit deferred) | `grep -rn '#2D5BFF' frontend/src/components frontend/src/features/{dashboard,deals,clients,tasks,properties,calendar,integrations,settings} --include="*.tsx"` → should stay zero |
| 13 | No destructive Prisma commands (no `db push`, no `migrate reset`) | Backend `db:push` script has the guard — verify the guard is still active |
| 14 | No backend ownership bypass — every entity mutation filters by `userId` | Review service files; backend tests cover some cases |
| 15 | No token / secret `console.log` in any layer (frontend or backend) | grep `console.log` for `apiKey`, `token`, `bearer`, `secret` words |
| 16 | No Telegram bot / EU AI gateway production behavior changes without explicit scope | Verify `telegram-bot/.env.example` + production env not touched; gateway tests still pass |

---

## 6. Validation command matrix (by change type)

Use this table when planning a PR. Required = must pass before merge. Optional = recommended.

| Change type | Required commands | Optional / Manual QA | Deploy / staging |
|---|---|---|---|
| **Frontend-only UI change** | `npm run build --workspace frontend` | `npm run lint --workspace frontend`, Manual QA Flow 1 + the affected flow (2–8) | Push to `dev` → verify on staging.evometr.ru |
| **Frontend CSS change** | `npm run build --workspace frontend` | Visual smoke (Flow 12), mobile viewports (Flow 11), dark/light theme | Same |
| **Modal change** | `npm run build --workspace frontend` | Open the modal + the modal that wraps it (if nested); verify ESC + backdrop + form submit + scroll lock | Same |
| **Backend route/service change** | `npm run build --workspace backend`, `npm run test --workspace backend` | Manual QA for affected feature flow; if API contract changed, run **Section 4 checklist** end-to-end | Push to `dev` → manual smoke on staging.evometr.ru API |
| **Prisma migration change** | `npm run build --workspace backend`, `npm run test --workspace backend`, review migration SQL for **additive-only** (no DROP COLUMN / DROP TABLE) | Manual: shadow-DB diff if Prisma's auto-shadow is unreliable | **Never** `db push` to staging/prod. Use `db:migrate:deploy` on production only after review. |
| **Telegram bot change** | None automated (no tests) | Manual: deploy on staging Telegram bot → run `/start` + `/lead` flow end-to-end | Production: verify `CRM_API_URL` includes `/api`, `NODE_OPTIONS=--dns-result-order=ipv4first`, `drainPendingUpdates: true` |
| **EU Gateway change** | `npm --prefix eu-gateway run build`, `npm --prefix eu-gateway test` (HMAC roundtrip) | Manual: hit `/health` on staging gateway | Production: verify HMAC shared secret unchanged unless rotation planned |
| **Docs-only change** | None | Verify `git status` shows only `*.md` / `*.docx` files | None |
| **Production rollout** | Full root `npm run build`; backend tests; gateway tests | All 12 flows from Section 3 on staging | Post-deploy: `https://api.comisio.ru/api/health` → 200; `https://comisio.ru` → 200; `https://ai-gateway.evometr.ru/health` → 200; Telegram `/start RIELT-XXXXX` → linking works; AI coin spend on one test action → ledger updated |

---

## 7. Automated testing plan (1G.2–1G.7 complete)

Staged plan. 1G.2–1G.7 are now complete. Deferred items after Block 1 are listed explicitly and still require separate approval/scope.

### 1G.2 — Lightweight frontend smoke script
**Goal:** detect a regression that breaks `npm run build` early via a thin Node script that boots Vite preview + curls every `/app/*` route. No new dependency.
**Priority:** P1
**Files likely touched:** `scripts/smoke-routes.sh` (new), `package.json` (add `smoke:fe` script).
**Risk:** Low — only checks HTTP 200 + non-empty HTML. Doesn't render React.
**Dependencies:** none.

### 1G.2 — Backend Zod contract regression tests ✅ done 2026-06-02
**Goal:** lock down the Zod schemas at the validator layer so any future agent who adds a UI field but forgets the backend schema gets a failing test. Codifies the P0-1 silent-strip lesson.
**Result:** 53 new tests across 4 files using native `node --test`:
- `backend/test/deals.contract.test.ts` (16 tests) — CreateDealSchema 12-field coverage + rentDetails passthrough + UpdateDealSchema partial-shape + enum coverage + silent-strip documentation.
- `backend/test/properties.contract.test.ts` (16 tests) — CreatePropertySchema 10-field coverage + photos array round-trip + missing-storagePath rejection + UpdatePropertySchema partial-shape + every enum value.
- `backend/test/clients.contract.test.ts` (13 tests) — CreateClientSchema 6-field coverage + every status enum + UpdateClientSchema non-empty refinement + silent-strip documentation.
- `backend/test/tasks.controller.test.ts` extended (+8 tests) — UpdateTaskSchema partial-shape + every status enum + null-clearing + silent-strip documentation.

Total backend tests: 214 → **267** (53 new). All pass. Backend build clean.

### 1G.3 — Backend route-level / service-layer contract tests ✅ done 2026-06-02
**Goal:** extend the validator-layer coverage from 1G.2 with service-layer ownership filters, response-mapper field coverage, route auth-middleware mounting, and controller error mapping.
**Result:** Pattern established with **25 new tests in `backend/test/deals.ownership.test.ts`**, covering Deals as the first reference entity. Uses source-scan via `fs.readFileSync` + pure-function patterns matching existing repo style (see `adminAiFinance.service.test.ts` + `tasks.controller.test.ts`) — no Prisma mock, no test DB, no supertest.

Contracts now locked:
- Routes: `deals.routes.ts` mounts `authMiddleware` at router level; all 8 endpoints registered.
- Service ownership: `fetchDeal(id, userId)` is the single ownership gate; uses `where: { id, userId }` and throws `NOT_FOUND` on miss.
- Every mutation in deals.service (`updateDeal`, `patchDealStatus`, `patchDealStage`, `performRentAction`, `deleteDeal`, `createDealTask`, `completeDealTask`, `createDealShowing`, `updateDealShowing`) calls `fetchDeal` before any Prisma write.
- `createDeal` attaches `userId` to the new row + resolves `clientId`/`propertyId` ownership via `resolveOwnedClientId`/`resolveOwnedPropertyId`.
- `updateDeal` re-verifies client/property ownership when those fields change.
- `listDeals` filters by `userId`.
- Ownership helpers in `utils/ownership.ts` (`assertClientOwned`, `assertPropertyOwned`, `assertDealOwned`) use `where: { id, userId }` and throw `<ENTITY>_NOT_OWNED`.
- `resolveOwnedClientId`/`resolveOwnedPropertyId` short-circuit on null/undefined/empty (no DB call).
- Controller error mapping: `NOT_FOUND` → HTTP 404 on every handler; `CLIENT_NOT_OWNED`/`PROPERTY_NOT_OWNED` → HTTP 400.
- Every controller call to `dealsService.*` passes `req.userId!` (no ownership bypass via body field or hard-coded string).
- Response mapper `mapDeal` exposes 23 frontend-expected fields (id, userId, title, dealType, clientId, propertyId, amount, commissionPercent, commissionAmount, status, pipelineStage, probability, expectedCloseDate, closedAt, rentDetails, notes, createdAt, updatedAt, client, property, tasks, activities, showings).
- `mapDeal` derived fields: `commissionAmount = Math.round((budget ?? 0) * commission / 100)`, `rentDetails ?? {}`, `pipelineStage: deal.stage`.
- Admin guard: `isAdmin.middleware.ts` calls `checkAdminAccess(req.userId!)` and responds 403 on failure; `admin.routes.ts` mounts both `authMiddleware` + `isAdminMiddleware`.

Total backend tests: 267 → **292** (25 new). All pass. Backend build clean.

**Pattern reference for future blocks (clients/tasks/properties):** copy `deals.ownership.test.ts` as the template — same source-scan + mapper-mirror approach, swap entity names.

### 1G.4 — Clients / Tasks / Properties ownership replication ✅ done 2026-06-02
**Goal:** replicate the 1G.3 Deals ownership/mapper/route pattern across the remaining core CRUD entities, completing service-layer coverage.
**Result:** 45 new tests across 3 files; **1 P0 bug found and fixed**.
- `backend/test/clients.ownership.test.ts` (11 tests) — dual-path Supabase/Prisma userId filter on list/get/create/update/delete; controller passes `req.userId!`; NOT_FOUND→404; mapClientRow 9-field coverage; snake_case→camelCase mapping.
- `backend/test/tasks.ownership.test.ts` (16 tests) — controller-level Prisma ownership (no service layer); `assertDealOwned` + **`assertClientOwned` regression for the P0 fix**; userId attached on create; NOT_FOUND→404; mapTask 14-field coverage incl. nested client/deal subsets.
- `backend/test/properties.ownership.test.ts` (18 tests) — `fetchProperty` ownership gate; every mutation calls it first; deletePhoto restricts by `{id, propertyId}`; mapProperty 15-field coverage incl. thumbnail/photos; column renames (`rooms`→`bedrooms`, `type`→`propertyType`); photo rebuild atomicity via `prisma.$transaction`.

**P0 bug fixed inline (covered by test):** `backend/src/controllers/tasks.controller.ts` `create` handler accepted `clientId` from the request body **without** verifying ownership. A malicious user could craft a payload with another user's `clientId` and the task would link to that foreign client. When the task list was later fetched with `include: { client }`, the foreign client's `fullName/phone/email` would leak back to the attacker. Fix: added `if (resolvedClientId) { await assertClientOwned(resolvedClientId, req.userId!) }` next to the existing `assertDealOwned` guard, plus `CLIENT_NOT_OWNED → HTTP 404` error mapping. The `assertClientOwned regression for 1G.4 fix` test in `tasks.ownership.test.ts` locks this down.

Total backend tests: 292 → **337** (45 new). All pass. Backend build clean.

### 1G.5 — Telegram intake regression tests ✅ done 2026-06-02
**Goal:** lock down the Telegram intake flow (bot auth, account linking, AI parse, lead creation, AI coin 3-state invariant, AI ledger discipline, bot env safety).
**Result:** 30 new tests in `backend/test/telegram-intake.contract.test.ts` using source-scan + call-relationship pattern (no Prisma mock, no Telegram network, no test DB). Total backend tests 337 → **367**. All pass. Build clean.

**Coverage organized by 8 flow sections:**
- **A. Bot route auth (4 tests)**: `hasBotAccess` reads `TELEGRAM_BOT_SECRET` env + `x-telegram-bot-secret` header; Boolean() guard prevents truthy-empty bypass; every bot intake handler (15 listed) calls `hasBotAccess` first; `/webhook/test` only registered when NODE_ENV !== 'production'.
- **B. Account-link `/start` flow (3 tests)**: `linkChatByToken` checks `TOKEN_INVALID` (missing or already-used) + `TOKEN_EXPIRED`; atomic `prisma.$transaction` for userSettings upsert + token mark-used (anti-replay); token normalized to uppercase before lookup.
- **C. `/lead` manual + parsed-lead ownership (3 tests)**: `createLeadFromTelegram` resolves user via `findSettingsByChatId(chatId)` and passes `settings.userId` to `clientsService.createClient` / `dealsService.createDeal` / `dealTask.create`; `createParsedLeadFromTelegram` delegates to `createLeadFromTelegram` (single creation path).
- **D. 3-state AI coin invariant (5 tests)**: `spendAiCredits` is inside `if (parseResult.aiUsed)` guard; full usage data passed (provider/model/tokens/cost/durationMs/callStatus); fallback branch (aiUsed=false) does NOT call `spendAiCredits`; race-condition `try/catch` keeps `coinsSpent = 0` + `coins_spend_failed` warning; `checkAiBalance` called BEFORE `parseLeadText` (no provider waste).
- **E. `parseLeadText` 3-state contract (4 tests)**: no-API-key short-circuit returns `aiUsed:false, durationMs:0`; provider error catch returns `aiUsed:false, model:'local-fallback'` (prevents charge); success path populates `inputTokens/outputTokens/providerCostUsd/Rub/durationMs`; EU gateway uses HMAC signature headers (not bare API key).
- **F. `spendAiCredits` ledger discipline (4 tests)**: writes `aiUsageLedger` row with `type:'usage'` + `creditsDelta:-cost`; all SpendOptions persisted (provider/model/inputTokens/outputTokens/cachedInputTokens/durationMs/callStatus/relatedEntityType/relatedEntityId + Prisma.Decimal-wrapped cost fields); atomic transaction with anti-race conditional `updateMany`; `isAiBlocked` checked both at pre-check and inside the `updateMany` WHERE clause.
- **G. Telegram bot env safety (3 tests)**: `CRM_API_URL` from env with localhost default; no hardcoded `api.comisio.ru` / `api.evometr.ru` literals; no patterns that would leak secret values (template-literal interpolation / direct `process.env.X` / bare `token`/`secret` identifier).
- **H. `parseIntakeFromTelegram` safe-error wrapper (2 tests)**: catches `InsufficientCreditsError` / `AiBlockedError` and returns `aiSkipped:true` (no 500); resolves user via `findSettingsByChatId(chatId)` (no chatId trust).

**No bugs found.** Audit confirmed the architecture matches the documented 3-state coin policy. Tests lock the safe state.

### 1G.6 — AI ledger invariant tests ✅ done 2026-06-02
**Goal:** lock structural invariants of the four `ai-credits.service.ts` mutation paths (spend / refund / monthly_grant / topup) + the deferred provider-cost writer (updateLedgerProviderUsage) — covering ledger row shape, balance routing, transaction wrapping, audit-log discipline, and credits-delta sign discipline.
**Result:** 26 new source-scan tests in `backend/test/ai-ledger.contract.test.ts`. Total backend tests 367 → **396** (1G.5 contributed +3 since the prior count). All pass. Build clean.

**Coverage organized by 7 sections:**
- **A. spendAiCredits deeper (7 tests):** ledger row `type:'usage'` + `creditsDelta:-cost`; conditional `updateMany` with `isAiBlocked:false` + monthly/purchased guards (anti-race); throws `InsufficientCreditsError` when `updated.count === 0`; balance update + ledger create wrapped in the same `prisma.$transaction`; provider cost fields wrapped in `new Prisma.Decimal()`; metadata carries `actionType + fromMonthly + fromPurchased`; emits `ai.credit.spend` audit with category `'ai'`.
- **B. refundAiCredits (5 tests):** ledger row `type:'refund'` + positive `creditsDelta`; credits go to `purchasedCreditsBalance` only (never decrement `monthlyCreditsUsed` — refunds must survive period reset); rejects non-positive amount; transaction wrapping; `ai.credit.refund` audit with both `amount + reason` metadata.
- **C. grantMonthlyCredits (5 tests):** ledger row `type:'monthly_grant'` + positive `creditsDelta`; both create + update branches reset `monthlyCreditsUsed:0` on renewal (no carry-forward bug); plan looked up via `PLAN_MONTHLY_CREDITS[plan] ?? 0`; transaction wrapping; `ai.credit.monthly_grant` audit with category `'billing'`.
- **D. grantPurchasedCredits / topup (5 tests):** ledger row `type:'topup'` + positive `creditsDelta`; increments `purchasedCreditsBalance` only, NEVER touches `monthlyCreditsLimit`; rejects non-positive amount; transaction wrapping; `ai.credit.topup` audit with category `'billing'`.
- **E. updateLedgerProviderUsage (2 tests):** updates `aiUsageLedger` by id only (no `aiCreditAccount` mutation — cost backfill never changes balances); `providerCostUsd` wrapped in `new Prisma.Decimal()` (same precision rule as spend).
- **F. Cross-function sign discipline (3 tests):** exactly ONE negative `creditsDelta` exists across the whole service file (`-cost` inside `spendAiCredits`) — all grants/refunds are positive; ledger type labels are stable (`usage`/`refund`/`topup` × 1 writer; `monthly_grant` × 2 writers — `grantMonthlyCredits` for renewal + `ensureAiCreditAccount` for first-time provisioning); every ledger writer sets `creditsBalanceAfter` (admin balance reconstruction depends on this).
- **G. Audit log discipline (2 tests):** all 4 mutation writers emit `auditLogFireAndForget` with `entityType:'ai_credit_account'` + `actorUserId:userId`; all `eventType` strings are stable kebab-dot literals (no template literals / interpolation — dynamic eventTypes break admin filtering and BI joins).

**Inconsistency noted (not a bug, not fixed by this task):** `ensureAiCreditAccount` emits its first-time `monthly_grant` audit log with `category:'ai'` while `grantMonthlyCredits` uses `category:'billing'`. Both are semantically monthly grants; future cleanup could harmonize them. Out of scope here — tests document current behavior; harmonization deferred to a billing-cleanup ticket.

### 1G.4 — Playwright route smoke tests
**Goal:** a small Playwright test per `/app/*` page: login → navigate → assert that the page renders the expected primitive markers (PageHead h1 text, KpiStrip cube count, no error boundary).
**Priority:** P1
**Files likely touched:** `e2e/` (new top-level folder), `playwright.config.ts`, `package.json` (add `e2e` script + `@playwright/test` devDep).
**Risk:** Medium — adds heavy dependency. Requires CI runner with browsers.
**Dependencies:** explicit user approval to add Playwright; staging API access.

### 1G.5 — Telegram intake regression tests
**Goal:** integration test that simulates the Telegram `/lead` flow → verifies client+deal+task are created with the right shape AND that AI coin spend honors the 3-state invariant (success/fallback/error → 1/0/0 coins).
**Priority:** P0
**Files likely touched:** `backend/test/integration/telegram-intake.test.ts` (new), test fixtures for forwarded message JSON.
**Risk:** Medium — needs a stubbed Telegram bot API and a stubbed EU gateway HMAC client.
**Dependencies:** 1G.3 first (so contract harness exists).

### 1G.6 — AI ledger invariant tests ✅ done 2026-06-02
**Goal:** unit tests that lock down the 3-state coin-spend invariant in `ai-credits.service.ts` + verify CSV export field ordering, providerCost > 0 on success, callStatus discipline.
**Result:** delivered as `backend/test/ai-ledger.contract.test.ts` (26 tests, source-scan pattern). See block above for details. CSV export coverage NOT included (CSV admin export is in `admin-ai-usage.controller.ts`, not the service file) — deferred to a future audit if/when the export is exercised by real billing audits.

### 1G.7 — Pre-deploy checklist automation ✅ done 2026-06-02
**Goal:** add a lightweight local script that validates the repo before a staging pre-deploy without runtime changes or external calls.
**Result:** `scripts/pre-deploy.sh` + root alias `npm run predeploy:local`.

**Checks included:**
- branch must be `dev`;
- working tree must be clean except explicitly allowed local untracked artifacts (`ai-workspace/.DS_Store`, `ai-workspace/architecture/comisio-developer-handbook.docx`);
- destructive Prisma drift checks: no `prisma migrate reset`; `db:push` guard must still fail; `db:push:force-dev` must route through `backend/scripts/db-push-guard.sh`;
- no raw `cm-overlay` outside `ModalShell.tsx`;
- no imports from `@/features/*/pages/*` outside router usage;
- no `#2D5BFF` in app CSS surfaces (legacy TSX edit/new pages remain deferred);
- narrow secret logging grep for obvious `process.env.*TOKEN/SECRET/KEY/PASSWORD/DATABASE_URL` or direct api/bearer token logs;
- `npm test --workspace backend`;
- `npm run build --workspace backend`;
- `npm run build --workspace frontend`;
- `npm --prefix eu-gateway test`.

**Explicitly not included:** migrations, `prisma db push`, `prisma migrate reset`, staging/production deploy, real Telegram calls, Playwright, Husky/pre-commit hooks, dependency additions, CI/CD changes.

**Known deferred cleanup:** `test.evometr.ru` still exists in CSP/smoke references and should be handled in a future scoped cleanup, not in 1G.7.

**Block 1 closure:** ARCH-REFACTOR-1A→1G is complete. Next recommended block: FLOW-QA-1 manual end-to-end realtor workflow QA.

---

## 8. Anti-patterns to catch in review

Quick checklist for code review on any PR after 1F:

- ❌ `<div className="dk-page-head">` markup inline in a new page — use `<PageHead>` primitive.
- ❌ `<div className="cm-overlay">…</div>` wrapper in a new modal — use `<ModalShell>`.
- ❌ `closeOnEscape={!childOpen}` local nested-modal guard — module-level `modalStack` handles topmost.
- ❌ New `function formatMoney` / `function parseNumberInput` / `function initials` in a component — import from `@/utils/`.
- ❌ Local `STATUS_LABELS` map in a new component when a shared one exists — import from `@/features/<feature>/constants`.
- ❌ New CSS rule added to `index.css` — must go to `styles/*.css` or `features/<feature>/<feature>.css`.
- ❌ `import { X } from '@/features/.../pages/...'` — extract `X` into `components/` first.
- ❌ `#2D5BFF` hex literal in a new TSX — use `var(--c-accent)`.
- ❌ `console.log(apiKey)` or any secret-bearing log — never log secrets.
- ❌ `prisma db push` invoked anywhere — use `db:migrate`.
- ❌ Migration with `DROP COLUMN` / `DROP TABLE` without explicit risk-acceptance + backup.
- ❌ Zod schema without the new field — silently strips, leads to P0-1-class bug.
- ❌ `console.log` left in code from debug session — remove before merge.
- ❌ TODO / FIXME with no ticket reference — link to BL-XXX in backlog or remove.
- ❌ New feature added without manual QA notes in PR description.

---

## 9. Related documents

- [comisio-frontend-architecture.md](./comisio-frontend-architecture.md) — frontend architecture rules (why).
- [comisio-developer-handbook.md](./comisio-developer-handbook.md) — practical recipes (how).
- [AGENTS.md](../../AGENTS.md) — short operational summary + agent rules.
- [ai-workspace/current-status.md](../current-status.md) — what is live, what's next.
- [backend/prisma/schema.prisma](../../backend/prisma/schema.prisma) — source of truth for fields.
- [backend/test/](../../backend/test/) — current backend test suite (13 files).
- [eu-gateway/test/hmac.test.ts](../../eu-gateway/test/hmac.test.ts) — HMAC roundtrip test.
