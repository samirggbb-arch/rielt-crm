alter table public.properties
  add column if not exists listing_category text not null default 'residential'
  check (listing_category in ('residential', 'rent', 'commercial'));

update public.properties
set listing_category = case
  when property_type = 'commercial' then 'commercial'
  else 'residential'
end
where listing_category = 'residential';

create index if not exists properties_user_listing_category_idx
  on public.properties (user_id, listing_category, created_at desc);

