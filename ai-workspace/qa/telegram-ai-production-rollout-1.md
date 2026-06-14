# Telegram AI intent classifier — PRODUCTION ROLLOUT closeout (TELEGRAM-AI-PRODUCTION-ROLLOUT-1)

**Status:** ✅ **COMPLETE — production LIVE & green (closed out 2026-06-14).** The AI intent classifier
block (`457cf76` + `09f893c`, on `main`/`origin/main` = `cad0ed2`) is live on `comisio.ru`, and the
Telegram bot runtimes are canonicalized to the EU host only. Prod + staging live smoke passed.

---

## Rolled-out commits (on `main` = `cad0ed2`)
- `7ea025a` — draft-only AI intent fallback foundation
- `457cf76` — backend `classify-intent` endpoint + bot adapter + existing `lead_parsing` billing
- `09f893c` — vague-text fix: never draft an AI lead without name and phone
- `cad0ed2` — staging smoke docs closeout

## Production backend (verified)
- `GET https://comisio.ru/api/health` → **200**
- `POST /api/telegram/bot/classify-intent` (no secret) → **401** (route live + guarded, not 404)
- `leads` / `inbox-events` / `runtime-lease/acquire` → 401 · `GET outbox/due` → 401
- Billing: reuses existing `lead_parsing` operationType (no new operationType, **no migration**); ledger tagged `relatedEntityType: telegram_intent_classification`; logs `feature: telegram_intent_classification` / `source: telegram_ai_fallback`.
- AI never writes to CRM — draft/clarification only; confirmation mandatory.

---

## ⚠️ CANONICAL Telegram runtime architecture (authoritative — 2026-06-14)

**Telegram pollers run ONLY on the EU bot host. RU runs backend/app ONLY.**

### EU canonical bot host — `ams-1-vm-3rua` / **147.45.228.107**
| Container | Bot | Health | Lease key | State |
|---|---|---|---|---|
| `comisio-telegram-bot-prod` | @Comisio_bot | `127.0.0.1:3002` | `telegram-bot:prod:Comisio_bot` | status ok · pollingActive true · duplicatePollingDetected false · no persistent 409 |
| `comisio-telegram-bot-staging` | @rielt_crm_bot | `127.0.0.1:3001` | `telegram-bot:staging:rielt_crm_bot` | status ok · pollingActive true · duplicatePollingDetected false · no persistent 409 |
| `eu-ai-gateway` | — | `127.0.0.1:3100` | — | ⚠️ observed **unhealthy** during recovery — DO NOT change now; investigate under [[INFRA-BOT-CI-CD-HARDENING-1]] |

**Deprecated / WRONG host:** `217.18.60.125` — **do NOT use it for any bot runtime task.**

### RU host — `7912636-ts930841`
**NEVER STOP — backend/app containers (serve the live API):**
| Container ID | Role | Image | Verified |
|---|---|---|---|
| `lpijtp2qsv9y24ukbaps8rqo-161304346746` | prod backend/app | `ghcr.io/samirggbb-arch/rielt-crm:latest` | `comisio.ru/api` → 200 |
| `n4gyjvsch70af9hdyjl80oo3-160106882501` | staging backend/app | `ghcr.io/samirggbb-arch/rielt-crm:staging` | `staging.evometr.ru/api` → 200 |

**MUST REMAIN STOPPED — former duplicate Telegram pollers (`node src/bot.js`):**
| Container ID | Was | Now |
|---|---|---|
| `lzrazf8qkskd1p7en36pdgi2-161115970553` | duplicate prod poller, held `telegram-bot:prod:Comisio_bot` | `restart=no`, `status=exited` |
| `a9h0w7cc6haqiw8c6japfvpm-155941205715` | duplicate staging poller, held staging lease | `restart=no`, `status=exited` |

### 🔑 Operational rule (the root of the confusion that caused an outage scare)
**`TELEGRAM_BOT_TOKEN` in env does NOT make a container a poller.** Only a process running
**`node src/bot.js`** is a Telegram poller. Backend/app containers carry Telegram env for **outbound**
`sendMessage` + login-widget verification — they have NO poller code (the `rielt-crm:*` image builds
backend only) and must NEVER be stopped when fixing pollers.

---

## Recovery performed (TELEGRAM-RUNTIME-CANONICALIZE-EU-ONLY-EXECUTE-1)
The prod bot was stale (old empty "Распознано AI" card) because **CI does not build the bot image** —
only manual EU builds do. Two faults were corrected:
1. **Fresh prod bot build** from the clean `cad0ed2` archive at **`/root/comisio-cad0ed2/telegram-bot`**.
   **DO NOT build from the stale `/root/comisio` (old checkout `afce6d8`).** Freshness verified inside
   `comisio-telegram-bot-prod`: `classify-intent`, «не хватает имени», `hasLeadRequiredFields` all present.
2. **Duplicate RU pollers stopped** (`restart=no` + `stop`) so the EU bots could acquire the runtime
   leases. After restart, both EU bots show `acquired=true` / `status=active`, no 409. RU backend stayed
   up (`200/200`) throughout.

## Live smoke results
**Production @Comisio_bot:**
- **T1** `Вчера писал Артем, хочет двушку до 70к, вроде авито, номер 89991234567, на этой неделе готов смотреть` → confirm-gated lead flow; one lead on confirm; no write before confirm. ✅
- **T2** `Напомни завтра позвонить Артему по квартире` → confirm-gated task flow; task on confirm; no write before confirm. ✅
- **T3** `ну там короче клиент вроде что-то хотел` → **clarification only**, no empty draft, no «✅ Сохранить», no CRM write. ✅

**Staging @rielt_crm_bot:**
- **T3** vague → clarification only, no empty draft, no «✅ Сохранить». ✅

## Tests (at `cad0ed2`)
- backend **1940/1940**, backend build clean · telegram-bot **294/294**, typecheck clean.

---

## Follow-up: INFRA-BOT-CI-CD-HARDENING-1 (next infra block)
- **CI-build the Telegram bot images** in GitHub Actions → GHCR (eliminates manual EU builds = the stale-bot root cause).
- **Separate, declared bot deployment service** — not accidental/duplicate Coolify app containers.
- **Bot health exposes `gitSha` / `buildTime` / `version`** (today `/health` has no freshness field → drift isn't curl-able).
- **Docker labels** on bot containers: `role`, `environment`, `botUsername`, `gitSha`.
- **Runtime lease**: safe retry/reclaim of an expired lease.
- **Duplicate-poller detection runbook**: `docker ps` → `node src/bot.js` scan → runtime-lease health → Telegram 409 handling.
- **Hard rule**: RU backend/app containers are NEVER stopped when fixing bot pollers.
- **`eu-ai-gateway` unhealthy** is a SEPARATE investigation — not mixed into Telegram poller recovery.

## Confirmation
No migrations · no env edits · no backend deploy in this closeout · no source/runtime code change ·
RU backend/app untouched & healthy · RU duplicate pollers remain stopped · no secrets exposed.

**Recommendation: rollout COMPLETE.** Next: [[INFRA-BOT-CI-CD-HARDENING-1]].
