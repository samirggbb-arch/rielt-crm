# Telegram reliability/product foundation — production rollout (DEV-TO-MAIN-TELEGRAM-RELIABILITY-ROLLOUT-1)

**Status:** 🟢 **Preflight GREEN — READY, awaiting owner "go".** This run executed the **read-only preflight** only.
Merge / migrate / deploy / prod-runtime steps are **NOT executed** here (hard constraint: no merge/push/deploy without
explicit owner approval). Below is the verified preflight + the exact owner runbook + smoke + rollback.

**Date:** 2026-06-12 · **Source:** `dev` `734f256` · **Target:** `main` `ae33e37`

---

## Preflight results (all executed read-only from dev/CI)

### A — Repository state ✅
- Current branch `dev`, HEAD `734f256` (= `origin/dev`, pushed).
- Divergence `origin/main...origin/dev` = **0  22** → main is strictly behind dev → **fast-forward is possible**.
- All foundation commits present & committed on dev:
  | commit | task |
  |---|---|
  | `db89dae` | manual-process guard |
  | `30f4157` | duplicate-polling guard |
  | `6fe5de2` | draft persistence |
  | `79dda5c` | draft audit |
  | `a1ee2ad` | inbox event log |
  | `cc3bd17` | outbox retry |
  | `274cbf0` | runtime lease lock |
  | `de00d16` | local-dev env |
  | `bad4bc3` | pending-flow replace |
  | `33d532c` | forwarded lead parser |
  | `bbab50a` | staging rollup smoke docs |
  | `734f256` | live staging smoke fixes |
- **Uncommitted working tree** = unrelated FRONTEND-SWR WIP (`frontend/src/App.tsx`, `PropertiesListPage`,
  `PropertyEditPage`, `lib/swr.ts`, `package.json`), out-of-scope artifacts (`.DS_Store`, `*.docx`, `comisio/`), and
  the **latency docs** (`qa/telegram-latency-after-move-1.md`, `qa/scripts/`). **None are code in this rollout**, and a
  fast-forward carries only committed history — so they will NOT ship. ⚠ Note: TELEGRAM-BOT-LATENCY-AFTER-MOVE-1 is
  **docs-only and uncommitted**; not a code blocker. Owner may `git add` those docs separately, independent of this rollout.

### B — Required production migrations ✅ (additive only)
Exactly **5** migrations are on dev and not on main; each is **CREATE TABLE + indexes**, **zero** destructive ops
(no DROP TABLE / DROP COLUMN / DELETE / TRUNCATE / destructive ALTER):
| migration | table |
|---|---|
| `20260611120000_add_telegram_drafts` | `telegram_drafts` |
| `20260611130000_add_telegram_draft_events` | `telegram_draft_events` |
| `20260611140000_add_telegram_inbox_events` | `telegram_inbox_events` |
| `20260611150000_add_telegram_outbox` | `telegram_outbox_messages` |
| `20260612120000_add_telegram_runtime_lease` | `telegram_runtime_leases` |

### C — Tests / build (from dev) ✅
- `backend test` **1924/1924** · `backend build` exit 0
- `telegram-bot test` **255/255** · `telegram-bot typecheck` clean
- `frontend build` exit 0 (NB: working tree has uncommitted SWR WIP; the **shipped** frontend = committed `734f256`)

### D — Staging health ✅ / ⏳
- `GET https://staging.evometr.ru/api/health` → **200 ok** (uptime stable).
- `POST .../api/telegram/bot/runtime-lease/acquire` (no secret) → **401** (route live + guarded).
- ⏳ **Owner-confirm before prod:** staging bot internal `:3001` health (`lease.acquired:true`, `pollingActive:true`,
  `duplicatePollingDetected:false`, no `TELEGRAM_409`) — not reachable from dev/CI. Live Telegram A–E checks
  (plain lead / forwarded lead / confirm / admin logs / pending-replace) are the §19/§20 owner checklist.

### E — Production current state ✅ / ⏳
- `GET https://comisio.ru/api/health` and `https://www.comisio.ru/api/health` → **200 ok**, uptime ~26.9h (stable, no crash-loop).
- Prod backend is currently on `main` (`ae33e37`) → it does **not yet** have the new Telegram routes (lease/outbox/
  inbox); those arrive with this rollout and are validated post-deploy (Step 3).
- ⏳ **Owner/host-only (cannot verify from dev/CI):** prod bot internal `:3002` health, `docker ps` single-runtime,
  webhook empty, old RU containers stopped, no manual node process.

**Preflight verdict: 🟢 GREEN — clean FF, additive migrations only, all suites green, backends healthy. Proceed on owner "go".**

---

## Rollout runbook (owner-executed, in order; stop on any failure)

### Step 1 — Merge dev → main (fast-forward) — only after owner says "go"
```bash
git checkout main
git pull --ff-only origin main
git merge --ff-only origin/dev      # main ae33e37 → 734f256 (22 commits)
git push origin main
```
If `--ff-only` fails → **STOP** (unexpected divergence); do not auto-merge; owner decides strategy. (Preflight shows FF
is currently possible.)

