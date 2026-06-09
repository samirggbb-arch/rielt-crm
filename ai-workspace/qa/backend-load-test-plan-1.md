# BACKEND-LOAD-TEST-PLAN-1 — Load-testing plan for Comisio/RieltCRM

**Block:** BACKEND-LOAD-TEST-PLAN-1
**Date:** 2026-06-07
**Type:** planning-only (no runtime / test / schema / dependency changes; no scripts, no k6 install, no test runs)
**Status:** plan draft for owner review; gates BACKEND-LOAD-TEST-HARNESS-1.

---

## 1. Executive summary

This document is **planning-only**. No load tests are executed in this block, no k6 scripts are created, no dependencies are added, no runtime code is touched. The plan defines the **what / where / how / never** for the staged load-testing programme that follows Backend Refactor Phase #1 closure (2026-06-07) and the green STAGING-SMOKE-AFTER-REFACTOR-1 (2026-06-07).

Key invariants the plan must enforce:

- **Load testing will be performed only after the harness lands** (`BACKEND-LOAD-TEST-HARNESS-1`) and a **dry-run** (`BACKEND-LOAD-TEST-DRY-RUN-1`) confirms scripts behave correctly at smoke profile (5–10 VUs / 1–2 minutes).
- **Primary target = staging**, not production.
- **Production load testing is prohibited** except a tiny owner-approved read-only smoke (1–5 VUs / 1–2 min, reads only, no writes, no auth POSTs, no Avito, no Telegram bot, no admin).
- **Real Avito operations remain excluded** (no OAuth connect/callback, no import-items, no publish/feed-ready, no price sync, no stats sync, no webhook simulation against the real account) until `AVITO-INTEGRATION-SMOKE-1` is owner-approved.
- **Money-critical and admin-critical mutations** (Coin grants/revokes, plan grants, AI block/unblock, billing reads at scale) are **never load-tested**.
- **Security/AI Runtime phases stay deferred** and must NOT be mixed into the load-test programme: AVITO-TOKEN-ENCRYPT-AT-REST-1, APIKEY-HASH-AT-REST-1, AI-RUNTIME-QUEUE-READINESS-PLAN-1 (BL-198), Redis/Arq/worker runtime, AI Runtime, BL-174 schema work, second-wave hardening.

Owner ownership for this block: planning + sequencing. Owner ownership for `BACKEND-LOAD-TEST-RUN-1`: explicit go/no-go per test profile.

---

## 2. Scope

### Included

- **Backend API under normal CRM usage:** read endpoints + a controlled subset of write endpoints that don't touch money/admin/security.
- **Frontend SPA shell route availability:** `GET /`, `GET /app/dashboard`, `GET /app/integrations`, `GET /tg/auth` — verifies SPA fallback + CDN/Coolify edge behaviour.
- **Authenticated CRM reads:** clients / deals / tasks / properties / analytics / settings / AI balance.
- **Authenticated CRM writes (staging only):** create-client, create-task, optionally create-deal and create-property (no Avito chain).
- **Avito read-only endpoint smoke:** `GET /api/avito/account` only — proves the canonical-barrel resolution path under load. No Avito side effects.
- **Telegram/Mini App shell only:** `GET /tg/auth` (SPA fallback). No bot interactive flows, no webhook hits.

### Excluded (hard exclusions; do NOT relax without a new task block)

