begin;
-- Run only in vuhavhknmgyiyqfakfyj. Abort if expected schema is not present.
do $$
begin
  if (select count(*) from information_schema.columns
      where table_schema='public' and table_name='applications'
      and column_name in ('id','landlord_id','tenant_id')
      and udt_name='uuid') <> 3
     or not exists(select 1 from information_schema.columns
        where table_schema='public' and table_name='landlords' and column_name='status')
     or to_regprocedure('public.rb_tenant_status()') is null
     or not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relname='applications' and c.relrowsecurity)
  then raise exception 'RentBoss1 schema mismatch. Nothing installed.'; end if;
end $$;
-- Separate allowlist and state table; no changes to existing rentals or leases.
create table if not exists public.rb_rt4_trials (
  application_id uuid primary key,
  phase text not null default 'new'
    check (phase in ('new','invited','consented','declined','simulated')),
  payer text check (payer in ('landlord','tenant')),
  consented_at timestamptz,
  consent_version text,
  version integer not null default 0,
  updated_at timestamptz not null default now(),
  -- Optional pre-existing staging order binding (never populated by the UI).
  provider_id text unique check (provider_id ~ '^[0-9]{1,30}$'),
  provider_reference text,
  callback_hash text check (callback_hash ~ '^[a-f0-9]{64}$'),
  provider_status text,
  provider_paid boolean,
  provider_checked_at timestamptz
);
alter table public.rb_rt4_trials enable row level security;
revoke all on public.rb_rt4_trials from public, anon, authenticated;
grant select, insert, update, delete on public.rb_rt4_trials to service_role;
commit;
-- Add ONLY an application belonging to two fictional test accounts:
-- insert into public.rb_rt4_trials(application_id) values ('TEST-APPLICATION-UUID');
select 'Installed staging-only screening tables' as result;
