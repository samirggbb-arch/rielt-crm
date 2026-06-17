# Coolify EU bot management — runbook & topology plan (COOLIFY-EU-BOT-MANAGEMENT-1)

**Decision: ⚠️ PARTIAL — analysis COMPLETE & repo verified correctly scoped; all Coolify/host steps are OWNER-RUN
(no Coolify access, no SSH to EU 147.45.228.107 / RU from the agent).** **No repo change is warranted** — the
pipeline already does NOT deploy the bot (proof below). The incident is fully resolved by **Phase 3 (disable the RU
duplicate)**; the EU→Coolify migration (Phases 1–2,4–7) is the owner's convenience goal and must be a **gated
cutover that never runs two prod pollers at once.** Do not call this done until exactly one healthy poller +
@Comisio_bot smoke pass.

## Safety baseline (Phase 0)
- Branch `dev`. `main = origin/main = b432d34`. `dev = origin/dev = 31822e4` (3 verification/diagnosis docs ahead).
- **No repo code change. No container stopped/restarted. No token printed. Backend/DB/schema/auth/AI untouched.**

## Why the RU "telegram-bot" exists & restarts — repo proof (the key finding)
The repository **does not deploy a Telegram bot anywhere**:
- **`.github/workflows/deploy.yml`** (push→`main`): builds `rielt-crm:latest` (**backend/frontend app — no poller
  code**) and triggers Coolify deploy of **app UUID `lpijtp2qsv9y24ukbaps8rqo` = RU backend ONLY**. No bot.
- **`.github/workflows/telegram-bot-image.yml`**: **builds + pushes** `ghcr.io/…/comisio-telegram-bot:main` to GHCR
  and **explicitly does NOT deploy** ("Keeping build and deploy separate is deliberate: a single poller per token
  must stay operator-gated").
- **`docker-compose.yml`**: only `app` + `postgres`. **No telegram-bot service.**
→ Therefore the "Coolify/RU telegram-bot" is a **separately, manually-created Coolify resource** (a Coolify app
pointing at `telegram-bot/` or the GHCR bot image) with Coolify's **native auto-deploy on `main`** — created
outside the repo's pipelines. **The fix lives in the Coolify UI, not in the repo.** (Cross-ref the runtime root
cause: `qa/telegram-ai-level2-prod-bot-runtime-fix-1.md` — RU can't reach Telegram → `getMe` timeout → lease
degrades to `telegram-bot:prod:unknown` → crash loop; never polls → EU unaffected.)

## Target architecture
- **RU/Coolify:** backend (`lpijtp2…`) + staging API (`n4gyjvsch70…`) + frontend/db ONLY. **No prod Telegram
  poller; no `TELEGRAM_BOT_TOKEN` on any RU bot resource; no auto-deploy of a bot on RU.**
- **EU (147.45.228.107):** exactly **one** prod poller, health on `127.0.0.1:3002`, lease
  `telegram-bot:prod:Comisio_bot`, no 409, no timeout — managed via Coolify (EU server registered).

## Phase 0 — OWNER-RUN baseline (change nothing)
```
# EU host (read-only):
ssh root@147.45.228.107
docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}\t{{.Ports}}'
docker logs --since 5m comisio-telegram-bot-prod 2>&1 | grep -iE "lease|polling|409|conflict|getMe|UND_ERR|health" | tail -80
curl -sS http://127.0.0.1:3002/health | jq '.status,.pollingActive,.lease.acquired,.lease.leaseKey,.gitSha' 2>/dev/null || curl -sS http://127.0.0.1:3002/health
# RU/Coolify telegram-bot resource: note status, restart count, AUTO-DEPLOY on/off, and env KEY PRESENCE only
#   (TELEGRAM_BOT_TOKEN / BOT_HEALTH_PORT / CRM_API_URL / NODE_ENV) — never print values.
```
> Expected: EU `comisio-telegram-bot-prod` Running, `/health` ok + `pollingActive:true` + lease
> `telegram-bot:prod:Comisio_bot`, **no 409 / no UND_ERR**; RU bot Running(unknown)/restarting, token PRESENT
> (the problem), `BOT_HEALTH_PORT` ABSENT. **Confirm EU is the active healthy poller before touching anything.**

