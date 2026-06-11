# Telegram bot — standalone runtime portability & deployment runbook (TELEGRAM-BOT-RUNTIME-PORTABILITY-1)

**Status:** runtime-portability / deployment-readiness doc. **Snapshot:** 2026-06-10 · dev @ `d55c7da`.
**Scope:** run `telegram-bot/` as a separate standalone service on a stable, low-latency host where
`api.telegram.org` is reliably reachable. **Comisio backend/frontend/database stay unchanged.** Not a product task.

> ✅ **The staging bot is now LIVE on the EU/Amsterdam server.** For operating the deployed staging runtime
> (status/restart/stop/start commands, healthy vs bad log lines, 409 handling, prod-future convention) see the
> **canonical operational runbook:** `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md` (TELEGRAM-BOT-EU-RUNTIME-DOCS-1).
> This document remains the generic "how to make the bot standalone / measure latency" reference.

**Why:** during testing the bot went silent — diagnostics confirmed a **Telegram-only egress problem** from the host
(Google reachable; `api.telegram.org` timed out over IPv4 **and** IPv6; polling showed `fetch failed` /
`UND_ERR_CONNECT_TIMEOUT`). A redeploy/restart recovered it. `TELEGRAM-RUNTIME-RELIABILITY-1` added health
diagnostics + non-silent fallbacks; this runbook makes the bot portable to a better egress.

**Redaction rule:** never print `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, or the token-bearing
`https://api.telegram.org/bot<token>` URL. Mask everything.

---

## 1. Standalone runtime readiness (verified from code)

✅ **The bot already runs standalone — no backend/monorepo coupling.**
- `telegram-bot/src/bot.js` requires only its own `./` modules (`draftActions`, `textToTask`, `taskIntent`,
  `ambiguousLinking`, `runtimeHealth`), Node built-ins, and `dotenv`. **No `require('../backend/…')`, no cross-workspace, no monorepo-root dependency.**
- **No build step** — it runs directly from JS (`node src/bot.js`).
- Single npm dependency: `dotenv`.
- It talks to **Telegram API directly** (`tg()` → `https://api.telegram.org/bot<token>/…`) and to the **Comisio backend over HTTPS** (`crm()` → `${CRM_API_URL}/…` with header `x-telegram-bot-secret`).
- A standalone **Dockerfile already exists**: `telegram-bot/Dockerfile`
  (`node:22-alpine` · `COPY package*.json` · `npm ci --omit=dev || npm install --omit=dev` · `COPY . .` · `CMD ["npm","start"]`). Build context = the `telegram-bot/` directory.
- `runtimeHealth` works in standalone mode (in-memory; no external deps).
- Optional health endpoint works standalone (env-gated by `BOT_HEALTH_PORT`).

**Commands**
- Install (workspace, from repo root): `npm install` (installs all workspaces incl. telegram-bot).
- Install (standalone, from `telegram-bot/`): `npm install --omit=dev` (only `dotenv`).
- Start (from repo root): `npm run dev:telegram` (= `npm run dev --workspace telegram-bot`).
- Start (standalone, from `telegram-bot/`): `npm start` (= `node src/bot.js`). No build needed.
- Docker (build context = `telegram-bot/`): `docker build -t comisio-telegram-bot ./telegram-bot` then run with env.

---

## 2. Required env vars (from code; values MASKED)

| Var | Required | Purpose | Notes |
|---|---|---|---|
| `TELEGRAM_BOT_TOKEN` | **yes** (process exits if missing) | BotFather token; used as `https://api.telegram.org/bot<token>` | secret — never log |
| `TELEGRAM_BOT_SECRET` | **yes** (process exits if missing) | sent as `x-telegram-bot-secret` to backend `/telegram/bot/*` | secret — must match the backend's `TELEGRAM_BOT_SECRET` |
| `CRM_API_URL` | recommended | Comisio backend API base (default `http://127.0.0.1:5001/api`) | **canonical** backend URL; in prod set the HTTPS backend (e.g. `https://comisio.ru/api`) |
| `CRM_APP_URL` | optional | base for Mini-App / app deep links | falls back to `CRM_API_URL` with `/api` stripped |
| `NODE_ENV` | optional | gates the dev-only `/draft_test_task` probe (disabled when `production`) | set `production` in prod |
| `BOT_HEALTH_PORT` | optional | when set, exposes `GET /health` + `/health/telegram` | keep internal/protected (see §3) |
| `NODE_OPTIONS` | recommended (EU) | `--dns-result-order=ipv4first` for reliable EU egress to Telegram | the RU egress timed out over IPv4+IPv6; IPv4-first is more reliable |

