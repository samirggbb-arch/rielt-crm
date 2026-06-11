# Telegram duplicate polling — diagnostics & elimination runbook (TELEGRAM-DUPLICATE-POLLING-DIAGNOSTICS-1)

**Status:** ✅ **RESOLVED 2026-06-11.** Root cause = OLD **RU** server still running old bot containers polling
**both** tokens (staging `fc060ed699ac` / bot id 8675719666, prod `0f8cf45b7d09` / bot id 8828278195), competing with
EU pollers → `TELEGRAM_409` (sometimes duplicate replies). Fix: RU containers **not deleted** — `restart=no` +
stopped (`running=false exit=1`); they stay as emergency fallback but MUST remain stopped while EU bots run. Both EU
bots now healthy (status ok · pollingActive true · 0 polling errors · lastError null) on `:3001` (@rielt_crm_bot) and
`:3002` (@Comisio_bot). Local Mac verified clean. Follow-on recheck: `telegram-409-runtime-recheck-1.md`. Owner
executed all stop/start commands; **no code/env/git change.**
**Snapshot:** 2026-06-11.

**Redaction rule:** never print a full `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_SECRET` or a
`https://api.telegram.org/bot<token>/…` URL. The numeric **bot ID** before the `:` is a safe discriminator (it is the
same number `getMe` exposes); the part **after** the `:` is the secret — always redact it.

---

## 0. The core reasoning (read this first)

`TELEGRAM_409` = **another `getUpdates` (or a webhook) is active for that same bot token**. Telegram allows exactly
one poller per token.

Decisive clue here: **staging and prod use different tokens, and BOTH get 409.** A single duplicate cannot cause
both. So either:
- there are **two** external duplicate pollers (one per token), **or**
- the two 409s have two different causes.

Therefore treat each token independently:
- **@rielt_crm_bot** (staging token) — has a second poller somewhere.
- **@Comisio_bot** (prod token) — has a second poller somewhere.

**Prime suspects** (in order): old **RU/old production server** still running the bot(s); an old **Coolify** bot/worker
service still scheduled; a leftover container on EU; (local Mac already ruled out — see §E result).

**Long-poll lease caveat:** after you stop a poller, Telegram may keep the old long-poll connection's lease alive
until it times out (typically up to ~50s). So a **brief 409 in the first ~60s after a restart is normal** and self-
clears. Only a 409 that **persists past ~90s** indicates a live duplicate.

---

## A. EU server (`ams-1-vm-3rua`) — stop current bots, prove EU is clean

> Run on the EU server, in `/root/comisio/telegram-bot`.

```bash
# 1. Stop both EU bot runtimes so EU contributes zero pollers
docker stop comisio-telegram-bot-staging comisio-telegram-bot-prod 2>/dev/null || true

# 2. No bot container should still be Up; list all (incl. exited)
docker ps -a --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" | grep -Ei "telegram|bot|comisio" || true

# 3. No stray non-Docker poller on the host
ps aux | grep -Ei "bot\.js|node src/bot|npm start" | grep -v grep || true
```

**Expected:** both containers `Exited`; **no** `node src/bot.js` in `ps aux`. (The previously seen PID `950642 node
src/bot.js` belonged to `comisio-telegram-bot-staging` — it must be gone once the container is stopped.)

⚠️ Do **not** stop/restart backend, postgres, coolify/coolify-proxy, or `eu-ai-gateway` containers.

---

## B. External-runtime proof test (while EU bots are stopped)

With **both EU containers stopped**, owner sends `/start` (or any message) to each bot from a phone/desktop:
- to **@rielt_crm_bot**
- to **@Comisio_bot**

Interpretation:
- **Bot replies** → a **duplicate runtime is live elsewhere** (RU / Coolify / another host). Find and stop it (§C/§D).
- **No reply from either** → no external poller is *answering*; the 409 was the long-poll lease draining or an EU
  duplicate now stopped. Proceed to §F then §G.

> A bot that *replies* needs both a live poller **and** reachable backend, so a reply is strong proof of an external
> runtime. A *non-reply* is weaker (the external poller might be polling but failing backend) — still do §C/§D/§F.

---

## C. RU / old production server — find leftover bot runtimes

> Run on the **old RU server** (the previous production host), if it is still reachable.

```bash
docker ps -a --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" | grep -Ei "telegram|bot|comisio" || true
ps aux | grep -Ei "bot\.js|node src/bot|npm start" | grep -v grep || true
```

For any bot container found, identify **which token** it uses **without** revealing the secret — show only the bot ID
prefix:

```bash
docker inspect <container> --format '{{range .Config.Env}}{{println .}}{{end}}' \
  | grep -E 'CRM_API_URL|CRM_APP_URL|BOT_HEALTH_PORT|TELEGRAM_BOT_TOKEN' \
  | sed -E 's#(TELEGRAM_BOT_TOKEN=[0-9]+):.*#\1:<redacted>#'
```