- **Real Avito OAuth/import/publish/sync/webhook** — reserved for `AVITO-INTEGRATION-SMOKE-1`.
- **Destructive production writes** of any kind.
- **AI Runtime / Redis / Arq paths** — none exist in runtime yet; do not add.
- **Token encryption / security migration paths** — AVITO-TOKEN-ENCRYPT-AT-REST-1 and APIKEY-HASH-AT-REST-1 stay deferred.
- **Massive production traffic** — production gets only a tiny owner-approved read-only smoke (§6 "Production tiny smoke").
- **Admin mutating endpoints** — never load-tested:
  - `POST /api/admin/access`, `DELETE /api/admin/access/:id`
  - `POST /api/admin/users/:id/grant-plan`, `DELETE /api/admin/users/:id/plan`
  - `POST /api/admin/users/:id/grant-coins`, `POST /api/admin/users/:id/revoke-coins`, `POST /api/admin/users/:id/revoke-available-coins`
  - `POST /api/admin/users/:id/set-monthly-coins-limit`
  - `POST /api/admin/users/:id/block-ai`, `POST /api/admin/users/:id/unblock-ai`
- **Telegram bot endpoints (`/api/telegram/bot/*`, 18 endpoints + `/webhook` + `/webhook/test`)** — never load-tested under this plan; cross-tenant bot-secret contract; out of scope.
- **Auth `forgot-password` + `reset-password`** — would generate email noise; deferred.
- **Auth `telegram-miniapp` HMAC** — requires real Telegram `initData`; deferred.
- **Property `POST /api/properties/import`** — chains into Avito-style import flow; excluded until AVITO-INTEGRATION-SMOKE-1.
- **Property photos delete** — not on hot path; excluded.
- **Settings writes (`profile`/`notifications`/`modules`/`team`/`api-keys`)** — API-key surface touches the security migration; excluded.
- **Deals `rent-action`** — Russian-business-flow side effects; excluded until a dedicated rent-flow plan.
- **Deals delete** — destructive; excluded until reset plan finalised (see §4).

---

## 3. Environments

### Staging (primary target)

- **Frontend staging URL:** `https://staging.evometr.ru`
- **Backend staging API URL:** `https://staging.evometr.ru/api`
- **Telegram Mini App staging route:** `https://staging.evometr.ru/tg/auth`
- **Health endpoint:** `https://staging.evometr.ru/api/health`
- **Deploy lifecycle:** Coolify-managed. Confirm uptime > 60s before starting any baseline/spike/soak; restart implies a fresh start.

### Production (off-limits by default)

- **Production frontend:** `https://comisio.ru`
- **Production API:** `https://comisio.ru/api`
- **Allowed against production:** **only** the §6 "Production tiny smoke" profile, **only** after owner gives explicit per-run go/no-go. Default = off.
- **Forbidden against production:** all writes; auth POSTs; Avito; Telegram bot; admin; CSV export.

### Local (dry-run only)

- Local backend may be used by `BACKEND-LOAD-TEST-DRY-RUN-1` to confirm k6 scripts compile/run at smoke profile against `http://localhost:3000`. **No production-shaped load runs locally.**

---

## 4. Test-data requirements

- **Dedicated staging test user** (suggested email `loadtest@comisio.ru` or owner-chosen). Pre-seeded by owner once; reused for all runs.
- **Seeded fixtures** on staging:
  - 50–200 `clients` rows.
  - 50–200 `deals` rows.
  - 50–200 `properties` rows (no Avito linkage).
  - 200–500 `tasks` rows.
  - Optional: a few `showings` rows.
- **Safe delete/reset strategy:**
  - Writes performed by load tests must be tagged in their payload (e.g. `notes` contains `"[loadtest]"`) so an owner-side cleanup query can remove them.
  - Reset SQL is **out of scope** for this plan; document the convention so `BACKEND-LOAD-TEST-HARNESS-1` can implement it.
- **No real customer data** — staging dataset must be synthetic.
- **No real Avito account operations** — load tests touch only `GET /api/avito/account`, which is read-only and returns a documented "connected/disconnected" envelope.
- **No destructive operations on production** — production CSV exports, profile updates, settings updates, deal stage patches, and admin mutations are all off-limits.

---

## 5. Scenario groups

### A. Public smoke

