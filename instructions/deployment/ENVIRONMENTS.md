# Environments

> Current source of truth for service topology and deploy rules: `AGENTS.md` → "Current architecture" + "Deploy model".
> The Supabase notes below are **legacy** (being phased out; runtime uses Prisma + PostgreSQL).

## Branch → environment discipline

- **`dev` branch** → Coolify auto-deploy → **staging** (`https://staging.evometr.ru`).
- **`main` branch** → Coolify auto-deploy → **production** (`https://comisio.ru`). Production is live.
- `main`/prod is intentionally **behind `dev`**; promote to prod only after explicit owner approval. Never force-push `main`.
- Do **not** use `test.evometr.ru` for staging — staging is `staging.evometr.ru`.

## VPS split

- **Russian VPS** — backend / web / DB runtime only (staging from `dev`, prod from `main`).
- **EU VPS (Amsterdam)** — Telegram bot runtimes only:
  - staging: `comisio-telegram-bot-staging`, health `127.0.0.1:3001/health`, → `https://staging.evometr.ru/api`
  - prod: `comisio-telegram-bot-prod`, health `127.0.0.1:3002/health`, → `https://comisio.ru/api`
  - separate Telegram tokens per env — never reuse staging token/env for prod.
- **EU AI Gateway (Amsterdam)** — proxies text AI to Anthropic (see `AGENTS.md` → "EU AI Gateway").

## Local Development

- Frontend: `http://127.0.0.1:3000`
- Backend: `http://127.0.0.1:5001`
- Purpose: local development and feature work.

## Legacy: Staging Supabase (being phased out)

- Supabase project ref: `ihqrsphquiomjljfvshj`
- Supabase URL: `https://ihqrsphquiomjljfvshj.supabase.co`
- Historical setup guide: `STAGING_SETUP.md`

## Secret Storage

Do not store any secrets, API keys, or full DB passwords in docs.

- Real provider keys (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, etc.) live in env only — never in the DB or these docs.
- `SUPABASE_SERVICE_ROLE_KEY` (legacy) must only be used on the backend/server, never in frontend files or public docs.
