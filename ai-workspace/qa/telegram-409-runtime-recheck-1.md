# Telegram 409 runtime recheck (TELEGRAM-409-RUNTIME-RECHECK-1)

**Status:** ✅ **RESOLVED 2026-06-11 — outcome A (RU duplicate + lease drain).** The two RU containers were the
duplicate pollers for both tokens. Owner set `docker update --restart=no` + `docker stop`; final inspect:
`/a9h0w7cc6haqiw8c6japfvpm-091208405573 restart=no running=false exit=1` (staging) and
`/lzrazf8qkskd1p7en36pdgi2-091218898983 restart=no running=false exit=1` (prod). After the lease drained, EU staging
then prod restarted **without 409**: both `status ok · pollingActive true · pollingErrorCount 0 ·
consecutivePollingErrors 0 · telegramApi/backend.lastErrorAt null · lastError {null,null}`. RU containers kept as
emergency fallback (NOT deleted) — must stay stopped while EU bots run. **No code/env/git change.**
**Snapshot:** 2026-06-11. Builds on `telegram-duplicate-polling-diagnostics-1.md`.

**Redaction:** never print a full token; the numeric **bot ID** before `:` is safe, the part after `:` is secret.

---

## 0. What the RU evidence already tells us

Two old bot containers were found on **RU**, one per token — they are the duplicate pollers for **both** EU bots:

| RU container | token bot ID | CRM_API_URL | Duplicates EU bot |
|---|---|---|---|
| `fc060ed699ac…` | `8675719666` | `https://staging.evometr.ru/api` (`BOT_HEALTH_PORT=3001`) | staging **@rielt_crm_bot** |
| `0f8cf45b7d09…` | `8828278195` | `https://api.comisio.ru/api` | prod **@Comisio_bot** |

→ A single host (RU) was polling **both** tokens, which fully explains why **both** bots 409'd. We do **not** need to
assume a third runtime unless the steps below still show 409 after RU is truly down.

**The catch — `Exited (1)` is a crash, not a clean stop.** A `docker stop` exits `0`/`137`; **exit code 1 = the
process crashed**. If the RU container's restart policy is `always`/`unless-stopped`, Docker **respawns it with
backoff** after each crash. During each brief alive window it re-grabs the Telegram long-poll lease and re-triggers
409 on EU — so the bots can look "Exited now" yet still cause intermittent 409. **Confirming `restart=no` is the
decisive step** (§1), not the momentary status.

Local Mac was already verified clean (no bot process; nothing on 3001/3002) on 2026-06-11 — not a source.

---

## 1. RU — prove the two known containers are stopped AND cannot respawn

```bash
# current status of the two known containers
docker ps -a --no-trunc --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" \
  | grep -E "fc060ed699ac|0f8cf45b7d09" || true

# restart policy + run state (the decisive line)
docker inspect fc060ed699ac 0f8cf45b7d09 \
  --format '{{.Id}} {{.Name}} restart={{.HostConfig.RestartPolicy.Name}} status={{.State.Status}} running={{.State.Running}} exit={{.State.ExitCode}} started={{.State.StartedAt}} finished={{.State.FinishedAt}}'

# any stray non-Docker poller on RU
ps aux | grep -Ei "bot\.js|node src/bot|npm start" | grep -v grep || true
```

**Pass criteria:** both → `status=exited`, `running=false`, **`restart=no`**; no `node src/bot.js`/`npm start`.

**If `restart` is `always`/`unless-stopped`/`on-failure`** (it will respawn) — owner runs:
```bash
docker update --restart=no fc060ed699ac 0f8cf45b7d09
docker stop fc060ed699ac 0f8cf45b7d09
```
Re-run the `inspect` above and confirm `restart=no` + `running=false`. Watch ~90 s: `StartedAt` must **not** advance
(a moving `StartedAt` = something is respawning it → §2).

> Do **not** `docker rm` these. Stopping + `restart=no` is enough and reversible.

---

## 2. RU — can Coolify / systemd / PM2 respawn the bot?

```bash
systemctl list-units --type=service --all | grep -Ei "coolify|telegram|bot|rielt|comisio" || true
pm2 list 2>/dev/null || true
docker ps -a --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Command}}\t{{.Status}}" \
  | grep -Ei "telegram|bot|rielt|comisio|node" || true
```

If after 60–90 s a bot container reappears as `Up` / its `StartedAt` advanced → a **manager is respawning it**.
Then disable the **bot** service in Coolify (stop/disable, turn off auto-deploy) — do **not** touch backend/postgres/
proxy services. The intended bot runtime now lives only on EU (`comisio-telegram-bot-staging|prod`).

---

## 3. EU — stop intended bots, prove EU adds zero pollers

```bash
docker stop comisio-telegram-bot-staging comisio-telegram-bot-prod 2>/dev/null || true
sleep 10
docker ps -a --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" | grep -Ei "telegram|bot|comisio" || true
ps aux | grep -Ei "bot\.js|node src/bot|npm start" | grep -v grep || true
```
**Expected:** both EU containers `Exited`; no `node src/bot.js` on EU. (Do not touch backend/postgres/coolify/
eu-ai-gateway.)

---

## 4. External proof test (EU stopped + RU confirmed down)

Owner sends `/start` to **@rielt_crm_bot** and **@Comisio_bot**.
- **Any reply** → a duplicate runtime is still live somewhere (re-check §1/§2, other servers, local) — needs a live
  poller *and* reachable backend, so a reply is strong proof.
