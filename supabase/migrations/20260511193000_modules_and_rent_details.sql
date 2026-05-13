alter table public.user_settings
add column if not exists app_modules jsonb not null default '{
  "dashboard": true,
  "deals": true,
  "clients": true,
  "properties": true,
  "calendar": true,
  "tasks": true,
  "reports": true,
  "integrations": true
}'::jsonb;

alter table public.deals
add column if not exists rent_details jsonb not null default '{}'::jsonb;
