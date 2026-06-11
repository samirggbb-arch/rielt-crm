# Telegram bot — EU/Amsterdam runtime runbook (TELEGRAM-BOT-EU-RUNTIME-DOCS-1)

**Status:** ✅ **Canonical operational runbook for the live STAGING Telegram bot runtime (EU/Amsterdam).**
**Snapshot:** 2026-06-11. **Scope:** operate the standalone `telegram-bot` container that now runs on the EU VPS.
Backend / frontend / database / EU AI Gateway are **unchanged** by this move. Docs only — no runtime/code change.

> Portability background (how we got here): `ai-workspace/qa/telegram-bot-standalone-deployment-runbook.md`
> (TELEGRAM-BOT-RUNTIME-PORTABILITY-1). **This EU runtime runbook is now the canonical operational doc** for the
> deployed staging bot; the portability runbook remains the generic "how to make it standalone" reference.

**Redaction rule:** never print/store `TELEGRAM_BOT_TOKEN` or `TELEGRAM_BOT_SECRET`, or the token-bearing
`https://api.telegram.org/bot<token>` URL. Mask everything. Staging and prod use **different** bot tokens.

---

## 1. Why the bot runtime was moved to EU

- The RU server hit **Telegram API fetch/connect timeouts** — `api.telegram.org` timed out over IPv4 **and** IPv6
  (`fetch failed` / `UND_ERR_CONNECT_TIMEOUT`) while general internet (Google) worked from the container → the bot
  intermittently went **silent** (Telegram-only egress problem, e.g. RU TSPU routing).
- A Docker Node check **from the EU/Amsterdam server returned the Telegram API response quickly** → EU egress to
  Telegram is reliable and low-latency.
- Decision: relocate **only** the `telegram-bot` runtime to the EU VPS (same server as the EU AI Gateway, as a
  **separate** container). Backend stays where it is; the bot talks to it over HTTPS.

---

## 2. Current STAGING runtime summary (verified)

| Item | Value |
|---|---|
| Server | `ams-1-vm-3rua` (EU/Amsterdam) |
| Repo path on server | `/root/comisio` |
| Bot workspace | `/root/comisio/telegram-bot` |
| Docker image | `comisio-telegram-bot:staging` |
| Container name | `comisio-telegram-bot-staging` |
| Env file (server) | `.env.telegram-bot.staging` (NOT in git) |
| Health bind | `127.0.0.1:3001` (loopback only) |
| `BOT_HEALTH_PORT` | `3001` |
| `CRM_API_URL` | `https://staging.evometr.ru/api` |
| `CRM_APP_URL` | `https://staging.evometr.ru` |
| `NODE_ENV` | `production` |
| `NODE_OPTIONS` | `--dns-result-order=ipv4first` |
| `TELEGRAM_BOT_TOKEN` | set (masked) — staging token |
| `TELEGRAM_BOT_SECRET` | set (masked) — must match the staging backend secret |
| Health endpoints | `http://127.0.0.1:3001/health` · `http://127.0.0.1:3001/health/telegram` |

**Verified healthy (2026-06-11):** `status: ok` · `pollingActive: true` · `pollingErrorCount: 0` ·
`consecutivePollingErrors: 0` · `telegramApi.lastErrorAt: null` · `backend.lastErrorAt: null` · Telegram `getMe` OK ·
backend `/api/health` OK · commands registered · menu button configured · no active webhook · **Telegram response is
instant**. Old RU staging polling containers were **stopped**: `1e4935c2e405`, `e16052712496`.

---

## 2a. Environment files

- The committed template is **`telegram-bot/.env.example`** (no secrets) — copy it per environment.
- **`.env.telegram-bot.staging`** lives **on the EU server** (`/root/comisio/telegram-bot/`), **NOT in git**.
- **`.env.telegram-bot.prod`** will live **on the EU server** for prod, **NOT in git**.
- **Never commit** `.env.telegram-bot.*`; **never print** env file contents in logs/chat/screenshots.
- `chmod 600 .env.telegram-bot.*` (owner-only read/write).
- Required keys (see `.env.example` for the canonical list + staging/prod values): `TELEGRAM_BOT_TOKEN`,
  `TELEGRAM_BOT_SECRET`, `CRM_API_URL`, `CRM_APP_URL`, `NODE_ENV`, `BOT_HEALTH_PORT`, `NODE_OPTIONS`.
- **Obsolete:** `OPENAI_API_KEY` is **not** used by the bot — do not add it to the bot env.
- Staging & prod use **different** `TELEGRAM_BOT_TOKEN` and run in parallel — see §9.

---

## 3. Safe operational commands (run on `ams-1-vm-3rua`)

### Check status
```bash
docker ps
docker logs --tail 100 comisio-telegram-bot-staging
curl -s http://127.0.0.1:3001/health
curl -s http://127.0.0.1:3001/health/telegram
```

### Restart the staging bot
```bash
docker restart comisio-telegram-bot-staging
docker logs -f --tail 100 comisio-telegram-bot-staging
```

### Stop the staging bot
```bash
docker stop comisio-telegram-bot-staging
```

### Start the staging bot again
```bash
docker start comisio-telegram-bot-staging
```

> The health port is bound to `127.0.0.1` only — run the `curl` checks **on the server** (or via an SSH tunnel).
> It is unauthenticated and returns safe JSON only (no secrets); do not expose it publicly.

---

## 4. Expected HEALTHY log lines

```
getMe OK
backend /api/health OK
Telegram bot polling started
Telegram bot commands registered
No active webhook. Polling mode clear.
```
(plus the startup reminder: `⚠ Ensure only ONE telegram-bot instance is polling for this BOT_TOKEN`.)

## 5. BAD log lines (investigate)

