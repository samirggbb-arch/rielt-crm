-- OAuth state table for CSRF protection during Avito OAuth flow
create table if not exists public.avito_oauth_states (
  state       text        primary key,
  user_id     uuid        not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default timezone('utc', now())
);

grant select, insert, delete on public.avito_oauth_states to service_role;

-- Remove per-user credentials — they move to server .env (AVITO_CLIENT_ID / AVITO_CLIENT_SECRET)
alter table public.avito_accounts drop column if exists client_id;
alter table public.avito_accounts drop column if exists client_secret;
