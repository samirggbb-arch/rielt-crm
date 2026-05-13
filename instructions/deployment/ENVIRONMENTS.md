# Environments

## Local Development

- Frontend: `http://127.0.0.1:3000`
- Backend: `http://127.0.0.1:5001`
- Purpose: local development and feature work.

## Staging

- Purpose: public test stand before production release.
- Supabase project ref: `ihqrsphquiomjljfvshj`
- Supabase URL: `https://ihqrsphquiomjljfvshj.supabase.co`
- Setup guide: `STAGING_SETUP.md`
- Database migrations applied:
  - `20260506150000_crm_foundation.sql`
  - `20260510120000_settings_module.sql`

## Production

- Not created yet.
- Create a separate Supabase project before production launch.

## Secret Storage

Do not store Supabase keys in this file.

- Frontend uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Backend uses `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- `SUPABASE_SERVICE_ROLE_KEY` must only be used on the backend/server.
