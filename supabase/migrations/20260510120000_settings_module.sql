alter table public.api_keys
add column if not exists name text not null default 'Production';

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  notification_prefs jsonb not null default '{
    "emailNewDeal": true,
    "emailDealComment": true,
    "emailWeeklyDigest": false,
    "pushShowings": true,
    "pushHotClient": true,
    "smsLogin": true,
    "telegramLogin": false
  }'::jsonb,
  plan jsonb not null default '{
    "name": "Pro",
    "price_monthly": 9900,
    "currency": "RUB",
    "active_until": "2025-06-10",
    "card_last_four": "4832",
    "limits": { "agents": 3, "clients": 2000, "properties": 100, "storageGb": 5 },
    "storage_used_gb": 1.9
  }'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 100),
  email text not null,
  role text not null default 'agent' check (role in ('owner', 'admin', 'agent')),
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists team_members_user_id_idx on public.team_members (user_id, created_at);

drop trigger if exists user_settings_set_updated_at on public.user_settings;
create trigger user_settings_set_updated_at before update on public.user_settings for each row execute function public.set_updated_at();

drop trigger if exists team_members_set_updated_at on public.team_members;
create trigger team_members_set_updated_at before update on public.team_members for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;
alter table public.team_members enable row level security;

grant select on public.user_settings to anon;
grant select, insert, update, delete on public.user_settings to authenticated;
grant select, insert, update, delete on public.user_settings to service_role;

grant select on public.team_members to anon;
grant select, insert, update, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.team_members to service_role;

drop policy if exists "user_settings_all_own" on public.user_settings;
create policy "user_settings_all_own" on public.user_settings
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "team_members_all_own" on public.team_members;
create policy "team_members_all_own" on public.team_members
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create or replace function public.ensure_profile_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.team_members (user_id, full_name, email, role, avatar_url)
  values (new.id, new.full_name, new.email, 'owner', new.avatar_url)
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_profile_created_settings on public.profiles;
create trigger on_profile_created_settings
after insert on public.profiles
for each row execute procedure public.ensure_profile_settings();

insert into public.user_settings (user_id)
select id from public.profiles
on conflict (user_id) do nothing;

insert into public.team_members (user_id, full_name, email, role, avatar_url)
select id, full_name, email, 'owner', avatar_url
from public.profiles
where not exists (
  select 1 from public.team_members where team_members.user_id = profiles.id and team_members.role = 'owner'
);
