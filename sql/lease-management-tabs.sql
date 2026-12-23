-- Per-lease archive metadata; never changes original agreements or signatures.
begin;
create table if not exists public.rb_lease_archives (
  landlord_id uuid not null,
  lease_source text not null check (lease_source in ('draft','ny')),
  lease_id uuid not null,
  archived_at timestamptz not null default now(),
  primary key (landlord_id,lease_source,lease_id)
);
alter table public.rb_lease_archives enable row level security;
revoke all on public.rb_lease_archives from public, anon, authenticated;
grant select, insert, delete on public.rb_lease_archives to authenticated;
create policy rb_lease_archive_read on public.rb_lease_archives
for select to authenticated using (
 landlord_id = (select auth.uid()) and exists (select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
);
create policy rb_lease_archive_insert on public.rb_lease_archives
for insert to authenticated with check (
 landlord_id = (select auth.uid()) and exists (select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
 and (
  (lease_source='draft' and exists (select 1 from public.lease_drafts l where l.id=lease_id and l.landlord_id=(select auth.uid())))
  or (lease_source='ny' and exists (select 1 from public.lease_agreements l where l.id=lease_id and l.landlord_id=(select auth.uid())))
 )
);
create policy rb_lease_archive_restore on public.rb_lease_archives
for delete to authenticated using (
 landlord_id = (select auth.uid()) and exists (select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
);
commit;
