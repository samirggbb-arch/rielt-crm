# AUTH-ENABLED-CRM-LOAD-TEST-1 — QA report

**Block:** AUTH-ENABLED-CRM-LOAD-TEST-1
**Date:** 2026-06-09
**Type:** authenticated CRM load-test gate (required before AI Runtime).
**Result:** ⏸ **BLOCKED — owner/manual prerequisite.** No staging auth credentials present in the local environment, so `canAuth()` is definitively `false`. Per the block's credential safety check, **STOP** — no auth-enabled profile was run. Everything credential-independent is green and ready; the *only* missing piece is the staging test-user credentials. **0 production traffic. 0 real Avito ops. 0 staging writes. 0 auth-enabled load run. 0 runtime / test / schema / dependency changes. 0 secrets printed or written.**

---

## 1. Scope and safety constraints

### Scope (executed)

- ✅ Credential presence check (values never printed).
- ✅ Pre-run local validation (tests + builds + predeploy).
- ✅ k6 availability + `k6 inspect` baseline / spike / soak.
- ✅ `canAuth()` logic confirmed from harness source.
- ✅ Staging bypass status probe (single `/api/health` check, informational).
- ⏸ Auth sanity probe — **NOT run** (no credentials → `canAuth()` false).
- ⏸ Auth baseline / spike / soak — **NOT run** (gated behind a green auth sanity probe).

### Safety constraints honored

- ✅ No runtime source / backend/src / frontend / tests / Prisma / migrations changes.
- ✅ No npm dependencies added.
- ✅ **No secrets printed in terminal, written to docs, or committed.** Credential check reports presence only.
- ✅ No production credentials used (none used at all).
- ✅ `BASE_URL` never pointed at production. No production traffic.
- ✅ `ALLOW_PRODUCTION_READONLY` unset. `ENABLE_AVITO_REAL_ACTIONS` stays hard-off `false` in `config.js`.
- ✅ `ALLOW_STAGING_WRITES` unset. No writes.
- ✅ No real Avito operations.
- ✅ No auth implementation / AI ledger / Telegram bot runtime / EU gateway / Redis-Arq / AI Runtime / property thumbnail changes.
- ✅ No "while-I'm-here" refactors.

---

## 2. Pre-run validation

| Check | Result |
|---|---|
| `git status --short` | clean (only `.DS_Store` + 2 docx outside scope) |
| `git diff --check` | clean |
| `npm test --workspace backend` | **1506/1506 pass** |
| `npm run build --workspace backend` | clean (`tsc`) |
| `npm run build --workspace frontend` | clean in 630ms (untouched) |
| `npm --prefix eu-gateway test` | 31/31 |
| `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | passed |
| `which k6` / `k6 version` | `/opt/homebrew/bin/k6` / `v2.0.0` |
| `k6 inspect baseline.js / spike.js / soak.js` | all parsed cleanly; 0 HTTP traffic |

✅ Green. The harness and backend are fully ready for an auth-enabled run.

---

## 3. Auth method used (without secrets)

| Method | Presence |
|---|---|
| `LOADTEST_EMAIL` + `LOADTEST_PASSWORD` | **NOT present** |
| `AUTH_TOKEN` | **NOT present** |

**No auth method available.** No values were read or printed — presence-only check.

---

## 4. canAuth() confirmation

Confirmed from harness source (`load-tests/k6/scenarios/auth.js` + `load-tests/k6/utils/auth.js`):

```
canAuth() = hasStaticToken() || hasLoginCredentials()
hasStaticToken()      = Boolean(AUTH_TOKEN && AUTH_TOKEN.length > 0)          → false (AUTH_TOKEN absent)
hasLoginCredentials() = Boolean(__ENV.LOADTEST_EMAIL && __ENV.LOADTEST_PASSWORD) → false (both absent)
```

→ **`canAuth()` is definitively `false`** in the current environment.

Consequence: `baseline.js` / `spike.js` / `soak.js` all gate their auth + CRM-read + Avito-readonly scenarios behind `if (canAuth())`. With `canAuth()` false, running any of them now would reproduce the **public-only** foundation that was already accepted (LOAD-TEST-FOUNDATION-DECISION-1). That produces no new information about the authenticated CRM data path and would consume staging rate-limit budget for nothing. **They were therefore NOT run.**

---

## 5. Auth sanity probe result

⏸ **NOT run.** Blocked on the missing credentials (§3). The intended probe (recorded so the next agent can copy-paste once owner supplies creds via env — values must come from env, never inline) is:

```bash
# Option A — email/password (staging test user only)
BASE_URL=https://staging.evometr.ru \
  LOADTEST_EMAIL="$LOADTEST_EMAIL" LOADTEST_PASSWORD="$LOADTEST_PASSWORD" \
  k6 run --vus 1 --duration 30s load-tests/k6/smoke.js

