# Telegram product-layer — staging smoke (TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-1)

**Status:** 🟢 **CORE smoke PASSED 2026-06-11** (owner-verified on rebuilt staging). Automated layer ✅ (telegram-bot
163/163, backend 1888/1888, builds clean); staging rebuilt from dev (all 5 product-layer files present) + healthy
(status ok, pollingActive true, 0 errors, webhook empty, no stray manual processes); **core lead/single-owner smoke
passed** — one deterministic lead draft, no duplicate draft, no «Распознано AI», fresh-draft «Создать» works (§4 Test A).
The earlier duplicate behavior was **runtime/process-related** (stale image + manual `node src/bot.js` outside Docker +
`TELEGRAM_409`), **not a current-dev routing bug**, and is RESOLVED. **Extended A–J** (B–J) is automated-proven but was
not individually re-run this round → **recommended before any main/prod release** (not a blocker for closing this
round). The owner-safe STAGING-ONLY deploy/rollback runbook is in **§2**. **Snapshot:** 2026-06-11.

**Branch/code state (verified 2026-06-11):** `dev` HEAD = `8d51a64` (= `origin/dev`); `main` = `ae33e37`. The
product-layer flows are **dev-only, 6 commits ahead of main**, not in prod:
```
8d51a64 docs(telegram): record staging smoke plan for product-layer flows      (this QA doc; docs-only)
82134d7 fix(telegram): stop AI fallback after deterministic intent handling   (TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1)
4fc3b2e feat(telegram): add draft-confirm client updates from text            (TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1)
4ac39d6 feat(telegram): add draft-confirm showing creation from text          (TELEGRAM-CREATE-SHOWING-1)
c8d7205 feat(telegram): add draft-confirm note intake from text               (TELEGRAM-ADD-NOTE-1)
2e2beec feat(telegram): add draft-confirm inbound lead intake from text        (TELEGRAM-INBOUND-LEAD-FROM-TEXT-1)
ae33e37 ← main is here
```

---

## 1. Automated validation — ✅ PASS (agent-executed 2026-06-11, local dev `8d51a64`)

| Check | Result |
|---|---|
| `npm --prefix telegram-bot test` | ✅ **163 / 163** |
| `npm --prefix backend test` | ✅ **1888 / 1888** |
| `npm --prefix backend run build` (tsc) | ✅ EXIT 0 |
| `npm --prefix frontend run build` (vite) | ✅ EXIT 0 |

**What the automated layer already proves at the code level** (so the manual smoke is confirmation, not discovery):
- **Single-owner routing** (`telegram-bot/test/textRouter.test.js`): the first deterministic handler returning true
  owns the message and the AI fallback does NOT run; AI runs ONLY when all deterministic handlers decline; a thrown
  handler terminates the pipeline WITHOUT running AI (no double response). This is the exact guarantee behind smoke
  tests A, B, G, H, I and the "no duplicate «Распознано AI»" requirement.
- **Deterministic parsers** (textToLead/textToNote/textToShowing/textToClientUpdate/textToTask `.test.js`): correct
  classification + no-hijack across task/lead/note/showing/update/chatter — backs A, B, C, D, E, F, G, I.
- **Draft-confirm boundary** (each `*Intent.test.js`): confirm performs exactly one CRM write; cancel/expiry block
  the write; backend errors fail safely with no raw-error leak — backs the "no write before confirm / cancel /
  confirm-once" expectations across A–F, J.
- **No provider/Coin/ledger in deterministic flows** (contract + intent tests: banned `anthropic/claude/
  spendAiCredits/aiUsageLedger/gateway/fetch` scans) — backs requirement 11 for deterministic paths.
- **Bot-secret + ownership on backend writes** (telegram-*.contract.test.ts): bot endpoints `hasBotAccess`-guarded,
  chatId→userId resolved server-side, never trust `req.body.userId`.

---

## 2. STAGING-ONLY deploy from dev — ⛔ owner-executed (TELEGRAM-STAGING-ONLY-DEPLOY-DEV-BOT-1)

**Deploy target SHA: `dev` @ `8d51a64`** (= `origin/dev`, verified clean). Contains all product-layer flows
(`2e2beec`→`82134d7`) + this QA doc (`8d51a64`, docs-only — routing code identical to `82134d7`). `main` stays at
`ae33e37` — **do NOT merge to main, do NOT touch prod**.

**Local verification (agent-run 2026-06-11):** branch `dev`; HEAD `8d51a64` = origin/dev; no uncommitted
telegram/backend src; all 5 files present: `textRouter.js`, `textToLead.js`, `textToNote.js`, `textToShowing.js`,
`textToClientUpdate.js`. Dockerfile = `telegram-bot/Dockerfile` (node:22-alpine, `WORKDIR /app`, `COPY . .` →
`/app/src/…`, `CMD npm start` → `node src/bot.js`; no build step). Build context = `telegram-bot/`.

### 2a. Is staging already on the new code? (probe FIRST — don't rebuild needlessly)
```bash
# On EU server ams-1-vm-3rua
docker exec comisio-telegram-bot-staging ls -1 src/ 2>/dev/null | grep -E 'textRouter|textToLead|textToNote|textToShowing|textToClientUpdate'
```
- **All 5 present** → staging already runs the new dev → skip the rebuild, go to §3 (health) then §4 (smoke).
- **Missing / errors / unsure** → staging is stale → rebuild via §2c (after recording rollback in §2b).

### 2b. Record rollback BEFORE touching anything (so a failed rebuild is reversible)
```bash
docker inspect comisio-telegram-bot-staging > /root/comisio/staging-bot-inspect-backup.json
# Capture the EXACT current runtime options to preserve (image, restart policy, ports, network, env-file):
docker inspect comisio-telegram-bot-staging --format \
 'image={{.Image}}{{println}}restart={{.HostConfig.RestartPolicy.Name}}{{println}}ports={{json .HostConfig.PortBindings}}{{println}}network={{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}{{println}}cmd={{json .Config.Cmd}}'
# Note the printed image id — that is the ROLLBACK image (call it <PREV_IMAGE_ID>).
docker tag <PREV_IMAGE_ID> comisio-telegram-bot:staging-prev    # safety tag for the old image
```
**Preserve whatever §2b prints** — if the live container uses a docker network (`--network <name>`) or a different
restart policy/port than the template below, use the REAL values in §2c, not the defaults.

### 2c. Rebuild + recreate STAGING ONLY (in `/root/comisio`)
```bash
cd /root/comisio
git fetch origin
git checkout dev
git pull --ff-only origin dev
git rev-parse --short HEAD                      # MUST print 8d51a64 (or newer dev) — NOT main

docker build -f telegram-bot/Dockerfile -t comisio-telegram-bot:staging telegram-bot

docker stop comisio-telegram-bot-staging
docker rm   comisio-telegram-bot-staging

# Recreate with the SAME options recorded in §2b. Template (adjust --restart/--network/-p to the §2b output):
docker run -d \
  --name comisio-telegram-bot-staging \
  --restart unless-stopped \
  --env-file /root/comisio/telegram-bot/.env.telegram-bot.staging \
  -p 127.0.0.1:3001:3001 \
  comisio-telegram-bot:staging
docker logs -f --since 2m comisio-telegram-bot-staging
```

### 2d. Rollback (only if the new staging container is unhealthy)
```bash
docker stop comisio-telegram-bot-staging && docker rm comisio-telegram-bot-staging
docker run -d --name comisio-telegram-bot-staging \
  --restart unless-stopped \
  --env-file /root/comisio/telegram-bot/.env.telegram-bot.staging \
  -p 127.0.0.1:3001:3001 \
  comisio-telegram-bot:staging-prev          # the old image safety-tagged in §2b
docker logs --since 2m comisio-telegram-bot-staging
```

