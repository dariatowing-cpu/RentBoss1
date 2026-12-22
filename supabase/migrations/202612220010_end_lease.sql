-- RentBoss1: record the end of a fully signed lease without altering the signed contract.
-- Install on an isolated database first. This migration never ends an existing tenancy.
begin;
create table if not exists public.rb_lease_endings (
  lease_source text not null check (lease_source in ('draft','ny')),
  lease_id uuid not null,
  landlord_id uuid not null,
  tenant_id uuid,
  property_id uuid not null,
  effective_on date not null,
  recorded_at timestamptz not null default now(),
  primary key (lease_source,lease_id)
);
alter table public.rb_lease_endings enable row level security;
revoke all on public.rb_lease_endings from public, anon, authenticated;
grant select on public.rb_lease_endings to authenticated;
create policy "Lease participants read ending history" on public.rb_lease_endings
for select to authenticated using (auth.uid()=landlord_id or auth.uid()=tenant_id);
create index rb_lease_endings_landlord_idx on public.rb_lease_endings(landlord_id);
create index rb_lease_endings_tenant_idx on public.rb_lease_endings(tenant_id);

-- Existing records of an active or issued tenancy keep a property from being relisted.
-- Dates alone never imply that a tenant has vacated.
create or replace function private.rb_property_has_open_lease(p_property uuid,p_owner uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.lease_drafts l
    where l.property_id=p_property and l.landlord_id=p_owner
      and (l.status in ('landlord_signed','sent','signed','completed')
           or (l.status<>'cancelled' and (l.landlord_signed_at is not null or l.tenant_signed_at is not null)))
      and not exists(select 1 from public.rb_lease_endings e where e.lease_source='draft' and e.lease_id=l.id)
  ) or exists (
    select 1 from public.lease_agreements l
    where l.property_id=p_property and l.landlord_id=p_owner
      and (l.status in ('sent','tenant_signed','completed')
           or (l.status<>'cancelled' and (l.landlord_signed_at is not null or l.tenant_signed_at is not null)))
      and not exists(select 1 from public.rb_lease_endings e where e.lease_source='ny' and e.lease_id=l.id)
  ) or exists (
    select 1 from public.tenants t
    where t.property_id=p_property and t.landlord_id=p_owner and coalesce(t.status,'active') not in ('ended','inactive','former')
  ) or exists (
    select 1 from rb_inbox_private.leases l join public.rb_requests r on r.id=l.request_id
    where r.owner_id=p_owner and r.property_code=p_property::text
  ) or exists (
    select 1 from rb_lease_private.executions l
    where l.landlord=p_owner and (
      exists(select 1 from public.rb_requests r where r.owner_id=p_owner and r.property_code=p_property::text and l.ref='rb_requests:'||r.id::text)
      or exists(select 1 from public.applications a where a.landlord_id=p_owner and a.property_id=p_property and l.ref='applications:'||a.id::text)
      -- Unknown reference types are treated conservatively, rather than releasing a potentially occupied unit.
      or not (exists(select 1 from public.rb_requests r where r.owner_id=p_owner and l.ref='rb_requests:'||r.id::text)
           or exists(select 1 from public.applications a where a.landlord_id=p_owner and l.ref='applications:'||a.id::text))
    )
  )
$$;
revoke all on function private.rb_property_has_open_lease(uuid,uuid) from public, anon, authenticated;

create or replace function private.rb_end_lease(p_source text,p_lease_id uuid,p_effective_on date,p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  me uuid := auth.uid();
  prop uuid;
  tenant uuid;
  start_on date;
  prop_status text;
  release_property boolean;
  today date := (now() at time zone 'America/New_York')::date;
begin
  if me is null or not exists(select 1 from public.landlords where id=me and status='approved') then
    raise insufficient_privilege;
  end if;
  if p_confirmed is distinct from true or p_effective_on is null or p_effective_on>today then
    raise exception 'Confirm the tenancy has lawfully ended and possession is returned; future end dates are not supported.';
  end if;
  if p_source='draft' then
    select property_id,tenant_id,lease_start into prop,tenant,start_on from public.lease_drafts
      where id=p_lease_id and landlord_id=me and status in ('signed','completed')
        and tenant_signed_at is not null and landlord_signed_at is not null
        and nullif(btrim(tenant_signature),'') is not null and nullif(btrim(landlord_signature),'') is not null
      for update;
  elsif p_source='ny' then
    select property_id,tenant_user_id,lease_start into prop,tenant,start_on from public.lease_agreements
      where id=p_lease_id and landlord_id=me and status='completed'
        and tenant_signed_at is not null and landlord_signed_at is not null
        and nullif(btrim(tenant_signature),'') is not null and nullif(btrim(landlord_signature),'') is not null
      for update;
  else
    raise exception 'Unknown lease type';
  end if;
  if prop is null then raise exception 'Fully signed lease or linked property unavailable'; end if;
  if start_on is not null and p_effective_on<start_on then raise exception 'End date is before the lease start date'; end if;
  select status into prop_status from public.properties where id=prop and landlord_id=me for update;
  if not found then raise exception 'Property unavailable'; end if;
  if exists(select 1 from public.rb_lease_endings where lease_source=p_source and lease_id=p_lease_id) then
    raise exception 'This lease has already ended';
  end if;
  insert into public.rb_lease_endings(lease_source,lease_id,landlord_id,tenant_id,property_id,effective_on)
    values(p_source,p_lease_id,me,tenant,prop,p_effective_on);
  release_property := not private.rb_property_has_open_lease(prop,me)
    and coalesce(prop_status,'') in ('available','occupied','rented','reserved','leased');
  if release_property then
    update public.properties set status='available',available_from=p_effective_on where id=prop and landlord_id=me;
  end if;
  return jsonb_build_object('lease_id',p_lease_id,'property_id',prop,'property_available',release_property,'effective_on',p_effective_on);
end
$$;
revoke all on function private.rb_end_lease(text,uuid,date,boolean) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.rb_end_lease(text,uuid,date,boolean) to authenticated;
create or replace function public.rb_end_lease(p_source text,p_lease_id uuid,p_effective_on date,p_confirmed boolean)
returns jsonb language sql security invoker set search_path=''
as $$ select private.rb_end_lease(p_source,p_lease_id,p_effective_on,p_confirmed) $$;
revoke all on function public.rb_end_lease(text,uuid,date,boolean) from public,anon;
grant execute on function public.rb_end_lease(text,uuid,date,boolean) to authenticated;

-- A fully executed new lease removes the property from the public available listing.
-- Serialize this update against ending another lease on the same property.
create or replace function private.rb_mark_property_rented()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.property_id is not null and new.status in ('signed','completed')
     and new.tenant_signed_at is not null and new.landlord_signed_at is not null
     and nullif(btrim(new.tenant_signature),'') is not null and nullif(btrim(new.landlord_signature),'') is not null
     and (tg_op='INSERT' or old.tenant_signed_at is null or old.landlord_signed_at is null) then
    update public.properties set status='rented' where id=new.property_id and landlord_id=new.landlord_id;
  end if;
  return new;
end
$$;
revoke all on function private.rb_mark_property_rented() from public, anon, authenticated;
create trigger rb_mark_property_rented_draft after insert or update on public.lease_drafts
for each row execute function private.rb_mark_property_rented();
create trigger rb_mark_property_rented_agreement after insert or update on public.lease_agreements
for each row execute function private.rb_mark_property_rented();
notify pgrst,'reload schema';
commit;
