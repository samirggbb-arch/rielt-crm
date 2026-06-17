# Telegram prod bot runtime — diagnosis & gated fix plan (TELEGRAM-AI-LEVEL2-PROD-BOT-RUNTIME-FIX-1)

**Decision: ⚠️ NO-GO / PARTIAL — diagnosis COMPLETE & code-grounded; the fix is runtime/config and is OWNER-GATED.**
I cannot say "fixed": I have **no SSH (EU 147.45.228.107), no Coolify, no `gh`, no prod terminal, no test-bot
account**, so I cannot prove the single healthy poller or run the @Comisio_bot smoke. **No code/config/runtime was
changed.** Below is the proven root cause + exact owner-run commands to confirm and to apply the minimal safe fix.

## Safety baseline (Phase 0)
- Branch `dev`. `main = origin/main = b432d34`. `dev = origin/dev = eea34c1` (2 verification docs ahead of main).
- WIP pre-existing/unrelated. **No backend/DB/schema/auth/AI-provider/ledger change. No container stopped/restarted.
  No token printed.** This deliverable is docs-only.

## Symptoms (from owner Coolify report)
Coolify telegram-bot: Running (unknown), **6 restarts**; logs show — health endpoint **disabled** · "Telegram bot
polling started" · backend `/api/health` OK · "runtime lease acquired: **telegram-bot:prod:unknown**" · then
"runtime lease held by another runtime — NOT starting polling" · repeated **`UND_ERR_CONNECT_TIMEOUT` reaching the
Telegram API** · `curl 127.0.0.1:3002/health` fails (health disabled).

## Root cause — code-grounded (the symptoms map 1:1 to the startup code)
`telegram-bot/src/bot.js` startup order: `startupDiagnostics()` → `getMe` → `computeLeaseKey` → polling.
1. **`getMe` times out** on the Coolify/RU container (`startupDiagnostics`, ln ~2515): the **RU/Coolify host cannot
   reach `api.telegram.org`** (`UND_ERR_CONNECT_TIMEOUT`). → `botUsername = null`.
   *(This is the exact reason prod bot is canonically on the EU host — RU can't reach Telegram; EU can.)*
2. **Lease identity degrades to `:unknown`** — `computeLeaseKey` (ln 2549): `String(botUsername || 'unknown')` →
   key = **`telegram-bot:prod:unknown`**, which is a *different key* than the EU bot's
   **`telegram-bot:prod:Comisio_bot`**. So this lease does **not** arbitrate against EU; "held by another runtime"
   means another failing Coolify `:unknown` replica / a stale not-yet-expired `:unknown` lease.
3. **Health endpoint disabled** — `bot.js` ln 2621-2623: no **`BOT_HEALTH_PORT`** env on the Coolify service →
   the health server never listens → Coolify liveness on :3002 fails → contributes to the **6 restarts**.
4. **No real double-poll right now** — because the Coolify bot never reaches Telegram, it never completes a
   `getUpdates`, so it produces **no 409 Conflict**; the EU bot's single-poller status is unaffected.

**Conclusion:** the Coolify telegram-bot is an **accidental duplicate** deployed by the `Build & Deploy` pipeline
onto the **RU host that cannot reach Telegram**. It crash-loops harmlessly (cannot poll) but is noise + latent risk.
**The Level-2 code is correct** (unchanged from what polled fine on EU); **this is a deploy/runtime/config issue.**

## Runtime map (to be completed with owner-run evidence)
| Candidate | Host | Container | Commit/image | Status | Health | Lease | Reaches Telegram? | Active poller? |
|---|---|---|---|---|---|---|---|---|
| Canonical EU | 147.45.228.107 | `comisio-telegram-bot-prod` | (owner) | (owner: Running?) | 127.0.0.1:**3002** | `telegram-bot:prod:**Comisio_bot**` | **yes** (expected) | **expected YES** |
| Accidental Coolify | RU/Coolify | `telegram-bot` (Coolify svc) | b432d34 | Running(unknown), 6 restarts | **disabled** (no BOT_HEALTH_PORT) | `telegram-bot:prod:**unknown**` | **NO** (timeout) | **NO** (can't poll) |
| Old RU dup pollers | RU | (legacy) | — | should be stopped | — | — | — | must stay stopped |

## Phase 1/2 — OWNER-RUN read-only commands to PROVE the active poller (do FIRST, change nothing)
**A) EU host (147.45.228.107) — prove it is the single healthy poller (do NOT stop/restart):**
```
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'        # comisio-telegram-bot-prod Running + uptime?
curl -sS http://127.0.0.1:3002/health                                  # expect JSON: polling active, lease acquired
curl -sS http://127.0.0.1:3002/health/telegram                         # telegram-specific health
docker logs --tail=120 comisio-telegram-bot-prod 2>&1 | grep -iE "lease|polling|409|conflict|getMe|UND_ERR" | tail -40
```
Expect: lease `telegram-bot:prod:Comisio_bot` **acquired**, "polling active", `getMe OK → @Comisio_bot`,
**no 409 Conflict**, no `UND_ERR_CONNECT_TIMEOUT`.

**B) Coolify/RU — confirm the duplicate + its network failure (read-only):**
```
docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}\t{{.Ports}}' | grep -i telegram
# in the Coolify telegram-bot container shell:
env | grep -E 'BOT_HEALTH_PORT|CRM_API_URL|TELEGRAM_RUNTIME_LEASE|NODE_ENV' ; echo "TELEGRAM_BOT_TOKEN set? $([ -n \"$TELEGRAM_BOT_TOKEN\" ] && echo yes || echo no)"   # never print the token value
getent hosts api.telegram.org || nslookup api.telegram.org            # DNS resolve?
curl -I --max-time 10 https://api.telegram.org                         # expect TIMEOUT/refused (proves RU can't reach Telegram)
```
Expect: `BOT_HEALTH_PORT` **unset**, token **set** (that's the problem — token present on a host that can't poll),
and the `curl https://api.telegram.org` **times out** (confirms the connectivity root cause).

