-- RentBoss1: property amenities. Run in the RentBoss1 SQL Editor.
begin;

alter table public.properties
  add column if not exists rb_amenities jsonb not null default '{}'::jsonb,
  add column if not exists air_conditioning boolean,
  add column if not exists heating_type text;

-- Preserve the existing public listing's columns, filters, grants and
-- security options. Append only missing, intentionally public amenities.
do $$
declare
  original_sql text;
  extra_columns text;
begin
  select pg_get_viewdef('public.rentboss_public_listings'::regclass, true)
    into original_sql;

  select string_agg(format('p.%I', c.col), ', ' order by c.ord)
    into extra_columns
  from unnest(array['air_conditioning','heating_type','rb_amenities'])
    with ordinality as c(col, ord)
  where not exists (
    select 1 from information_schema.columns v
    where v.table_schema = 'public'
      and v.table_name = 'rentboss_public_listings'
      and v.column_name = c.col
  );

  if extra_columns is not null then
    execute format(
      'create or replace view public.rentboss_public_listings as
       select visible.*, %s
       from (%s) visible
       join public.properties p on p.id = visible.id',
      extra_columns, regexp_replace(original_sql, ';[[:space:]]*$', '')
    );
  end if;
end $$;

notify pgrst, 'reload schema';
commit;

select 'RentBoss1 property amenities installed' as result,
  count(*) as available_properties
from public.rentboss_public_listings;
