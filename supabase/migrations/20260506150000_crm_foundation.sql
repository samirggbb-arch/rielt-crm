create extension if not exists "pgcrypto";

create type public.client_status as enum ('Hot', 'Warm', 'Cold', 'Closed');
create type public.property_type as enum ('apartment', 'house', 'commercial', 'land');
create type public.property_status as enum ('draft', 'active', 'reserved', 'sold', 'archived');
create type public.deal_status as enum ('inquiry', 'viewing', 'offer', 'closed', 'cancelled');
create type public.task_status as enum ('open', 'in_progress', 'done', 'cancelled');
create type public.task_priority as enum ('low', 'medium', 'high');
create type public.notification_type as enum ('info', 'task', 'deal', 'system');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 100),
  email text not null unique,
  company_name text,
  phone text,
  currency text not null default 'RUB' check (currency in ('RUB', 'USD', 'AED')),
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 100),
  phone text not null,
  email text not null,
  status public.client_status not null default 'Warm',
  budget numeric(14,2),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  address text not null,
  property_type public.property_type not null,
  price numeric(14,2) not null check (price >= 0),
  area numeric(10,2),
  bedrooms int check (bedrooms >= 0),
  bathrooms int check (bathrooms >= 0),
  description text,
  status public.property_status not null default 'draft',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.property_photos (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  public_url text,
  sort_order int not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid references public.properties(id) on delete set null,
  amount numeric(14,2) not null check (amount >= 0),
  commission_percent numeric(5,2) check (commission_percent >= 0 and commission_percent <= 100),
  status public.deal_status not null default 'inquiry',
  expected_close_date date,
  closed_at timestamptz,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  title text not null,
  description text,
  status public.task_status not null default 'open',
  priority public.task_priority not null default 'medium',
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type public.notification_type not null default 'info',
  title text not null,
  body text,
  is_read boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  key_hash text not null,
  last_four text not null,
  created_at timestamptz not null default timezone('utc', now()),
  revoked_at timestamptz
);

create index clients_user_id_idx on public.clients (user_id, created_at desc);
create index clients_status_idx on public.clients (user_id, status);
create index properties_user_id_idx on public.properties (user_id, created_at desc);
create index deals_user_id_idx on public.deals (user_id, status, created_at desc);
create index tasks_user_id_idx on public.tasks (user_id, status, due_at);
create index notifications_user_id_idx on public.notifications (user_id, created_at desc);

create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger clients_set_updated_at before update on public.clients for each row execute function public.set_updated_at();
create trigger properties_set_updated_at before update on public.properties for each row execute function public.set_updated_at();
create trigger deals_set_updated_at before update on public.deals for each row execute function public.set_updated_at();
create trigger tasks_set_updated_at before update on public.tasks for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, company_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.email,
    nullif(new.raw_user_meta_data ->> 'company_name', '')
  )
  on conflict (id) do update
  set
    full_name = excluded.full_name,
    email = excluded.email,
    company_name = excluded.company_name,
    updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.properties enable row level security;
alter table public.property_photos enable row level security;
alter table public.deals enable row level security;
alter table public.tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.api_keys enable row level security;

grant select on public.profiles to anon;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

grant select on public.clients to anon;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.clients to service_role;

grant select on public.properties to anon;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.properties to service_role;

grant select on public.property_photos to anon;
grant select, insert, update, delete on public.property_photos to authenticated;
grant select, insert, update, delete on public.property_photos to service_role;

grant select on public.deals to anon;
grant select, insert, update, delete on public.deals to authenticated;
grant select, insert, update, delete on public.deals to service_role;

grant select on public.tasks to anon;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.tasks to service_role;

grant select on public.notifications to anon;
grant select, insert, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;

grant select on public.api_keys to anon;
grant select, insert, update, delete on public.api_keys to authenticated;
grant select, insert, update, delete on public.api_keys to service_role;

create policy "profiles_select_own" on public.profiles
for select to authenticated
using (id = auth.uid());

create policy "profiles_update_own" on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy "clients_all_own" on public.clients
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "properties_all_own" on public.properties
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "property_photos_all_own" on public.property_photos
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "deals_all_own" on public.deals
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "tasks_all_own" on public.tasks
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "notifications_all_own" on public.notifications
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "api_keys_all_own" on public.api_keys
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('property-photos', 'property-photos', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars_read_public" on storage.objects
for select to public
using (bucket_id = 'avatars');

create policy "avatars_write_own" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "avatars_update_own" on storage.objects
for update to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "avatars_delete_own" on storage.objects
for delete to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "property_photos_read_public" on storage.objects
for select to public
using (bucket_id = 'property-photos');

create policy "property_photos_write_own" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'property-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "property_photos_update_own" on storage.objects
for update to authenticated
using (
  bucket_id = 'property-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'property-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "property_photos_delete_own" on storage.objects
for delete to authenticated
using (
  bucket_id = 'property-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);
