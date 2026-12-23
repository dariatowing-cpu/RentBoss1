-- Append only verified public accessibility flags, not the entire amenities JSON.
-- Existing listing columns, row filters, ownership and grants remain unchanged.
begin;
set local search_path = public, pg_catalog;
do $migration$
declare
  original_sql text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='rentboss_public_listings'
      and column_name='accessibility_features'
  ) then
    select pg_get_viewdef('public.rentboss_public_listings'::regclass,true) into original_sql;
    execute format($view$
      create or replace view public.rentboss_public_listings as
      select visible.*,
        coalesce((
          select jsonb_object_agg(feature.key,feature.value)
          from jsonb_each(case when jsonb_typeof(p.rb_amenities)='object'
            then p.rb_amenities else '{}'::jsonb end) as feature
          where feature.key in (
            'accessibility_step_free_bedroom','accessibility_wide_bedroom_entrance',
            'accessibility_step_free_bathroom','accessibility_wide_bathroom_entrance',
            'accessibility_toilet_grab_bar','accessibility_shower_grab_bar',
            'accessibility_step_free_shower','accessibility_shower_bath_chair',
            'accessibility_hoist'
          ) and feature.value='true'::jsonb
        ),'{}'::jsonb) as accessibility_features
      from (%s) visible
      join public.properties p on p.id=visible.id
    $view$,regexp_replace(original_sql,';[[:space:]]*$',''));
  end if;
end $migration$;
notify pgrst,'reload schema';
commit;
