alter table public.deal_showings
  add column if not exists reminder_sent boolean not null default false,
  add column if not exists post_showing_prompt_sent boolean not null default false;

alter table public.deals
  add column if not exists follow_up_sent_at timestamptz;

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'starter' check (plan in ('starter', 'pro', 'pro_ai')),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  period date not null default date_trunc('month', now())::date,
  parsing_count integer not null default 0,
  autoresponse_count integer not null default 0,
  voice_minutes numeric(8,2) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, period)
);

create table if not exists public.ai_call_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,
  model text not null,
  tokens_used integer not null default 0,
  duration_ms integer not null default 0,
  success boolean not null default true,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists deal_showings_reminder_idx
  on public.deal_showings (scheduled_at)
  where reminder_sent = false;

create index if not exists deal_showings_post_prompt_idx
  on public.deal_showings (scheduled_at)
  where post_showing_prompt_sent = false;

create index if not exists deals_follow_up_idx
  on public.deals (pipeline_stage, updated_at)
  where pipeline_stage = 'thinking';

create index if not exists ai_call_logs_user_created_idx
  on public.ai_call_logs (user_id, created_at desc);

alter table public.user_ai_usage enable row level security;
alter table public.ai_call_logs enable row level security;
alter table public.subscriptions enable row level security;

grant select on public.subscriptions to anon;
grant select, insert, update, delete on public.subscriptions to authenticated;
grant select, insert, update, delete on public.subscriptions to service_role;

grant select on public.user_ai_usage to anon;
grant select, insert, update, delete on public.user_ai_usage to authenticated;
grant select, insert, update, delete on public.user_ai_usage to service_role;

grant select on public.ai_call_logs to anon;
grant select, insert, update, delete on public.ai_call_logs to authenticated;
grant select, insert, update, delete on public.ai_call_logs to service_role;

drop policy if exists "Users can read own subscription" on public.subscriptions;
create policy "Users can read own subscription"
  on public.subscriptions for select
  using (auth.uid() = user_id);

drop policy if exists "Users can read own ai usage" on public.user_ai_usage;
create policy "Users can read own ai usage"
  on public.user_ai_usage for select
  using (auth.uid() = user_id);

drop policy if exists "Users can read own ai call logs" on public.ai_call_logs;
create policy "Users can read own ai call logs"
  on public.ai_call_logs for select
  using (auth.uid() = user_id);

create or replace function public.increment_ai_usage(
  p_user_id uuid,
  p_period date,
  p_type text,
  p_amount numeric
) returns void as $$
begin
  if p_type not in ('parsing_count', 'autoresponse_count', 'voice_minutes') then
    raise exception 'Unsupported AI usage type: %', p_type;
  end if;

  insert into public.user_ai_usage (user_id, period)
  values (p_user_id, p_period)
  on conflict (user_id, period) do nothing;

  execute format(
    'update public.user_ai_usage set %I = %I + $1, updated_at = now() where user_id = $2 and period = $3',
    p_type,
    p_type
  ) using p_amount, p_user_id, p_period;
end;
$$ language plpgsql security definer;
