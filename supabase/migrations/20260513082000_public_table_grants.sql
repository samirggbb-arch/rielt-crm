grant select on public.profiles to anon;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;
alter table public.profiles enable row level security;

grant select on public.clients to anon;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.clients to service_role;
alter table public.clients enable row level security;

grant select on public.properties to anon;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.properties to service_role;
alter table public.properties enable row level security;

grant select on public.property_photos to anon;
grant select, insert, update, delete on public.property_photos to authenticated;
grant select, insert, update, delete on public.property_photos to service_role;
alter table public.property_photos enable row level security;

grant select on public.deals to anon;
grant select, insert, update, delete on public.deals to authenticated;
grant select, insert, update, delete on public.deals to service_role;
alter table public.deals enable row level security;

grant select on public.tasks to anon;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.tasks to service_role;
alter table public.tasks enable row level security;

grant select on public.notifications to anon;
grant select, insert, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;
alter table public.notifications enable row level security;

grant select on public.api_keys to anon;
grant select, insert, update, delete on public.api_keys to authenticated;
grant select, insert, update, delete on public.api_keys to service_role;
alter table public.api_keys enable row level security;

grant select on public.user_settings to anon;
grant select, insert, update, delete on public.user_settings to authenticated;
grant select, insert, update, delete on public.user_settings to service_role;
alter table public.user_settings enable row level security;

grant select on public.team_members to anon;
grant select, insert, update, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.team_members to service_role;
alter table public.team_members enable row level security;

grant select on public.admin_access to anon;
grant select, insert, update, delete on public.admin_access to authenticated;
grant select, insert, update, delete on public.admin_access to service_role;
alter table public.admin_access enable row level security;

grant select on public.deal_tasks to anon;
grant select, insert, update, delete on public.deal_tasks to authenticated;
grant select, insert, update, delete on public.deal_tasks to service_role;
alter table public.deal_tasks enable row level security;

grant select on public.deal_activities to anon;
grant select, insert, update, delete on public.deal_activities to authenticated;
grant select, insert, update, delete on public.deal_activities to service_role;
alter table public.deal_activities enable row level security;

grant select on public.deal_showings to anon;
grant select, insert, update, delete on public.deal_showings to authenticated;
grant select, insert, update, delete on public.deal_showings to service_role;
alter table public.deal_showings enable row level security;

grant select on public.deal_documents to anon;
grant select, insert, update, delete on public.deal_documents to authenticated;
grant select, insert, update, delete on public.deal_documents to service_role;
alter table public.deal_documents enable row level security;

grant select on public.telegram_connections to anon;
grant select, insert, update, delete on public.telegram_connections to authenticated;
grant select, insert, update, delete on public.telegram_connections to service_role;
alter table public.telegram_connections enable row level security;

grant select on public.telegram_link_tokens to anon;
grant select, insert, update, delete on public.telegram_link_tokens to authenticated;
grant select, insert, update, delete on public.telegram_link_tokens to service_role;
alter table public.telegram_link_tokens enable row level security;

grant select on public.telegram_incoming_leads to anon;
grant select, insert, update, delete on public.telegram_incoming_leads to authenticated;
grant select, insert, update, delete on public.telegram_incoming_leads to service_role;
alter table public.telegram_incoming_leads enable row level security;

grant select on public.subscriptions to anon;
grant select, insert, update, delete on public.subscriptions to authenticated;
grant select, insert, update, delete on public.subscriptions to service_role;
alter table public.subscriptions enable row level security;

grant select on public.user_ai_usage to anon;
grant select, insert, update, delete on public.user_ai_usage to authenticated;
grant select, insert, update, delete on public.user_ai_usage to service_role;
alter table public.user_ai_usage enable row level security;

grant select on public.ai_call_logs to anon;
grant select, insert, update, delete on public.ai_call_logs to authenticated;
grant select, insert, update, delete on public.ai_call_logs to service_role;
alter table public.ai_call_logs enable row level security;
