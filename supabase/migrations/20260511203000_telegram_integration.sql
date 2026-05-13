create table if not exists public.telegram_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  chat_id text not null unique,
  username text,
  first_name text,
  last_name text,
  is_active boolean not null default true,
  linked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id)
);

create table if not exists public.telegram_link_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.telegram_incoming_leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  chat_id text not null,
  client_id uuid references public.clients(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists telegram_connections_user_idx on public.telegram_connections(user_id);
create index if not exists telegram_connections_chat_idx on public.telegram_connections(chat_id);
create index if not exists telegram_link_tokens_token_idx on public.telegram_link_tokens(token);
create index if not exists telegram_link_tokens_user_idx on public.telegram_link_tokens(user_id);
create index if not exists telegram_incoming_leads_user_idx on public.telegram_incoming_leads(user_id);

alter table public.telegram_connections enable row level security;
alter table public.telegram_link_tokens enable row level security;
alter table public.telegram_incoming_leads enable row level security;

grant select on public.telegram_connections to anon;
grant select, insert, update, delete on public.telegram_connections to authenticated;
grant select, insert, update, delete on public.telegram_connections to service_role;

grant select on public.telegram_link_tokens to anon;
grant select, insert, update, delete on public.telegram_link_tokens to authenticated;
grant select, insert, update, delete on public.telegram_link_tokens to service_role;

grant select on public.telegram_incoming_leads to anon;
grant select, insert, update, delete on public.telegram_incoming_leads to authenticated;
grant select, insert, update, delete on public.telegram_incoming_leads to service_role;

drop policy if exists "Users can read own telegram connections" on public.telegram_connections;
create policy "Users can read own telegram connections"
  on public.telegram_connections for select
  using (auth.uid() = user_id);

drop policy if exists "Users can update own telegram connections" on public.telegram_connections;
create policy "Users can update own telegram connections"
  on public.telegram_connections for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can read own telegram tokens" on public.telegram_link_tokens;
create policy "Users can read own telegram tokens"
  on public.telegram_link_tokens for select
  using (auth.uid() = user_id);

drop policy if exists "Users can read own telegram leads" on public.telegram_incoming_leads;
create policy "Users can read own telegram leads"
  on public.telegram_incoming_leads for select
  using (auth.uid() = user_id);
