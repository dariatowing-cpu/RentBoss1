-- Tenant-level confirmed rent balances plus landlord-reported notice history.
-- No changes to leases, payment records, or account deletion functions.
create table public.rb_unpaid_rent_balances (
 id uuid primary key default gen_random_uuid(),
 landlord_id uuid not null default auth.uid(),
 source text not null check(source in ('draft','ny','tenancy')),
 lease_id uuid not null,
 due_date date not null,
 rent_due numeric(12,2) not null check(rent_due >= 0),
 received numeric(12,2) not null check(received >= 0),
 balance numeric(12,2) generated always as (greatest(rent_due-received,0)) stored,
 verified_at timestamptz not null default now(),
 unique(landlord_id,source,lease_id)
);
create table public.rb_unpaid_rent_notices (
 id uuid primary key default gen_random_uuid(),
 landlord_id uuid not null default auth.uid(),
 balance_id uuid not null references public.rb_unpaid_rent_balances(id),
 channel text not null check(channel in ('email','sms')),
 tenant_name text not null check(length(tenant_name) between 1 and 250),
 recipient text not null check(length(recipient) between 3 and 320),
 amount numeric(12,2) not null check(amount > 0),
 due_date date not null,
 message text not null check(length(message) between 1 and 4000),
 confirmed_at timestamptz not null default now(),
 request_id uuid not null unique
);
create index rb_unpaid_notice_owner_idx on public.rb_unpaid_rent_notices(landlord_id,confirmed_at desc);
alter table public.rb_unpaid_rent_balances enable row level security;
alter table public.rb_unpaid_rent_notices enable row level security;
revoke all on public.rb_unpaid_rent_balances,public.rb_unpaid_rent_notices from public,anon,authenticated;
grant select on public.rb_unpaid_rent_balances,public.rb_unpaid_rent_notices to authenticated;
grant insert(source,lease_id,due_date,rent_due,received) on public.rb_unpaid_rent_balances to authenticated;
grant update(due_date,rent_due,received) on public.rb_unpaid_rent_balances to authenticated;
grant insert(balance_id,channel,tenant_name,recipient,amount,due_date,message,request_id) on public.rb_unpaid_rent_notices to authenticated;
create function public.rb_unpaid_rent_verified_timestamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin new.verified_at=now(); return new; end $$;
revoke all on function public.rb_unpaid_rent_verified_timestamp() from public,anon,authenticated;
create trigger rb_unpaid_rent_timestamp before update on public.rb_unpaid_rent_balances for each row execute function public.rb_unpaid_rent_verified_timestamp();
create policy rb_unpaid_balance_read on public.rb_unpaid_rent_balances for select to authenticated using (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
);
create policy rb_unpaid_balance_insert on public.rb_unpaid_rent_balances for insert to authenticated with check (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
 and ((source='draft' and exists(select 1 from public.lease_drafts d where d.id=lease_id and d.landlord_id=(select auth.uid()) and d.status in ('completed','signed','cancelled') and d.tenant_signed_at is not null and d.landlord_signed_at is not null and nullif(btrim(d.tenant_signature),'') is not null and nullif(btrim(d.landlord_signature),'') is not null))
 or (source='ny' and exists(select 1 from public.lease_agreements d where d.id=lease_id and d.landlord_id=(select auth.uid()) and d.status in ('completed','signed','cancelled') and d.tenant_signed_at is not null and d.landlord_signed_at is not null and nullif(btrim(d.tenant_signature),'') is not null and nullif(btrim(d.landlord_signature),'') is not null))
 or (source='tenancy' and exists(select 1 from public.tenants t where t.id=lease_id and t.landlord_id=(select auth.uid()))))
);
create policy rb_unpaid_balance_update on public.rb_unpaid_rent_balances for update to authenticated using (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
) with check (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
);
create policy rb_unpaid_notice_read on public.rb_unpaid_rent_notices for select to authenticated using (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
);
create policy rb_unpaid_notice_insert on public.rb_unpaid_rent_notices for insert to authenticated with check (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
 and exists(select 1 from public.rb_unpaid_rent_balances b where b.id=balance_id and b.landlord_id=(select auth.uid()) and b.balance=amount and b.balance>0 and b.due_date=rb_unpaid_rent_notices.due_date and b.due_date<(now() at time zone 'America/New_York')::date)
);