```
409 Conflict
fetch failed
UND_ERR_CONNECT_TIMEOUT
TELEGRAM_401
```
- `409 Conflict` → **duplicate polling** for the same bot token (see §6).
- `fetch failed` / `UND_ERR_CONNECT_TIMEOUT` → egress to `api.telegram.org` is failing (network/region) — check
  connectivity from the server; consider `--dns-result-order=ipv4first` (already set) / egress.
- `TELEGRAM_401` → bad/wrong `TELEGRAM_BOT_TOKEN` (e.g. staging token vs prod, or revoked) — fix env, do not loop.

---

## 6. If `409 Conflict` appears (duplicate polling)

A `409 Conflict` means **two instances are polling Telegram with the same `BOT_TOKEN`**. Only one may poll per token.
1. Find other bot runtimes (do NOT touch backend/postgres/proxy/gateway):
   ```bash
   docker ps --format '{{.Names}}\t{{.Image}}\t{{.Command}}' | grep -i telegram
   ps aux | grep -i "src/bot.js" | grep -v grep   # stray non-Docker pollers
   ```
   Also confirm the **old RU staging containers stay stopped**: `1e4935c2e405`, `e16052712496`.
2. **Stop the duplicate bot runtime** (the extra one), e.g. `docker stop <name>` — never stop the backend.
3. Re-check `/health/telegram` → `consecutivePollingErrors` should return to 0 and `lastError.code` clear.
> Note: a brief 409 right after `docker restart` is normal while the old long-poll connection drains; it should
> clear within seconds. Persistent 409 = a real duplicate.

---

## 7. How to tell the BOT apart from the BACKEND (don't stop the wrong one)

| | Telegram BOT | Backend API |
|---|---|---|
| Container | `comisio-telegram-bot-staging` (image `comisio-telegram-bot:staging`) | the RieltCRM backend container |
| CMD | `npm start` / `node src/bot.js` | `prisma migrate deploy && node /app/backend/dist/src/app.js` |
| Signature log | `Telegram bot polling started` | `RieltCRM API running` |
| Health | `127.0.0.1:3001/health` (bot's own) | backend `/api/health` |

When in doubt, `docker logs --tail 20 <name>` and match the signature log line above before stopping anything.

---

## 8. ⛔ DO NOT TOUCH (during bot operations)

- ❌ Do **not** stop/restart **backend** containers (RieltCRM API).
- ❌ Do **not** stop/restart **postgres** containers.
- ❌ Do **not** stop/restart **coolify** / **coolify-proxy** containers.
- ❌ Do **not** touch the **`eu-ai-gateway`** container (it shares this server but is a separate runtime; this task/
  runbook never modifies it).
- ❌ Do **not** put `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_SECRET` (or any env values) into git, logs, or screenshots.
- Operate **only** on `comisio-telegram-bot-staging` (and, later, `comisio-telegram-bot-prod`).

---

## 9. Production (future) — separate runtime, do NOT reuse staging

Prod has a **different bot token** and must run **in parallel** with staging (it is **not** a replacement). Use a
fully separate container / env file / port / backend URL:

| Item | STAGING (live) | PROD (future) |
|---|---|---|
| Container | `comisio-telegram-bot-staging` | `comisio-telegram-bot-prod` |
| Env file | `.env.telegram-bot.staging` | `.env.telegram-bot.prod` |
| `CRM_API_URL` | `https://staging.evometr.ru/api` | `https://comisio.ru/api` |
| `CRM_APP_URL` | `https://staging.evometr.ru` | `https://comisio.ru` |
| `BOT_HEALTH_PORT` | `3001` | `3002` |
| Token | staging token (masked) | **separate** prod token (masked) |

Rules: **never reuse the staging env/token for prod.** Different tokens ⇒ they can poll simultaneously without a 409.
Each has its own container, env file, and health port. **Full prod rollout plan** (preflight, deploy commands,
source-branch decision, health/smoke/rollback, 409 handling, DO-NOT-TOUCH): see
**`ai-workspace/qa/telegram-bot-prod-eu-runtime-plan.md`** (TELEGRAM-BOT-PROD-RUNTIME-PLAN-1). The deploy itself is a
future owner-executed task (e.g. TELEGRAM-BOT-PROD-RUNTIME-DEPLOY-1).

---

## 10. Cutover / health checklist

- [x] RU old polling stopped (`1e4935c2e405`, `e16052712496`).
- [x] EU bot container up (`comisio-telegram-bot-staging`).
- [x] `GET /health` → `ok`.
- [x] `GET /health/telegram` → `ok` (pollingActive true, 0 errors).
- [x] Telegram message smoke test passes (response instant).
- [x] No `409 Conflict`.
- [x] No `fetch failed` / `UND_ERR_CONNECT_TIMEOUT`.

(For a future re-cutover or prod, re-run this checklist.)

---

## 11. Related docs
- `ai-workspace/qa/telegram-bot-prod-eu-runtime-plan.md` — production EU runtime rollout plan (preflight/deploy/health/smoke/rollback; separate prod token/container/port).
- `ai-workspace/qa/telegram-bot-eu-latency-baseline.md` — EU staging latency baseline (run `npm run measure-latency` + the §2 curls on the server to fill the numbers).
- `ai-workspace/qa/telegram-bot-standalone-deployment-runbook.md` — generic standalone/portability reference (env, network, latency probe `npm run measure-latency`, single-instance rule).
- `ai-workspace/architecture/telegram-ai-operator-architecture.md` §5a/§5b — reliability + runtime portability.
- Future reliability follow-ups: TELEGRAM-RUNTIME-WATCHDOG-1, TELEGRAM-ACTIVE-PASSIVE-RUNTIME-1, AI-CONTROLLER-TELEGRAM-RUNTIME-STATUS-1.
