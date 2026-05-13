alter table public.deals
  add column if not exists title text,
  add column if not exists deal_type text not null default 'purchase'
    check (deal_type in ('purchase', 'sale', 'rent', 'commercial')),
  add column if not exists probability int not null default 25
    check (probability >= 0 and probability <= 100),
  add column if not exists lost_reason text;

update public.deals
set title = coalesce(title, 'Сделка #' || left(id::text, 8))
where title is null;

create table if not exists public.deal_tasks (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  due_date date,
  status text not null default 'open' check (status in ('open', 'done')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  created_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz
);

create table if not exists public.deal_activities (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.deal_showings (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  property_id uuid references public.properties(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  result text not null default 'planned' check (result in ('planned', 'liked', 'not_liked', 'thinking', 'offer')),
  notes text,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.deal_documents (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  file_url text,
  file_type text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists deal_tasks_deal_id_idx on public.deal_tasks (deal_id, created_at desc);
create index if not exists deal_activities_deal_id_idx on public.deal_activities (deal_id, created_at desc);
create index if not exists deal_showings_deal_id_idx on public.deal_showings (deal_id, scheduled_at desc);
create index if not exists deal_documents_deal_id_idx on public.deal_documents (deal_id, created_at desc);

alter table public.deal_tasks enable row level security;
alter table public.deal_activities enable row level security;
alter table public.deal_showings enable row level security;
alter table public.deal_documents enable row level security;

grant select on public.deal_tasks to anon;
grant select, insert, update, delete on public.deal_tasks to authenticated;
grant select, insert, update, delete on public.deal_tasks to service_role;

grant select on public.deal_activities to anon;
grant select, insert, update, delete on public.deal_activities to authenticated;
grant select, insert, update, delete on public.deal_activities to service_role;

grant select on public.deal_showings to anon;
grant select, insert, update, delete on public.deal_showings to authenticated;
grant select, insert, update, delete on public.deal_showings to service_role;

grant select on public.deal_documents to anon;
grant select, insert, update, delete on public.deal_documents to authenticated;
grant select, insert, update, delete on public.deal_documents to service_role;

create policy "deal_tasks_all_own" on public.deal_tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "deal_activities_all_own" on public.deal_activities
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "deal_showings_all_own" on public.deal_showings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "deal_documents_all_own" on public.deal_documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