**✅ env example (canonical):** `telegram-bot/.env.example` now lists the full current keys with staging/prod
conventions and **no secrets** (the obsolete `OPENAI_API_KEY` was removed — the bot makes no direct provider/LLM
call). Per-env real files (`.env.telegram-bot.staging` / `.env.telegram-bot.prod`) live on the server, are
`chmod 600`, and are **never committed** (cleaned up in TELEGRAM-BOT-ENV-DOCS-CLEANUP-1).

---

## 3. Network requirements

- **Outbound HTTPS → `https://api.telegram.org`** (long-poll `getUpdates`, `sendMessage`, `getMe`, etc.).
- **Outbound HTTPS → the Comisio backend** (`CRM_API_URL` host).
- **DNS** must resolve `api.telegram.org` and the backend host.
- **IPv4 reachability to Telegram is mandatory.** The earlier outage was a Telegram-only egress timeout over **both**
  IPv4 and IPv6 → pick a host/region with reliable, low-latency egress to Telegram (often a non-RU region). If the
  host has flaky IPv6, prefer **IPv4-first** (e.g. run with `NODE_OPTIONS=--dns-result-order=ipv4first`).
- **No inbound/public webhook needed** — the bot uses **long-polling** (it deletes any active webhook on startup via
  `ensurePollingMode`). No public ingress for Telegram is required.
- If `BOT_HEALTH_PORT` is enabled, the health endpoint is **unauthenticated** — bind it to an internal network /
  restrict it via infrastructure (security group / reverse-proxy allowlist). It returns only safe status JSON (no
  secrets), but should not be public.

---

## 4. Latency measurement plan (before → after the move)

Run **from the bot runtime** (load env first; the script never prints the token/secret):
```
# safe probe (read-only; no message sent):
npm run measure-latency            # from telegram-bot/
#   or: node scripts/measure-latency.js --runs 5
```
It reports median/min/max for: **DNS api.telegram.org**, **HTTPS HEAD api.telegram.org**, **getMe**, **DNS backend
host**, **backend /api/health**. To also measure `sendMessage` (owner-approved test chat only):
```
ALLOW_SEND=1 node scripts/measure-latency.js --send <TEST_CHAT_ID>
```
Manual cross-checks (no token in output):
```
curl -4 -sS -o /dev/null -w 'tg ipv4 connect=%{time_connect}s total=%{time_total}s\n' --connect-timeout 10 https://api.telegram.org
curl -6 -sS -o /dev/null -w 'tg ipv6 connect=%{time_connect}s total=%{time_total}s\n' --connect-timeout 10 https://api.telegram.org
curl -sS -o /dev/null -w 'backend health total=%{time_total}s\n' "$CRM_API_URL/health"
```
**End-to-end (UX) latency** — record message→reply time (do NOT exceed normal usage; do NOT auto-send):
1. menu/button tap; 2. `/lead`; 3. «завтра в 12 позвонить Анне» (task draft); 4. multiple-Анна ambiguity → pick one;
5. non-actionable text → fallback. Capture the **before** numbers on the current host and the **after** numbers on
the new host; the move is justified when Telegram getMe/HEAD + end-to-end medians drop and timeouts disappear.

---

## 5. Single-active-instance safety (critical)

- **Only ONE telegram-bot instance may poll per `BOT_TOKEN`.** Two pollers → Telegram `409 Conflict` and unstable
  behavior (messages bounce between instances).
- **Stop the OLD runtime before starting the NEW one.** Do not run both during the cutover.
- The bot logs a startup reminder: `⚠ Ensure only ONE telegram-bot instance is polling for this BOT_TOKEN`. A 409 in
  the polling logs / `lastError.code = TELEGRAM_409` in `/health` means a duplicate poller is active.
- True active-passive (lease/lock) is **out of scope** → future **TELEGRAM-ACTIVE-PASSIVE-RUNTIME-1**.

---

## 6. Deployment steps (operational)