| Endpoint | Method | Auth | Expected status |
|---|---|---|---|
| `/` | GET | no | 200 HTML |
| `/app/dashboard` | GET | no | 200 HTML (SPA fallback) |
| `/app/integrations` | GET | no | 200 HTML (SPA fallback) |
| `/tg/auth` | GET | no | 200 HTML (SPA fallback) |
| `/api/health` | GET | no | 200 JSON `{status:ok, ...}` |

### B. Auth flow

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/auth/login` | POST | no | reuse staging test user; rate-limit-friendly cadence |
| `/api/auth/me` | GET | yes | cookie/JWT session reuse |
| `/api/auth/logout` | POST | yes | optional; once per VU at end |

- Excluded from this group: `signup`, `forgot-password`, `reset-password`, `change-password`, `telegram-miniapp`.

### C. Dashboard read

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/analytics` | GET | yes | heavier endpoint; bigger p95 budget |
| `/api/tasks` | GET | yes | summary; small payloads |
| `/api/deals?limit=20` | GET | yes | list |

### D. CRM list reads

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/clients?limit=20` | GET | yes | list |
| `/api/deals?limit=20` | GET | yes | list |
| `/api/tasks` | GET | yes | list |
| `/api/properties?limit=20` | GET | yes | list |
| `/api/settings` | GET | yes | profile/modules read |
| `/api/ai/balance` | GET | yes | small JSON; no Coin spend |
| `/api/telegram/connection` | GET | yes | small JSON |

### E. CRM controlled writes — staging only

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/clients` | POST | yes | `notes` tagged `[loadtest]` |
| `/api/tasks` | POST | yes | `description` tagged `[loadtest]` |
| `/api/deals` | POST | yes (optional) | start without amount; tagged |
| `/api/properties` | POST | yes (optional) | minimal payload; **no Avito chain** |

- Excluded from this group on first run: `update`, `delete`, `patch-status`, `patch-stage`, `rent-action`, `tasks-on-deal`, `showings-on-deal`, `properties/import`, `properties/photos delete`.

### F. Calendar / tasks

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/tasks` | GET | yes | list |
| `/api/tasks` | POST | yes | create (tagged) |
| `/api/tasks/:id` | PATCH | yes (optional) | status toggle; only on tasks created by this run |

### G. Avito safe-only

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/avito/account` | GET | yes | proves canonical-barrel resolution under load |

- Excluded: `/oauth/connect`, `/oauth/callback`, `/account` DELETE (disconnect), `/import-items`, `/properties/:id/publication`, `/properties/:id/publish`, `/properties/:id/sync-price`, `/properties/:id/stats`, `/feed/:token.xml`, `/incoming-message`.