- `CRM_API_URL=https://comisio.ru/api` → it's the **prod** runtime (duplicate of @Comisio_bot).
- `CRM_API_URL=https://staging.evometr.ru/api` → it's the **staging** runtime (duplicate of @rielt_crm_bot).
- The masked `TELEGRAM_BOT_TOKEN=<botID>:<redacted>` bot ID also tells staging vs prod apart.

If a duplicate is confirmed: **`docker stop <container>`**. Do **not** `docker rm` until owner explicitly approves.
Also check for host-level auto-restart that would respawn it (systemd unit, cron, `--restart=always`):

```bash
docker inspect <container> --format '{{.HostConfig.RestartPolicy.Name}}'   # if 'always'/'unless-stopped', it will respawn on daemon restart
systemctl list-units --type=service 2>/dev/null | grep -Ei "telegram|bot|comisio" || true
```

---

## D. Coolify — find leftover bot/worker services

In the Coolify dashboard, search applications/services named (any of):
`telegram-bot`, `rieltcrm-telegram-bot`, `comisio-telegram-bot`, `bot`, `worker`, `polling`.

If such a service exists **and runs Telegram polling**:
- **Stop / disable** it (set it to not auto-deploy/restart).
- Rationale: the Telegram bot runtime now lives **manually** on EU as `comisio-telegram-bot-staging` and
  `comisio-telegram-bot-prod`. Coolify must **not** also run a bot poller.

Check on every host where Coolify schedules containers (Coolify-managed nodes can run on RU and/or EU):

```bash
docker ps -a --format "table {{.Names}}\t{{.Image}}\t{{.Status}}" | grep -Ei "telegram|bot|worker|poll" || true
```

---

## E. Local machine (Mac) — ✅ already checked by Claude (CLEAN)

Command run locally:
```bash
ps aux | grep -Ei "telegram|bot\.js|node src/bot|npm start" | grep -v grep
lsof -nP -iTCP:3001 -sTCP:LISTEN ; lsof -nP -iTCP:3002 -sTCP:LISTEN
```
**Result (2026-06-11):** no bot process (only the Telegram **desktop app** matched, which is not a poller); nothing
listening on 3001/3002. → **Local Mac is NOT a duplicate source.** If a dev `npm start`/`node src/bot.js` is ever
started later, stop it with Ctrl-C / `kill <PID>` — especially if it carries a real token.

---

## F. Webhook status — safe check (no token leak)

> On EU, in `/root/comisio/telegram-bot`. Source the env so the token stays in a shell variable (never typed/echoed).

```bash
# STAGING
set -a; source .env.telegram-bot.staging; set +a
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo" | sed -E 's/"url":"[^"]*"/"url":"<redacted-if-any>"/'
unset TELEGRAM_BOT_TOKEN

# PROD
set -a; source .env.telegram-bot.prod; set +a
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo" | sed -E 's/"url":"[^"]*"/"url":"<redacted-if-any>"/'
unset TELEGRAM_BOT_TOKEN
```

**Expected:** `"url":""` (empty) → polling mode, no webhook.

If `url` is **not** empty (a webhook is set, which would also cause 409 against polling), clear it:

```bash
set -a; source .env.telegram-bot.<staging|prod>; set +a
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook?drop_pending_updates=true"
unset TELEGRAM_BOT_TOKEN
```

> ⚠️ An **empty webhook does NOT rule out a duplicate** — 409 is almost always a second `getUpdates`, not a webhook.
> `drop_pending_updates=true` also discards the backlog, which helps clear a stuck long-poll lease.

---

## G. Controlled restart — **staging first, then prod** (only after duplicates are gone)

Pre-req: §A done, §B shows no bot replies while EU is stopped (or external duplicate found & stopped in §C/§D), §F
webhooks empty.

### G1. Start staging only
```bash
docker start comisio-telegram-bot-staging
docker logs -f --tail 100 comisio-telegram-bot-staging
```
**Healthy logs:**
```
getMe OK → @rielt_crm_bot
backend /api/health OK
No active webhook. Polling mode clear.
Menu button configured → https://staging.evometr.ru/tg/auth
Telegram bot polling started
```
No `TELEGRAM_409` after **60–90 s**. Then:
```bash
curl -s http://127.0.0.1:3001/health
curl -s http://127.0.0.1:3001/health/telegram
```
**Expected health/telegram:** `status: ok` · `pollingActive: true` · `consecutivePollingErrors: 0` ·
`telegramApi.lastErrorAt: null` · `backend.lastErrorAt: null`.