**C) RU backend host — confirm old duplicate prod/staging pollers remain stopped** (single-poller invariant).

> Paste back A+B+C output. If EU shows lease `Comisio_bot` acquired + polling + no 409 → EU is the proven single
> healthy poller and the Coolify service is the safe-to-disable duplicate.

## Phase 3 — Coolify bot issue summary
- **Health disabled** → `BOT_HEALTH_PORT` unset on the Coolify service (code ln 2621-2623).
- **6 restarts** → liveness fail (no health server) + getMe/getUpdates timeouts + lease-not-held exits (crash loop).
- **Telegram API timeout** → **RU/Coolify host network cannot reach `api.telegram.org`** (the core issue; the same
  reason prod bot lives on EU). Confirm EU is NOT affected via Phase-1A.

## Phase 4 — Recommended fix: **Option A — EU remains canonical** (minimal, safe, matches architecture)
EU `comisio-telegram-bot-prod` stays the single prod poller. **Disable the accidental Coolify telegram-bot
duplicate** so it stops crash-looping and can never contend for the prod lease. **Backend container untouched.**
Rejected — Option B (Coolify becomes canonical): the RU/Coolify host **can't reach Telegram**, so it can't poll;
not viable without a network/proxy fix + a planned migration. Option C (neither healthy): only if Phase-1A shows EU
is NOT polling — then it's a connectivity/lease blocker, escalate, do not stop anything blindly.

## Phase 5 — OWNER-GATED minimal fix (apply ONLY after Phase-1A proves EU is the healthy poller, with approval)
Disable the Coolify telegram-bot **service only** (NOT the backend):
1. Coolify → the **telegram-bot** resource → **Stop**, and **disable auto-deploy / "deploy on push"** so the next
   `main` push doesn't resurrect it.
