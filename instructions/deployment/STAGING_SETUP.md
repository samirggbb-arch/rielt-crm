# Staging Setup

> **Legacy.** This describes the older Supabase + REG.RU/pm2 staging path. **Current** deploy is Coolify-driven:
> `dev` branch → `https://staging.evometr.ru` (RU VPS = backend/web/db; EU VPS = Telegram bot only), runtime uses
> Prisma + PostgreSQL (Supabase being phased out). See `AGENTS.md` → "Deploy model" and `ENVIRONMENTS.md` for the
> current branch/env discipline. Do **not** use `test.evometr.ru` for staging.

This project uses a separate Supabase project for the public test stand.

## Staging Supabase

- Project ref: `ihqrsphquiomjljfvshj`
- Project URL: `https://ihqrsphquiomjljfvshj.supabase.co`
- Applied migrations:
  - `20260506150000_crm_foundation.sql`
  - `20260510120000_settings_module.sql`

## Local Files

Keep current local development files as they are:

- `backend/.env`
- `frontend/.env`

Use staging values only for deployment or explicit staging checks:

- Backend template: `backend/.env.staging.example`
- Frontend production template: `frontend/.env.production.example`

Do not commit real keys.

## VPS Files

On the REG.RU server, create:

```text
backend/.env
frontend/.env.production
```

Backend:

```env
PORT=5001
HOST=127.0.0.1
FRONTEND_URL=https://test.your-domain.ru

SUPABASE_URL=https://ihqrsphquiomjljfvshj.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

Frontend:

```env
VITE_SUPABASE_URL=https://ihqrsphquiomjljfvshj.supabase.co
VITE_SUPABASE_ANON_KEY=...
```

## Deploy Flow

```bash
npm install
npm run build
pm2 restart rieltcrm-api
```

Nginx should serve `frontend/dist` and proxy `/api` to `http://127.0.0.1:5001`.

## Security Note

The `SUPABASE_SERVICE_ROLE_KEY` is server-only. Never put it in frontend files or public docs.
