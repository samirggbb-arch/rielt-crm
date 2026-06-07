# BACKEND-LOAD-TEST-DRY-RUN-1 — QA report

**Block:** BACKEND-LOAD-TEST-DRY-RUN-1
**Date:** 2026-06-08
**Type:** docs / safe-dry-run only (no runtime / test / schema / dependency changes; no baseline/spike/soak; no production traffic; no real Avito ops)
**Goal:** validate that the BACKEND-LOAD-TEST-HARNESS-1 harness is structurally correct and ready for `BACKEND-LOAD-TEST-RUN-1`, without generating meaningful load.

---

## 1. Scope and safety constraints

### Scope (executed)

- ✅ Local repo validation (tests + builds + predeploy).
- ✅ k6 availability check (`which k6`, `k6 version`).
- ⏸ `k6 inspect` for all 4 profile entry points — **not run** (k6 not installed; per prompt: do NOT install).
- ⏸ Tiny safe staging smoke — **not run** (k6 not installed).
- ✅ Static harness invariants — covered by the existing `backend/test/load-test-harness.contract.test.ts` (61/61 passing in the backend test run).
- 🟡 Staging log inspection — owner/manual (no Coolify access from CLI).

### Safety constraints honored

- ✅ Do NOT run baseline / spike / soak — **none run.**
- ✅ Do NOT hit production — **0 production traffic.**
- ✅ Do NOT perform real Avito operations — **none.** `ENABLE_AVITO_REAL_ACTIONS` stays the hard-off constant `false` in `config.js`.
- ✅ Do NOT use production credentials — **none used.**
- ✅ Do NOT commit credentials — **none committed.**
- ✅ Do NOT install k6 as a project dependency — **none installed.**
- ✅ Do NOT add npm dependencies — **none added.**
- ✅ Do NOT change runtime source / backend/src / frontend / tests / Prisma / migrations.
- ✅ Do NOT touch auth / AI ledger / Telegram bot runtime / EU gateway / Redis-Arq-AI runtime / property thumbnails.
- ✅ `ALLOW_STAGING_WRITES` default = false (not exported).
- ✅ `ALLOW_PRODUCTION_READONLY` default = false (not exported).
- ✅ No "while-I'm-here" refactors.

---

## 2. k6 availability

| Command | Result |
|---|---|
| `which k6` | not found |
| `k6 version` | `command not found: k6` |

**Verdict:** 🟡 **Owner / manual prerequisite.** k6 is not installed on this CLI host.

**Owner action to unblock the rest of the load-test programme:**

- macOS (Homebrew): `brew install k6`
- Linux (Debian/Ubuntu): see [grafana.com/docs/k6/latest/set-up/install-k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)
- Containerised CI: use the `grafana/k6` Docker image (no install on the runner).

Once k6 is available, the four `k6 inspect …` checks plus the tiny 1-VU / 30-s public-only smoke listed in §4 below can run without touching production.

**Do NOT** add k6 to `package.json`. The harness contract test (`backend/test/load-test-harness.contract.test.ts`) actively scans `package.json` and will fail if k6 appears as a dependency.

---

## 3. Static validation

### Local repo

