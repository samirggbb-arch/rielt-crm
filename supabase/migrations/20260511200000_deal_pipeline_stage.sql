alter table public.deals
add column if not exists pipeline_stage text not null default 'inquiry'
  check (pipeline_stage in (
    'inquiry', 'viewing', 'offer', 'closed', 'cancelled',
    'new_lead', 'call', 'thinking', 'documents', 'contract', 'move_in', 'rejected'
  ));

update public.deals
set pipeline_stage = case
  when deal_type = 'rent' and status::text = 'inquiry' then 'new_lead'
  when deal_type = 'rent' and status::text = 'viewing' then 'viewing'
  when deal_type = 'rent' and status::text = 'offer' then 'documents'
  when deal_type = 'rent' and status::text = 'closed' then 'move_in'
  when deal_type = 'rent' and status::text = 'cancelled' then 'rejected'
  else status::text
end
where pipeline_stage in ('inquiry', 'viewing', 'offer', 'closed', 'cancelled');