**A. Prepare the new runtime** (Node 20+/22; reliable low-latency egress to Telegram).

**B. Verify egress from the new runtime** (before creating the service):
```
curl -4 -I --connect-timeout 10 https://api.telegram.org
curl -6 -I --connect-timeout 10 https://api.telegram.org      # may fail if no IPv6 — then use ipv4first
node -e "fetch('https://api.telegram.org',{method:'HEAD'}).then(r=>console.log('tg HEAD',r.status)).catch(e=>console.log('tg ERR',e.cause?.code||e.message))"
TELEGRAM_BOT_TOKEN=*** node -e "fetch('https://api.telegram.org/bot'+process.env.TELEGRAM_BOT_TOKEN+'/getMe').then(r=>r.json()).then(d=>console.log('getMe ok=',d.ok)).catch(e=>console.log('ERR',e.cause?.code||e.message))"   # token from env, not printed
curl -sS -o /dev/null -w '%{http_code}\n' "$CRM_API_URL/health"
```
**C. Create the telegram-bot service** (Docker image from `./telegram-bot`, or `node src/bot.js` under a process
manager / Coolify app pointed at the `telegram-bot/` subdir).

**D. Set env vars** (§2): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, `CRM_API_URL` (HTTPS backend), optional
`CRM_APP_URL`, `NODE_ENV=production`, optional `BOT_HEALTH_PORT`, optional `NODE_OPTIONS=--dns-result-order=ipv4first`.

**E. Enable `BOT_HEALTH_PORT`** if you want `/health` (keep it internal — §3).

**F. Stop the OLD telegram-bot service** (avoid duplicate polling).

**G. Start the NEW telegram-bot service.**

**H. Watch startup diagnostics** in logs: `TELEGRAM_BOT_TOKEN: set (masked)` · `getMe OK → @<bot>` ·
`backend /api/health OK` · `Telegram bot polling started` · the single-instance warning. Investigate any
`getMe FAILED → <CODE>` or `backend health check failed`.

**I. Smoke test** (see §10).

**J. Compare latency** before/after (§4).

**K. Keep rollback ready** (§7) until the new runtime is confirmed stable.

---

## 7. Rollback plan

1. **Stop the new telegram-bot runtime** (so it stops polling).
2. **Start the old telegram-bot runtime.**
3. Verify **no duplicate polling** (only one instance running; no `409` in logs / health).
4. Verify `getMe` ok + polling started (startup diagnostics).
5. Smoke: menu/buttons, `/lead`, text-to-task, ambiguity selection, fallback.
6. Check `/health` (if enabled) → status `ok`.
Rollback is **config/runtime only** — no code, schema, or data change is involved.

---

## 8. Smoke checklist (post-deploy)

1. Startup logs: token masked, getMe OK, backend OK, polling started, single-instance warning. ✓
2. Send any message → bot replies (and `/health` `updates.lastReceivedAt` advances). ✓
3. Menu/buttons work. ✓
4. `/lead` flow unchanged. ✓
5. «завтра в 12 позвонить Анне» → task draft → confirm creates the task. ✓
6. Multiple «Анна» → choose keyboard → select → confirm. ✓
7. Non-actionable text → capability fallback (not silent). ✓
8. `/health` + `/health/telegram` (if enabled) → safe JSON, status `ok`. ✓
9. No `409 Conflict` in logs (single instance). ✓

---

## 9. Future reliability follow-ups
- **TELEGRAM-OUTBOX-RETRY-1** — durable outbound message retry.
- **TELEGRAM-INBOX-EVENT-LOG-1** — persisted inbound event log.
- **TELEGRAM-RUNTIME-WATCHDOG-1** — auto-restart/alert on prolonged polling failure.
- **TELEGRAM-ACTIVE-PASSIVE-RUNTIME-1** — distributed lease so two runtimes can't double-poll.
- **TELEGRAM-EGRESS-FALLBACK-1** — alternate egress/proxy when Telegram is unreachable.
- **AI-CONTROLLER-TELEGRAM-RUNTIME-STATUS-1** — surface bot health in the admin AI Controller (Bot Status card).
- **MAX-RUNTIME-RELIABILITY-1**, **MAX-RESERVE-NOTIFICATION-CHANNEL-1** — MAX messenger contour + reserve channel.
