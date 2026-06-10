# Comisio/RieltCRM — k6 load-test harness

This harness was created by `BACKEND-LOAD-TEST-HARNESS-1` (2026-06-08) after
`BACKEND-LOAD-TEST-PLAN-1`. It is **safe-by-default**: writes are gated on staging,
production is hard-blocked except for an explicit owner-approved tiny read-only smoke,
and real Avito operations are excluded entirely.

The full plan that this harness implements is:
[`ai-workspace/qa/backend-load-test-plan-1.md`](../../ai-workspace/qa/backend-load-test-plan-1.md).

---

## Safety summary

- **Writes are gated by two checks:** `requireNotProductionForWrites()` + `ALLOW_STAGING_WRITES=true` + host classified as `staging` or `local`. Any one missing → refusal.
- **Production is hard-blocked** for baseline / spike / soak. Only `smoke.js` allows production, and only when `ALLOW_PRODUCTION_READONLY=true` is explicitly set per run.
- **Real Avito operations are excluded.** Only `GET /api/avito/account` is exercised. The harness contract test scans the harness for banned Avito path fragments (`oauth/connect`, `oauth/callback`, `import-items`, `publish`, `sync-price`, `stats`, `incoming-message`, `feed/`).
- **No credentials in this repo.** All credentials come from environment variables. The harness contract test scans for hardcoded credential patterns.
- **Bodies are never logged.** Response bodies may contain user data on protected endpoints; the safe wrappers do not log them.
- **Destructive endpoints (DELETE) are not wired** in `utils/http.js` — calling `deleteJson()` throws.

If you must change any of the above, open a separate scoped task block. Do not edit the harness "while you're here."

---

## Installing k6

k6 is **not** added as an npm dependency. Install it on the load-runner machine externally:

- macOS: `brew install k6`
- Linux: see [grafana.com/docs/k6/latest/set-up/install-k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)
- Container: `grafana/k6` Docker image

Verify with `k6 version`. **Never `npm install k6`** — that would add it to the application bundle.

---

## Environment variables

| Var | Purpose | Required? |
|---|---|---|
| `BASE_URL` | full origin, e.g. `https://staging.evometr.ru`. Defaults to staging. | recommended |
| `API_BASE_URL` | API origin override, e.g. for split deploys. Defaults to `${BASE_URL}/api`. | optional |
| `LOADTEST_EMAIL` | staging test-user email | required for auth scenarios |
| `LOADTEST_PASSWORD` | staging test-user password | required for auth scenarios |
| `AUTH_TOKEN` | pre-extracted Bearer token, alternative to email/password | optional |
| `RUN_ID` | run identifier baked into write payload tags. Defaults to a timestamp. | optional |
| `ALLOW_STAGING_WRITES` | `true`/`1` to enable group E writes against staging | optional; default off |
| `ALLOW_PRODUCTION_READONLY` | `true`/`1` to permit a tiny read-only smoke against production. Required for any production run. | optional; default off |

**Never** commit `.env` files. **Never** paste credentials into k6 script files.

---

## Example commands (future runs)

Replace `<TEST_EMAIL>` / `<TEST_PASSWORD>` with your staging test-user creds. Do not commit these.

