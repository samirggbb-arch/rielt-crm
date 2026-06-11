# Telegram bot — PRODUCTION EU runtime rollout plan (TELEGRAM-BOT-PROD-RUNTIME-PLAN-1)

**Status:** ✅ **DEPLOYED 2026-06-11 — TELEGRAM-BOT-PROD-EU-RUNTIME-DEPLOY-1 COMPLETE.** Prod bot
`comisio-telegram-bot-prod` (@Comisio_bot, port 3002, `https://comisio.ru/api`) is **live and healthy** (status ok ·
pollingActive true · 0 polling errors · lastError null). Backend compat confirmed (endpoints return 401 not 404) and
the `TELEGRAM_409` duplicate-polling blocker was resolved (old RU pollers stopped, `restart=no`). **Live operational
summary now lives in the canonical runbook §2b** (`telegram-bot-eu-runtime-runbook.md`); this file is retained as the
rollout-plan record. The plan/commands below were the basis for the executed rollout. **Snapshot:** 2026-06-11.

> Canonical operational doc for the live staging runtime: `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md`.
> Standalone/portability reference: `ai-workspace/qa/telegram-bot-standalone-deployment-runbook.md`.
> Env template: `telegram-bot/.env.example`.

**Redaction rule:** never print/store `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_SECRET`, env-file contents, or the
token-bearing `https://api.telegram.org/bot<token>` URL. **Staging and prod use DIFFERENT bot tokens** and run in
parallel — never reuse the staging token/env for prod.

---

## 1. Current STAGING runtime summary (live, reference)

| Item | Value |
|---|---|
| Server | `ams-1-vm-3rua` (EU/Amsterdam) |
| Container / image | `comisio-telegram-bot-staging` / `comisio-telegram-bot:staging` |
| Env file (server, not git) | `/root/comisio/telegram-bot/.env.telegram-bot.staging` |
| Health | `127.0.0.1:3001` (`BOT_HEALTH_PORT=3001`) |
| Backend | `CRM_API_URL=https://staging.evometr.ru/api` · `CRM_APP_URL=https://staging.evometr.ru` |
| Runtime | `NODE_ENV=production` · `NODE_OPTIONS=--dns-result-order=ipv4first` |
| Health | status ok · pollingActive true · 0 errors · getMe OK · backend OK · response instant |

## 2. PROD target runtime summary (to deploy)

| Item | Value |
|---|---|
| Server | `ams-1-vm-3rua` (same server; separate container) |
| Repo path / workspace | `/root/comisio` · `/root/comisio/telegram-bot` |
| Image | `comisio-telegram-bot:prod` (see §5 source-branch decision) |
| Container | `comisio-telegram-bot-prod` |
| Env file (server, not git) | `/root/comisio/telegram-bot/.env.telegram-bot.prod` |
| Health | `127.0.0.1:3002` (`BOT_HEALTH_PORT=3002`) |
| Backend | `CRM_API_URL=https://comisio.ru/api` · `CRM_APP_URL=https://comisio.ru` |
| Runtime | `NODE_ENV=production` · `NODE_OPTIONS=--dns-result-order=ipv4first` |
| Token | **separate PROD** Telegram token (different from staging) |

## 3. Staging vs Production — clear separation

| Aspect | STAGING (live) | PRODUCTION (planned) |
|---|---|---|
| Telegram token | staging token (masked) | **different** prod token (masked) |
| Env file | `.env.telegram-bot.staging` | `.env.telegram-bot.prod` |
| Container | `comisio-telegram-bot-staging` | `comisio-telegram-bot-prod` |
| Image | `comisio-telegram-bot:staging` | `comisio-telegram-bot:prod` |
| Health port | `127.0.0.1:3001` | `127.0.0.1:3002` |
| `BOT_HEALTH_PORT` | `3001` | `3002` |
| `CRM_API_URL` | `https://staging.evometr.ru/api` | `https://comisio.ru/api` |
| `CRM_APP_URL` | `https://staging.evometr.ru` | `https://comisio.ru` |
| Backend | staging | production |

Different tokens ⇒ staging and prod **can poll simultaneously without a 409**. Each has its own container, env file,
health port, and backend URL.

---

## 4. Preflight checklist (OWNER — before deploying prod)

