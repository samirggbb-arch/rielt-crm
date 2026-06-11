# Telegram bot — EU/Amsterdam staging latency baseline (TELEGRAM-BOT-LATENCY-BASELINE-1)

**Status:** 🟡 **PARTIAL — qualitative health = owner-verified PASS; numeric latency = OWNER-SUPPLIED (pending).**
**Measurement date/time:** 2026-06-11 (owner to record exact UTC time when running the commands).

> The agent has **no SSH/server access** to `ams-1-vm-3rua`, so it cannot run `docker`/`curl`/`npm run measure-latency`
> or read the health JSON there. The qualitative health below is **owner-verified** (supplied with the task); the
> numeric latency cells marked `⏳ owner-supplied` must be filled by running the commands **on the EU server**. **No
> numbers are fabricated.** Once you paste the command outputs, they can be dropped straight into the tables.

**Redaction rule:** no `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_SECRET` / token-bearing URLs / private chat or message IDs.

---

## 1. Server / runtime context

| Item | Value |
|---|---|
| Server | `ams-1-vm-3rua` (EU/Amsterdam) |
| Repo path | `/root/comisio` · workspace `/root/comisio/telegram-bot` |
| Image / container | `comisio-telegram-bot:staging` / `comisio-telegram-bot-staging` |
| Health bind | `127.0.0.1:3001` (`BOT_HEALTH_PORT=3001`, loopback only) |
| Backend | `CRM_API_URL=https://staging.evometr.ru/api` · `CRM_APP_URL=https://staging.evometr.ru` |
| Runtime | `NODE_ENV=production` · `NODE_OPTIONS=--dns-result-order=ipv4first` |
| Token | staging token (masked) — separate from prod |

---

## 2. Commands used (run ON the EU server, `cd /root/comisio/telegram-bot`)

> Note: the npm script is **`measure-latency`** (not `measure:latency`):
```bash
# 1) Safe latency probe (read-only; never prints the token):
npm run measure-latency
#    or with more samples: node scripts/measure-latency.js --runs 5

# 2) Container state:
docker ps --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" | grep comisio-telegram-bot-staging

# 3) Health JSON:
curl -s http://127.0.0.1:3001/health
curl -s http://127.0.0.1:3001/health/telegram

# 4) One-off latency cross-checks (no token in output):
curl -s -o /dev/null -w "telegram_http_code=%{http_code} total=%{time_total}s\n" https://api.telegram.org
curl -s -o /dev/null -w "backend_http_code=%{http_code} total=%{time_total}s\n" https://staging.evometr.ru/api/health
curl -s -o /dev/null -w "bot_health_http_code=%{http_code} total=%{time_total}s\n" http://127.0.0.1:3001/health
curl -s -o /dev/null -w "bot_telegram_health_http_code=%{http_code} total=%{time_total}s\n" http://127.0.0.1:3001/health/telegram

# 5) Recent logs (signature lines):
docker logs --tail 100 comisio-telegram-bot-staging
```

---

## 3. Results

### 3a. Latency (⏳ owner-supplied — paste from §2)

| Probe | HTTP | total | Notes |
|---|---|---|---|
| `npm run measure-latency` — DNS api.telegram.org | n/a | ⏳ | median/min/max (n samples) |
| `npm run measure-latency` — HTTPS HEAD api.telegram.org | ⏳ | ⏳ | EU egress to Telegram |
| `npm run measure-latency` — Telegram getMe | ⏳ | ⏳ | |
| `npm run measure-latency` — backend /api/health | ⏳ | ⏳ | |
| curl `https://api.telegram.org` | ⏳ | ⏳s | expect 2xx/3xx/4xx (reachable) |
| curl `https://staging.evometr.ru/api/health` | ⏳ | ⏳s | expect 200 |
| curl `http://127.0.0.1:3001/health` | ⏳ | ⏳s | loopback, expect 200 |
| curl `http://127.0.0.1:3001/health/telegram` | ⏳ | ⏳s | loopback, expect 200 |

### 3b. Container state (⏳ owner-supplied)
```
# docker ps line for comisio-telegram-bot-staging:
⏳ <paste here>
```

### 3c. Health JSON summary (owner-verified known-good 2026-06-11; refresh `uptimeSec`/`lastReceivedAt` when measuring)

| Field | Value |
|---|---|
| status | `ok` ✅ |
| uptimeSec | ⏳ (current value) |
| pollingActive | `true` ✅ |
| pollingErrorCount | `0` ✅ |
| consecutivePollingErrors | `0` ✅ |
| telegramApi.lastErrorAt | `null` ✅ |
| backend.lastErrorAt | `null` ✅ |
| updates.lastReceivedAt | ⏳ (advances after a message) |
| sendMessage.lastOkAt | ⏳ (if present after a reply) |

### 3d. Startup / signature log lines (owner-verified ✅)
`getMe OK` · `backend /api/health OK` · `Telegram bot polling started` · `Telegram bot commands registered` ·
`No active webhook. Polling mode clear.` — no `409 Conflict`, no `fetch failed`, no `UND_ERR_CONNECT_TIMEOUT`.

### 3e. Manual Telegram smoke (owner-observed ✅)
User sent a task-like message; **response was instant** (observational — no timestamp instrumentation, no private
chat/message IDs recorded). Old RU pollers stopped (`1e4935c2e405`, `e16052712496`) → single active poller.

---

## 4. Interpretation
- **EU Telegram API reachable** — getMe OK + polling healthy from the EU container (the RU-side `api.telegram.org`
  timeouts are gone). Confirm with the §3a Telegram HEAD/getMe numbers.
- **Bot polling healthy** — `pollingActive=true`, `pollingErrorCount=0`, `consecutivePollingErrors=0`, `lastErrorAt=null`.
- **Backend reachable** — `backend /api/health OK`, `backend.lastErrorAt=null`; confirm with the §3a backend number.
- **No polling errors observed.**
- **Manual Telegram response was instant** (subjective/observational).

## 5. Baseline conclusion
- The **EU/Amsterdam runtime is suitable for the staging Telegram bot** — reachable, healthy, single active poller,
  instant observed response. (Numeric medians, once filled in §3a, become the recorded baseline.)
- These values are the **comparison baseline for the future prod EU runtime** (`comisio-telegram-bot-prod`, separate
  token, port 3002, → `https://comisio.ru/api`) — see the EU runtime runbook.

## 6. Known caveats
- **Snapshot baseline, not long-term monitoring** (a one-time measurement window, not continuous metrics).
- **Manual smoke latency is observational** unless measured with timestamps — treat "instant" as qualitative.
- **Numeric latency cells are owner-supplied** (the agent has no server access); they were **not** fabricated.
- Provider/network conditions vary; re-measure if the Amsterdam provider has a maintenance/latency window.
- **No secrets** (tokens/keys) or private chat/message IDs were printed or stored.

## 7. Related docs
- `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md` — canonical EU operational runbook.
- `ai-workspace/qa/telegram-bot-standalone-deployment-runbook.md` — standalone/portability + the `measure-latency` probe.
- `ai-workspace/architecture/telegram-ai-operator-architecture.md` §5a/§5b — reliability + EU runtime.