➡️ **If staging still 409s past 90 s while prod is stopped and EU is clean → STOP** (see stop conditions). Do not
start prod.

### G2. Start prod only after staging is verified healthy
```bash
docker start comisio-telegram-bot-prod
docker logs -f --tail 100 comisio-telegram-bot-prod
```
**Healthy logs:**
```
getMe OK → @Comisio_bot
backend /api/health OK
No active webhook. Polling mode clear.
Menu button configured → https://comisio.ru/tg/auth
Telegram bot polling started
```
No `TELEGRAM_409` after **60–90 s**, and **no** `client search failed: CRM request failed: 404` (backend compat is
confirmed: `/telegram/bot/clients/search` and `/telegram/bot/tasks` now return 401, not 404). Then:
```bash
curl -s http://127.0.0.1:3002/health
curl -s http://127.0.0.1:3002/health/telegram
```
**Expected:** `status: ok` · `pollingActive: true` · `consecutivePollingErrors: 0` · `telegramApi.lastErrorAt: null`
· `backend: ok`.

### G3. Telegram smoke
Send a message to @Comisio_bot, exercise client search + create task → confirm a reply and **no** 404/409.

---

## H. Decision matrix

| Symptom | Meaning | Action |
|---|---|---|
| Bot replies while EU stopped | External duplicate live | Find & stop it (§C RU / §D Coolify) |
| Staging 409 persists >90 s, prod stopped, EU clean | Duplicate for @rielt_crm_bot outside EU, or lease not drained | Re-check §C/§D; wait 60 s; retry once |
| Prod 409 while staging healthy (different tokens) | Separate duplicate for @Comisio_bot elsewhere | Find & stop prod duplicate (§C/§D) |
| `getWebhookInfo.url` non-empty | Webhook competes with polling | `deleteWebhook?drop_pending_updates=true` (§F), retest |
| Brief 409 only in first ~60 s after restart | Old long-poll lease draining | Normal — wait, it self-clears |
| All duplicates stopped, 409 still after retry | Unresolved external poller / stuck lease | Collect sanitized evidence, STOP |

---

## I. Stop conditions

- If staging still 409s while **prod is stopped** and **no EU duplicate** exists → **do not start prod**; the
  duplicate is outside EU or the long-poll lease is still alive.
- If prod 409s while staging is healthy and tokens differ → a **separate prod runtime exists elsewhere** — stop it
  before retrying.
- If **either bot replies while EU containers are stopped** → locate and stop that external runtime first.
- If `getWebhookInfo` shows an active webhook → delete it and retest before any other conclusion.
- If after all duplicates are stopped 409 **persists**, wait 60 s and retry **once**. If it still persists → collect
  full **sanitized** evidence (logs, `docker ps -a`, masked env, `getWebhookInfo`) and **stop**; do not loop restarts.
- Do **not** rotate tokens unless the owner explicitly approves (last resort: rotating the token instantly invalidates
  any unknown external poller, but breaks every env that holds the old token).

---

## J. Final report template (fill after execution)

- **EU extra processes?** ☐ none / ☐ found: ______ (action: ______)
- **RU/old server extra processes?** ☐ none / ☐ found: ______ (token = staging/prod via masked bot ID; action: stop)
- **Coolify bot/worker service?** ☐ none / ☐ found: ______ (action: disable)
- **Local Mac bot process?** ✅ **none** (verified 2026-06-11 — only Telegram desktop app present)
- **Webhook status** — staging: `url=____` · prod: `url=____` (no token shown)
- **Duplicate runtime stopped:** ______
- **Final container state:** `comisio-telegram-bot-staging` = ____ · `comisio-telegram-bot-prod` = ____
- **Final health** — `3001/health(/telegram)` = ____ · `3002/health(/telegram)` = ____
- **TELEGRAM-BOT-PROD-EU-RUNTIME-DEPLOY-1 completable?** ✅ only if: prod backend serves the endpoints (✅ already —
  401 not 404), prod bot health `ok`, `pollingActive true`, `consecutivePollingErrors 0`, **no** client-search 404,
  Telegram smoke passes, and **no** 409 on either bot for ≥3 min.

---

## K. Constraints honored
No app code / env / git change. No container deletion. No token exposure (bot ID only, secret redacted). No webhook
mode (polling retained). EU AI Gateway and backend containers untouched (backend = read-only checks only). All
stop/start commands are **owner-executed**; Claude ran only the local-Mac read-only check.

## L. Related docs
- `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md` §6 (409 handling), §7 (bot vs backend), §8 (do-not-touch).
- `ai-workspace/qa/telegram-bot-prod-eu-runtime-plan.md` — prod rollout plan.
- `ai-workspace/qa/dev-to-prod-rollout-for-telegram-bot-1.md` — the backend rollout that fixed the 404 (now 401).