- [ ] **Prod Telegram token exists and is DIFFERENT from staging** (confirm via BotFather; never print either token).
- [ ] **Prod `TELEGRAM_BOT_SECRET` matches the PROD backend's** `TELEGRAM_BOT_SECRET` (so `/telegram/bot/*` accepts it).
- [ ] **Production backend healthy:** `curl -I --connect-timeout 10 https://comisio.ru/api/health` → 200.
- [ ] **Staging bot still healthy (must not be disturbed):** `curl -s http://127.0.0.1:3001/health` → status ok.
- [ ] **EU server reaches Telegram:**
      ```
      docker run --rm node:22-alpine node -e "const t=Date.now();fetch('https://api.telegram.org',{method:'HEAD'}).then(r=>console.log('telegram',r.status,Date.now()-t+'ms')).catch(e=>console.error('telegram failed',e.name,e.message,e.cause?.code))"
      ```
- [ ] **No old PROD Telegram polling is active anywhere** (old RU server / other hosts / Coolify services) — a second poller on the prod token → 409 (see §9). Stop any old prod poller first.
- [ ] **`.env.telegram-bot.prod` created server-side only**, `chmod 600`, **never committed** (not in git).
- [ ] **Source-branch decision made** (see §5) and recorded.

---

## 5. Deploy commands draft (OWNER — on `ams-1-vm-3rua`)

> ⚠ **DECISION POINT — production source branch (do NOT decide silently):**
> - **Option A (default for prod):** build the prod bot from **`main`** if production releases are main-only.
> - **Option B:** build the prod bot from **`dev`** **only if the owner explicitly approves** the staging-tested `dev`
>   commit for production.
>
> **✅ DECISION (2026-06-11, TELEGRAM-BOT-PROD-EU-RUNTIME-DEPLOY-1): Option B — source = `dev` @ `4c56155`** (the
> staging-tested code), owner-approved. Rationale: `dev` was 73 commits ahead of `main` and `main` did **not** contain
> the Telegram bot stack (draft actions / text-to-task / ambiguity / runtime reliability / EU runtime / env cleanup),
> so building from `main` would deploy a stale bot. **Deploy is OWNER-EXECUTED on `ams-1-vm-3rua`** (the agent has no
> SSH access) — pin/record the exact `dev` SHA at build time below.

```bash
cd /root/comisio
git fetch origin
git checkout dev                  # Option B (owner-approved 2026-06-11); pin/record the SHA (expected 4c56155 or newer dev HEAD)
git pull origin dev
# git rev-parse --short HEAD       # record the deployed SHA

cd /root/comisio/telegram-bot
# Create the prod env file manually (placeholders only here — fill real values on the server):
#   (see §6 template) — NEVER commit it.
chmod 600 .env.telegram-bot.prod

docker build -t comisio-telegram-bot:prod .
docker rm -f comisio-telegram-bot-prod 2>/dev/null || true
docker run -d --name comisio-telegram-bot-prod \
  --restart unless-stopped \
  --env-file .env.telegram-bot.prod \
  -p 127.0.0.1:3002:3002 \
  comisio-telegram-bot:prod
docker logs -f --tail 100 comisio-telegram-bot-prod
```

> The image can also reuse the same built source with a clear tag (`:prod`) — the env file + container + port are what
> separate prod from staging, not the source. Health port is bound to `127.0.0.1` only (internal).

---

## 6. Prod env template (PLACEHOLDERS ONLY — fill on the server, never commit)

```env
TELEGRAM_BOT_TOKEN=PROD_BOT_TOKEN_HERE
TELEGRAM_BOT_SECRET=PROD_BOT_SECRET_HERE
CRM_API_URL=https://comisio.ru/api
CRM_APP_URL=https://comisio.ru
NODE_ENV=production
BOT_HEALTH_PORT=3002
NODE_OPTIONS=--dns-result-order=ipv4first
```

---

## 7. Health verification commands (OWNER, after start)

```bash
curl -s http://127.0.0.1:3002/health
curl -s http://127.0.0.1:3002/health/telegram
docker ps --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" | grep comisio-telegram-bot-prod
docker logs --tail 100 comisio-telegram-bot-prod
```

### Expected HEALTHY log lines
```
TELEGRAM_BOT_TOKEN: set (masked)
getMe OK
backend /api/health OK
Telegram bot polling started
Telegram bot commands registered
Menu button configured
No active webhook. Polling mode clear.
```
(plus the single-instance reminder.)

### BAD log lines (investigate)
```
409 Conflict
fetch failed
UND_ERR_CONNECT_TIMEOUT
TELEGRAM_401
backend /api/health failed
```

