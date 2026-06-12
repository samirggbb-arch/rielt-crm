# Local dev — Telegram bot + backend + frontend (LOCAL-DEV-TELEGRAM-ENV-1)

**Status:** 2026-06-12. Safe local development loop for Telegram bot / backend / frontend work
**without** deploying to staging and **without** touching the staging/prod runtime, tokens, or DB.

> **Goal:** stop testing small bot fixes via `commit → push → deploy → wait → test`. Run everything
> on `localhost` against a **separate dev Telegram bot** and a **local Postgres**.

---

## What this gives you / what is out of scope

**In scope (this version):**
- Backend on `localhost` (dev mode), frontend on the local Vite dev server, telegram-bot as a local
  `node` process (long-polling), against a **local Postgres**.
- A **separate dev Telegram bot token** (via @BotFather) — never the staging/prod token.
- A **local-config guard** that refuses to start the bot if a local run is pointed at a prod/staging
  backend (`comisio.ru`, `api.comisio.ru`, `staging.evometr.ru`), or the token is missing.
- Text-based Telegram flows (lead/note/showing/task/update + draft confirm).

**Out of scope (do NOT set up now):**
- **Mini App local tunnel** (ngrok / cloudflared) — explicitly out of scope.
- Local **webhook** mode (we use long-polling locally).
- Production/staging tokens, the production/staging API URL, the production/staging DB, the old RU
  runtime, or any prod/staging runtime container.

---

## Prerequisites

- Node.js (same major as the project), npm.
- A local **PostgreSQL** (native install or Docker — see “Local database” below).
- A **dev Telegram bot**: open @BotFather → `/newbot` → get a NEW token used **only** for local dev.
  - Do **not** reuse the staging/prod bot token. Two pollers on one token → `TELEGRAM_409`.

---

## One-time setup

1. **Install deps** (from the repo root — npm workspaces):
   ```bash
   npm install
   ```
2. **Copy the local env templates** (safe placeholders → real local `.env`, never committed):
   ```bash
   cp backend/.env.local.example      backend/.env
   cp frontend/.env.local.example     frontend/.env
   cp telegram-bot/.env.local.example telegram-bot/.env
   ```
3. **Fill in the local values:**
   - `backend/.env`: set `DATABASE_URL` to your **local** Postgres, a random `JWT_SECRET`
     (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), your
     `ADMIN_EMAILS`, and the **dev** `TELEGRAM_BOT_TOKEN` + a `TELEGRAM_BOT_SECRET`.
   - `telegram-bot/.env`: the **same** dev `TELEGRAM_BOT_TOKEN` + the **same** `TELEGRAM_BOT_SECRET`
     as the backend; keep `CRM_API_URL=http://127.0.0.1:5001/api`, `CRM_APP_URL=http://127.0.0.1:5173`,
     `APP_ENV=local`, `TELEGRAM_RUNTIME_LEASE=0`.
   - `frontend/.env`: keep `VITE_API_URL=http://127.0.0.1:5001/api`.

> The backend `TELEGRAM_BOT_SECRET` MUST equal the telegram-bot `TELEGRAM_BOT_SECRET` — the bot sends it
> as `x-telegram-bot-secret` on every `/telegram/bot/*` call.

---

## Local database

Use a **local** Postgres — never the prod/staging DB.

- **Option A — native Postgres:** create a db + user, then set `DATABASE_URL` in `backend/.env`, e.g.
  `postgresql://rielt_user:CHANGE_ME_local@127.0.0.1:5432/rielt_crm_local`.
- **Option B — Docker (Postgres only):**
  ```bash
  docker run --name rielt-pg-local -e POSTGRES_USER=rielt_user \
    -e POSTGRES_PASSWORD=CHANGE_ME_local -e POSTGRES_DB=rielt_crm_local \
    -p 5432:5432 -d postgres:16
  ```

Then apply migrations + generate the Prisma client **against the local DB**:
```bash
npm run db:generate --workspace backend     # prisma generate
npm run db:migrate  --workspace backend      # prisma migrate dev (creates/updates local schema)
```

> ⚠ **Never** point local backend/bot at the production database. Connecting to the **staging** DB for
> emergency debugging is possible but **dangerous and not the default** — only with an explicit, temporary
> `DATABASE_URL`, and never together with a live bot run.

---

## Startup order + commands

Start in this order (the bot needs the backend up to confirm `/api/health`):

**Backend** (terminal 1):
```bash
npm run dev:backend         # ts-node src/app.ts → http://127.0.0.1:5001
```
**Frontend** (terminal 2):
```bash
npm run dev:frontend        # vite → http://127.0.0.1:5173
```
**Telegram bot** (terminal 3):
```bash
npm --prefix telegram-bot run check:config   # optional: verify env BEFORE starting
npm run dev:bot                              # node src/bot.js (long-polling)
```