```bash
# 1) Smoke against staging — 5 VUs / 1 min, no writes.
BASE_URL=https://staging.evometr.ru \
LOADTEST_EMAIL=<TEST_EMAIL> LOADTEST_PASSWORD=<TEST_PASSWORD> \
RUN_ID=smoke-$(date +%s) \
k6 run load-tests/k6/smoke.js

# 2) Baseline against staging — 25 VUs / 5 min, reads + Avito read-only, NO writes.
BASE_URL=https://staging.evometr.ru \
LOADTEST_EMAIL=<TEST_EMAIL> LOADTEST_PASSWORD=<TEST_PASSWORD> \
RUN_ID=baseline-$(date +%s) \
k6 run load-tests/k6/baseline.js

# 3) Baseline against staging WITH writes — requires owner approval per run.
BASE_URL=https://staging.evometr.ru \
LOADTEST_EMAIL=<TEST_EMAIL> LOADTEST_PASSWORD=<TEST_PASSWORD> \
ALLOW_STAGING_WRITES=true RUN_ID=baseline-writes-$(date +%s) \
k6 run load-tests/k6/baseline.js

# 4) AI Runtime engine smoke (ECHO-ONLY, provider-free) — AI-RUNTIME-LOAD-SMOKE-1.
#    POST /api/ai/jobs is a write, so ALLOW_STAGING_WRITES=true is required.
#    The TARGET BACKEND must have BOTH AI_RUNTIME_ENABLED=true and
#    AI_RUNTIME_WORKER_ENABLED=true for the window, and both AI-Runtime migrations
#    applied — otherwise POSTs return 503 and the worker never drains jobs.
#    Full prerequisites + DB verification: ai-workspace/qa/ai-runtime-load-smoke-1-runbook.md
BASE_URL=https://staging.evometr.ru \
AUTH_TOKEN=<BEARER>  # or LOADTEST_EMAIL/LOADTEST_PASSWORD \
ALLOW_STAGING_WRITES=true RUN_ID=ai-smoke-$(date +%s) \
k6 run load-tests/k6/ai-runtime-smoke.js

# 4) Spike against staging — ramp 10 -> 100 VUs / 3 min. Reads only.
BASE_URL=https://staging.evometr.ru \
LOADTEST_EMAIL=<TEST_EMAIL> LOADTEST_PASSWORD=<TEST_PASSWORD> \
RUN_ID=spike-$(date +%s) \
k6 run load-tests/k6/spike.js

# 5) Soak against staging — 25 VUs / 30 min. Reads only by default.
BASE_URL=https://staging.evometr.ru \
LOADTEST_EMAIL=<TEST_EMAIL> LOADTEST_PASSWORD=<TEST_PASSWORD> \
RUN_ID=soak-$(date +%s) \
k6 run load-tests/k6/soak.js

# 6) Production tiny read-only smoke — owner-approved per run, smoke.js only.
#    No auth POST, no writes, no Avito.
BASE_URL=https://comisio.ru \
ALLOW_PRODUCTION_READONLY=true RUN_ID=prod-smoke-$(date +%s) \
k6 run load-tests/k6/smoke.js
```

`k6 inspect <file>` validates a script without running it; use it before any real run.

---

## ⚠ Rate-limit bypass for staging load-test windows (RATE-LIMIT-TUNING-1)

The backend's global rate-limiter caps a single client IP at **300 requests / 15 minutes**.
A k6 smoke profile (5 VUs / 1 min) makes ~690 requests / minute from the runner IP and
will trigger 429 responses for ~60 % of requests after ~30 s. This is correct
production behaviour; it is an obstacle to staging load tests.

To run baseline / spike / soak from a single runner IP, the runner IP must be added
to the **`LOAD_TEST_BYPASS_IPS`** env var on the staging deploy. Defaults are empty
so production and any staging deploy without the env set behave exactly as before.

**How to enable for a staging load-test window:**

1. Determine the public IP of your load-test runner:
   ```bash
   curl -sS https://api.ipify.org && echo
   ```
2. Set the env var on the staging Coolify service:
   ```
   LOAD_TEST_BYPASS_IPS=203.0.113.10
   ```
   Multiple IPs are comma-separated, e.g. `203.0.113.10,198.51.100.7`.
3. Redeploy staging; check the backend startup log for the line
   `[rate-limit] LOAD_TEST_BYPASS_IPS active: 1 IP(s) exempt …` (count only, no raw IPs).
4. Run the desired k6 profile against staging.

**How to disable after the window:**

- Remove the env var (or set it to empty) on the staging Coolify service.
- Redeploy. The startup log line will no longer appear; behaviour returns to today's default.

**Hard rules:**

- The bypass affects **only the global limiter** (300/15 min across all routes).
  `authLimiter` (5/15 min on `/api/auth/{login,signup,telegram-miniapp}`) and
  `uploadLimiter` (20/15 min on `/api/settings/profile`) are **never** bypassed.
- Exact IP match only — **no CIDR ranges, no substring matching**.
- Matched via `req.ip` (which Express normalizes through `trust proxy 1` →
  Coolify/Nginx → the real client IP). No raw `x-forwarded-for` header is read.
- Do **not** set `LOAD_TEST_BYPASS_IPS` in production unless owner has explicitly
  approved and understands the risk. Default is empty everywhere.