### H. Telegram / Mini App shell

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/tg/auth` | GET | no | SPA fallback shell |

- Excluded: all `/api/telegram/bot/*` endpoints; `/api/telegram/webhook`; `/api/telegram/webhook/test`; `/api/telegram/link-token` POST.

---

## 6. Load profiles

| Profile | VUs | Duration | Use | Notes |
|---|---|---|---|---|
| **Smoke** | 5–10 | 1–2 min | sanity-check scripts | safe for first run; covers groups A + B + D |
| **Baseline** | 25–50 | 5–10 min | normal-load characterisation | covers A + B + C + D + small E + F + G |
| **Spike** | ramp 10 → 100 | 1–3 min | burst behaviour | mostly group A + D; brief E |
| **Soak** | 25–50 | 30–60 min | memory / connection leak detection | A + D only; watch §7 metrics |
| **Production tiny smoke** | 1–5 | 1–2 min | sanity check post-deploy | **read-only, owner-approved per run**; group A + read-only D only; no auth POSTs; no Avito; no Telegram |

---

## 7. Metrics

Collect for every test run:

- **Throughput:** requests per second per endpoint group + total.
- **Error rate:** % non-2xx + % non-3xx (separately count 4xx vs 5xx).
- **HTTP 5xx:** absolute count + rate.
- **HTTP 429:** absolute count + rate (rate-limiter behaviour).
- **Latency percentiles per endpoint group:** p50 / p95 / p99.
- **DB connection behaviour** (if observable via Coolify or backend logs): connection-pool size; wait time; `PrismaClientInitializationError` count.
- **CPU / RAM** (if Coolify exposes): per-container utilisation; peak.
- **Backend logs:** error count; stack-trace pattern frequency.
- **Prisma errors:** any `PrismaClientKnownRequestError` / `PrismaClientUnknownRequestError`.
- **Event loop delay** (if `node:perf_hooks` exposes via /metrics in future).
- **Memory growth during soak:** RSS over time; flag > 5% growth per 30 min.
- **External dependency failures:** Anthropic gateway timeouts; Supabase 5xx; Telegram API errors (should be zero in this plan).

---

## 8. Pass/fail thresholds

Initial budgets (refine after first baseline run):

| Metric | Threshold | Stage |
|---|---|---|
| `/api/health` p95 | < 300 ms | smoke / baseline / spike / soak |
| Common CRM reads (clients / deals / tasks / properties / settings / ai/balance) p95 | < 800 ms | baseline / spike |
| Heavier reads (`/api/analytics`, `/api/deals/export.csv`) p95 | < 2500 ms (target < 1500 ms) | baseline; **excluded** from spike |
| Write operations (create-client / create-task / create-deal / create-property) p95 | < 1500 ms | baseline |
| 5xx rate | **= 0** | smoke |
| 5xx rate | < 1% | baseline / spike |
| 5xx rate | < 0.1% | soak |
| 429 rate | acceptable **only** if rate-limiter intentionally triggers (document expected per-IP cadence); otherwise = 0 | all profiles |
| Crash loop | **never** — `/api/health` must return 200 throughout | all profiles |
| `PrismaClientInitializationError` | **= 0** | all profiles |
| DB connection exhaustion | **= 0** | all profiles |
| Sustained memory growth during soak | < 5% RSS per 30 min | soak |
| Event loop delay p99 | < 200 ms (target < 50 ms) | baseline / soak |

Any threshold breach during smoke or baseline → escalate to `BACKEND-PERFORMANCE-FIXES-1`. Any breach during the **production tiny smoke** → immediate abort + owner notification.

---

## 9. Risk controls

- **Do NOT load test production** except the §6 "Production tiny smoke" profile (1–5 VUs / 1–2 min / read-only / owner-approved per run). Default = off.
- **Do NOT run destructive writes** without the test-data tagging + cleanup plan from §4 already in place.
- **Do NOT touch the real Avito account.** `GET /api/avito/account` is the only Avito endpoint in scope and it is read-only. All other Avito surfaces are off-limits.
- **Do NOT hit external Avito operations** under any profile — reserved for `AVITO-INTEGRATION-SMOKE-1`.
- **Do NOT run AI-costly flows** unless a budget guard is explicit (no such flows are in scope here; this is a forward-looking rule for future AI-Runtime load).
- **Stop test immediately on any of the following:**
  - 5xx spike (> 1% sustained for > 30 s in baseline/spike; > 0.1% sustained for > 5 min in soak).
  - DB connection exhaustion (pool-saturated; > 30 s wait time observed).
  - CPU / RAM runaway (> 90% sustained > 60 s).
  - Auth failure loop (> 10 consecutive 401s when the same valid token should produce 200).
  - Unexpected write amplification (> 10× expected DB writes per VU per minute — implies a bug, not load).
  - External provider rate limit (Anthropic / Telegram / Avito returns 429 — this plan should never produce that; if it does, abort).
- **Rollback plan if production smoke goes wrong:** stop the test process, confirm `/api/health` is 200 within 60 s, page owner.
- **Coordinate with Coolify:** confirm staging deploy is stable (uptime > 60 s on `/api/health`) before starting baseline/spike/soak.
- **Don't run two test profiles in parallel** against the same target.
- **Tag every run** with `RUN_ID` so the test report can correlate logs.

---

## 10. Proposed k6 harness structure (for BACKEND-LOAD-TEST-HARNESS-1)

> **Do NOT create these files in this block.** This section is the future folder map for `BACKEND-LOAD-TEST-HARNESS-1`.

```
load-tests/
└── k6/
    ├── README.md                        — how to run; safety rules; per-profile cheatsheet
    ├── config.js                        — env vars: BASE_URL, AUTH_EMAIL, AUTH_PASSWORD, RUN_ID; never commit creds
    ├── smoke.js                         — entry point for §6 Smoke profile
    ├── baseline.js                      — entry point for §6 Baseline profile
    ├── spike.js                         — entry point for §6 Spike profile
    ├── soak.js                          — entry point for §6 Soak profile
    ├── scenarios/
    │   ├── public-smoke.js              — group A
    │   ├── auth.js                      — group B (login + me; logout optional)
    │   ├── crm-read.js                  — groups C + D
    │   ├── crm-write-staging-only.js    — group E (gated by BASE_URL check; refuses prod)
    │   ├── avito-readonly.js            — group G (only GET /api/avito/account)
    │   └── tg-shell.js                  — group H
    └── utils/
        ├── auth.js                      — POST /api/auth/login + cookie/JWT reuse
        └── http.js                      — shared headers, timeout, tagging helpers
```

Constraints on the future harness:

- Refuse to run write scenarios when `BASE_URL` resolves to a production host (`comisio.ru` / `www.comisio.ru`).
- Refuse to run any scenario beyond `public-smoke.js` + `crm-read.js` against production.
- Never commit credentials; `AUTH_*` env vars only.
- Tag write-scenario payloads with `[loadtest]` and a `RUN_ID`.
- Per-scenario k6 `thresholds` block aligned with §8.

---

## 11. Execution order

1. **BACKEND-LOAD-TEST-PLAN-1** — this block; planning-only. ✅ delivered 2026-06-07.
2. **BACKEND-LOAD-TEST-HARNESS-1** — create the `load-tests/k6/` files per §10. Compile-check only; no runs.
3. **BACKEND-LOAD-TEST-DRY-RUN-1** — execute `smoke.js` against local or staging at 5–10 VUs / 1–2 min to confirm scripts behave; thresholds are sane.
4. **BACKEND-LOAD-TEST-RUN-1** — execute Baseline (then Spike, then Soak — staged) against **staging**; collect §12 report.
5. **BACKEND-PERFORMANCE-FIXES-1** — only if §8 thresholds are breached. Each fix is its own task block.
6. **Optional: PROD-TINY-READONLY-SMOKE-1** — only after owner explicitly approves. Strictly §6 "Production tiny smoke" profile.

---

## 12. Reporting template (for BACKEND-LOAD-TEST-RUN-1)

Each future run must produce a report with these fields:

- **Environment:** staging / local / production-smoke.
- **Target URL:** full `BASE_URL`.
- **Commit SHA:** `git rev-parse HEAD` at run time.
- **Date / time:** ISO-8601 start + end.
- **Test profile:** smoke / baseline / spike / soak / production-tiny-smoke.
- **VUs / duration / ramp:** numeric.
- **Endpoint groups:** A / B / C / D / E / F / G / H — per §5.
- **Latency:** p50 / p95 / p99 per endpoint group + global.
- **Throughput:** RPS per endpoint group + total.
- **Error rate:** non-2xx %, 4xx %, 5xx %, 429 %.
- **5xx / 429 counts:** absolute.
- **CPU / RAM notes:** if Coolify exposes; otherwise mark `not observed`.
- **DB notes:** Prisma errors; connection-pool saturation; longest query.
- **Log findings:** stack-trace patterns; unhandled exceptions.
- **Pass / fail:** per §8 threshold matrix.
- **Fix-block recommendations:** specific endpoint groups + suggested IDs (e.g. `ANALYTICS-PERF-FIX-1`, `DEALS-LIST-PAGINATION-FIX-1`).

---

## 13. Deferred items

The following items are NOT part of the load-testing programme and must NOT be mixed into any RUN block. They are listed here to make the boundary explicit:

- **AVITO-INTEGRATION-SMOKE-1** — real Avito operations (OAuth connect/callback, import-items, publish, sync-price, get-stats, webhook ingest). Owner-gated; separate task.
- **AVITO-TOKEN-ENCRYPT-AT-REST-1** — security migration; owner-gated.
- **APIKEY-HASH-AT-REST-1** — settings security migration; owner-gated.
- **AI-RUNTIME-QUEUE-READINESS-PLAN-1 (BL-198)** — planning-only block; not on the load-test critical path.
- **AI Runtime / Redis / Arq / worker runtime** — out of scope; nothing to load-test until they exist in runtime.
- **BL-174 PROPERTY-LISTING-CATEGORY-PERSISTENCE-1** — Prisma schema change; owner approval required.
- **Second-wave hardening** — Telegram / Settings / Deals / Clients / Properties / Admin; separate task series.
- **EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1** — frontend audit + owner approval.
- **REAL-DEVICE-QA-1 (BL-128)** — owner-deferred mobile physical session.
- **Admin mutating endpoints + Telegram bot endpoints** — never load-tested under this plan.

---

## Update log

- **2026-06-07** — plan created. Status: draft for owner review. Gates `BACKEND-LOAD-TEST-HARNESS-1`.
- **2026-06-08** — `BACKEND-LOAD-TEST-RUN-1` 🔴 smoke gate failed (`http_req_failed = 62.17 %` from `express-rate-limit` 429 storm — single-IP 5-VU smoke exhausts the 300/window budget). Latency p(95) 119 ms ✅, 0 % 5xx ✅. Baseline/Spike/Soak NOT run per safety rule. Detail: `backend-load-test-run-1-report.md`.
- **2026-06-09 (bearer run, Option B)** — `AUTH-ENABLED-CRM-LOAD-TEST-1` **✅ PASS**. Owner switched to `AUTH_TOKEN` bearer (no login calls → `authLimiter` untouched). All four profiles green: sanity 150/150 p95 159 ms; baseline (25 VU / 5 m) 33,210/33,210 p95 142 ms; spike (→100 VU) 34,524/34,524 p95 194 ms; soak (25 VU / 30 m) 197,460/197,460 p95 141 ms/p99 205 ms. Combined 132,672 reqs, 0.00 % failed, 0 5xx, 0 429. All authenticated CRM reads 200; no token expiry; latency stable. **§5 confirmed:** for the auth gate, **bearer (`AUTH_TOKEN`) is the correct mode** — email/password mode collides with `authLimiter` (5/15 min/IP) because the harness logs in every iteration. **🔓 AI Runtime gate OPEN (owner-gated).** Detail: `auth-enabled-crm-load-test-1-report.md` (bearer-run section).
- **2026-06-09 (re-entry)** — `AUTH-ENABLED-CRM-LOAD-TEST-1` creds supplied, **auth sanity probe RED → STOP**. `canAuth()` true; auth scenario ran; but `POST /api/auth/login` 0/10 = all 429 (`authLimiter` 5/15 min per IP, intentionally NOT bypassed by `LOAD_TEST_BYPASS_IPS`). **§5 (Scenario groups) addendum:** Group B (auth) in email/password mode logs in **every iteration** (harness `ensureSession` per-iteration), which collides with `authLimiter` and saturates the per-IP login budget — especially on a CGNAT-shared runner IP. **For the auth gate, prefer Option B `AUTH_TOKEN` bearer** (no login calls; `authLimiter` untouched) or land `LOAD-TEST-AUTH-FIX-1` (per-VU session cache) first. Backend behaved correctly (0 5xx; the 429s are authLimiter by design). Detail: `auth-enabled-crm-load-test-1-report.md` (re-entry section).
- **2026-06-09** — `AUTH-ENABLED-CRM-LOAD-TEST-1` ⏸ BLOCKED on staging credentials (owner/manual prerequisite). No `LOADTEST_EMAIL`/`LOADTEST_PASSWORD`/`AUTH_TOKEN` in local env → `canAuth()` false → STOP. **§4 (Test-data requirements) reminder:** the auth run needs a dedicated staging test user supplied via local env (never committed) with enough data for meaningful CRM reads. **§5 (Scenario groups) reminder:** the auth gate exercises Group B (auth) + Groups C+D (CRM reads via `scenarios/crm-read.js`); writes (Group E) stay off unless owner sets `ALLOW_STAGING_WRITES=true`. Detail: `auth-enabled-crm-load-test-1-report.md`.
- **2026-06-08** — `BACKEND-LOAD-TEST-RUN-1-RERUN` ✅🟡 done. Smoke + Baseline + Spike fully green. Soak owner-approved 30 min: backend-side green (0 5xx; p(95) 121 ms; latency essentially flat across all 4 profiles) but `http_req_failed` crossed via runner-side NAT egress-IP rotation. **§3 (Environments) addendum:** for runners behind carrier-grade NAT, owner should either (a) register the full NAT pool (operationally fragile), (b) use a dedicated static-IP VPS runner, or (c) wait for `RATE-LIMIT-TUNING-2` to add CIDR support. Detail: `backend-load-test-run-1-rerun-report.md`.
- **2026-06-08** — `RATE-LIMIT-TUNING-1` ✅ done. Env-driven IP bypass on the global limiter only. `LOAD_TEST_BYPASS_IPS` env var (default empty; exact-match IPs; no CIDR; no substring matching). `authLimiter` (5/15 min) and `uploadLimiter` (20/15 min) untouched. Production behaviour unchanged when env unset. **§3 (Environments)** addendum: for staging load-test windows, owner sets `LOAD_TEST_BYPASS_IPS=<runner-public-IP>` on Coolify, verifies the `[rate-limit] LOAD_TEST_BYPASS_IPS active: …` startup log, runs the desired profile, then unsets the env after the window. **§5 (Scenario groups)** unchanged. **§7 (Metrics)** unchanged. **§8 (Pass/fail thresholds)** unchanged. **§9 (Risk controls)** addendum: never set `LOAD_TEST_BYPASS_IPS` in production unless owner explicitly approves; bypass affects ONLY the global limiter — authLimiter / uploadLimiter stay on. Backend tests 1477 → 1506/1506 (+29). Gates **re-run of BACKEND-LOAD-TEST-RUN-1**.
- **2026-06-08** — `BACKEND-LOAD-TEST-HARNESS-1` ✅ done. The `load-tests/k6/` folder structure described in §10 is now scaffolded (14 files: `config.js`, `utils/{http,auth}.js`, `scenarios/{public-smoke,auth,crm-read,crm-write-staging-only,avito-readonly,tg-shell}.js`, `smoke.js`, `baseline.js`, `spike.js`, `soak.js`, `README.md`). The harness implements every safety constraint listed in this plan: writes gated by `requireNotProductionForWrites()` + `ALLOW_STAGING_WRITES`; production blocked from baseline/spike/soak; only `smoke.js` allows production via `ALLOW_PRODUCTION_READONLY`; real Avito endpoints excluded (only `GET /api/avito/account` exercised); `[loadtest] RUN_ID` tagging convention via `loadtestTag()`; no DELETE wrapper. Static safety guarded by `backend/test/load-test-harness.contract.test.ts` (+61 source-scan tests). 0 npm deps added; 0 k6 install; 0 load tests run. Backend baseline 1416 → 1477/1477. Gates `BACKEND-LOAD-TEST-DRY-RUN-1`.