| Check | Result |
|---|---|
| `git status --short` | clean — only untracked `.DS_Store` + 2 `.docx` files outside scope |
| `git diff --check` | clean |
| `npm test --workspace backend` | **1477/1477 pass** (baseline after BACKEND-LOAD-TEST-HARNESS-1) |
| `npm run build --workspace backend` | clean (`tsc`) |
| `npm run build --workspace frontend` | clean in 674ms (untouched) |
| `npm --prefix eu-gateway test` | 31/31 |
| `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | passed |

### Harness contract test (subset, run as part of the backend test run)

The 61 source-scan tests in `backend/test/load-test-harness.contract.test.ts` are passing. They cover, in particular:

- **All 14 harness files exist** under `load-tests/k6/`.
- **No hardcoded credentials** in any `.js` file (5 patterns scanned: literal password assignment, `LOADTEST_PASSWORD =` literal, `LOADTEST_EMAIL =` literal, `AUTH_TOKEN` literal, `Bearer <literal>`). `__ENV.*` reads are intentionally allowed.
- **No banned Avito write paths** called by HTTP wrappers (6 fragments: `/avito/import-items`, `/avito/properties/`, `/avito/incoming-message`, `/avito/oauth/connect`, `/avito/oauth/callback`, `/avito/feed/`). Comments may reference them for documentation.
- **`crm-write-staging-only.js` calls `requireNotProductionForWrites()`** and imports from `../config.js`.
- **`config.js` defines the full safety surface** (`requireNotProductionForWrites`, `isProduction`, `isStaging`, `loadtestTag`, `ENABLE_AVITO_REAL_ACTIONS = false`, classifies `comisio.ru` as production + `staging.evometr.ru` as staging).
- **`utils/http.js` exports a `deleteJson` stub that throws** + no scenario calls `deleteJson`.
- **Every profile entry point** (`smoke.js`, `baseline.js`, `spike.js`, `soak.js`) checks `ENVIRONMENT === 'production'` in `setup()`. `baseline.js` additionally refuses to combine `ALLOW_STAGING_WRITES` with production.
- **Root `package.json` does NOT declare k6** as a dependency.

### Verdict

✅ Static validation **green**. The harness is internally self-consistent and the safety guards are in place.

---

## 4. `k6 inspect` results

⏸ **Not run.** k6 is not installed on this CLI host (see §2). Per the prompt's hard constraint `Do NOT install it`, no install was attempted.

When k6 becomes available, owner (or the next agent) should run:

```bash
k6 inspect load-tests/k6/smoke.js
k6 inspect load-tests/k6/baseline.js
k6 inspect load-tests/k6/spike.js
k6 inspect load-tests/k6/soak.js
```

Expected: each command parses the script and prints the resolved `options` block (vus / duration / stages / thresholds) without generating HTTP traffic. Any parse error fails the dry-run and warrants a `LOAD-TEST-HARNESS-FIX-1` block.

---

## 5. Tiny safe staging smoke results

⏸ **Not run.** k6 is not installed (see §2).

The intended invocation (recorded here so owner / next agent can copy-paste once k6 is installed) is:

```bash
# Public-only — preferred if no credentials available. 1 VU / 30 s.
BASE_URL=https://staging.evometr.ru \
  k6 run --vus 1 --duration 30s load-tests/k6/smoke.js
```

```bash
# With staging credentials — only if owner pre-set the env vars out of band.
# Do NOT inline credentials in shell history or commit them.
BASE_URL=https://staging.evometr.ru \
  LOADTEST_EMAIL="<set out of band>" \
  LOADTEST_PASSWORD="<set out of band>" \
  k6 run --vus 1 --duration 30s load-tests/k6/smoke.js
```

**Hard requirements that must hold for the smoke run:**

- `--vus 1` (max 2) and `--duration 30s` (max 60 s).
- `BASE_URL=https://staging.evometr.ru`.
- `ALLOW_STAGING_WRITES` remains unset / false.
- `ALLOW_PRODUCTION_READONLY` remains unset / false.
- No real Avito operations.

**CLI-override caveat — `smoke.js` ships with internal options `vus: 5, duration: '1m'`.** When k6 is installed, the `--vus 1 --duration 30s` CLI flags should override the script's internal options. If a future run shows the CLI flags being ignored, that is a harness ergonomics issue and should be fixed in a separate block (`LOAD-TEST-HARNESS-FIX-1`) by either:

- making `smoke.js` honour `__ENV.VUS` / `__ENV.DURATION`, or
- moving the smoke options to a runner-side helper that is parametrised.

We are **not** patching this in this block — per the prompt, `If a bug is found, do NOT fix in this block; propose a targeted fix-block`.

### Expected capture format when the smoke does run later

| Field | Value (template) |
|---|---|
| Command | `BASE_URL=… k6 run --vus 1 --duration 30s load-tests/k6/smoke.js` |
| Environment | staging |
| VUs | 1 |
| Duration | 30 s |
| `http_reqs` | n |
| `http_req_failed` (rate) | n |
| `http_req_duration` p95 | n ms |
| `http_req_duration` p99 | n ms |
| Status code summary | 200 = n, 401 = n, 5xx = 0 |
| Failed `check()` count | 0 expected |
| Auth scenario | ran / skipped (no credentials) |
| Avito read-only scenario | ran / skipped (depends on auth) |
| `tg-shell` scenario | ran |

