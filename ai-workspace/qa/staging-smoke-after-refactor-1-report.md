# STAGING-SMOKE-AFTER-REFACTOR-1 — QA report

**Block:** STAGING-SMOKE-AFTER-REFACTOR-1
**Date:** 2026-06-07
**Type:** docs-only operational smoke (no runtime / test / schema / dependency changes)
**Goal:** verify staging is healthy after Backend Refactor Phase #1 closure (2026-06-07).

---

## 1. Scope

This block is the first operational validation after Backend Refactor Phase #1 was CLOSED via `BACKEND-REFACTOR-CLOSURE-1`. It verifies:

- Local repo validation is green (tests + builds + predeploy).
- Staging `/api/health` returns 200 + JSON.
- Staging frontend SPA shell loads (`/`, `/app/dashboard`, `/app/integrations`, `/tg/auth`).
- Staging protected API endpoints return clean `401 Unauthorized` (no `5xx`) when called without a session — i.e. the post-refactor barrel + middleware chain is intact for the surfaces touched by BL-189..BL-211.
- Staging Avito read-only endpoints (`/api/avito/status`, `/api/avito/account`, `/api/avito/connect`) reach the auth layer without crashing (proves `services/avito/index.ts` canonical barrel resolves via `avito.controller`).

**Out of scope (explicit; do NOT execute in this block):**
- Real Avito OAuth connect / import / feed submission / price sync / stats sync / webhook simulation.
- Load testing.
- Interactive authenticated session (no credentials available in CLI; owner/manual required).
- Browser console / network panel verification (no browser in CLI; owner/manual required).
- Server log inspection (owner/manual required).
- Telegram bot interactive flows (`/start`, deep links, Mini App rendering inside Telegram — owner/manual required).

---

## 2. URLs checked

| Surface | URL | Owner of route |
|---|---|---|
| Staging frontend root | `https://staging.evometr.ru/` | SPA shell |
| Staging app dashboard route | `https://staging.evometr.ru/app/dashboard` | SPA route (served by SPA fallback) |
| Staging app integrations | `https://staging.evometr.ru/app/integrations` | SPA route |
| Staging Telegram Mini App auth | `https://staging.evometr.ru/tg/auth` | SPA route |
| Staging API health | `https://staging.evometr.ru/api/health` | backend public route |
| Staging API clients | `https://staging.evometr.ru/api/clients?limit=1` | backend protected route |
| Staging API deals | `https://staging.evometr.ru/api/deals?limit=1` | backend protected route |
| Staging API tasks | `https://staging.evometr.ru/api/tasks` | backend protected route |
| Staging API properties | `https://staging.evometr.ru/api/properties?limit=1` | backend protected route |
| Staging API analytics | `https://staging.evometr.ru/api/analytics` | backend protected route |
| Staging API settings | `https://staging.evometr.ru/api/settings` | backend protected route |
| Staging API Avito status | `https://staging.evometr.ru/api/avito/status` | backend protected route — routed via canonical Avito barrel |
| Staging API Avito account | `https://staging.evometr.ru/api/avito/account` | backend protected route — routed via canonical Avito barrel |
| Staging API Avito connect | `https://staging.evometr.ru/api/avito/connect` | backend protected route — routed via canonical Avito barrel |

---

## 3. Local validation

| Check | Result |
|---|---|
| `git status --short` | clean — only untracked `.DS_Store` and 2 `.docx` files outside scope |
| `git diff --check` | clean |
| `npm test --workspace backend` | **1416/1416 pass** (baseline preserved post-closure) |
| `npm run build --workspace backend` | clean (`tsc`) |
| `npm run build --workspace frontend` | clean in 618ms (untouched) |
| `npm --prefix eu-gateway test` | 31/31 |
| `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | passed |

**Verdict:** ✅ Green. Local baseline matches the BACKEND-REFACTOR-CLOSURE-1 closure record.

---

## 4. Staging API health

```
curl https://staging.evometr.ru/api/health
HTTP 200
{"status":"ok","timestamp":"2026-06-07T13:31:13.389Z","uptime":260.505967619}
```

| Field | Value | Verdict |
|---|---|---|
| HTTP status | 200 | ✅ |
| Body shape | `{status, timestamp, uptime}` | ✅ matches expected health envelope |
| `uptime` | 260.5s (≈ 4 min 20 s) | ✅ process is alive; recently restarted (consistent with normal Coolify lifecycle) |
| Server 5xx | none | ✅ |

**Verdict:** ✅ Green.

---

## 5. Frontend shell

| Route | HTTP | Body shape | Verdict |
|---|---|---|---|
| `GET /` | 200 | `<!doctype html><html lang="ru">` + Comisio title + PWA manifest | ✅ |
| `GET /app/dashboard` | 200 | SPA index served via fallback | ✅ |
| `GET /app/integrations` | 200 | SPA index served via fallback | ✅ |
| `GET /tg/auth` | 200 | SPA index served via fallback | ✅ |

Repo's canonical `backend/scripts/smoke-check.sh BASE_URL=https://staging.evometr.ru` reports **5 passed, 0 failed**.

