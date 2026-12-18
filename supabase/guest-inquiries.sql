-- RentBoss1: standalone guest message installation.
-- Run in the RentBoss1 project's SQL Editor, not another Supabase project.
begin;

create schema if not exists rb_guest_private;
revoke all on schema rb_guest_private from public, anon, authenticated;

create table if not exists public.rb_guest_inquiries (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null,
  landlord_id uuid not null references auth.users(id) on delete cascade,
  property_name text not null,
  property_address text not null,
  property_description text,
  monthly_rent numeric,
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 150),
  guest_email text not null check (char_length(guest_email) <= 254 and guest_email ~ '^[^[:space:]@,;?&]+@[^[:space:]@,;?&]+[.][^[:space:]@,;?&]+$'),
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists rb_guest_inquiries_owner_time
  on public.rb_guest_inquiries(landlord_id, created_at desc, id desc);
create index if not exists rb_guest_inquiries_rate_limit
  on public.rb_guest_inquiries(property_id, guest_email, created_at desc);

create index if not exists rb_guest_inquiries_property_time
  on public.rb_guest_inquiries(property_id, created_at desc);
create index if not exists rb_guest_inquiries_email_time
  on public.rb_guest_inquiries(guest_email, created_at desc);

alter table public.rb_guest_inquiries enable row level security;
revoke all on public.rb_guest_inquiries from public, anon, authenticated;
grant insert(property_id, guest_name, guest_email, message)
  on public.rb_guest_inquiries to anon, authenticated;
grant select on public.rb_guest_inquiries to authenticated;

-- This trigger is not exposed as an API function. It resolves all ownership
-- and listing details on the server; anonymous callers cannot supply them.
create or replace function rb_guest_private.capture_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.guest_name := btrim(new.guest_name);
  new.guest_email := lower(btrim(new.guest_email));
  new.message := btrim(new.message);

  select p.landlord_id, p.property_name,
    concat_ws(', ', nullif(p.address,''), case when nullif(p.unit_number,'') is not null
      then 'Unit ' || p.unit_number end, nullif(p.city,''), nullif(p.state,'')),
    p.description, p.monthly_rent
  into new.landlord_id, new.property_name, new.property_address,
    new.property_description, new.monthly_rent
  from public.properties p
  join public.landlords l on l.id = p.landlord_id
  where p.id = new.property_id and p.status = 'available' and l.status = 'approved'
    and exists(select 1 from public.rentboss_public_listings v where v.id = p.id);
  if not found then
    raise exception 'This rental listing is no longer available.';
  end if;

  -- Throttle repeated submissions while retaining the existing inquiry table.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'listing:' || new.property_id::text, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'guest:' || new.guest_email, 0));
  if (select count(*) from public.rb_guest_inquiries i
      where i.property_id = new.property_id
        and i.created_at > now() - interval '10 minutes') >= 30
     or (select count(*) from public.rb_guest_inquiries i
      where i.guest_email = new.guest_email
        and i.created_at > now() - interval '1 hour') >= 12 then
    raise exception 'Too many recent messages. Please try again in a few minutes.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    new.property_id::text || ':' || new.guest_email, 0));
  if (select count(*) from public.rb_guest_inquiries i
      where i.property_id = new.property_id and i.guest_email = new.guest_email
        and i.created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'Too many recent messages. Please try again in a few minutes.';
  end if;

  new.id := gen_random_uuid();
  new.created_at := now();
  return new;
end
$$;
revoke all on function rb_guest_private.capture_listing() from public, anon, authenticated;
drop trigger if exists rb_guest_capture_listing on public.rb_guest_inquiries;
create trigger rb_guest_capture_listing before insert on public.rb_guest_inquiries
for each row execute function rb_guest_private.capture_listing();

drop policy if exists rb_guest_submit on public.rb_guest_inquiries;
create policy rb_guest_submit on public.rb_guest_inquiries
  for insert to anon, authenticated with check (landlord_id is not null);

drop policy if exists rb_guest_owner_read on public.rb_guest_inquiries;
create policy rb_guest_owner_read on public.rb_guest_inquiries
  for select to authenticated using (
    landlord_id = (select auth.uid())
    and exists(select 1 from public.landlords l where l.id = (select auth.uid()) and l.status = 'approved')
  );

notify pgrst, 'reload schema';
commit;

select 'RentBoss1 guest messages installed' as result,
  to_regclass('public.rb_guest_inquiries') as inquiry_table,
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.rb_guest_inquiries'::regclass) as rls_enabled,
  has_column_privilege('anon','public.rb_guest_inquiries','message','insert') as guest_can_send,
  not has_column_privilege('anon','public.rb_guest_inquiries','message','select') as guest_cannot_read,
  to_regprocedure('public.submit_rental_application(uuid,text,text,text,text,text,numeric,date,integer,text)') is not null as full_application_rpc;