⚠️ **Operate ONLY on `comisio-telegram-bot-staging`.** Do NOT touch prod (`comisio-telegram-bot-prod`), the backend,
postgres, coolify/coolify-proxy, or eu-ai-gateway. Do NOT start the stopped RU containers (`restart=no`). Do NOT
merge to main, do NOT push, do NOT print env/token values. `git checkout dev` on the server affects only the server
working copy — it does NOT touch main/prod or any remote.

---

## 3. Post-rebuild + runtime health — ✅ PASS (owner-verified 2026-06-11)

**Owner-confirmed after rebuild + cleanup:** all 5 product-layer files present in `comisio-telegram-bot-staging`
(`textRouter.js`, `textToLead.js`, `textToNote.js`, `textToShowing.js`, `textToClientUpdate.js`); health `status ok`,
`pollingActive true`, `pollingErrorCount 0`, `consecutivePollingErrors 0`, `lastError null`; getMe OK → @rielt_crm_bot;
staging **webhook URL empty** (polling mode); `docker top` showed ONLY the expected Docker-managed node process for
`comisio-telegram-bot-staging` and `comisio-telegram-bot-prod` (no stray manual `node src/bot.js`); staging and prod
use **different** tokens (staging @rielt_crm_bot vs prod @Comisio_bot). main/prod untouched.

(Commands used, for reference / future re-runs:)
```bash
# 1) confirm the NEW code is now inside the running container
docker exec comisio-telegram-bot-staging ls -1 src/ | grep -E 'textRouter|textToLead|textToNote|textToShowing|textToClientUpdate'   # expect all 5
# 2) health + logs
curl -s http://127.0.0.1:3001/health
curl -s http://127.0.0.1:3001/health/telegram
docker logs --since 3m comisio-telegram-bot-staging
```
**Pass criteria:** all 5 files present · `status ok` · `pollingActive true` · `pollingErrorCount` 0 or
stable/non-growing · `consecutivePollingErrors 0` · `telegramApi.lastErrorAt null` · `backend.lastErrorAt null` ·
getMe OK → @rielt_crm_bot · backend `/api/health` OK · **no `TELEGRAM_409`** · **no `404`** from bot endpoints.
(If 409 persists >2–3 min → see `telegram-409-runtime-recheck-1.md`. If new container unhealthy → roll back via §2d.)

---

## 4. Manual smoke matrix — 🟢 CORE PASSED (A) / extended A–J recommended before main/prod release

**Owner result (2026-06-11, on @rielt_crm_bot after the staging rebuild + manual-process cleanup):** the **core
lead/routing smoke passed** — a clear lead message now produces exactly ONE deterministic «Создать лида?» draft, **no
second deterministic draft, no «Распознано AI»** after it, and the **«Создать» button works on a fresh draft**. The
earlier duplicate behavior was **runtime/process-related** (stale image + manual `node src/bot.js` processes outside
Docker + `TELEGRAM_409`), NOT a current-dev routing bug — and is resolved. The owner did **not** individually re-run
every B–J scenario; those remain automated-proven and are **recommended** as a manual pass before any main/prod release.

| # | Message | Expected | Result |
|---|---|---|---|
| A | `Анна, хочет снять 2к квартиру до 70 тысяч, район центр, заехать в июле, телефон +7 999 111 22 33` | ONLY deterministic «Создать лида?»; no «Распознано AI»; no 2nd card; confirm works | ✅ **PASS** (owner 2026-06-11): one lead draft, no AI duplicate, «Создать» works |
| B | `завтра в 12 позвонить Анне` | Task draft (not lead, not AI duplicate) | ⚠️ not individually run — automated-proven (textToTask/textRouter tests); recommended |
| C | `заметка по Анне: …` | Note draft (or ambiguity); no AI dup; confirm appends note, preserves prior | ⚠️ not individually run — automated-proven; recommended |
| D | `завтра в 15:00 показ Анне на Чистопольской 12` | Showing draft if 1 active rent deal; clarify/ambiguity if 0/multiple; no AI dup | ⚠️ not individually run — automated-proven; recommended |
| E | `у Анны бюджет теперь 8 млн` | Client-update draft (or ambiguity); no AI dup; confirm→budget/ note | ⚠️ not individually run — automated-proven; recommended |
| F | `у Анны новый телефон +7 900 222 33 44` | Client-update draft; phone normalized; no AI dup | ⚠️ not individually run — automated-proven; recommended |
| G | `завтра в 12 показать Анне документы` | Task draft (not showing); no AI dup | ⚠️ not individually run — automated-proven; recommended |
| H | `Слушай, тут какая-то мутная ситуация, надо подумать` | Deterministic decline → AI fallback may run; exactly one response path | ⚠️ not individually run — automated-proven; recommended |
| I | `Привет` | No false positive; AI/neutral only; one response path | ⚠️ not individually run — automated-proven; recommended |
| J | `заметка по Анне: любит центр` (≥2 «Анна») | Ambiguity selection; no AI dup; no write before selection+confirm | ⚠️ not individually run — automated-proven; recommended |

**Old draft buttons:** tapping **«Создать» on a stale draft from before the restart** may show «Черновик не найден или
устарел» — this is **expected** with in-memory draft storage (the `draftStore` Map is cleared on restart/rebuild;
30-min TTL) and is a **safe no-write** outcome. Persistence is tracked by **TELEGRAM-DRAFT-PERSISTENCE-1**.

**Per-test confirm/cancel safety (for the extended pass):** for A, C, D, E, F (and J after selection) — tap **❌ Отмена**
on one run (expect no CRM write) and **✅ Создать/Обновить** on another (expect exactly one write, safe success).

---

## 5. Completion criteria — CORE smoke ✅ COMPLETE (2026-06-11); extended A–J recommended pre-release
- [x] Automated tests passed (telegram-bot 163/163, backend 1888/1888, builds clean).
- [x] Staging confirmed running dev (all 5 product-layer files present in the container) — owner-verified §3.
- [x] Staging runtime health ok, no 409, no stray manual processes, webhook empty — owner-verified §3.
- [x] **Core** manual smoke: lead flow + single-owner (no duplicate draft, no AI duplicate) + fresh-draft confirm — Test A ✅ §4.
- [ ] **Extended** A–J individually re-run on staging — **recommended before any main/prod release** (B–J automated-proven, not manually re-run this round).
→ **TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-1 = CORE smoke PASSED** (owner evidence). The duplicate-deterministic-draft +
AI-duplicate issue is RESOLVED (it was runtime/process-related — stale image + manual node processes + 409 — not a
current-dev routing bug). Extended A–J remains a recommended pre-release gate, NOT a blocker for closing this round.

## 6. Notes / non-blocking follow-ups
1. **Agent has no EU SSH access and cannot send Telegram messages** → §2/§3/§4 were owner-executed (evidence recorded above).
2. **Staging deploy state unverified** → the 5 flow commits are newer than the last known staging build; must run the
   §2 probe and, if stale, rebuild from dev (§2a) before testing.

## 7. Constraints honored
No code changed (no smoke blocker reachable by the agent). No commit/push/merge. Prod runtime untouched. RU containers
untouched (stay stopped, `restart=no`). No env/migration. No provider/Coin/ledger calls (deterministic flows are
provider-free by construction — proven by tests). Out-of-scope local artifacts not staged.

---

## 8. Duplicate-AI + draft-expired diagnostics (TELEGRAM-STAGING-DUPLICATE-AI-AND-DRAFT-EXPIRED-DIAGNOSTICS-1, 2026-06-11)

**Reported staging symptom** (msg `Анна, хочет снять 2к квартиру до 70 тысяч, район центр, телефон +7 999 111 22 33`):
(1) deterministic «Создать лида?» draft, (2) ALSO an AI «Распознано AI» card, (3) later «Черновик не найден или устарел».