---

## 6. Logs / monitoring

🟡 **Owner / manual required.** No Coolify access from CLI.

**Owner action when the smoke does run later:** open Coolify → backend service → recent log tail. Confirm none of:

- `[error] 5xx` spike.
- Repeated stack traces.
- `PrismaClientInitializationError`.
- DB pool saturation.
- 429 spike (rate-limit unexpectedly tripped by 1 VU — would imply mis-config).

If any appear, abort future runs and open the targeted fix-block (`LOAD-TEST-HARNESS-FIX-1` / `LOAD-TEST-AUTH-FIX-1` / `STAGING-PERF-SMOKE-FIX-1`).

---

## 7. Findings

| # | Surface | Severity | Status |
|---|---|---|---|
| F1 | Local validation (tests + builds + predeploy) | — | ✅ Green |
| F2 | Harness contract test (61 source-scan checks) | — | ✅ Green — all guards in place |
| F3 | k6 availability on CLI | — | 🟡 Owner / manual — not installed |
| F4 | `k6 inspect` × 4 | — | ⏸ Not tested by design (depends on F3) |
| F5 | Tiny staging smoke (1 VU / 30 s) | — | ⏸ Not tested by design (depends on F3) |
| F6 | Staging log inspection | — | 🟡 Owner / manual — no Coolify access |
| F7 | Production traffic | — | ⏸ Not tested by design — forbidden by block constraints |
| F8 | Real Avito operations | — | ⏸ Not tested by design — forbidden by block constraints |
| F9 | `smoke.js` internal `vus:5 / duration:1m` vs intended dry-run `--vus 1 --duration 30s` | low | ⚠ Note — CLI flags should override but this needs verification on first real `k6 run`. If override fails, open `LOAD-TEST-HARNESS-FIX-1` to add `__ENV.VUS` / `__ENV.DURATION` knobs. |

**0 🔴 bugs in the harness itself.** **0 fix-blocks proposed for this report.** F9 is a pre-emptive note, not a confirmed bug — re-evaluate after the first real smoke run.

---

## 8. Whether RUN-1 is approved / recommended

**Conditionally yes — pending two owner prerequisites:**

1. Install k6 on the load-runner machine (`brew install k6` on macOS or per the k6 docs on Linux/CI).
2. Confirm that `k6 inspect` parses all 4 profile scripts cleanly (no install side effects on the project).

After those two checks are green, the staged path is:

