-- Role-scoped service contacts and tenant maintenance (no payment or booking).
begin;
create schema rb_services_private;
revoke all on schema rb_services_private from public,anon,authenticated;
grant usage on schema rb_services_private to authenticated;
create function rb_services_private.tenant_properties()
returns table(id uuid, landlord_id uuid, property_name text, city text, state text)
language sql stable security definer set search_path='' as $$
 select distinct p.id,p.landlord_id,p.property_name,p.city,p.state
 from public.properties p
 join (
  select property_id,landlord_id from public.lease_drafts
  where tenant_id=auth.uid() and status='completed' and tenant_signed_at is not null and landlord_signed_at is not null
    and lease_start<=current_date and (lease_end is null or lease_end>=current_date)
  union
  select property_id,landlord_id from public.lease_agreements
  where tenant_user_id=auth.uid() and completed_at is not null and tenant_signed_at is not null and landlord_signed_at is not null
    and lease_start<=current_date and (lease_end is null or lease_end>=current_date)
 ) l on l.property_id=p.id and l.landlord_id=p.landlord_id
 where auth.uid() is not null and exists(select 1 from public.rb_tenant_reviews t where t.id=auth.uid() and t.status='approved')
 and not exists(select 1 from public.landlords d where d.id=auth.uid())
 and not exists(select 1 from public.admin_users a where a.user_id=auth.uid())
 and exists(select 1 from public.landlords d where d.id=p.landlord_id and d.status='approved');
$$;
revoke all on function rb_services_private.tenant_properties() from public,anon,authenticated;
grant execute on function rb_services_private.tenant_properties() to authenticated;
create function public.rb_service_tenant_properties()
returns table(id uuid, landlord_id uuid, property_name text, city text, state text)
language sql stable security invoker set search_path='' as $$
 select * from rb_services_private.tenant_properties();
$$;
revoke all on function public.rb_service_tenant_properties() from public,anon;
grant execute on function public.rb_service_tenant_properties() to authenticated;
create table public.rb_service_contacts(
 id uuid primary key default gen_random_uuid(),
 landlord_id uuid not null references public.landlords(id),
 name text not null check(char_length(btrim(name)) between 1 and 120),
 category text not null check(char_length(btrim(category)) between 1 and 60),
 phone text not null default '' check(char_length(phone)<=80),
 email text not null default '' check(char_length(email)<=254),
 website text not null default '' check(char_length(website)<=500),
 service_area text not null default '' check(char_length(service_area)<=200),
 notes text not null default '' check(char_length(notes)<=2000),
 preferred boolean not null default false,
 archived boolean not null default false,
 property_ids uuid[] not null default '{}' check(cardinality(property_ids)<=100),
 created_at timestamptz not null default now()
);
create index rb_service_contacts_owner on public.rb_service_contacts(landlord_id);
alter table public.rb_service_contacts enable row level security;
revoke all on public.rb_service_contacts from public,anon,authenticated;
grant select on public.rb_service_contacts to authenticated;
grant insert(landlord_id,name,category,phone,email,website,service_area,notes,preferred,property_ids) on public.rb_service_contacts to authenticated;
grant update(name,category,phone,email,website,service_area,notes,preferred,property_ids,archived) on public.rb_service_contacts to authenticated;
create policy rb_service_contacts_read on public.rb_service_contacts for select to authenticated using(
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_service_contacts.landlord_id and l.status='approved'));
create policy rb_service_contacts_create on public.rb_service_contacts for insert to authenticated with check(
 landlord_id=(select auth.uid()) and not archived and exists(select 1 from public.landlords l where l.id=rb_service_contacts.landlord_id and l.status='approved')
 and not exists(select 1 from unnest(property_ids) as x(pid) where not exists(select 1 from public.properties p where p.id=x.pid and p.landlord_id=rb_service_contacts.landlord_id)));
create policy rb_service_contacts_update on public.rb_service_contacts for update to authenticated using(
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_service_contacts.landlord_id and l.status='approved'))
 with check(landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_service_contacts.landlord_id and l.status='approved')
 and not exists(select 1 from unnest(property_ids) as x(pid) where not exists(select 1 from public.properties p where p.id=x.pid and p.landlord_id=rb_service_contacts.landlord_id)));
create table public.rb_service_maintenance(
 id uuid primary key default gen_random_uuid(),
 landlord_id uuid not null references public.landlords(id),
 tenant_id uuid not null references auth.users(id),
 property_id uuid not null,
 category text not null check(category in ('Plumbing','Electrical','Heating / cooling','Appliances','Construction','Other')),
 priority text not null check(priority in ('Normal','Urgent')),
 description text not null check(char_length(btrim(description)) between 1 and 2500),
 status text not null default 'Submitted' check(status in ('Submitted','Acknowledged','Scheduled','Completed','Declined')),
 landlord_reply text not null default '' check(char_length(landlord_reply)<=2000),
 provider_id uuid references public.rb_service_contacts(id),
 created_at timestamptz not null default now()
);
create index rb_service_maintenance_landlord on public.rb_service_maintenance(landlord_id,created_at desc);
create index rb_service_maintenance_tenant on public.rb_service_maintenance(tenant_id,created_at desc);
alter table public.rb_service_maintenance enable row level security;
revoke all on public.rb_service_maintenance from public,anon,authenticated;
grant select on public.rb_service_maintenance to authenticated;
grant insert(landlord_id,tenant_id,property_id,category,priority,description) on public.rb_service_maintenance to authenticated;
grant update(status,landlord_reply,provider_id) on public.rb_service_maintenance to authenticated;
create policy rb_service_maintenance_read on public.rb_service_maintenance for select to authenticated using(
 (landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_service_maintenance.landlord_id and l.status='approved'))
 or (tenant_id=(select auth.uid()) and public.rb_tenant_status()='approved'));
create policy rb_service_maintenance_submit on public.rb_service_maintenance for insert to authenticated with check(
 tenant_id=(select auth.uid()) and status='Submitted' and provider_id is null and landlord_reply=''
 and exists(select 1 from rb_services_private.tenant_properties() p where p.id=rb_service_maintenance.property_id and p.landlord_id=rb_service_maintenance.landlord_id));
create policy rb_service_maintenance_manage on public.rb_service_maintenance for update to authenticated using(
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_service_maintenance.landlord_id and l.status='approved'))
 with check(landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_service_maintenance.landlord_id and l.status='approved')
 and (provider_id is null or exists(select 1 from public.rb_service_contacts c where c.id=rb_service_maintenance.provider_id and c.landlord_id=rb_service_maintenance.landlord_id)));
commit;