### Step 2 — Production DB migration (additive; `migrate deploy` ONLY)
Established procedure (per BL-187 prod rollout) — inside the prod backend container:
```bash
cd /app/backend
./node_modules/.bin/prisma migrate status     # before
./node_modules/.bin/prisma migrate deploy      # applies the 5 additive migrations
./node_modules/.bin/prisma generate
./node_modules/.bin/prisma migrate status      # after → "Database schema is up to date"
```
**NEVER** `migrate dev` / `migrate reset` / `db push` on prod. Expected: the 5 tables above exist.
If migration fails → **STOP**, do NOT deploy/restart the bot, report, roll back code if already deployed.

### Step 3 — Deploy production backend (from main)
Deploy via the established Coolify prod procedure. Then verify:
```bash
curl -s https://comisio.ru/api/health                                   # 200 ok
# bot-secret routes must exist + be guarded (401 WITHOUT secret — do NOT send a secret):
for p in leads inbox-events outbox/due runtime-lease/acquire; do
  curl -s -o /dev/null -w "$p %{http_code}\n" -X POST "https://comisio.ru/api/telegram/bot/$p" -H 'content-type: application/json' -d '{}'
done
# expect: leads 401 · inbox-events 401 · outbox/due (GET) 401 · runtime-lease/acquire 401
```
Check prod logs for **no Prisma errors**.

### Step 4 — Deploy/restart production bot (from main) — AFTER backend is migrated + healthy
- Build the bot image from `main`; restart `comisio-telegram-bot-prod` (@Comisio_bot). **Do NOT** start old RU containers.
- Verify on the host:
  ```bash
  curl -s http://127.0.0.1:3002/health     # lease.acquired:true · pollingActive:true · duplicatePollingDetected:false · no TELEGRAM_409
  docker ps                                 # only comisio-telegram-bot-prod; no stray manual node; old RU stopped
  ```

### Step 5 — Production smoke (use @Comisio_bot; mark test data clearly)
- **A /start** → one response, no duplicate, no unintended AI card.
- **B plain lead** → `Тест Comisio prod smoke: Артур хочет снять 2к до 70 тысяч, центр, телефон +7 999 111 22 33`
  → lead draft, no AI card, outbox reply `sent`, inbox event logged → **confirm** → lead created once; **second tap →
  "уже обработано"**; draft audit shows `crm_write_succeeded`.
- **C forwarded lead** → `Авито / Тест Comisio prod smoke / Интересует 2к в центре до 70 тыс / Артем +7 999 123-45-67`
  → **Намерение: Аренда**, phone `+79991234567`, source line shown → confirm works.
- **D pending-flow replace** → start a showing flow until it asks the date → send a lead-like text → **replace/continue
  prompt** (no repeated «Не понял дату»).
- **E admin Telegram logs** → prod admin → user drawer → Telegram-логи: events visible for the linked user (handler/
  routeResult/draftId), or «Нет Telegram-связки …»; no tokens/secrets; preview redacted.
- **F health/logs** → prod backend 200; bot lease active; no 409 / no `runtime_lease_lost`; outbox not retry-storming;
  no Prisma errors; no duplicate replies.

**Test-data cleanup:** delete/archive the smoke clients (Артур/Артем) via the CRM if a safe delete exists; else record
their IDs/phones for manual cleanup. **No destructive bulk cleanup.**

---

## Rollback plan
- **Backend deploy fails (before bot):** roll back the prod backend to the previous deploy via Coolify. Do NOT deploy
  the new bot. The 5 migrations are **additive** → safe to leave applied (new empty tables, unused by old code).
- **Bot deploy fails:** stop the new prod bot; restart the previous known-good prod bot image; confirm old RU runtime
  stays stopped (unless an explicit, documented emergency); verify no duplicate polling / no 409.
- **Lease issue:** check `/health` `lease`; `docker ps`; stop any duplicate runtime; wait the TTL (≤90s) or restart the
  intended runtime. **Do NOT** manually delete the lease row except a documented emergency.
- **TELEGRAM_409:** stop duplicate consumers; confirm exactly one prod runtime; webhook empty (polling); restart the
  intended prod bot.

## Issues / follow-ups
- None blocking. Carry-over (non-blocking): no backend `/api/health/telegram` passthrough → optional
  **TELEGRAM-BACKEND-BOT-HEALTH-PASSTHROUGH-1** (would make prod bot health remotely checkable in Step 3/F).
- Latency live timings (L-1..L-5) remain an owner checklist (TELEGRAM-BOT-LATENCY-AFTER-MOVE-1, §latency doc).

## Recommendation
**Proceed with the rollout on owner "go".** Preflight is GREEN: fast-forward is clean, the 5 migrations are additive,
all suites pass, both backends are healthy. Execute Steps 1→5 in order; stop on any failure and use the rollback plan.
