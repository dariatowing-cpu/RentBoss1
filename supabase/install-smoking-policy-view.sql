-- Run first on an isolated staging database. Not applied to production.
-- Expose only the public smoking policy, not the amenities JSON object.
begin;
do $$
declare
  original_sql text;
begin
  if to_regclass('public.rentboss_public_listings') is null then
    raise exception 'Existing public listing view is required.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'rentboss_public_listings'
      and column_name = 'smoking_policy'
  ) then
    select pg_get_viewdef('public.rentboss_public_listings'::regclass,true)
      into original_sql;
    -- Preserve the existing projection, listing visibility, ownership and grants.
    execute format(
      $view$create or replace view public.rentboss_public_listings as
      select visible.*,
        case when p.rb_amenities->>'smoking_policy' in ('none','outside')
          then p.rb_amenities->>'smoking_policy' else null end as smoking_policy
      from (%s) visible
      join public.properties p on p.id=visible.id$view$,
      regexp_replace(original_sql, ';[[:space:]]*$', '')
    );
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