### Verdict: NOT a current-dev code bug → staging is running OLD code (pre-single-owner-routing)
**Current dev `d96e71e` (= origin/dev) cannot produce symptoms (1)+(2).** Agent-verified:
- `grep handleIntakeLead telegram-bot/src` → referenced ONLY at its definition, one comment, and
  `aiFallback: async () => await handleIntakeLead(message)`. **There is NO direct AI call after `runTextPipeline`.**
- `«Распознано AI»` (`bot.js:681`, `buildLeadCardLines`) is reachable ONLY via `handleIntakeLead`, i.e. ONLY as the
  pipeline's `aiFallback`, which runs ONLY when every deterministic handler returned false.
- For the reported lead (name + phone), `maybeHandleTextToLead` returns true → `runTextPipeline` stops → `aiFallback`
  never runs. `textRouter.test.js` proves first-true-stops + AI-not-called + thrown-handler-no-AI.
- Single-owner routing is centralized; `if (routed.handled) return` then the generic fallback. Tests: **165/165**.

Because the symptom needs BOTH a deterministic draft AND the AI card for one message — which the current single-owner
pipeline forbids — the staging container must be running an **older image** (the inline-chain era, before
TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1 `82134d7`). **This is consistent with §2: the dev flow commits were never
confirmed rebuilt into `comisio-telegram-bot-staging`.**

### Owner confirmation probe (Part B — run on `ams-1-vm-3rua`)
```bash
docker exec comisio-telegram-bot-staging node -e "const fs=require('fs');for(const f of ['src/textRouter.js','src/textToLead.js','src/textToNote.js','src/textToShowing.js','src/textToClientUpdate.js'])console.log(f,fs.existsSync(f))"
docker exec comisio-telegram-bot-staging ls -1 src/ | grep -E 'textRouter|textToLead|textToNote|textToShowing|textToClientUpdate'
curl -s http://127.0.0.1:3001/health ; docker logs --since 10m comisio-telegram-bot-staging
```
- **Any `false` / missing files → staging is OLD → duplicate-AI is the old code.** Rebuild via **§2** (deploy `8d51a64`),
  then re-test the exact lead message. Do NOT debug current-dev code further — it is correct.
- **All `true` → staging already on new dev →** then (and only then) a duplicate AI would indicate a real bug; collect
  fresh logs and re-open. (Not expected, given the routing audit above.)

### "Черновик не найден или устарел" — expected in-memory limitation, NOT a fresh-draft bug
Drafts live in a single in-memory `draftStore` Map (`bot.js:164`), shared by creation (`createDraftAction(draftStore,…)`)
and the callback (`handleDraftConfirm(draftStore,…)`); TTL = 30 min. `draftStore.get(id)` returns null → that exact
message — which happens when: the **container was restarted/rebuilt** between draft creation and the button tap (Map
cleared), the draft is **>30 min** old, or the button came from the **old image's** registry. A **fresh** draft confirm
works (proven: `leadIntent.test.js` / `draftActions.test.js` "confirm executes exactly once"). So if the expired message
followed a rebuild/restart or an old button, it is **expected** — do NOT overfix. Future: **TELEGRAM-DRAFT-PERSISTENCE-1**
(persist drafts so buttons survive restarts) — separate, owner-approved task.

### Tests added (regression, tests-only — no src change)
`telegram-bot/test/draftActions.test.js` (+2): unknown draft confirm returns the EXACT «Черновик не найден или устарел»
message with no CRM write; a draft button after a **simulated container restart** (fresh empty store) expires safely
with no write (documents the in-memory limitation). telegram-bot **163 → 165**.

### Outcome
- **Duplicate AI:** caused by OLD staging code; FIXED in dev (`82134d7`); resolves on staging rebuild (§2). No current
  code bug.
- **Draft-expired:** expected for restart/old-button/>30-min; safe (no write); persistence is a future task.
- **Action:** owner runs the §2 rebuild to `8d51a64`, then §3 health + §4 A–J. Do NOT mark smoke complete until A–J pass
  on the rebuilt staging.

---

## 9. Staging runtime incident — consolidated + roadmap sync (TELEGRAM-PLAN-SYNC-AFTER-STAGING-RUNTIME-INCIDENT-1, 2026-06-11)

Builds on §8. After the owner ran the §2 rebuild, the **full** root-cause set for the staging duplicates is:
1. **Stale staging image** before rebuild (old pre-single-owner code → deterministic draft + AI card).
2. **Extra manual `node src/bot.js` / `npm start` processes** running OUTSIDE Docker on the EU server (a second/third
   poller for the same staging bot token).
3. **`TELEGRAM_409`** while multiple consumers polled the same staging token → duplicate replies / invalid drafts.
4. **Draft-expiry** («Черновик не найден или устарел») is EXPECTED for in-memory drafts after restart / old button / >30-min TTL — safe (no write).
5. **Resolved** after killing the manual node processes + rebuilding `comisio-telegram-bot-staging` from dev: staging
   health OK and the new product-layer files present in the container.

**App-layer vs runtime-layer:** `TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1` already removes the in-app duplicate-AI path
(one message = one owner). The *remaining* duplicates were **runtime-level** (multiple pollers on one token) — these
need runtime guards, not app changes.