**Verdict:** ✅ Green. SPA shell loads on all 4 surface routes; no blank page; HTML head contains the Comisio brand title and PWA manifest link.

---

## 6. Auth smoke

🟡 **Owner / manual required.** No staging owner/admin credentials are available to this CLI session, and the prompt explicitly forbids touching auth (`Do NOT touch auth implementation`) or inventing credentials. Interactive login + dashboard-after-login + bearer-token API spot-checks therefore could not be executed by the agent in this block.

What the agent CAN say from the unauthenticated probes:
- Login route shell loads (`/` → SPA index containing the Comisio shell).
- Protected API endpoints return clean `401 Unauthorized` (see §7) — i.e. the auth layer is reachable and rejects unauthenticated traffic correctly. There is no 5xx.

**Owner action (if needed):** open `https://staging.evometr.ru`, sign in with owner staging credentials, verify Dashboard / Clients / Deals / Tasks / Properties / Calendar / Settings / Integrations render without console / network errors (mirror the BL-162 INTERACTIVE-STAGING-SMOKE-1 protocol from `interactive-staging-smoke-1-report.md`). If green, proceed to AVITO-INTEGRATION-SMOKE-1.

---

## 7. Core module navigation

Unauthenticated API probe (proves the route layer + auth middleware are healthy without exercising any business logic):

| Endpoint | HTTP | Body | Verdict |
|---|---|---|---|
| `GET /api/clients?limit=1` | 401 | `{"error":"Unauthorized"}` | ✅ |
| `GET /api/deals?limit=1` | 401 | `{"error":"Unauthorized"}` | ✅ |
| `GET /api/tasks` | 401 | `{"error":"Unauthorized"}` | ✅ |
| `GET /api/properties?limit=1` | 401 | `{"error":"Unauthorized"}` | ✅ |
| `GET /api/analytics` | 401 | `{"error":"Unauthorized"}` | ✅ |
| `GET /api/settings` | 401 | `{"error":"Unauthorized"}` | ✅ |

No 5xx; envelope is the documented `{"error":"Unauthorized"}` shape; envelope NOT being a generic `Внутренняя ошибка сервера` 500 confirms `errorMiddleware` is mounted and the auth middleware fires before the controller handler — both critical post-refactor invariants from BL-191/192.

**Authenticated browser navigation (Dashboard / Clients / Deals / Tasks / Properties / Calendar / Settings / Integrations rendering with no full-page crash, no 500 network responses, no obvious console errors):** 🟡 **owner / manual required** — same reason as §6 (no credentials in CLI; no browser).

**Verdict:** ✅ Green at the route + middleware layer. 🟡 Authenticated UI navigation pending owner.

---

## 8. Avito basic page smoke

The Avito UI host page route loads via the SPA fallback (`/app/integrations` → 200 HTML, see §5). The Avito read-only API endpoints, which after BL-210 are routed via the canonical `services/avito/index.ts` barrel and the BL-211-guarded `avito.controller`, were probed unauthenticated:

| Endpoint | HTTP | Body | Verdict |
|---|---|---|---|
| `GET /api/avito/status` | 401 | `{"error":"Unauthorized"}` | ✅ — routed through the canonical barrel; auth layer reached |
| `GET /api/avito/account` | 401 | `{"error":"Unauthorized"}` | ✅ |
| `GET /api/avito/connect` | 401 | `{"error":"Unauthorized"}` | ✅ |

No `5xx`. No token leak in the response body (verified by inspection). The fact that all 3 endpoints reach the auth layer without crashing proves the post-BL-210 canonical-barrel resolution path works at runtime — the controller-level `import * as avitoService from '../services/avito'` resolves, the barrel re-exports compose, and the route table is unchanged.

**Explicitly NOT tested (per prompt constraints):**
- Real OAuth connect (`/api/avito/connect` + Avito redirect + callback).
- Item import (`/api/avito/import`).
- Feed XML submission to Avito.
- Price sync.
- Stats sync.
- Incoming-message webhook simulation.

These belong to **AVITO-INTEGRATION-SMOKE-1**, which is queued after this block and requires a real Avito test account + owner approval.

**Verdict:** ✅ Green at the route + auth + barrel-resolution layer. Real integration verification deferred to AVITO-INTEGRATION-SMOKE-1.

---

## 9. Telegram / Mini App basic shell