---

## 8. 409 Conflict handling (prod token)

`409 Conflict` here = **duplicate polling for the same PROD bot token**.
- **Do NOT stop the staging bot** — staging uses a **different** token, so it is never the cause of a prod 409.
- Find the **duplicate PROD runtime** only:
  ```bash
  docker ps --format '{{.Names}}\t{{.Image}}\t{{.Command}}' | grep -i telegram   # on this + any other host
  ps aux | grep -i "src/bot.js" | grep -v grep
  ```
  Also check the **old RU server / other hosts / Coolify services** for a prod-token poller — **without printing the token**.
- Stop the duplicate **prod** runtime, then re-check `/health/telegram` (`consecutivePollingErrors` → 0).
- A brief 409 right after `docker restart` is normal while the old long-poll drains; persistent 409 = a real duplicate.

---

## 9. Telegram smoke checklist (OWNER, prod bot)

1. Send `/start` to the **prod** bot → connect/help replies.
2. Send a task-like message (e.g. «завтра в 12 позвонить Анне») → bot responds **quickly**.
3. Confirm a **task draft** appears (Создать / Изменить / Отмена).
4. **Create action against the production CRM only if the owner approves a real prod write** — otherwise test
   **non-mutating** paths first (`/start`, `/help`, fallback text → capability reply) and **do not tap Создать**.
5. Confirm health (`/health`, `/health/telegram`) → ok; `updates.lastReceivedAt` advances; no 409.

---

## 10. Rollback plan

```bash
docker stop comisio-telegram-bot-prod
docker rm comisio-telegram-bot-prod   # optional
```
- If an old prod bot runtime existed elsewhere, **start it only after confirming the EU prod bot is stopped** (avoid duplicate polling on the prod token).
- **Staging bot remains unaffected** (separate token/container/port).
- Rollback is config/runtime-only — no code/schema/data change.

## 11. Failure handling

| Symptom | Likely cause | Action |
|---|---|---|
| `TELEGRAM_401` | wrong/missing prod token (e.g. staging token used) | fix `.env.telegram-bot.prod`; do not loop |
| `409 Conflict` (persistent) | duplicate prod-token poller | §8 — stop the duplicate prod runtime (never staging) |
| `fetch failed` / `UND_ERR_CONNECT_TIMEOUT` | egress to api.telegram.org failing | check EU egress; `--dns-result-order=ipv4first` already set |
| `backend /api/health failed` | prod backend unreachable / wrong `CRM_API_URL` / bad secret | verify `https://comisio.ru/api/health` + matching `TELEGRAM_BOT_SECRET` |
| container restart-looping | bad env (missing token/secret → process exits) | `docker logs`; fix env; restart |

---

## 12. ⛔ DO NOT TOUCH (during prod bot rollout)

- ❌ Do **not** stop the **staging bot** (`comisio-telegram-bot-staging`) — unless explicitly testing a token conflict.
- ❌ Do **not** stop **backend** containers (prod or staging).
- ❌ Do **not** stop **postgres** containers.
- ❌ Do **not** stop **coolify** / **coolify-proxy** containers.
- ❌ Do **not** touch the **`eu-ai-gateway`** container/runtime during bot prod rollout.
- ❌ Do **not** print `.env` files or token/secret values anywhere.

## 13. Security / secret handling

- `.env.telegram-bot.prod` is **server-side only**, `chmod 600`, **never committed** to git, never pasted into
  logs/chat/screenshots. Only placeholders (§6) appear in docs.
- Prod token ≠ staging token; prod `TELEGRAM_BOT_SECRET` must match the **prod** backend secret.
- The `127.0.0.1:3002` health endpoint is unauthenticated → keep it loopback/internal (do not publish).

## 14. Post-deploy tracking

- Record: deployed branch + SHA, date/time, image tag, container id, `/health` snapshot (status, uptimeSec,
  pollingActive, 0 errors), smoke result, and whether a real prod CRM write was performed.
- Update `ai-workspace/current-status.md` + `ai-workspace/history/completed-work.md` with the executed rollout
  (a future TELEGRAM-BOT-PROD-RUNTIME-DEPLOY-1), and capture a prod latency baseline (compare vs the staging
  `telegram-bot-eu-latency-baseline.md`).
- Confirm exactly **two** bot containers run (`-staging` + `-prod`), each polling its own token, no 409.
