create table if not exists public.admin_access (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  role text not null default 'admin' check (role in ('superadmin', 'admin', 'support', 'finance')),
  is_active boolean not null default true,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger admin_access_set_updated_at
  before update on public.admin_access
  for each row
  execute function public.set_updated_at();

alter table public.admin_access enable row level security;

grant select on public.admin_access to anon;
grant select, insert, update, delete on public.admin_access to authenticated;
grant select, insert, update, delete on public.admin_access to service_role;
