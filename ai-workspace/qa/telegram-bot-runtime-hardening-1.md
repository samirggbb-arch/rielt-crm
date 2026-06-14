# Telegram bot runtime hardening (INFRA-BOT-CI-CD-HARDENING-1)

**Status:** 🟢 Observability + CI-build + runbook implemented on `dev` (code/docs only, no deploy).
**Lease auto-reclaim (Phase 4): DEFERRED** with a precise plan below (safety-critical single-poller path).
Follow-up to `TELEGRAM-AI-PRODUCTION-ROLLOUT-1` / `telegram-ai-production-rollout-1.md`.

---

## Canonical runtime facts (authoritative)
- **EU bot host (pollers ONLY):** `ams-1-vm-3rua` / **`147.45.228.107`**.
  - `comisio-telegram-bot-prod` → @Comisio_bot → `127.0.0.1:3002` → lease `telegram-bot:prod:Comisio_bot`
  - `comisio-telegram-bot-staging` → @rielt_crm_bot → `127.0.0.1:3001` → lease `telegram-bot:staging:rielt_crm_bot`
  - `eu-ai-gateway` → `127.0.0.1:3100` — ⚠️ observed **unhealthy**; SEPARATE follow-up, not part of poller fixes.
- **Deprecated / WRONG host:** `217.18.60.125` — do NOT use for any bot task.
- **RU host `7912636-ts930841` — backend/app ONLY, NEVER STOP:**
  `lpijtp2qsv9y24ukbaps8rqo-161304346746` (prod API), `n4gyjvsch70af9hdyjl80oo3-160106882501` (staging API).
- **RU former duplicate pollers — MUST STAY STOPPED** (`restart=no`, exited):
  `lzrazf8qkskd1p7en36pdgi2-161115970553`, `a9h0w7cc6haqiw8c6japfvpm-155941205715`.

### 🔑 The rule that caused an outage scare
`TELEGRAM_BOT_TOKEN` in env does **NOT** make a container a poller. A poller is a process running
**`node src/bot.js`**. Backend/app containers (`rielt-crm:*`) carry the token for outbound `sendMessage` +
login verification and have **no poller code** — never stop them when fixing pollers.

---

## What this task implemented (on `dev`, not deployed)

### Observability (code)
- **`telegram-bot/src/buildInfo.js`** (new, pure): reads `GIT_SHA` / `BUILD_TIME` / `IMAGE_VERSION` build args (+ package version fallback).
- **`/health` now exposes** (secret-free): `serviceName`, `role`, `environment`, `botUsername`, `container`, `gitSha`, `buildTime`, `imageVersion` — alongside the existing `pollingActive`, `lease{leaseKey,acquired,status,expiresAt,lastRenewedAt}`, `duplicatePollingDetected`, etc.
- **Startup log** adds: `build: gitSha=… buildTime=… version=… role=telegram-bot env=…` (plus the existing runtime/env/botUsername/CRM_API_URL/leaseKey lines).
- **`telegram-bot/Dockerfile`**: `ARG`/`ENV` for `GIT_SHA`/`BUILD_TIME`/`IMAGE_VERSION` + OCI/`com.comisio.*` labels (role/service/revision/version). Per-runtime labels (`environment`, `botUsername`) are set at `docker run --label …`.

### CI artifact (workflow)
- **`.github/workflows/telegram-bot-image.yml`**: on push to `main`/`dev` touching `telegram-bot/**` (or manual dispatch), builds + pushes `ghcr.io/samirggbb-arch/comisio-telegram-bot:{main|dev}` + `:sha-<short>` with the build args. **NO deploy step** — the EU operator pulls + recreates the matching container (single-poller-per-token stays operator-gated).

---

## Operations

### Verify a bot is fresh (now a curl, not a container grep)
```bash
curl -s http://127.0.0.1:3002/health | jq '{gitSha,imageVersion,buildTime,environment,botUsername,pollingActive,lease}'
```
`gitSha` should match the intended commit; `pollingActive:true`; `lease.acquired:true`/`status:"active"`.

### Detect duplicate pollers (read-only, any host)
```bash
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}'
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -lc 'ps aux 2>/dev/null | grep -E "node src/bot.js" | grep -v grep' 2>/dev/null \
    && echo "  ^ POLLER in $c"
done
# health + 409:
curl -s http://127.0.0.1:3002/health | jq '{pollingActive,duplicatePollingDetected,lease}'
docker logs --since 5m <bot-ctr> | grep -Ei 'TELEGRAM_409|runtime lease|held by another'
```
A poller is ONLY a `node src/bot.js` process. There must be exactly one per token, on EU.

### Emergency bot recovery (when CI image is unavailable)
- **Preferred:** `docker pull ghcr.io/samirggbb-arch/comisio-telegram-bot:main` and recreate ONLY the prod bot.
- **Manual build fallback:** build ONLY from a clean checkout (e.g. `/root/comisio-<sha>/telegram-bot`); **never** from stale `/root/comisio` (`afce6d8`). After start, verify `/health` `gitSha` + grep `classify-intent`/`hasLeadRequiredFields` inside the container.
- NEVER stop the RU backend/app containers. NEVER start the stopped RU pollers.

### Health interpretation
`status` ok/degraded/down · `pollingActive` true required · `lease.acquired/status/expiresAt` (active = we own it) ·
`duplicatePollingDetected` must be false · a brief `TELEGRAM_409` in the first ~60–90s after restart is the old
long-poll/lease draining and self-clears; persistent 409 = a real duplicate poller → hunt it (never touch RU backend).

---

## DEFERRED — Phase 4: lease auto-reclaim (documented change plan, NOT coded here)

**Why deferred:** `acquireRuntimeLease()` is the single-poller safety gate. Today it makes **one** attempt; on
`held_by_other` it (correctly, fail-closed) refuses to poll and the process stays alive with the health server,
but it does NOT retry — so after the other holder's lease expires, the operator must manually restart. Auto-retry
touches the most safety-critical path; a careless change risks aggressive spinning or weakening single-poller
protection. Implement as its own small, well-tested change:

**Plan (`telegram-bot/src/bot.js`, caller around the `acquireRuntimeLease` block):**
1. On `held_by_other`, do NOT `return`. Schedule a bounded retry: sleep `max(LEASE_RETRY_MIN_MS, (expiresAt - now) + jitter)`, then re-call `acquireRuntimeLease`. Never sleep < a floor (e.g. 15s) → no aggressive spin.
2. Only `startLeaseRenew()` + start polling **after** an `acquired:true`. Never poll without the lease (unchanged invariant).
3. On `status:'disabled'` (backend unreachable): retry on a fixed backoff (e.g. 30s), capped; stay fail-closed.
4. Health: add `lease.lastAcquireAttemptAt` + `lease.nextRetryAt` so the wait is observable.
5. Tests (mock `leaseClient.acquire`): held_by_other→expire→reacquire succeeds; disabled→backoff; never two concurrent acquire loops; never polls before `acquired:true`.

**Safety invariants to preserve:** do not weaken single-poller protection; do not remove/ignore lease errors;
do not spin; one acquire loop at a time.

---

## Open follow-ups
- **Phase 4 lease auto-reclaim** (above) as its own task.
- **`eu-ai-gateway` unhealthy** — investigate separately (affects AI classify path; bot degrades safely to clarification).
- Optional: a Coolify/declared service per bot that consumes the CI image (further removes manual EU steps).
