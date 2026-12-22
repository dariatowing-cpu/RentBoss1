-- Only run on a disposable PostgreSQL database, never on RentBoss1 production.
\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create table public.properties (id integer primary key, status text, rb_amenities jsonb);
create view public.rentboss_public_listings as
  select id from public.properties where status='available';
grant select on public.rentboss_public_listings to anon,authenticated;
insert into public.properties values
  (1,'available','{"smoking_policy":"none","private_info":"not public"}'),
  (2,'available','{"smoking_policy":"outside"}'),
  (3,'available','{"smoking_policy":"both"}'),
  (4,'unavailable','{"smoking_policy":"none"}'),
  (5,'available','{}');
\ir ../supabase/install-smoking-policy-view.sql
\ir ../supabase/install-smoking-policy-view.sql
set role anon;
do $$
begin
  if (select count(*) from public.rentboss_public_listings) <> 4 then
    raise exception 'Listing visibility changed';
  end if;
  if (select smoking_policy from public.rentboss_public_listings where id=1) is distinct from 'none'
    or (select smoking_policy from public.rentboss_public_listings where id=2) is distinct from 'outside'
    or (select smoking_policy from public.rentboss_public_listings where id=3) is not null
    or (select smoking_policy from public.rentboss_public_listings where id=5) is not null then
    raise exception 'Invalid policy projection';
  end if;
  if exists(select 1 from information_schema.columns where table_schema='public'
    and table_name='rentboss_public_listings' and column_name='rb_amenities') then
    raise exception 'Unnecessary amenities exposure';
  end if;
end $$;
reset role;
set role authenticated;
select smoking_policy from public.rentboss_public_listings order by id;
reset role;