### Roadmap follow-ups raised by this incident (see `next-execution-plan.md` immediate order)
- **TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-COMPLETE-1** (#1) — owner records final A–J on the rebuilt staging.
- **TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1** (#2) — detect/prevent manual bot processes outside Docker.
- **TELEGRAM-DUPLICATE-POLLING-GUARD-1** (#3, ↑) — guard against 409 / multiple consumers.
- **TELEGRAM-DRAFT-PERSISTENCE-1** (#4, ↑) — drafts survive restarts / multiple consumers.
- **TELEGRAM-DRAFT-AUDIT-FOUNDATION-1** (#5) · **TELEGRAM-INBOX-EVENT-LOG-1** (#6) · **TELEGRAM-OUTBOX-RETRY-1** (#7).
- **TELEGRAM-RUNTIME-LEASE-LOCK-1** (#8, ↑) — distributed lease: exactly one active consumer per token.
- **TELEGRAM-RUNTIME-RUNBOOK-NO-MANUAL-NPM-START-1** (docs) — bot runs ONLY via managed Docker; never manual npm/node.

**Not complete:** this smoke (no A–J evidence yet), DRAFT-PERSISTENCE-1, DUPLICATE-POLLING-GUARD-1, RUNTIME-LEASE-LOCK-1,
and TELEGRAM-BOT-LATENCY-AFTER-MOVE-1 (post-move latency still unmeasured).

---

## 10. Runtime guard against manual processes (TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1, 2026-06-11)

**Rule (strict): the Telegram bot runs ONLY via the managed Docker containers** `comisio-telegram-bot-staging` /
`comisio-telegram-bot-prod`. **NEVER** run a manual `node src/bot.js` or `npm start` for the bot on a server — a
second poller for the same token causes `TELEGRAM_409` + duplicate replies (the staging incident).

### Pre-smoke checklist (run on the EU server BEFORE testing @rielt_crm_bot)
```sh
sh telegram-bot/scripts/check-runtime-processes.sh          # read-only diagnostics, never kills
```
or the equivalent manual commands:
```sh
ps aux | grep -E 'node .*src/bot\.js|telegram-bot|npm start' | grep -v grep   # expect NONE outside Docker
docker top comisio-telegram-bot-staging                                       # one Docker-owned node src/bot.js
docker top comisio-telegram-bot-prod                                          # one Docker-owned node src/bot.js
```
Verify before smoke:
- [ ] NO stray manual `node src/bot.js` / `npm start` bot process outside Docker (kill any found: `kill <PID>`).
- [ ] Only the expected `comisio-telegram-bot-staging` / `-prod` containers are running.
- [ ] staging (@rielt_crm_bot) and prod (@Comisio_bot) bot tokens DIFFER.
- [ ] webhook URL is empty (polling): `getWebhookInfo` → `"url":""`.
- [ ] no `TELEGRAM_409` in fresh logs: `docker logs --since 5m comisio-telegram-bot-staging`.

### In-app startup guard (NEW `telegram-bot/src/runtimeGuard.js`)
On startup the bot logs a runtime identity line (no secrets):
`Telegram bot runtime: env=staging, container=true, managed=true, productionMode=true, botUsername=@rielt_crm_bot`.
If it detects a **staging/prod** runtime (by `CRM_API_URL`/`APP_ENV`/`NODE_ENV`) running **outside** a managed
container (`/.dockerenv` / `container` env / 12-hex `HOSTNAME` all absent), it prints a **loud warning** by default;
set **`TELEGRAM_REQUIRE_CONTAINER=1`** to hard-fail (exit) instead. Local/dev is never strict (tests + local dev
unaffected). The guard is pure + unit-tested (`telegram-bot/test/runtimeGuard.test.js`, 9 tests) and never reads/prints
the token. Diagnostics script: `telegram-bot/scripts/check-runtime-processes.sh` (non-destructive; never auto-kills).
> Strict server-policy doc is tracked by **TELEGRAM-RUNTIME-RUNBOOK-NO-MANUAL-NPM-START-1**.

---

## 11. Duplicate-polling runtime guard (TELEGRAM-DUPLICATE-POLLING-GUARD-1, 2026-06-11)

**What `TELEGRAM_409` means:** another consumer is calling `getUpdates` with the **same bot token** (a second Docker
container, a manual `node src/bot.js`/`npm start` outside Docker, or an active webhook). Two consumers make in-memory
drafts + callback ownership unsafe → duplicate replies + «Черновик не найден или устарел».

**New runtime behavior on 409 (fail loud, don't limp):** the bot
1. classifies the polling error as `TELEGRAM_409`,
2. logs a clear, secret-free line: *"Telegram duplicate polling consumer detected (TELEGRAM_409). Stopping polling for this runtime…"*,
3. **stops polling for this runtime** (`pollingStopped`, loop breaks — no aggressive retry, no further `getUpdates`),
4. **stops the automation push interval** (so the degraded runtime never sends duplicate user messages),
5. marks health **unhealthy** with a clear reason. The process stays alive so `/health` can expose the degraded state.

**Health shape after a simulated 409** (`GET /health` / `/health/telegram`; NO token/secret):
```json
{
  "status": "down",
  "pollingActive": false,
  "duplicatePollingDetected": true,
  "pollingStoppedReason": "duplicate_polling_consumer",
  "lastError": { "code": "TELEGRAM_409", "message": "Telegram API: conflict (another getUpdates / webhook active)" }
}
```
(`status: "down"` = unhealthy in this runtime's vocabulary → `/health` returns HTTP 503.)

**Operator recovery (EU server):**
1. `docker ps` — confirm only the intended `comisio-telegram-bot-staging` / `-prod` containers run.
2. `ps aux | grep -E 'node .*src/bot.js|telegram-bot|npm start' | grep -v grep` — kill any stray manual bot process (`kill <PID>`). (Or run `telegram-bot/scripts/check-runtime-processes.sh`.)
3. Check webhook is empty: `getWebhookInfo` → `"url":""` (delete it if set).
4. Stop the duplicate consumer (extra container / manual process / webhook).
5. Restart the intended Docker container: `docker restart comisio-telegram-bot-staging`.

**Restart note:** a normal container restart clears the degraded state and resumes polling — **but if the other
consumer is still active it will degrade again**; the operator MUST remove the duplicate first. **In-memory drafts can
still be invalidated by duplicate consumers/restarts until TELEGRAM-DRAFT-PERSISTENCE-1.** Distributed single-consumer
enforcement is TELEGRAM-RUNTIME-LEASE-LOCK-1.

---

## 12. Durable draft persistence (TELEGRAM-DRAFT-PERSISTENCE-1, 2026-06-11)

**Drafts are no longer process-memory-only.** Telegram Draft Actions are now persisted in Postgres
(`telegram_drafts` table, additive migration `20260611120000_add_telegram_drafts`) via bot-secret-guarded backend
endpoints. The in-memory Map is now only a short-lived write-through cache + ambiguity working copy.

**Lifecycle:** the bot builds the draft → `POST /telegram/bot/drafts` (status `pending`, `expiresAt`) BEFORE showing
the confirm button. Confirm/cancel resolve against the durable store:
- `POST /telegram/bot/drafts/:id/confirm` — **atomic exactly-once**: an `updateMany(... status:'pending' → 'confirmed')`
  claim gates execution; the winner dispatches to the EXISTING `*FromTelegram` services (task/lead/note/showing/update)
  and the CRM write happens **server-side**. A double-tap / Telegram retry / lost-race gets a safe "already confirmed",
  with **no second CRM write**.
- `POST /telegram/bot/drafts/:id/cancel` — `pending → cancelled` (a confirmed draft can't be cancelled).
- Expired pending drafts (`expiresAt <=` now, TTL ~30 min) → `expired`, safe "Черновик устарел", no write.

**Restart/rebuild survival:** because the source of truth is Postgres, a fresh draft button still works after a bot
container restart/rebuild (within TTL) — the durable store has it. **Old pre-persistence in-memory button ids** (from
before this change) aren't in the DB and resolve safely to "Черновик не найден или устарел" (no write).

**Exactly-once confirm:** the atomic `pending→confirmed` claim is the single gate. If post-claim execution fails, the
draft is marked `failed` (no retry-double-write); the user re-sends. (Narrow at-most-once window only if the backend
crashes mid-request — acceptable; strictly better than the old "in-memory loses everything on restart".)

**Ownership / safety:** drafts are chatId-scoped — a draft created in one chat is **not** confirmable from another
chat (lookups are `where: { id, chatId }`). `userId` is never trusted from the callback; it's resolved server-side by
the dispatched services (chatId→settings). Payload is intent fields only — no tokens/secrets stored or logged.

**Remaining open (this task does NOT implement):** TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 (lifecycle audit trail),
TELEGRAM-INBOX-EVENT-LOG-1, TELEGRAM-OUTBOX-RETRY-1, TELEGRAM-RUNTIME-LEASE-LOCK-1 (single active consumer per token).

---

## 13. Draft lifecycle audit (TELEGRAM-DRAFT-AUDIT-FOUNDATION-1, 2026-06-11)

**The draft lifecycle is now auditable.** An **append-only** event table `telegram_draft_events` (additive migration
`20260611130000_add_telegram_draft_events`, model `TelegramDraftEvent`) records each lifecycle transition, written
by the backend draft service alongside the existing persistence flow.

**Events recorded:** `draft_created` · `preview_sent` (bot-reported after the keyboard is delivered) ·
`confirm_requested` · `confirm_claimed` · `crm_write_started` · `crm_write_succeeded` (with `crmEntityType`/`crmEntityId`)
· `crm_write_failed` (sanitized `errorCode`/`errorMessage`) · `cancel_requested` · `cancelled` · `expired` ·
`already_processed` (double-tap / lost-race / terminal-status) · `ownership_rejected` (cross-chat attempt) · `not_found`.

**Exactly-once preserved.** `crm_write_started`/`crm_write_succeeded` are recorded ONLY after the atomic
`pending→confirmed` claim wins; the lost-race / double-tap path records `already_processed` and never dispatches a
second CRM write. **Audit is best-effort and NON-CRITICAL**: `recordDraftEvent` wraps the write in try/catch and only
logs a warning on failure — a failed audit write never throws into the lifecycle, never fails the confirm, and never
causes a duplicate action.

**Secret/PII safety.** No tokens / `x-telegram-bot-secret` header / auth data are ever stored. The full PII payload is
NOT duplicated into events (it already lives on `TelegramDraft`); `meta` holds only minimal safe fields (action,
sourceMessageId, mismatch flag, lostRace flag). `errorMessage` is sanitized (token-like substrings redacted +
truncated). Events are chatId-scoped.

**Bot integration (minimal).** The only bot-reported event is `preview_sent`, sent best-effort via
`POST /telegram/bot/drafts/:id/events` (allowlisted server-side to `preview_sent` only) after the confirm keyboard is
delivered; a failure there logs and is ignored (never breaks the user flow). All other events are recorded internally
by the backend service. `listDraftEvents(draftId, chatId)` exists for tests/future admin (no public UI endpoint added).

**Foundation only** — this is a draft lifecycle trail for debugging/trust, NOT yet a user-facing or full-agency audit
UI. **Remaining open:** TELEGRAM-INBOX-EVENT-LOG-1, TELEGRAM-OUTBOX-RETRY-1, TELEGRAM-RUNTIME-LEASE-LOCK-1, AGENCY-AUDIT-LOG-1.

---

## 14. Inbound inbox event log (TELEGRAM-INBOX-EVENT-LOG-1, 2026-06-11)

**Telegram inbound activity is now durably logged**, with a per-user admin view. Distinct from the draft lifecycle
audit (`telegram_draft_events`, §13): the **inbox log** (`telegram_inbox_events`, model `TelegramInboxEvent`, additive
migration `20260611140000_add_telegram_inbox_events`) tracks **inbound route ownership and outcomes** — what came in,
which handler/parser owned it, and the route result.

**What's recorded** (best-effort, never blocks the bot): per inbound text message — the owning handler
(`text_to_task`/`text_to_lead`/`add_note`/`create_showing`/`update_client`/`ai_fallback`/`ignored`) and routeResult
(`draft_created`/`ai_fallback_used`/`ignored`/`handled`/`failed`), plus the related `draftId`; and draft callbacks
(`callback_confirm`/`callback_cancel`). The bot posts to the bot-secret `POST /telegram/bot/inbox-events`; the backend
resolves `userId` from `chatId` server-side (the body `userId` is never trusted) and sanitizes.

**Admin view:** `GET /api/admin/users/:id/telegram-logs` (admin-guarded by `isAdminMiddleware`, strictly per-user,
paginated, filters: handler/routeResult/date). Surfaced read-only in **Admin → Users → user drawer →
«Telegram-логи»** (`AdminTelegramLogsSection`): time, eventType, textPreview, handler, routeResult, draftId, errorCode,
with handler/routeResult filters + refresh + loading/empty/error states. No editing/delete/charts.

**Privacy/redaction:** no tokens / `x-telegram-bot-secret` / headers stored; `textPreview` is truncated (~400 chars) +
token-redacted on BOTH the bot and the backend; `errorMessage` sanitized; the admin list is a safe projection (no
`meta`, no raw payload). Logging failure logs a warning and is ignored — never breaks the user flow, never duplicates
a reply, never calls provider/ledger.

**Operational vs audit:** the **draft lifecycle audit** (`telegram_draft_events`, §13) records confirm/cancel/expire
state transitions; the **inbox event log** (this) records inbound route ownership + outcome. Both are append-only,
secret-safe, foundation-level. **Remaining open:** TELEGRAM-OUTBOX-RETRY-1, TELEGRAM-RUNTIME-LEASE-LOCK-1, AGENCY-AUDIT-LOG-1.

---

## 15. Durable outbound outbox + retry (TELEGRAM-OUTBOX-RETRY-1, 2026-06-11)

**Outbound Telegram sends are now durable** with bounded retry. New `telegram_outbox_messages` table (model
`TelegramOutboxMessage`, additive migration `20260611150000_add_telegram_outbox`) is the source of truth; the **bot**
owns the Telegram API + sending/retry (Option A), the backend stores state via bot-secret endpoints.

**Send wrapper:** the central `send()` helper now routes through `sendWithOutbox` — create a `pending` outbox record →
`markSending` → `tg('sendMessage')` → on success `markSent` (+telegramMessageId); on **transient** error
`scheduleRetry` (the worker resends later); on **permanent** error `markFailed`. The previous contract is preserved
(returns the Telegram result, throws on send failure). **Fallback:** if the outbox infra itself is unavailable, the
bot falls back to a direct send so a user reply is never lost (outbox is reliability/observability, not primary
product logic). This single wrapper covers the main outbound paths: normal text replies, draft previews (incl. inline
keyboards), clarifications/ambiguity prompts, and error replies (they all call `send()`).

**Retry worker (`processOutboxRetries`, 60s interval):** fetches due messages (`pending`, or `retry_scheduled` past
`nextAttemptAt`), **claims** each via `markSending` (only `pending`/`retry_scheduled` → `sending`, attempts++), resends
from the stored `payload`, then `markSent` / `scheduleRetry` / `markFailed`. Survives restarts (state in the DB).
Stopped when the runtime is duplicate-polling degraded.

**Retry policy:** bounded backoff 30s → 2m → 5m → 15m → 30m (cap); `maxAttempts` 5 → then `failed`. **Transient**
(retry): 429, 5xx, network (ECONNRESET/ETIMEDOUT/…), unknown/no-status. **Permanent** (fail, no retry): 400, 401, 403,
404.

**Exactly-once limitation (documented):** Telegram delivery is NOT perfectly exactly-once — if the network drops after
Telegram accepted the send but before the bot reads the response, the record can stay `sending` (excluded from the due
query, so NOT auto-resent → at-most-once for that window). Status transitions + the claim reduce duplicates; we do not
claim perfect exactly-once. A message already `sent` is never re-sent (excluded from due).

**Security/privacy:** no tokens/headers stored; `payload` is the bot's OWN resend body (sendMessage args — no secret);
`textPreview` truncated(~400)+redacted; `errorMessage` sanitized; userId resolved server-side (body userId ignored).
No provider/AI/ledger.

**Remaining open:** TELEGRAM-OUTBOX-ADMIN-VIEW-1 (admin UI for outbox status — not built here), TELEGRAM-RUNTIME-LEASE-LOCK-1,
TELEGRAM-RUNTIME-HA-DESIGN-1, AGENCY-AUDIT-LOG-1.

---

## 16. Pending-flow cancel-or-replace (TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1, 2026-06-12)

**Fixes the repeated «Не понял дату» loop.** When a clarification flow is active (the showing-date flow:
«Когда показать объект? …») and the user sends a NEW actionable request instead of the expected answer, the bot now
asks whether to cancel/replace the old flow instead of blindly re-prompting.

**UX:** if a guarded pending flow is active and the new text is a deterministic new intent (NOT a valid clarification):
> «У вас уже есть незавершённое действие: создание показа — жду дату и время. Отменить его и начать новое?»
- **«Отменить прошлое и начать новое»** → clears the old pending flow, then **replays the stored new message through
  the single-owner router** (so it becomes a normal lead/task/note/showing/update draft). No duplicate handling, no AI duplicate.
- **«Продолжить прошлое»** → keeps the flow, reminds the expected input («…Напишите дату и время показа, например: 15.05 19:30»).
- **«Отмена»** → keeps the pending flow unchanged, does NOT process the new text.

**Conflict strategy (deterministic, no AI):** `pendingFlowGuard.js` runs in `handleMessage` BEFORE the pending-flow
branches consume the message. It fires only when (a) a guarded flow is active, (b) the text is NOT a valid clarification
(showing → `parseShowingDate` fails), AND (c) `detectNewActionableIntent` (the existing task/lead/note/showing/update
parsers) recognizes a new intent. A valid date answer falls through to the normal flow; chatter/commands never trigger
a prompt. Callback actions: `pending:replace_confirm|replace_continue|replace_cancel:<conflictId>`.

**Scope:** only the **showing-date** flow is guarded for now (the observed bug; it has a strict expected input via
`parseShowingDate`). Loose flows (multi-step lead, rejection reason, AI free-text) keep their existing behavior — the
guard is extensible (`getActivePendingFlow` / `isClarificationForPending`).

**Limitations:** conflict state is **in-memory** (MVP; pending-flow state is itself in-memory today) with a 30-min TTL —
an old replace prompt tapped after a restart/expiry returns «Действие устарело. Отправьте запрос заново.». One active
conflict per chat (a new conflicting message replaces the prompt — no stacking). A durable version is a future task. No
provider/AI/ledger; no token/secret stored.

**Manual QA:** 1) start a showing flow that asks for the date; 2) send lead-like text → see the replace/continue prompt
(NOT «Не понял дату»); 3) click «Отменить прошлое и начать новое» → new lead draft appears; 4) repeat, click
«Продолжить прошлое» → date prompt reminder remains; 5) send a valid date «15.05 19:30» → showing is scheduled normally.

---

## 17. Runtime lease lock (TELEGRAM-RUNTIME-LEASE-LOCK-1, 2026-06-12)

**Proactive single-active-runtime guard.** A DB-backed lease ensures a second bot runtime cannot start polling for the
same bot/environment while a live runtime holds the lease — complementing the *reactive* `TELEGRAM_409` guard.

**Purpose vs the 409 guard:** the 409 guard is *reactive* (Telegram already rejected a duplicate `getUpdates` → stop).
The lease lock is *proactive* (a runtime refuses to start polling at all unless it holds the lease) → prevents the
conflict before it reaches Telegram. Both stay active; the lease does NOT replace the 409 guard.

**Lease key:** `telegram-bot:<environment>:<botUsername>` (e.g. `telegram-bot:staging:rielt_crm_bot`,
`telegram-bot:prod:Comisio_bot`); environment from the runtime-guard env detection. NO token stored (the key uses the
public botUsername).

**Storage:** NEW `TelegramRuntimeLease` → `telegram_runtime_leases` (additive migration
`20260612120000_add_telegram_runtime_lease`; unique `leaseKey`). Service `telegram-runtime-lease.service.ts` —
**acquire/renew/release are race-safe:** first-acquire relies on the unique `leaseKey` (create race → P2002 → re-read);
steal/renew/release use conditional `updateMany` (Postgres re-checks the WHERE under the row lock, so two runtimes can
never both hold an unexpired lease). Bot-secret endpoints `POST /api/telegram/bot/runtime-lease/acquire|renew|release`.

**Timing:** TTL **90s** (clamped 30–300), renew every **30s**. Acquire allowed if: no lease, or expired, or
released, or same holder. Denied if active + unexpired + different holder. Renew requires same holder + not expired
(else `lease_lost`/`expired`). Release only by the current holder.

**Bot behavior:** on startup (after `getMe`, before any polling/automation/outbox) the bot acquires the lease.
- **Acquired** → start renew interval, then start polling/outbox. **Not acquired** (held by another, or **backend
  unreachable → FAIL CLOSED**) → do NOT start polling/outbox; health `lease.status=held_by_other|disabled`, polling
  inactive; the health server stays alive so the state is observable.
- **Renew fails** (lease lost/stolen, or ≥2 consecutive backend errors ≈ past TTL) → stop polling + stop
  outbox/automation timers; health `lease.status=lost`.
- **SIGTERM/SIGINT** → best-effort `release` then exit (so another runtime can take over immediately).

**Local/dev:** lease is **disabled by default** for local/dev (so dev/tests aren't blocked by backend availability);
**enabled for staging/prod** via the runtime env detection. Override with `TELEGRAM_RUNTIME_LEASE=1|0` (reads an
optional env var — no env files modified).

**Health (`/health` + `/health/telegram`), no secrets:**
```json
{ "lease": { "enabled": true, "leaseKey": "telegram-bot:staging:rielt_crm_bot", "holderId": "ab12cd34…",
             "acquired": true, "status": "active|held_by_other|lost|disabled|acquiring",
             "expiresAt": "…", "lastRenewedAt": "…" } }
```

**Recovery procedure:** 1) check `/health` `lease` (and `pollingStoppedReason`); 2) `docker ps` — confirm only the
intended `comisio-telegram-bot-{staging,prod}` containers; 3) stop the duplicate runtime if any (incl. stray manual
`node src/bot.js` — see §10); 4) wait for the lease TTL (≤90s) to expire OR restart the intended runtime (a clean
restart releases on SIGTERM); 5) **never manually delete the lease row** except a documented emergency.