# Option B — pre-extracted staging JWT
BASE_URL=https://staging.evometr.ru \
  AUTH_TOKEN="$AUTH_TOKEN" \
  k6 run --vus 1 --duration 30s load-tests/k6/smoke.js
```

**Hard requirement for the next run:** the report must state `canAuth()` true / auth scenario ran. If `canAuth()` is false, STOP. If auth fails with a 401 loop, STOP and propose `LOAD-TEST-AUTH-FIX-1` or `AUTH-CREDS-STAGING-FIX-1`.

---

## 6. Auth baseline result

⏸ **NOT run** (depends on a green auth sanity probe). Intended command:

```bash
BASE_URL=https://staging.evometr.ru \
  LOADTEST_EMAIL="$LOADTEST_EMAIL" LOADTEST_PASSWORD="$LOADTEST_PASSWORD" \
  k6 run load-tests/k6/baseline.js
# ALLOW_STAGING_WRITES stays unset → writes never run.
```

Exercises (via `scenarios/crm-read.js`): `/api/clients?limit=10`, `/api/deals?limit=10`, `/api/tasks`, `/api/properties?limit=10`, `/api/analytics`, `/api/settings`, `/api/ai/balance`. Thresholds per plan §8 (common reads p(95) < 800 ms; analytics p(95) < 2500 ms; 5xx < 1 %; 401 loop = 0; 429 storm = 0).

---

## 7. Auth spike result

⏸ **NOT run** (depends on a green auth baseline).

---

## 8. Auth soak result

⏸ **NOT run** (depends on a green auth spike + explicit owner approval for the 30-min run). Note the carrier-grade-NAT caveat from BACKEND-LOAD-TEST-RUN-1-RERUN F5: a 30-min soak from this runner may again hit the egress-IP rotation. Prefer a static-IP runner or land `RATE-LIMIT-TUNING-2` (CIDR) first if a clean auth soak is required; or accept the same "backend-side green, formal-partial" interpretation.

---

## 9. Logs / monitoring

🟡 **Owner / manual.** No Coolify access from this CLI. Informational external probe:

- Current runner egress IP: `185.77.216.28` (the originally-registered IP — the carrier-grade NAT happened to land on it this session).
- `GET /api/health` → `200 OK`, `uptime ≈ 273 s`, **no `x-ratelimit-*` headers** → the `LOAD_TEST_BYPASS_IPS` bypass is **currently active** for this runner IP. (Owner prereq #1 satisfied at this instant; note the NAT pool can rotate the egress IP mid-run as seen in the rerun soak.)

When the auth run does happen, owner should check Coolify → backend logs for: the `[rate-limit] LOAD_TEST_BYPASS_IPS active: …` startup line; no `[error] 5xx`; no `PrismaClientInitializationError`; no auth failure loop.

---

## 10. Findings and severity

| # | Surface | Severity | Status | Fix-block / prereq |
|---|---|---|---|---|
| **F1** | **No staging auth credentials in env (`LOADTEST_EMAIL`/`LOADTEST_PASSWORD` and `AUTH_TOKEN` both absent)** | **⏸ / 🟡** | **Owner/manual prerequisite — blocks the entire auth gate** | **Owner provides staging test-user creds via local env (Option A or B). Tracked as `AUTH-CREDS-STAGING-FIX-1` if creds need to be provisioned.** |
| F2 | Pre-run validation (1506 tests + builds + predeploy) | — | ✅ Green | — |
| F3 | k6 availability + inspect baseline/spike/soak | — | ✅ Green | — |
| F4 | `canAuth()` logic | — | ✅ Confirmed false from source (expected with no creds) | — |
| F5 | Staging bypass status (current runner IP) | — | ✅ Active at probe time | (NAT rotation caveat — see F5 of rerun report) |
| F6 | Auth sanity probe / baseline / spike / soak | — | ⏸ Not run (blocked on F1) | — |
| F7 | Staging test-user data sufficiency (clients/deals/tasks/properties/analytics) | — | 🟡 Unverifiable without creds | If reads return empty under load → `AUTH-LOAD-TEST-DATA-SEED-1` |
| F8 | Production traffic | — | ⏸ Not tested by design — forbidden | — |
| F9 | Real Avito operations | — | ⏸ Not tested by design — forbidden | — |

**0 🔴 bugs.** The single blocker (F1) is a missing owner/manual prerequisite, not a defect.

---

## 11. Pass / fail decision

⏸ **INCONCLUSIVE — gate not exercised.** The authenticated CRM load test could not run because no staging credentials were available. This is **not** a fail (no auth path was tested and found wanting); it is a **blocked** state pending the owner prerequisite.

The harness, backend, and bypass are all verified ready. The moment the owner supplies `LOADTEST_EMAIL`+`LOADTEST_PASSWORD` (or `AUTH_TOKEN`) via local env, the run can proceed: auth sanity probe → baseline → spike → (owner-approved) soak.

---

## 12. Whether AI Runtime planning is allowed next

❌ **No.** Per LOAD-TEST-FOUNDATION-DECISION-1, AI Runtime is gated behind a **green** AUTH-ENABLED-CRM-LOAD-TEST-1. This block did not exercise the authenticated CRM data path, so the gate remains **closed**. AI Runtime planning stays deferred until the auth gate runs and passes.

---

## 13. Reminder to unset `LOAD_TEST_BYPASS_IPS`

⚠ **Owner action:** the bypass is currently active for the runner IP. If the load-test window is **not** continuing immediately (e.g. credentials won't be available soon), **unset `LOAD_TEST_BYPASS_IPS` on staging Coolify and redeploy** so the production-shape global limiter (300/15 min per IP) is restored on staging. If credentials are coming shortly and the auth run will follow, the bypass may be left set for that window, then unset afterward.

Agent does **not** change Coolify env from code.

---

---

## Re-entry 2026-06-09 (credentials supplied via external env file) — sanity probe RED → STOP

Owner supplied a staging-only test user via an external env file (`$HOME/.comisio-loadtest.env`, outside the repo, never committed). The file was sourced **inline only**; values were never printed, logged, or written.

### Credential presence + canAuth()

| Item | Result |
|---|---|
| `LOADTEST_EMAIL` present | **yes** |
| `LOADTEST_PASSWORD` present | **yes** |
| `AUTH_TOKEN` present | no |
| `canAuth()` | **true** |

### Auth sanity probe

```bash
set -a; . "$HOME/.comisio-loadtest.env"; set +a
BASE_URL=https://staging.evometr.ru k6 run --vus 1 --duration 30s load-tests/k6/smoke.js
```

- **Window:** 2026-06-09 08:16:36 → 08:17:07 UTC; 1 VU; 10 iterations; 70 http_reqs.
- **canAuth() true; auth scenario RAN** (it attempted login every iteration).

| Check | Pass / Total | Verdict |
|---|---|---|
| `GET /api/health status is 200` | 10/10 | ✅ |
| `GET / status is 200` | 10/10 | ✅ |
| `GET /app/dashboard status is 200` | 10/10 | ✅ |
| `GET /app/integrations status is 200` | 10/10 | ✅ |
| `GET /tg/auth status is 200` | 10/10 | ✅ |
| all `no 5xx` checks | 70/70 | ✅ (**0 5xx**) |
| **`POST /api/auth/login status is 200`** | **0/10** | ❌ **all 429** |

| Metric | Value | Threshold | Verdict |
|---|---|---|---|
| `http_req_failed` | 14.28 % (10 of 70 — the 10 login 429s) | `rate<0.05` | ❌ crossed |
| `http_req_duration` p(95) | 125.49 ms | `<800` | ✅ |
| `http_req_duration` p(99) | 780.51 ms | `<2500` | ✅ |
| 5xx | 0 | — | ✅ |
| error surfaced | `[loadtest-auth] login failed with status 429` | — | authLimiter |

**`crmReads` and `avitoReadonly` did NOT run** — `authFlow()` throws when `ensureSession()` gets a 429 on login, so the iteration aborts before reaching the CRM-read scenario. The authenticated CRM data path was therefore **still not exercised**.

### Root cause (NOT a backend defect)

Two compounding factors, both confirmed from source:

1. **Harness logs in every iteration.** `scenarios/auth.js → authFlow()` calls `utils/auth.js → ensureSession()` each iteration, and in email/password mode `ensureSession()` performs a fresh `POST /api/auth/login` every time. There is no per-VU session caching.
2. **`authLimiter` (5 / 15 min per IP) is intentionally NOT bypassed.** RATE-LIMIT-TUNING-1 deliberately scoped `LOAD_TEST_BYPASS_IPS` to the **global** limiter only; `authLimiter` (credential-stuffing protection on `/api/auth/login`) stays active by design (pinned by `backend/test/rate-limit-loadtest.contract.test.ts`). So even a 1-VU probe exhausts the 5-login budget within the first few iterations.

The `0/10` (rather than the `5/10` a fresh window would give) additionally indicates the per-IP login budget was **already consumed** — consistent with the runner sitting behind a carrier-grade NAT pool shared with unrelated users (same NAT-rotation environment seen in BACKEND-LOAD-TEST-RUN-1-RERUN F5). On a CGNAT-shared IP, a 5/15 min per-IP login limit is trivially saturated by other tenants.

**The backend behaved correctly:** SPA shell + `/api/health` all 200 (p95 125 ms, 0 5xx); the login 429s are `authLimiter` doing its job. This is a **harness + load-runner-environment** limitation, not a Comisio backend bug.

### Decision: STOP. Do not run baseline / spike / soak.

The user's instruction was: proceed to baseline only **if the sanity probe is green**. It is RED. At 25 VU the baseline would be a far worse login-429 storm (25 VU × ~111 logins each over 5 min, all from one IP, against a 5/15 min limit) and would still never exercise `crmReads`. Running it would generate pointless load and zero useful signal. **Stopped.**

### Findings (re-entry)

| # | Surface | Severity | Status | Fix-block |
|---|---|---|---|---|
| F10 | Harness logs in every iteration (email/password mode) + `authLimiter` (5/15 min/IP, not bypassed) → login 429 before any CRM read runs | 🔴 (harness/env, not backend) | confirmed | **`LOAD-TEST-AUTH-FIX-1`** (session-cache) **and/or use Option B `AUTH_TOKEN`** |
| F11 | Per-IP `authLimiter` saturated on CGNAT-shared runner IP (0/10 logins succeeded) | 🟡 | environmental | static-IP runner, or Option B `AUTH_TOKEN` (no login calls) |
| F12 | Public/shell + `/api/health` under the probe | — | ✅ Green (0 5xx; p95 125 ms) | — |
| F13 | Backend auth correctness | — | ✅ `authLimiter` working as designed | — |

**0 backend 🔴 bugs.** The 🔴 is a harness/runner-environment limitation.

### Recommended unblock (owner choice)

**Immediate, no code change — Option B (`AUTH_TOKEN` bearer):** the harness already supports it. `hasStaticToken()` takes precedence over `hasLoginCredentials()`, so `ensureSession()` returns `{ mode: 'bearer' }` with **no login call at all** — every request carries `Authorization: Bearer <token>`, so `authLimiter` is never touched and authenticated CRM reads run cleanly under load.
- Owner extracts a staging session token (log in once via browser/curl on staging, copy the `token` cookie value) and puts `export AUTH_TOKEN='<staging JWT>'` into `$HOME/.comisio-loadtest.env` (replacing or alongside the email/password lines). Then re-enter this block.
- Caveat: JWT TTL must outlast the run (a 30-min soak needs a token valid ≥ 30 min); if the token expires mid-run, that surfaces as a `401` loop → `verifyMe()`/`crmReads` failures (a real "token expiry loop" abort trigger).

**Structural harness QoL — `LOAD-TEST-AUTH-FIX-1` (NOT done in this block):** make email/password mode log in **once per VU** (cache the session in a VU-scoped variable / `setup()` + cookie reuse) instead of every iteration. This helps for ≤ 5 VU but still collides with the 5/15 min per-IP `authLimiter` at higher VU counts unless combined with either Option B or a security-reviewed per-IP `authLimiter` exemption for the runner IP (out of scope — security-sensitive; would need its own block).

### AI Runtime gate

❌ Still **CLOSED.** The authenticated CRM data path was not exercised. Gate opens only after an auth-enabled CRM read load test runs green (via Option B `AUTH_TOKEN`, or after `LOAD-TEST-AUTH-FIX-1`).

---

## Bearer run (Option B — AUTH_TOKEN) 2026-06-09 — ✅ PASS

Owner switched to Option B: a staging-only JWT supplied as `AUTH_TOKEN` via the external env file (`$HOME/.comisio-loadtest.env`, outside repo, **sourced inline only**; value never printed/logged/committed). `hasStaticToken()` precedence → `ensureSession()` returns `{ mode: 'bearer' }` with **no `POST /api/auth/login` call** → `authLimiter` never touched → authenticated CRM reads run cleanly under load. **This resolves F10/F11** (no login-per-iteration, no per-IP login budget).

### Credential presence + mode

| Item | Result |
|---|---|
| `AUTH_TOKEN` present | **yes** |
| `LOADTEST_EMAIL` present | no |
| `LOADTEST_PASSWORD` present | no |
| `canAuth()` | **true** |
| auth mode | **bearer / static token** (no login call) |

### Profile results — all GREEN

| Profile | Window (UTC) | VUs | Iter | Reqs | http_req_failed | p(95) | p(99) | 5xx | 429 | Checks |
|---|---|---|---|---|---|---|---|---|---|---|
| **Sanity** (1 VU / 30 s) | 08:29:59→08:30:35 | 1 | 5 | 75 | **0.00 %** ✅ | 159.19 ms | — | 0 | 0 | 150/150 ✅ |
| **Baseline** (25 VU / 5 m) | 08:31:36→08:36:43 | 25 | 1107 | 16,605 | **0.00 %** ✅ | 141.83 ms | — | 0 | 0 | 33,210/33,210 ✅ |
| **Spike** (ramp 10→100) | 08:37:19→08:39:55 | 100 | 1233 | 17,262 | **0.00 %** ✅ | 194.41 ms | — | 0 | 0 | 34,524/34,524 ✅ |
| **Soak** (25 VU / 30 m, owner-approved) | 08:40→09:10 | 25 | 6582 | 98,730 | **0.00 %** ✅ | 140.58 ms | 205.02 ms | 0 | 0 | 197,460/197,460 ✅ |

**Combined: 132,672 requests, 265,344 checks, 0 failures, 0 5xx, 0 429, 0 login calls.**

### Authenticated CRM endpoints exercised (every profile, all 200)

`GET /api/auth/me` · `GET /api/clients?limit=10` · `GET /api/deals?limit=10` · `GET /api/tasks` · `GET /api/properties?limit=10` · `GET /api/analytics` · `GET /api/settings` · `GET /api/ai/balance` · `GET /api/avito/account` (read-only) — plus the public/shell surface (`/`, `/app/dashboard`, `/app/integrations`, `/tg/auth`, `/api/health`).

- **No `POST /api/auth/login`** anywhere (bearer mode confirmed — honors "do not call POST /api/auth/login when AUTH_TOKEN is present").
- **No writes** (`ALLOW_STAGING_WRITES` unset).
- **No real Avito operations** (`/api/avito/account` is read-only; `ENABLE_AVITO_REAL_ACTIONS` hard-off).
- **No token-expiry 401 loop** — `GET /api/auth/me` returned 200 throughout the full ~42-min run window (sanity + baseline + spike + 30-min soak), so the JWT TTL comfortably outlasted the run. No `TOKEN-TTL/AUTH-TOKEN-FIX` blocker needed.

### Latency / stability

- Latency curve flat and healthy across all four profiles: p(95) 159 → 142 → 194 → 141 ms (the 194 ms is the 100-VU spike peak; only ~50 ms above baseline). Soak p(95) 141 ms / p(99) 205 ms over 30 min with **no drift** — no memory-leak or connection-leak signature in the latency envelope.
- **0 5xx** across 132,672 requests. No `PrismaClientInitializationError`, no DB-pool-exhaustion signature, no crash loop, no auth failure loop.
- The authenticated CRM data path — Prisma list reads with ownership checks (clients/deals/tasks/properties), analytics aggregation, settings — holds under 25-VU sustained and 100-VU burst load.

### Findings (bearer run)

| # | Surface | Severity | Status |
|---|---|---|---|
| F14 | Bearer mode (Option B) — no login call, `authLimiter` untouched, CRM reads run under load | — | ✅ Resolves F10/F11 |
| F15 | Authenticated CRM data path under sanity+baseline+spike+soak | — | ✅ Green (0 5xx; stable p95; no token expiry; no DB signals) |
| F16 | `LOAD-TEST-AUTH-FIX-1` (BL-227, email/password per-VU session cache) | — | ⏸ optional/backlog — Option B made it unnecessary for this gate |

**0 🔴.** 

### Pass / fail decision (final)

✅ **AUTH-ENABLED-CRM-LOAD-TEST-1 PASSES.** The authenticated CRM API path was exercised under realistic staged load (sanity → baseline → spike → owner-approved 30-min soak), all green: 0.00 % failures, 0 5xx, stable latency, no token expiry, no DB stress.

### AI Runtime gate

✅ **OPEN (per owner's strict path).** The required gate — authenticated CRM load test green — is satisfied. AI Runtime planning (`AI-RUNTIME-QUEUE-READINESS-PLAN-1` / BL-198) may proceed when owner chooses. (Still owner-gated; this block does not start AI Runtime.)

### Reminders (owner actions after the window)

1. ⚠ **Unset `LOAD_TEST_BYPASS_IPS`** on staging Coolify and redeploy — the load-test window is over; restore the production-shape global limiter (300/15 min per IP) on staging. Agent does NOT change Coolify env from code.
2. ⚠ **Rotate / remove the staging token** in `$HOME/.comisio-loadtest.env` — it is a live staging session token; now that the run is done it should be invalidated or deleted from the file.

## Update log

- **2026-06-09** — block executed. Credentials absent → `canAuth()` confirmed false from source → auth gate BLOCKED on owner/manual prerequisite (F1). Pre-run validation green (1506/1506; builds; predeploy); k6 v2.0.0 + inspect baseline/spike/soak all parse; staging bypass active for the current runner IP. No auth-enabled profile run; no production traffic; no writes; no real Avito; no secrets printed/written. AI Runtime gate remains closed. Next: owner supplies staging test-user creds via local env, then re-enter this block.
- **2026-06-09 (re-entry, creds supplied)** — sourced `$HOME/.comisio-loadtest.env` inline; `LOADTEST_EMAIL`/`LOADTEST_PASSWORD` present; `canAuth()` true; auth scenario ran. Auth sanity probe (1 VU / 30 s) **RED**: `POST /api/auth/login` 0/10 (all 429 from `authLimiter`); public/shell + `/api/health` all 200, 0 5xx, p95 125 ms; `http_req_failed` 14.28 % crossed. Root cause: harness logs in every iteration + `authLimiter` (5/15 min/IP, intentionally not bypassed) + CGNAT-shared runner IP → login budget exhausted before any CRM read runs. **STOPPED** (sanity not green → no baseline/spike/soak). Backend behaved correctly (no defect). Recommended unblock: Option B `AUTH_TOKEN` bearer (no login calls; immediate, no code change) and/or `LOAD-TEST-AUTH-FIX-1` (per-VU session cache). AI Runtime gate remains CLOSED. No writes; no production; no real Avito; no secrets printed/written/committed.
- **2026-06-09 (bearer run, Option B)** — owner supplied a staging JWT as `AUTH_TOKEN` via the external env file (sourced inline; value never printed/committed). `canAuth()` true; auth mode **bearer** (no login call). **All four profiles GREEN:** sanity (1 VU / 30 s) 150/150 checks, p95 159 ms; baseline (25 VU / 5 m) 33,210/33,210, p95 142 ms; spike (→100 VU) 34,524/34,524, p95 194 ms; soak (25 VU / 30 m, owner-approved) 197,460/197,460, p95 141 ms / p99 205 ms. **Combined 132,672 reqs, 0.00 % failed, 0 5xx, 0 429, 0 login calls.** All authenticated CRM reads (clients/deals/tasks/properties/analytics/settings/ai-balance + `/api/auth/me` + read-only `/api/avito/account`) 200 throughout. No token-expiry 401 loop (`/api/auth/me` 200 across the full ~42-min window). **AUTH-ENABLED-CRM-LOAD-TEST-1 PASSES; AI Runtime gate OPEN (owner-gated).** No writes; no production; no real Avito; no secrets printed/written/committed. Reminders: unset `LOAD_TEST_BYPASS_IPS` on staging Coolify + rotate/remove the staging token in the env file.