- The harness contract test (`backend/test/rate-limit-loadtest.contract.test.ts`)
  pins these invariants — any future change that disables them will fail tests.

---

## ⚠ Production warning

**Do not run baseline / spike / soak against production.** The harness will refuse to run them on
production hosts and will refuse to enable `ALLOW_STAGING_WRITES` against production. The only
permitted production load is the §6 "Production tiny smoke" profile: 1–5 VUs / 1–2 min /
read-only / explicit owner approval per run.

If a production run is attempted accidentally, `setup()` in each profile script throws and the
test aborts before any VU iteration starts.

---

## ⚠ Avito warning

**Real Avito actions are excluded** from the load-test programme. The only Avito endpoint
exercised is `GET /api/avito/account`. The following are banned in this harness and reserved
for `AVITO-INTEGRATION-SMOKE-1` (owner-deferred):

- `GET /api/avito/oauth/connect`
- `GET /api/avito/oauth/callback`
- `POST /api/avito/import-items`
- `POST /api/avito/properties/:id/publish`
- `POST /api/avito/properties/:id/sync-price`
- `GET  /api/avito/properties/:id/stats`
- `POST /api/avito/incoming-message`
- `GET  /api/avito/feed/:token.xml`

`backend/test/load-test-harness.contract.test.ts` scans the harness for the absence of these
path fragments. Do not add them here.

---

## Test data tagging

Every write payload that the harness produces carries the tag `[loadtest] <RUN_ID> <name>`
in a notes / description field, via the `loadtestTag()` helper in `config.js`.

Example: a client created during baseline-writes-1717771717 will have:

```
notes: "[loadtest] baseline-writes-1717771717 client baseline-writes-1717771717-3-12"
```

### Cleanup notes

After every run that wrote staging data, the owner should clean up. Recommended approach
(executed manually by owner; **not** automated by this harness):

```sql
-- Adapt to your DB schema as needed.
DELETE FROM clients WHERE notes ILIKE '[loadtest]%';
DELETE FROM tasks   WHERE description ILIKE '[loadtest]%';
```

Future blocks (`BACKEND-LOAD-TEST-RUN-1`) may wrap this in a script under `backend/scripts/`.
**Do not** add deletion calls to this k6 harness.

---

## Abort triggers

Per the plan's §9 risk controls, stop a run immediately on any of:

- 5xx spike (> 1 % sustained for > 30 s in baseline / spike; > 0.1 % sustained for > 5 min in soak).
- DB connection exhaustion (pool saturated; > 30 s wait time).
- CPU / RAM runaway (> 90 % sustained > 60 s).
- Auth failure loop (> 10 consecutive 401s when the same valid session should produce 200).
- Unexpected write amplification (> 10× expected DB writes per VU per minute).
- External provider rate limit (`429` from Anthropic / Telegram / Avito — this plan should not produce that; if it does, abort and root-cause).

After abort: confirm `/api/health` returns 200 within 60 s; page owner; record in
the run report.

---

## Reporting template

Each future run must produce a report (see plan §12) with environment, target URL,
commit SHA, date/time, profile, VUs, duration, endpoint groups, latency percentiles,
throughput, error rate, 5xx/429 counts, CPU/RAM notes, DB notes, log findings,
pass/fail, and fix-block recommendations.

---

## Next blocks

1. `BACKEND-LOAD-TEST-DRY-RUN-1` — run `smoke.js` against local or staging at 5–10 VUs / 1–2 min to confirm scripts behave; calibrate thresholds.
2. `BACKEND-LOAD-TEST-RUN-1` — execute baseline → spike → soak against staging; collect the §12 report.
3. `BACKEND-PERFORMANCE-FIXES-1` — conditional, only if RUN-1 reveals concrete bottlenecks. Each fix is its own scoped block.
4. Optional: `PROD-TINY-READONLY-SMOKE-1` — 1–5 VUs read-only smoke against production, owner-approved per run.

The deferred items listed in the plan (AVITO-INTEGRATION-SMOKE-1, AVITO-TOKEN-ENCRYPT-AT-REST-1,
APIKEY-HASH-AT-REST-1, AI-RUNTIME-QUEUE-READINESS-PLAN-1, Redis/Arq/worker, AI Runtime, BL-174,
second-wave hardening, EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1) stay deferred and **must not** be
mixed into any load-test run.