| Surface | HTTP | Verdict |
|---|---|---|
| `GET /tg/auth` | 200 HTML (SPA shell) | ✅ |

The Mini App auth route serves the same SPA `index.html` (correct — it's a client-routed page that the SPA fallback handles).

**Explicitly NOT tested:**
- Bot interactive flow (`/start`, deep-link redirect, `setChatMenuButton` web_app button) — requires a real Telegram client + the staging bot's token, neither available in CLI.
- Mini App `initData` HMAC verification round-trip — requires a real Telegram client to produce `initData`.
- Bot rent actions, notification triggers, link-token flow — same.

🟡 **Owner / manual required** for any interactive Telegram / Mini App verification. Mark as deferred to a separate Telegram smoke block if needed; not required to gate AVITO-INTEGRATION-SMOKE-1.

---

## 10. Logs / monitoring

🟡 **Owner / manual required.** The Coolify deploy dashboard and server logs are not accessible from CLI. The repo's `smoke-check.sh` does not include a log probe.

What the agent CAN observe externally:
- `/api/health` `uptime` of ≈ 260 s suggests a recent normal start — consistent with a normal Coolify lifecycle, not a crash loop. A crash loop would manifest as either an immediate 5xx on `/api/health` or a constantly-near-zero uptime; neither is observed.

**Owner action (if a log review is desired):** open Coolify → backend service → recent log tail. Look for: zero `[error] 5xx`, zero `[error] PrismaClientInitializationError`, zero `[error] uncaughtException`, zero repeated stack traces. If clean, proceed to AVITO-INTEGRATION-SMOKE-1.

---

## 11. Findings

| # | Surface | Severity | Status | Notes |
|---|---|---|---|---|
| F1 | Local validation | — | ✅ Green | 1416/1416 backend, 31/31 gateway, builds + predeploy clean |
| F2 | Staging API `/api/health` | — | ✅ Green | 200 + JSON shape; uptime healthy |
| F3 | Staging SPA shell (4 routes) | — | ✅ Green | All 200 + HTML; canonical `smoke-check.sh` 5/5 |
| F4 | Staging protected API (6 endpoints) | — | ✅ Green | All return clean `401 Unauthorized`; no 5xx; envelope matches post-refactor `errorMiddleware` contract |
| F5 | Staging Avito read-only endpoints (3 endpoints) | — | ✅ Green | All return clean `401 Unauthorized`; canonical-barrel resolution path works at runtime |
| F6 | Authenticated UI navigation | — | 🟡 Owner/manual | No CLI credentials; no browser; out of scope for this block |
| F7 | Telegram bot interactive flow | — | 🟡 Owner/manual | Requires real Telegram client + bot token |
| F8 | Server log inspection | — | 🟡 Owner/manual | Coolify access required |
| F9 | Real Avito integration operations | — | ⏸ Not tested by design | Reserved for AVITO-INTEGRATION-SMOKE-1 |
| F10 | Load testing | — | ⏸ Not tested by design | Reserved for BACKEND-LOAD-TEST-PLAN-1 → HARNESS → RUN |

**Zero 🔴 bugs found.** **Zero proposed fix-blocks.** **Zero source / test / schema / dependency changes.**

---

## 12. Next step recommendation

The staging surface is healthy from every angle the agent could observe non-interactively. The post-refactor backend is **operational** and the canonical Avito barrel path is reachable at the route + middleware + auth layers.

**Recommended next step:** **AVITO-INTEGRATION-SMOKE-1** — real Avito integration smoke against `avito.ru` (OAuth connect + feed XML fetch + listing publish + incoming-message webhook ingest), gated by owner approval and a real Avito test account.

**Owner-side prerequisites for proceeding:**
- Confirm authenticated browser navigation is green (covered by §6 / §7 manual checklist above).
- Confirm Coolify backend log tail is clean (covered by §10 owner action).
- Confirm a real Avito test account is available for AVITO-INTEGRATION-SMOKE-1.

If owner finds 🔴 issues during the manual checklist, open a targeted fix-block (no fix in this report block, per `Hard constraints`). Suggested IDs:
- `STAGING-SMOKE-FIX-1` — generic staging finding.
- `AVITO-PAGE-STATUS-FIX-1` — only if Avito page UI crashes after authenticated login.
- `AUTH-STAGING-FIX-1` — only if login fails.

**Do NOT** kick off security phase (AVITO-TOKEN-ENCRYPT-AT-REST-1), AI Runtime (BL-198 / Redis / Arq), or load testing in response to this block — those stay deferred per Phase #1 closure record.

---

## Update log

- **2026-06-07** — block created. Findings: 5 ✅ Green, 3 🟡 Owner/manual, 2 ⏸ Not tested by design, 0 🔴 bugs.