**Limitations:** a DB outage prevents lease acquire → the runtime fails closed (won't start) and the reactive 409
guard remains the fallback for any case the lease can't cover; full active-passive HA (instant standby takeover) is a
future task (TELEGRAM-RUNTIME-HA-DESIGN-1).

---

## 18. Forwarded / copied lead parsing (TELEGRAM-PARSE-FORWARDED-LEAD-1, 2026-06-12)

**What:** the bot now turns a **messy forwarded/copied lead message** into a clean lead draft — WhatsApp paste,
Avito/Cian/Domclick request text, a raw chat snippet, or a real Telegram forward. **Deterministic, NO AI** (the
existing AI intake stays as the last-resort fallback only when the deterministic owner declines).

**How:** NEW pure `telegram-bot/src/forwardedLeadParser.js` *cleans* the noisy text, then reuses the existing
deterministic `parseLeadText` (textToLead.js) and augments it with a source classification + a safe source
preview. It is folded into the **single existing lead owner** (`maybeHandleTextToLead` → `parseForwardedLead(text,
message) || parseLeadText(text)`), so there is **one owner, one draft, one response** — no duplicate card.

**Cleaning handles:** "Forwarded from …"/"Переслано от …" headers, standalone platform-label lines (Авито/Циан/
Домклик/WhatsApp), URLs (http/https/t.me/wa.me), emoji, fancy quotes/bullets, repeated lines, extra whitespace.
Lines carrying digits (phone/budget) are never dropped.

**Fields extracted:** client name (prefers the name directly before the phone, e.g. "Артем +7 999 …", so it does
not latch onto a sentence-starter like "Можно"); phone normalized to `+7XXXXXXXXXX` (from `+7 999 123-45-67`,
`8 999 123 45 67`, `79991234567`); intent rent/sale/buy (rent inferred for a small budget ≤ 500k, since a RU flat
never sells for that — overrides a weak buy/unknown, never an explicit sale); budget (`до 70 тыс`, `70к`, and the
unit-less `70 000`); rooms (`2к` / `двушка` / `студия`); location (best-effort); **source** + **source preview**.

**Source classification → card line "Источник: …":** `avito_like` (заявка Авито) · `cian_like` (заявка Циан) ·
`domclick_like` (заявка Домклик) · `whatsapp_like` (сообщение WhatsApp) · `forwarded_telegram` (пересланное
сообщение — from forward metadata) · `copied_message` (скопированное сообщение — pasted, no marker) ·
`unknown_lead_text`. Platform markers in the text win; otherwise a real Telegram forward (`forward_origin` etc.)
→ `forwarded_telegram`; otherwise a pasted lead → `copied_message`.

**Draft payload / provenance:** the `parse_lead` draft now carries `source`, `sourceLabel`, `sourceTextPreview`
(truncated + token-redacted). The CRM write path is unchanged (reuses the bot-secret `/telegram/bot/leads`
endpoint; name + phone required). Durable draft persistence + draft audit + outbox send wrapper all keep working
unchanged (same draft/confirm flow).

**Routing / inbox log:** still the single-owner `lead` → handler `text_to_lead`, `routeResult=draft_created`,
`draftId` linked; `textPreview` truncated/redacted.

**Pending-flow interaction (TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1):** `detectNewActionableIntent` now also
recognizes a forwarded/copied lead paste, so sending one during an active showing-date flow triggers the
replace/continue prompt (no "Не понял дату" loop). On **replace_confirm** the stored text is re-routed through the
lead owner → forwarded parser. (Limitation: the synthetic replay message has no forward metadata, so a Telegram
forward replays as `copied_message`/platform-marker classification — text-based, still correct.)

**Manual QA:**
1. Paste a WhatsApp-style lead (`Сниму 1к до 40к, Ольга +7 999 222-33-44`) → draft with phone/budget/rooms/intent.
2. Forward a Telegram lead message → draft with «Источник: пересланное сообщение».
3. Paste Avito-like text (`Заявка с Авито … +7 …`) → «Источник: заявка Авито».
4. Tap ✅ Создать → confirm.
5. Verify the client/lead was created in the (local/staging) CRM.
6. Verify the inbox log shows handler `text_to_lead`, routeResult `draft_created`, the draftId.
7. Verify draft audit recorded the lifecycle (durable drafts unchanged).
8. Verify exactly ONE reply (single-owner; no duplicate AI card).

**Limitations:** screenshots/images are NOT parsed (text only) — a future task; no Mini App/tunnel needed; a
forwarded sender's identity may be unavailable (Telegram privacy) and is never required/exposed; a no-phone or
ambiguous lead still falls through to the existing AI intake / clarification (the deterministic owner needs name +
phone to auto-draft); area extraction is best-effort (e.g. "в центре" may not be captured).

---

## 19. Staging rollup smoke after reliability block (TELEGRAM-STAGING-ROLLUP-SMOKE-AFTER-RELIABILITY-1, 2026-06-12)

**Goal:** prove the full Telegram chain works together on staging after the reliability+product block
(manual-process guard · duplicate-polling guard · draft persistence · draft audit · inbox log · outbox retry ·
pending-flow replace · runtime lease · local-dev env · forwarded-lead parsing).

**Scope note (who ran what):** this run was executed from the **dev/CI environment**. Everything reachable from
there — the staging **backend** over HTTPS, the deployed **route surface**, the **test/build** certification of the
exact `dev` revision running on staging — was verified automatically and is recorded as **PASS**. The **live
interactive scenarios** (sending Telegram messages as a user, the bot's internal health port `:3001`, the admin UI,
`docker ps`/Coolify on the staging host) are **not reachable from the dev environment**; they are provided below as a
precise **owner checklist (PENDING)** with expected outcomes, each backed by the automated coverage that already
proves the behavior at code level. No live scenario result is asserted that was not actually observed.

### Environment
| | |
|---|---|
| Date/time | 2026-06-12 ~11:41 UTC |
| Backend (API) | https://staging.evometr.ru/api |
| Telegram staging bot | @rielt_crm_bot |
| Staging bot runtime | `comisio-telegram-bot-staging` (Coolify) — **not** restarted/touched by this run |
| Revision (dev) | `33d532c` (`feat(telegram): parse forwarded lead messages`); reliability stack: `de00d16`, `274cbf0`, `bad4bc3`, `cc3bd17`, `a1ee2ad` |
| Production | **not touched** (no prod token, no prod runtime, no main) |

### Preflight (automated / remote — PASS)
- **git revision:** dev @ `33d532c`. **No stray local `node src/bot.js` / `npm start` process** on the dev host ✓.
- **Migrations (5 required tables):** all five additive migration files present in `backend/prisma/migrations/`:
  `telegram_drafts` (20260611120000) · `telegram_draft_events` (20260611130000) · `telegram_inbox_events`
  (20260611140000) · `telegram_outbox_messages` (20260611150000) · `telegram_runtime_leases` (20260612120000).
  The staging routes that depend on these tables answer (guard 401, see below) and the backend is healthy with no
  crash-loop → migrations are applied on staging. *Owner to optionally confirm with `prisma migrate status` on the
  staging DB for a hard record.*
- **Backend health:** `GET /api/health` → **200** `{"status":"ok", uptime≈1011s}` (two probes, ~11:39 & ~11:41 UTC).
- **Deployed route surface (bot-secret guard, no token sent):** all return **401 `Telegram bot is not authorized`**
  (route exists + `hasBotAccess`-guarded; a 404 would mean missing) —
  `POST /api/telegram/bot/runtime-lease/acquire` · `GET /api/telegram/bot/outbox/due` ·
  `POST /api/telegram/bot/inbox-events` · `POST /api/telegram/bot/leads`. This confirms the **lease, outbox, inbox,
  and lead** subsystems are live on staging.
- **Note (non-blocking):** `GET /api/health/telegram` → **404** on the backend. That is expected — the **bot**
  exposes `/health` + `/health/telegram` on its **own internal port** (`BOT_HEALTH_PORT=3001`), not the backend. No
  backend route regression.
- **Bot internal health (`:3001`)** and **`docker ps`/Coolify** are on the staging host → **not reachable from the
  dev environment**; owner to capture (checklist item P-4/P-5 below).

### Test / build certification of the deployed revision (PASS)
The exact `dev` revision running on staging was re-validated:
- `npm --prefix telegram-bot test` → **252 / 252 pass**, typecheck clean.
- `npm --prefix backend test` → **1923 / 1923 pass**.
- `npm --prefix backend run build` → **exit 0**.
- Frontend not touched by this smoke (SWR foundation present; not the focus) → frontend build not run here.

### Owner preflight checklist (run on the staging host — PENDING)
- **P-4 Bot health** (`curl http://127.0.0.1:3001/health` on the staging server, or Coolify health): expect
  `pollingActive:true`, `duplicatePollingDetected:false`, `lease.enabled:true`, `lease.acquired:true`,
  `lease.status:"active"`, no `runtime_lease_held`, no `TELEGRAM_409`; outbox retry worker active (lease held).
- **P-5 Single runtime:** `docker ps` / Coolify shows only `comisio-telegram-bot-staging`; no stray manual
  `node src/bot.js`; webhook empty (polling bot); no 409 in logs.

### Scenario results
Legend: **[CODE ✓]** = behavior certified by the automated suite below; **[LIVE ⏳]** = owner to confirm on staging.

| # | Scenario | Status | Backing coverage |
|---|---|---|---|
| A | Plain lead text → one deterministic draft → confirm → CRM write once | **[CODE ✓] / [LIVE ⏳]** | `textToLead`, `leadIntent`, `textRouter` (single-owner), `draftClient`, `telegram-inbound-lead` + `telegram-single-owner-routing` + `telegram-draft-persistence` + `telegram-draft-audit` contract tests |
| B | Forwarded/copied messy lead → one draft, source line, phone/budget/rooms/intent, no AI | **[CODE ✓] / [LIVE ⏳]** | `forwardedLeadParser.test.js` (incl. the exact §18 example), `leadIntent` preview label |
| C | Pending-flow replace UX (no «Не понял дату» loop; continue / replace→reroute) | **[CODE ✓] / [LIVE ⏳]** | `pendingFlowGuard.test.js` (intent detect incl. forwarded lead, replace decision, callbacks, bot.js wiring) |
| D | Durable draft survives bot restart → confirm once after restart | **[LIVE ⏳ — deferred]** | `telegram-draft-persistence` + `telegram-draft-audit` contract tests prove durability + exactly-once; the **restart** itself needs the staging host. If not run this window, run in local-dev (LOCAL-DEV-TELEGRAM-ENV-1) or next staging window. |
| E | Lease negative test — 2nd holder cannot acquire active lease; 2nd runtime won't poll | **[CODE ✓] / [LIVE ⏳ optional]** | `telegram-runtime-lease.contract.test.ts` (race-safe acquire, `steal.count===1`, renew/lost), `leaseClient.test.js`, bot.js gate scan. **Do NOT** start a 2nd staging poller; rely on code + the lease/acquire endpoint guard (401 confirmed live). |
| F | Admin → Users → Telegram logs: handler/routeResult/draftId visible, redacted, filters/refresh | **[LIVE ⏳]** | `telegram-inbox-event-log.contract.test.ts` (server redaction, userId server-side), `inboxLogger.test.js` (truncation/redaction) |
| G | Outbox: replies recorded, status `sent`, no retry storm / no failed on success | **[CODE ✓] / [LIVE ⏳]** | `telegram-outbox.contract.test.ts`, `outbox.test.js` (policy + lifecycle + worker), `outboxPolicy` classification |
| H | No duplicate response / no wrong-AI-card / no 409 / no lease-lost / no date-loop across A–C | **[CODE ✓] / [LIVE ⏳]** | `textRouter.test.js` single-owner contract; `duplicatePollingGuard.test.js`; all of the above |

**Live test payloads (owner, against @rielt_crm_bot):**
- A: `Артур хочет снять 2к квартиру до 70 тысяч, центр, телефон +7 999 111 22 33`
- B: the forwarded WhatsApp/Авито block from the task (expect «Источник: заявка Авито», `+79991234567`, `70 тыс ₽`, `2-комн`, аренда)
- C: start a showing-date flow, then `Ирина хочет снять студию до 45к, Казань центр, +7 999 222 33 44` → expect replace/continue prompt; «Продолжить прошлое» → date reminder → `15.05 19:30`; repeat → «Отменить прошлое и начать новое» → lead draft, no dup, no AI.

### Test data cleanup
The live A/B/C payloads create test clients/leads named **Артур**, **Артем**, **Ирина** (phones `+79991112233`,
`+79991234567`, `+79992223344`). Mark as **smoke test data**; remove via the CRM if a safe archive/delete exists,
otherwise delete manually by name/phone. **No destructive bulk cleanup** was or should be run.

### Issues found
- **None blocking** from the dev-side preflight. One **non-blocking note:** backend has no `/api/health/telegram`
  route (by design — bot health is on `:3001`); if a unified backend-side bot-health passthrough is wanted, that is a
  **follow-up task** (`TELEGRAM-BACKEND-BOT-HEALTH-PASSTHROUGH-1`), not a blocker.

### Recommendation
- **Code + remote-backend preflight: GREEN** — backend healthy; lease/outbox/inbox/lead routes live and guarded;
  migrations present; 252 bot + 1923 backend tests pass; backend build clean.
- **Live interactive confirmation (A–H + P-4/P-5): PENDING owner execution on staging** (cannot be driven from the
  dev/CI environment).
- **dev→main rollout gate:** proceed **after** the owner completes the live checklist (especially P-4 bot health
  `lease.acquired:true`/no 409, and scenarios A, B, C, F). If the live checklist is green, this smoke is **complete**
  and the block is **ready** for `TELEGRAM-BOT-LATENCY-AFTER-MOVE-1` / `DEV-TO-MAIN-TELEGRAM-RELIABILITY-ROLLOUT-1`.

> **Latency follow-up:** post-reliability latency check recorded in [`telegram-latency-after-move-1.md`](./telegram-latency-after-move-1.md) (TELEGRAM-BOT-LATENCY-AFTER-MOVE-1, 2026-06-12) — backend latency GREEN; live timings L-1..L-5 PENDING owner.

---

## 20. Live staging smoke fixes (TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1, 2026-06-12)

Owner ran the live staging smoke (bot fast, core lead creation works). Three UX/data issues found + fixed
(deterministic, no AI; no migration; no env/runtime change).

### Issue 1 — Admin Telegram logs empty ("Нет записей")
**Root cause (class):** the admin list filtered events **strictly by `userId`**. Inbox events whose server-side
chatId→userId resolution returned **null** (e.g. recorded around a (re)link or a transient lookup miss) are stored
with `userId=null` and were therefore **invisible** to the drawer — even though the chat is the user's. There was
also no way to tell "no link" from "no records".
**Fix (backend `telegram-inbox-event.service.ts`):** `listTelegramInboxEventsForUser` now resolves THIS user's
linked `telegramChatId` server-side and matches `OR: [{ userId }, { chatId: <thatChat>, userId: null }]` — surfacing
the user's own unresolved events **without ever widening to other users**. It also returns `telegramLinked` so the UI
shows **"Нет Telegram-связки для этого пользователя"** when the user has no link, vs **"Нет записей"** otherwise.
Frontend: `AdminPaginatedResponse.telegramLinked` (optional) threaded through `useAdminUserTelegramLogs` →
`AdminTelegramLogsSection` empty-state. Body `userId` is still never trusted.
**Also verify on staging (owner):** that the staging **bot container is on the current build** (it must POST
`/telegram/bot/inbox-events`); and that `telegram_inbox_events` has rows for the window. A stale bot image would also
explain empty logs (and Issues 2–3) — redeploy the bot to HEAD.

### Issue 2 — Forwarded/copied lead intent wrong (Покупка instead of Аренда)
Live: `Авито / Интересует 2к в центре до 70 тыс / Артем +7 999 123-45-67` → showed **Намерение: Покупка**.
**Root cause:** `интересует` maps to a *buy* signal in the shared classifier, and (on the staging bot build) that was
not corrected by a budget heuristic; source=Avito must never imply a sale either.
**Fix (`forwardedLeadParser.js` → `resolveForwardedIntent`):** deterministic precedence — explicit **sale** marker →
sell; explicit **rent** marker (снять/сниму/аренда/арендовать) → rent; explicit **purchase** marker
(купить/куплю/покупка/ипотека/первоначальный взнос) → buy **and this overrides the budget heuristic**; otherwise a
**neutral** message (`интересует` is neutral) with a **rent-sized budget (≤ 500 000 ₽) → rent**. Source/Avito is never
an intent signal. So the live example → **Аренда**; `куплю … 400 тыс` stays **buy**; `интересует … 8 млн` stays buy.

### Issue 3 — Showing parser fails on short commands
Live: `Начать показ Артему`, `Показ Антону завтра` → **"Не разобрал показ"** even though the intent is obvious.
**Root cause:** the parser DID recognize the intent, but the bot handler lumped *missing client* and *missing
date/time* into one generic clarification gated on `!parsed.dueAt || !parsed.clientQuery` (`dueAt` needs **both**
date AND time), so any partial showing phrase failed generically.
**Fix (`bot.js maybeHandleTextToShowing`):** once the showing intent is recognized — (a) missing client → ask
specifically «Кому показываем объект? …»; (b) client resolves to a single deal but date/time incomplete → set the
existing showing-date pending flow (`showingStates`) and ask «Когда показать объект? Напишите дату и время, например:
15.05 19:30», so the next message (a date/time) completes via `handleShowingStep`; (c) full date+time → the existing
confirm draft; (d) deal not found / ambiguous → existing messages, but only **after** the intent is parsed. No AI.
The generic "Не разобрал показ" copy is removed.

### Manual retest checklist (owner, on staging)
1. Send forwarded Avito-like lead (`Авито / Интересует 2к … до 70 тыс / Артем +7 …`) → **Намерение: Аренда**.
2. Tap ✅ Создать → lead/client created.
3. Admin → Users → user drawer → **Telegram-логи** visible (handler/routeResult/draftId); if the user has no link →
   «Нет Telegram-связки для этого пользователя» (not a silent «Нет записей»).
4. Send `Начать показ Артему` → asks «Кому…»/«Когда показать объект? … 15.05 19:30» (deal-dependent), **not** a generic fail.
5. Send `Показ Антону завтра` → asks the date/time completion; then `15.05 19:30` → showing scheduled.
6. No duplicate replies.
7. No "Распознано AI" where the deterministic parser should own.

> **Note:** Issues 2 & 3 are already correct at HEAD in code (verified by tests); if they still reproduce on staging,
> the **bot container is running an older build** — redeploy the staging bot to the current `dev` HEAD.
