create table if not exists public.avito_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  avito_user_id text not null,
  profile_name text,
  client_id text,
  client_secret text,
  access_token text,
  refresh_token text,
  token_expires_at timestamptz,
  feed_token text not null unique default gen_random_uuid()::text,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id)
);

create table if not exists public.avito_publications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  account_id uuid not null references public.avito_accounts(id) on delete cascade,
  external_item_id text,
  external_url text,
  sync_status text not null default 'draft' check (sync_status in ('draft', 'imported', 'feed_ready', 'published', 'failed', 'archived')),
  last_sync_at timestamptz,
  last_price_sync_at timestamptz,
  last_stats_sync_at timestamptz,
  published_at timestamptz,
  last_error text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (property_id, account_id)
);

create table if not exists public.avito_item_stats_daily (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  publication_id uuid not null references public.avito_publications(id) on delete cascade,
  stat_date date not null,
  views integer not null default 0,
  contacts integer not null default 0,
  favorites integer not null default 0,
  messages integer not null default 0,
  calls integer not null default 0,
  spend numeric(12,2) not null default 0,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (publication_id, stat_date)
);

create table if not exists public.avito_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid not null references public.avito_accounts(id) on delete cascade,
  publication_id uuid references public.avito_publications(id) on delete set null,
  property_id uuid references public.properties(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  avito_chat_id text not null unique,
  avito_user_id text,
  customer_name text,
  customer_phone text,
  customer_email text,
  last_message_text text,
  last_message_at timestamptz,
  unread_count integer not null default 0,
  is_spam boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.avito_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.avito_conversations(id) on delete cascade,
  external_message_id text not null unique,
  direction text not null check (direction in ('incoming', 'outgoing')),
  body text,
  sent_at timestamptz not null,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists avito_publications_user_property_idx on public.avito_publications (user_id, property_id);
create index if not exists avito_publications_external_item_idx on public.avito_publications (user_id, external_item_id);
create index if not exists avito_item_stats_daily_publication_idx on public.avito_item_stats_daily (publication_id, stat_date desc);
create index if not exists avito_conversations_user_property_idx on public.avito_conversations (user_id, property_id, last_message_at desc);
create index if not exists avito_conversations_client_idx on public.avito_conversations (client_id, last_message_at desc);
create index if not exists avito_messages_conversation_idx on public.avito_messages (conversation_id, sent_at desc);

create trigger avito_accounts_set_updated_at before update on public.avito_accounts for each row execute function public.set_updated_at();
create trigger avito_publications_set_updated_at before update on public.avito_publications for each row execute function public.set_updated_at();
create trigger avito_item_stats_daily_set_updated_at before update on public.avito_item_stats_daily for each row execute function public.set_updated_at();
create trigger avito_conversations_set_updated_at before update on public.avito_conversations for each row execute function public.set_updated_at();

grant select on public.avito_accounts to anon;
grant select, insert, update, delete on public.avito_accounts to authenticated;
grant select, insert, update, delete on public.avito_accounts to service_role;
alter table public.avito_accounts enable row level security;

grant select on public.avito_publications to anon;
grant select, insert, update, delete on public.avito_publications to authenticated;
grant select, insert, update, delete on public.avito_publications to service_role;
alter table public.avito_publications enable row level security;

grant select on public.avito_item_stats_daily to anon;
grant select, insert, update, delete on public.avito_item_stats_daily to authenticated;
grant select, insert, update, delete on public.avito_item_stats_daily to service_role;
alter table public.avito_item_stats_daily enable row level security;

grant select on public.avito_conversations to anon;
grant select, insert, update, delete on public.avito_conversations to authenticated;
grant select, insert, update, delete on public.avito_conversations to service_role;
alter table public.avito_conversations enable row level security;

grant select on public.avito_messages to anon;
grant select, insert, update, delete on public.avito_messages to authenticated;
grant select, insert, update, delete on public.avito_messages to service_role;
alter table public.avito_messages enable row level security;

drop policy if exists "avito_accounts_all_own" on public.avito_accounts;
create policy "avito_accounts_all_own" on public.avito_accounts
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "avito_publications_all_own" on public.avito_publications;
create policy "avito_publications_all_own" on public.avito_publications
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "avito_item_stats_daily_all_own" on public.avito_item_stats_daily;
create policy "avito_item_stats_daily_all_own" on public.avito_item_stats_daily
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "avito_conversations_all_own" on public.avito_conversations;
create policy "avito_conversations_all_own" on public.avito_conversations
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "avito_messages_all_own" on public.avito_messages;
create policy "avito_messages_all_own" on public.avito_messages
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());