**Or all three at once** (root, uses `concurrently`):
```bash
npm run dev:all             # backend + frontend + bot
```

> `dev:all` starts the bot immediately alongside the backend — the bot’s first `/api/health` check may log
> one warning until the backend finishes booting; this is harmless.

---

## Verify the bot

1. Bot logs `getMe OK → @your_local_dev_bot` (only the **id/username** is logged, never the token).
2. The local-config guard logs nothing fatal (mode `local`, localhost URLs).
3. In Telegram, message your **dev** bot:
   1. `/start` → connect/intro reply.
   2. Send lead text (e.g. `Иван 89001234567 ищет 2к до 8 млн`).
   3. The bot returns a **draft** preview with confirm/cancel buttons.
   4. Tap **confirm**.
   5. Check the result in the **local** CRM (frontend at `http://127.0.0.1:5173`) / backend / admin.

---

## Lease behavior in local/dev

- The single-active-runtime lease (TELEGRAM-RUNTIME-LEASE-LOCK-1) is **disabled by default for local/dev**
  (`leaseEnabled()` returns `inspectRuntime().strict`, which is `false` for local). So local text testing
  does **not** require the backend lease endpoints and does not fight the staging lease.
- **Staging/prod keep the lease enabled by default** (strict runtime) — unchanged by this task.
- To exercise the lease locally on purpose, set `TELEGRAM_RUNTIME_LEASE=1` in `telegram-bot/.env` (the
  guard will print a warning) — it then needs the local backend lease endpoints + a local DB lease row.

> Local and staging use **different bot tokens**, so a local poller and the staging poller never collide
> on Telegram, and the staging DB lease is untouched by local runs.

---

## Local-config guard (safety)

`telegram-bot/src/localConfigGuard.js` runs at bot startup **before any backend contact**. In **local mode**
(`APP_ENV=local|development|dev`, or no `APP_ENV` and `NODE_ENV` not `production`):

| Condition | Result |
|---|---|
| `CRM_API_URL`/`CRM_APP_URL` host is `comisio.ru` / `api.comisio.ru` / `*.evometr.ru` | **FAIL** (refuse to start) — even with the override |
| `CRM_API_URL` not localhost (e.g. a LAN host) | **FAIL**, unless `ALLOW_REMOTE_CRM_IN_LOCAL=1` → then **WARN** |
| `CRM_APP_URL` not localhost (non-prod) | **WARN** |
| `TELEGRAM_BOT_TOKEN` missing | **FAIL** |
| `TELEGRAM_RUNTIME_LEASE` enabled | **WARN** |

For `APP_ENV=staging|prod` (or `NODE_ENV=production`) the local guard returns **ok** and defers to the strict
`runtimeGuard.js` (must run inside the managed Docker container) — that path is **unchanged**. The guard never
reads, logs, or returns the token value (presence only).

---

## Troubleshooting

- **`409 Conflict` / `TELEGRAM_409`** — another poller is using the same token. Either you started the bot
  twice, or you used the staging/prod token. Use the **dev** token; run only one local `npm run dev:bot`.
- **`runtime lease held` / lease errors locally** — the lease was enabled by accident. Set
  `TELEGRAM_RUNTIME_LEASE=0` (or unset) in `telegram-bot/.env`. Confirm `APP_ENV=local`.
- **`Refusing to start in local mode with unsafe config`** — `CRM_API_URL`/`CRM_APP_URL` point at a
  prod/staging host. Set them to `http://127.0.0.1:5001/api` / `http://127.0.0.1:5173`.
- **`API connection refused` / backend health failed** — the backend isn’t running yet. Start
  `npm run dev:backend` first (port 5001).
- **Database error / migrations missing** — local Postgres isn’t up or not migrated. Start Postgres, then
  `npm run db:migrate --workspace backend` (+ `npm run db:generate --workspace backend`).

---

## Quick reference

```bash
# one-time
npm install
cp backend/.env.local.example backend/.env
cp frontend/.env.local.example frontend/.env
cp telegram-bot/.env.local.example telegram-bot/.env
# (edit the three .env files: local DATABASE_URL, JWT_SECRET, DEV bot token+secret)
npm run db:generate --workspace backend
npm run db:migrate  --workspace backend

# run
npm run dev:all          # or: dev:backend / dev:frontend / dev:bot in 3 terminals
npm --prefix telegram-bot run check:config   # verify bot env without starting it
```
