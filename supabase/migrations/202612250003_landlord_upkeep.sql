begin;
create table public.rb_landlord_upkeep (
 id uuid primary key default gen_random_uuid(),
 landlord_id uuid not null default auth.uid() references public.landlords(id) on delete cascade,
 property_id uuid references public.properties(id) on delete set null,
 kind text not null check(kind in ('event','repair')),
 title text not null check(length(btrim(title)) between 1 and 120),
 notes text not null default '' check(length(notes)<=1500),
 due_date date not null,
 status text not null default 'open' check(status in ('open','done')),
 created_at timestamptz not null default now()
);
create index rb_upkeep_owner_date on public.rb_landlord_upkeep(landlord_id,due_date,id);
alter table public.rb_landlord_upkeep enable row level security;
revoke all on public.rb_landlord_upkeep from anon,authenticated,public;
grant select on public.rb_landlord_upkeep to authenticated;
grant insert(property_id,kind,title,notes,due_date), update(status) on public.rb_landlord_upkeep to authenticated;
create policy rb_upkeep_read on public.rb_landlord_upkeep for select to authenticated
 using(landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved'));
create policy rb_upkeep_add on public.rb_landlord_upkeep for insert to authenticated
 with check(landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved') and property_id is not null and exists(select 1 from public.properties p where p.id=rb_landlord_upkeep.property_id and p.landlord_id=(select auth.uid())));
create policy rb_upkeep_update on public.rb_landlord_upkeep for update to authenticated
 using(landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved'))
 with check(landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved'));
notify pgrst,'reload schema';
commit;