- **First:** run the tiny safe staging smoke from §5 (1 VU / 30 s, public-only). Confirm `http_req_failed = 0` and `p95 < 800 ms` (per the plan's smoke budget).
- **Then:** `BACKEND-LOAD-TEST-RUN-1` (Baseline → Spike → Soak against staging). Owner-gated per profile.

**Do NOT skip the tiny smoke.** It is the cheapest way to surface a credential / cookie-jar / cookie-domain issue before sending real load.

---

## 9. Next step

Open **BACKEND-LOAD-TEST-DRY-RUN-1-FOLLOWUP** (or simply continue this work once k6 is available locally) to:

1. Run `k6 inspect` against the 4 profile scripts and confirm clean output.
2. Run the 1 VU / 30 s public-only smoke against staging.
3. Append the run results to §5 of this report.
4. If everything is green, mark **BACKEND-LOAD-TEST-RUN-1** as the next executable block (owner-gated per profile).

If any 🔴 bug appears, open the appropriate targeted fix-block (`LOAD-TEST-HARNESS-FIX-1` / `LOAD-TEST-AUTH-FIX-1` / `STAGING-PERF-SMOKE-FIX-1`) instead of mixing the fix into this block.

---

## Update log

- **2026-06-08** — block created. Outcomes: local validation green; 61 harness contract guards green; k6 not installed; `k6 inspect` + tiny smoke deferred to owner installing k6.
- **2026-06-08 (post-RUN-1)** — owner subsequently installed k6 externally (`k6 v2.0.0` at `/opt/homebrew/bin/k6`). Owner ran a 1 VU / 30 s public-only smoke against staging: `http_req_failed = 0.00 %`, 66 requests, 11 iterations, p(95) ≈ 123.6 ms, 0 % 5xx, `/tg/auth` 200 + SPA shell verified. Dry-run is **CLOSED green** by that owner-side run. `BACKEND-LOAD-TEST-RUN-1` then proceeded; report: [`backend-load-test-run-1-report.md`](backend-load-test-run-1-report.md). **RUN-1 smoke failed** the `http_req_failed < 0.05` gate (62.17 %) — root cause was the backend's `express-rate-limit` per-IP 300/window middleware returning 429 for ~62 % of requests once the bucket emptied. Latency p(95) ≈ 119 ms (well within budget) and 0 % 5xx. Baseline / spike / soak NOT run per safety rule. Fix-block recommended: **`RATE-LIMIT-TUNING-1`** (immediate next).
- **2026-06-08** — **BACKEND-LOAD-TEST-DRY-RUN-FINISH-1** attempted to finish the dry-run; **k6 still not installed** on CLI host (`which k6` → not found; `k6 version` → command not found). Per the FINISH-1 hard constraint `If k6 is still not available: Do NOT install it. Stop execution. Do NOT run any load commands`, no install attempted, no `k6 inspect` run, no tiny smoke run. Local validation re-run: backend **1477/1477** ✅, gateway 31/31 ✅, builds clean, predeploy ✅, `git diff --check` clean. The 61 harness contract guards in `backend/test/load-test-harness.contract.test.ts` remain green. **Status: dry-run remains blocked on owner installing k6.** **Owner action (single prerequisite):** install k6 externally (`brew install k6` on macOS, or per [grafana.com/docs/k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) on Linux/CI; **do NOT** add to `package.json` — the harness contract test will fail). Once installed, the next agent runs §4 `k6 inspect` × 4 + §5 tiny 1 VU / 30 s public-only smoke against `https://staging.evometr.ru` and appends results to §4 + §5 + §6 + §7 here.

## Findings (cumulative across DRY-RUN-1 + FINISH-1 attempts)

| # | Surface | Severity | Status |
|---|---|---|---|
| F1 | Local validation (tests + builds + predeploy) | — | ✅ Green (re-verified by FINISH-1) |
| F2 | Harness contract test (61 source-scan guards) | — | ✅ Green (re-verified by FINISH-1) |
| F3 | k6 availability on CLI | — | 🟡 Owner / manual — STILL not installed at FINISH-1 |
| F4 | `k6 inspect` × 4 | — | ⏸ Not run — depends on F3 |
| F5 | Tiny staging smoke (1 VU / 30 s public-only) | — | ⏸ Not run — depends on F3 |
| F6 | Staging log inspection | — | 🟡 Owner / manual — no Coolify access |
| F7 | Production traffic | — | ⏸ Not tested by design — forbidden |
| F8 | Real Avito operations | — | ⏸ Not tested by design — forbidden |
| F9 | `smoke.js` internal `vus:5/duration:1m` vs intended dry-run `--vus 1 --duration 30s` | low | ⚠ pre-emptive note; CLI flags should override; verify on first real run |

**Cumulative classification: 2 ✅ Green, 2 🟡 Owner/manual required, 4 ⏸ Not tested by design, 1 ⚠ low pre-emptive note, 0 🔴 bugs, 0 fix-blocks proposed.**

## Whether `BACKEND-LOAD-TEST-RUN-1` is approved / recommended

**No — not yet.** RUN-1 cannot be approved until the dry-run actually finishes. The dry-run's §3 (`k6 inspect` × 4) and §5 (tiny smoke) are still ⏸, both gated on owner installing k6. RUN-1 must wait for both to come back green.

Once k6 is installed and the next agent reports `k6 inspect` × 4 clean + the 1 VU / 30 s public-only smoke with `http_req_failed = 0` and `p95 < 800 ms`, RUN-1 becomes the recommended next operational block (Baseline → Spike → Soak; owner-gated per profile).