## Phase 1 — Register the EU server in Coolify (owner UI)
If EU is already a Coolify server → note its name, confirm Docker connectivity, **do NOT import/stop existing
containers**. If not:
1. Coolify → **Servers → Add Server**. 2. Name: `eu-telegram-runtime` (host `ams-1-vm-3rua`). 3. IP `147.45.228.107`,
user `root`. 4. Install the Coolify agent / add the SSH key per Coolify's flow. 5. **Verify connection** (green).
6. **Do NOT import or stop the existing `comisio-telegram-bot-prod` docker container.** 7. **Do NOT deploy a bot yet.**

## Phase 2 — Create the EU Coolify bot service WITHOUT a second poller (owner UI)
Create a new Coolify application on the **EU server**:
- Name `comisio-telegram-bot-prod-eu`; source = the **GHCR image** `ghcr.io/samirggbb-arch/comisio-telegram-bot:main`
  (built by `telegram-bot-image.yml`) **or** the repo `telegram-bot/Dockerfile` on `main`.
- **Auto-deploy: OFF** (manual deploy — preserves the deliberate operator-gating; prevents every `main` push from
  restarting the prod poller).
- Env: `BOT_RUNTIME_ENV=prod`, `NODE_ENV=production`, `CRM_API_URL=https://comisio.ru/api` (match the existing EU
  container's value), `BOT_HEALTH_PORT=3002`, plus any Redis/lease/backend env the current EU container uses.
- **`TELEGRAM_BOT_TOKEN`: do NOT add yet** (so this service cannot poll prod before cutover). Map the health port
  to `127.0.0.1:3002` only AFTER the old EU container is stopped (port clash otherwise).
- **Do NOT start it** (keep it created-but-stopped, no token).
> A token-less, stopped service cannot poll → zero double-poller risk. State to confirm: created ✔, stopped ✔,
> token ABSENT ✔, auto-deploy OFF ✔, health 3002 configured ✔.

## Phase 3 — Disable the accidental RU telegram-bot (owner UI) — RESOLVES THE INCIDENT
This is the only step needed to end the crash-loop / duplicate risk; safe to do as soon as EU is confirmed healthy
(Phase 0). In the Coolify **RU telegram-bot resource** (NOT the backend app `lpijtp2…`):
1. **Stop** the service. 2. **Disable auto-deploy** ("deploy on push" OFF). 3. **Remove `TELEGRAM_BOT_TOKEN`** (or
set empty) so it can never poll prod even if started. 4. Leave the **backend/frontend/db untouched.** 5. Do NOT
delete the resource unless you want to (optional, after this works).
> Verify: RU bot stopped, no prod token, auto-deploy off, restart loop gone, future `main` pushes don't start it.
> (The repo pipelines never started it; this removes the manually-configured Coolify auto-deploy that did.)

## Phase 4 — Cutover plan (owner approval REQUIRED before executing)
Pre-conditions: Phase 3 done (RU can't poll) · Phase 2 EU Coolify service ready-but-stopped-and-tokenless · EU
**Docker** bot proven the current sole poller (getMe OK, lease `:Comisio_bot`, no 409). Sequence (single-poller
handoff):
1. `docker stop comisio-telegram-bot-prod` (old EU Docker bot) — now ZERO pollers briefly.
2. Confirm lease released / wait for TTL. **Do NOT clear the lease manually** unless the holder is proven dead AND
   you approve (clearing while a holder lives risks a double-poll).
3. Add `TELEGRAM_BOT_TOKEN` to the EU **Coolify** bot service.
4. **Deploy/Start** the EU Coolify bot service.
5. Verify (Phase 6) — getMe OK, lease `:Comisio_bot`, health 3002, polling active, no 409, no timeout.
6. Keep the old EU Docker bot **stopped + `--restart=no`** so it cannot auto-return.
> NEVER have old-EU-Docker AND new-EU-Coolify polling with the token at the same time. If step 5 fails → stop the
> Coolify bot, restart the old Docker bot (`docker start comisio-telegram-bot-prod`), confirm single poller, report.

## Phase 5 — Execute cutover (only after explicit owner approval) — owner-run, agent cannot.

## Phase 6 — Post-cutover verification (owner-run; required before "done")
- EU Coolify bot: `curl -sS http://127.0.0.1:3002/health` → ok; logs: `getMe OK → @Comisio_bot`,
  `runtime lease acquired: telegram-bot:prod:Comisio_bot`, polling active, **no 409 / no UND_ERR_CONNECT_TIMEOUT**.
- Old EU Docker bot: stopped, `--restart=no`. RU bot: stopped, no token, auto-deploy off.
- Backend: `comisio.ru/api/health` & `www…/api/health` → 200 (already ✅, untouched). Prisma `migrate status` → up to
  date (read-only).

## Phase 7 — Telegram smoke (@Comisio_bot, test account; preview-first, confirm only test data)
1. «ну там клиент вроде что-то хотел» → clarification only, **no draft/write**.
2. «Тимур Закиров +7 917 300 30 03 хочет снять 2к до 90к на Чистопольской. Завтра в 18:00 позвони ему.» →
   «Я нашёл несколько действий…» + lead/existing-client draft + task draft; **no write before ✅**.

## Phase 8 — Deploy pipeline hardening — **NO REPO CHANGE NEEDED (verified)**
`deploy.yml` deploys only the backend app UUID `lpijtp2…` (no bot); `telegram-bot-image.yml` builds-but-never-
deploys (operator-gated). `docker-compose.yml` has no bot service. So the repo is already correctly scoped — the RU
bot was a manually-added Coolify resource (disabled in Phase 3). **No change to `deploy.yml`/workflows is proposed.**
Observation (non-blocking follow-up, NOT changed here): `deploy.yml`'s fallback `COOLIFY_URL` default is the
DEPRECATED `217.18.60.125:8000` — harmless if the `COOLIFY_URL` secret is set; worth correcting in a separate infra
task. Recommended future state: EU Coolify bot = **manual deploy** (or a one-container "stop-then-start" redeploy),
never blind auto-deploy, to keep the single-poller invariant operator-gated.

## Remaining debt
- VOICE-INPUT-INTEGRATION-1 · DEPS-AUDIT-BUMP-1 (Quality red = pre-existing `npm audit`) · AI-PROPERTY-MATCHING-1 ·
  AI-PERSISTENT-CONTEXT-MEMORY-1 · (infra) fix `deploy.yml` deprecated COOLIFY_URL fallback.

## Notion update payload
- **Checklist item:** COOLIFY-EU-BOT-MANAGEMENT-1 — scope Telegram bot to EU runtime, disable RU duplicate
- **Roadmap task:** Telegram AI Operator → infra → Coolify EU bot management
- **Status:** ⚠️ PARTIAL — analysis done, repo verified clean; Coolify/host cutover is owner-run
- **Commit:** docs runbook on dev (see report); main b432d34 untouched
- **Result:** Repo proven to NOT deploy the bot (deploy.yml = backend-only; bot-image.yml = build-only; compose has no bot). RU telegram-bot is a manually-added Coolify resource → disable in UI (Phase 3) resolves the incident. EU→Coolify migration = gated single-poller cutover (Phases 1-2,4-7). No code change.
- **Evidence:** this doc + deploy.yml/telegram-bot-image.yml/docker-compose.yml; `telegram-ai-level2-prod-bot-runtime-fix-1.md`
- **Next Action:** owner runs Phase 0 (confirm EU healthy) → Phase 3 (disable RU bot) → optional gated EU Coolify cutover
- **Follow-up debt:** VOICE-INPUT-INTEGRATION-1; DEPS-AUDIT-BUMP-1; deploy.yml deprecated COOLIFY_URL fallback
- **AI completion impact:** Path to a single Coolify-managed EU prod poller is documented; incident resolvable now by disabling the RU duplicate.
