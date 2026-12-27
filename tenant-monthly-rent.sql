-- Monthly totals for signed-lease accounts. No payment processor is invoked.
begin;
create table if not exists public.rb_tenant_monthly_rent (
 id uuid primary key default gen_random_uuid(),
 landlord_id uuid not null references public.landlords(id),
 tenant_id uuid not null,
 property_id uuid not null,
 lease_source text not null check (lease_source in ('draft','ny')),
 lease_id uuid not null,
 rent_month date not null check(extract(day from rent_month)=1),
 due_date date not null,
 rent_due numeric(12,2) not null check(rent_due between 0 and 1000000),
 received numeric(12,2) not null check(received between 0 and 1000000),
 unique(landlord_id,tenant_id,property_id,rent_month)
);
alter table public.rb_tenant_monthly_rent enable row level security;
revoke all on public.rb_tenant_monthly_rent from public,anon,authenticated;
grant select,insert,update on public.rb_tenant_monthly_rent to authenticated;
create policy rb_monthly_rent_owner_select on public.rb_tenant_monthly_rent for select to authenticated using (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_tenant_monthly_rent.landlord_id and l.status='approved')
);
create policy rb_monthly_rent_owner_insert on public.rb_tenant_monthly_rent for insert to authenticated with check (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_tenant_monthly_rent.landlord_id and l.status='approved')
 and (
 (lease_source='draft' and exists(select 1 from public.lease_drafts l where l.id=rb_tenant_monthly_rent.lease_id and l.landlord_id=rb_tenant_monthly_rent.landlord_id and l.tenant_id=rb_tenant_monthly_rent.tenant_id and l.property_id=rb_tenant_monthly_rent.property_id and l.status in ('signed','completed','cancelled') and l.tenant_signed_at is not null and l.landlord_signed_at is not null and nullif(btrim(l.tenant_signature),'') is not null and nullif(btrim(l.landlord_signature),'') is not null))
 or (lease_source='ny' and exists(select 1 from public.lease_agreements l where l.id=rb_tenant_monthly_rent.lease_id and l.landlord_id=rb_tenant_monthly_rent.landlord_id and l.tenant_user_id=rb_tenant_monthly_rent.tenant_id and l.property_id=rb_tenant_monthly_rent.property_id and l.status in ('signed','completed','cancelled') and l.tenant_signed_at is not null and l.landlord_signed_at is not null and nullif(btrim(l.tenant_signature),'') is not null and nullif(btrim(l.landlord_signature),'') is not null))
 )
);
create policy rb_monthly_rent_owner_update on public.rb_tenant_monthly_rent for update to authenticated using (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_tenant_monthly_rent.landlord_id and l.status='approved')
) with check (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=rb_tenant_monthly_rent.landlord_id and l.status='approved')
 and (
 (lease_source='draft' and exists(select 1 from public.lease_drafts l where l.id=rb_tenant_monthly_rent.lease_id and l.landlord_id=rb_tenant_monthly_rent.landlord_id and l.tenant_id=rb_tenant_monthly_rent.tenant_id and l.property_id=rb_tenant_monthly_rent.property_id and l.status in ('signed','completed','cancelled') and l.tenant_signed_at is not null and l.landlord_signed_at is not null and nullif(btrim(l.tenant_signature),'') is not null and nullif(btrim(l.landlord_signature),'') is not null))
 or (lease_source='ny' and exists(select 1 from public.lease_agreements l where l.id=rb_tenant_monthly_rent.lease_id and l.landlord_id=rb_tenant_monthly_rent.landlord_id and l.tenant_user_id=rb_tenant_monthly_rent.tenant_id and l.property_id=rb_tenant_monthly_rent.property_id and l.status in ('signed','completed','cancelled') and l.tenant_signed_at is not null and l.landlord_signed_at is not null and nullif(btrim(l.tenant_signature),'') is not null and nullif(btrim(l.landlord_signature),'') is not null))
 )
);
commit;