- **No reply from either** → no live poller answering; the remaining 409 (if any) is a draining long-poll lease (§5).

---

## 5. Drain the Telegram long-poll lease

```bash
sleep 120
```
Telegram can hold the old `getUpdates` conflict for up to ~50–90 s after the poller dies. **409 within the first
~90 s is possibly transient; 409 persisting past 2–3 min = a duplicate is still alive.**

---

## 6. Webhook check (no token leak)

```bash
# STAGING
set -a; source .env.telegram-bot.staging; set +a
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo" \
  | sed -E 's#"url":"[^"]*"#"url":"<redacted-or-empty>"#g'
unset TELEGRAM_BOT_TOKEN

# PROD
set -a; source .env.telegram-bot.prod; set +a
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo" \
  | sed -E 's#"url":"[^"]*"#"url":"<redacted-or-empty>"#g'
unset TELEGRAM_BOT_TOKEN
```
**Expected:** `"url":""`. (Note: I corrected the mask regex to `[^"]*` — the draft's `[^"]` matched only one char.)
If a webhook is set (it also causes 409 vs polling):
```bash
set -a; source .env.telegram-bot.<staging|prod>; set +a
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook?drop_pending_updates=true"
unset TELEGRAM_BOT_TOKEN
```
An empty webhook does **not** rule out a duplicate `getUpdates`.

---

## 7. Controlled restart — staging first

```bash
docker start comisio-telegram-bot-staging
docker logs -f --tail 120 comisio-telegram-bot-staging      # watch 2–3 min
```
**Healthy:** `getMe OK → @rielt_crm_bot` · `backend /api/health OK` · `No active webhook. Polling mode clear.` ·
`Menu button configured → https://staging.evometr.ru/tg/auth` · `Telegram bot polling started` · **no repeated 409
after the initial drain window**.
```bash
curl -s http://127.0.0.1:3001/health
curl -s http://127.0.0.1:3001/health/telegram
```
**Expected:** `status ok` · `pollingActive true` · `consecutivePollingErrors 0` · `telegramApi.lastErrorAt` null or
not increasing · `lastError` null / not `TELEGRAM_409`.

➡️ **Persistent staging 409 → STOP, do not start prod.** Duplicate for `8675719666` still alive (re-check §1/§2/§4).

---

## 8. Controlled restart — prod second (only if staging clean)

```bash
docker start comisio-telegram-bot-prod
docker logs -f --tail 120 comisio-telegram-bot-prod         # watch 2–3 min
```
**Healthy:** `getMe OK → @Comisio_bot` · `backend /api/health OK` · `No active webhook. Polling mode clear.` ·
`Menu button configured → https://comisio.ru/tg/auth` · **no repeated 409** · **no** `client search failed: CRM
request failed: 404` (backend already returns 401 not 404).
```bash
curl -s http://127.0.0.1:3002/health
curl -s http://127.0.0.1:3002/health/telegram
```
**Expected:** `status ok` · `pollingActive true` · `consecutivePollingErrors 0` · `telegramApi.lastErrorAt` null/not
increasing · `backend ok`.

---

## 9. Decision matrix

| Observation | Conclusion | Action |
|---|---|---|
| RU both exited + `restart=no` + EU stopped + no reply + 120 s wait + staging/prod start with no 409 | **Resolved** — RU was the duplicate for both tokens | Mark deploy complete (§10) |
| RU exited but `restart` ≠ `no` | Will respawn | `docker update --restart=no …` + stop (§1) |
| RU container reappears `Up` / `StartedAt` advances | Coolify/systemd/PM2 respawning | Disable the bot service in Coolify (§2) |
| EU stopped but a bot **replies** | Duplicate outside EU+RU | Hunt other host/local; do not start prod |
| `getWebhookInfo.url` non-empty | Webhook competing | `deleteWebhook?drop_pending_updates=true` (§6) |
| 409 only in first ~90 s after start | Lease draining | Normal — wait, it clears |
| 409 persists >3 min after all known pollers down | Unknown runtime still live | Collect sanitized evidence; do **not** run staging/prod until found |

---

## 10. Final report template (fill after execution)

- **RU known containers** — `fc060ed699ac`: status=__ running=__ restart=__ · `0f8cf45b7d09`: status=__ running=__ restart=__
- **RU stray bot process (`ps`)?** ☐ none / ☐ found: ____
- **Coolify/systemd/PM2 can respawn?** ☐ no / ☐ yes → disabled: ____
- **EU bot process after stop?** ☐ none (containers Exited)
- **External proof test** — @rielt_crm_bot replied? ☐ no ☐ yes · @Comisio_bot replied? ☐ no ☐ yes (while EU stopped)
- **Webhook** — staging `url=__` · prod `url=__` (no token shown)
- **Staging restart** — logs clean? ☐ · `:3001/health(/telegram)` = ____
- **Prod restart** — logs clean (no 409, no 404)? ☐ · `:3002/health(/telegram)` = ____
- **TELEGRAM-BOT-PROD-EU-RUNTIME-DEPLOY-1 completable?** ✅ only if: prod backend serves endpoints (✅ 401 not 404),
  prod bot `status ok` + `pollingActive true` + `consecutivePollingErrors 0`, no client-search 404, Telegram smoke
  passes, and **no 409 on either bot for ≥3 min**.

---

## 11. Constraints honored
No app code / env / git change; no container deletion; no token exposure (bot ID only); polling retained (no webhook
mode); backend = read-only checks; EU AI Gateway untouched. All commands owner-executed.