2. Prevent it from ever polling prod even if started: **remove `TELEGRAM_BOT_TOKEN`** from that Coolify service's
   env (or set `TELEGRAM_RUNTIME_LEASE=0` is NOT enough — without the token it simply can't poll). Owner-approved.
3. Confirm the **backend app container is still Running/healthy** (do not touch it).
4. (Pipeline hardening, separate task) ensure `deploy.yml` / Coolify does not deploy a prod-token telegram-bot on
   the RU host — so this can't recur. Recommend **DEPLOY-SCOPE-BOT-OFF-RU-1**.
> Do NOT clear any lease. The `:unknown` lease will expire on its own (TTL); never clear a lease while EU is active.

## Phase 6 — Post-fix verification (OWNER-RUN; required before anyone says "fixed")
- Backend: `comisio.ru/api/health` & `www…/api/health` → **200**; `/api/properties` → **401** (already verified ✅
  in the prior task — backend healthy, not touched here).
- DB: `cd /app/backend && ./node_modules/.bin/prisma migrate status` → up to date (read-only; do NOT migrate).
- Telegram runtime: **exactly one** poller (EU); EU `127.0.0.1:3002/health` OK; **no 409** in last 120 EU logs;
  **no `UND_ERR_CONNECT_TIMEOUT`** on EU; lease `telegram-bot:prod:Comisio_bot` held by EU only; Coolify bot stopped.
- Smoke on **@Comisio_bot** (test account; **check preview, do not confirm against real data**):
  1. «ну там клиент вроде что-то хотел» → **clarification only, no draft/write**.
  2. «Тимур Закиров +7 917 300 30 03 хочет снять 2к до 90к на Чистопольской. Завтра в 18:00 позвони ему.» →
     «Я нашёл несколько действий…» + lead/existing-client draft + task draft (inherits Тимур); **no write before ✅**.

## Phase 7 — Quality CI (unchanged diagnosis; do NOT fix here)
Red `Quality` = **`npm audit --omit=dev`** step only: `form-data 4.0.0–4.0.5` HIGH (via frontend axios) +
`nodemailer ≤8.0.8` MODERATE. **Pre-existing dependency-audit debt, not a runtime blocker** (no dep change in the
Level-2 range; backend/frontend typecheck pass). → separate **DEPS-AUDIT-BUMP-1** (`npm audit fix` + retest).

## Final decision
**NO-GO for a "production bot verified" stamp until owner-run evidence is in.** Diagnosis is complete and
code-grounded: the Coolify/RU telegram-bot is an **accidental duplicate on a host that cannot reach Telegram**;
the **EU bot is the intended/likely single healthy poller** (must be proven via Phase-1A). Minimal safe fix =
**disable the Coolify telegram-bot duplicate (Option A)** after EU is proven healthy. No code change required.

## Next task
- After owner proves EU healthy + disables the Coolify duplicate + smoke passes → **PROD VERIFIED** → `VOICE-INPUT-INTEGRATION-1`.
- Pipeline hardening so it can't recur → **DEPLOY-SCOPE-BOT-OFF-RU-1**. CI green → **DEPS-AUDIT-BUMP-1**.

## Notion update payload
- **Checklist item:** TELEGRAM-AI-LEVEL2-PROD-BOT-RUNTIME-FIX-1 — diagnose & stabilize prod bot runtime
- **Roadmap task:** Telegram AI Operator → Level 2 → prod bot runtime stabilization
- **Status:** ⚠️ NO-GO/PARTIAL — root cause found (code-grounded); fix is owner-gated runtime/config
- **Commit:** docs diag on dev (see final report); main b432d34 untouched
- **Result:** Coolify/RU telegram-bot is an accidental duplicate that can't reach Telegram (UND_ERR_CONNECT_TIMEOUT) → getMe fails → lease degrades to `:unknown` → 6-restart crash loop; health disabled (no BOT_HEALTH_PORT). EU `comisio-telegram-bot-prod` is the intended single poller (unaffected; needs owner proof). Code is fine — runtime/deploy issue.
- **Evidence:** this doc + bot.js ln 2509-2581/2621-2623; backend health 200 (prior task)
- **Next Action:** owner runs Phase-1A/B (EU+Coolify proof) → disable Coolify telegram-bot (Option A) → smoke
- **Follow-up debt:** DEPLOY-SCOPE-BOT-OFF-RU-1 (pipeline can't redeploy prod bot on RU); DEPS-AUDIT-BUMP-1; voice input
- **AI completion impact:** Level-2 code is live & correct; production polling is single-poller via EU pending the owner disabling the accidental Coolify duplicate.
