-- Landlord-entered property expenses; independent of payment and repair records.
create table public.rb_property_expenses (
 id uuid primary key default gen_random_uuid(),
 landlord_id uuid not null references public.landlords(id),
 property_id uuid not null,
 expense_date date not null,
 category text not null check(category in ('Repair','Utilities','Insurance','Taxes','Management','Other')),
 description text not null check(char_length(btrim(description)) between 1 and 200),
 amount numeric(12,2) not null check(amount > 0 and amount <= 1000000),
 voided boolean not null default false,
 created_at timestamptz not null default now()
);
create index rb_property_expenses_owner_date on public.rb_property_expenses(landlord_id,expense_date);
alter table public.rb_property_expenses enable row level security;
revoke all on public.rb_property_expenses from public,anon,authenticated;
grant select on public.rb_property_expenses to authenticated;
grant insert(landlord_id,property_id,expense_date,category,description,amount) on public.rb_property_expenses to authenticated;
grant update(voided) on public.rb_property_expenses to authenticated;
create policy rb_expenses_read on public.rb_property_expenses for select to authenticated using (
 landlord_id=(select auth.uid()) and exists(select 1 from public.landlords l where l.id=landlord_id and l.status='approved')
);
create policy rb_expenses_add on public.rb_property_expenses for insert to authenticated with check (
 landlord_id=(select auth.uid()) and not voided
 and exists(select 1 from public.landlords l where l.id=rb_property_expenses.landlord_id and l.status='approved')
 and exists(select 1 from public.properties p where p.id=rb_property_expenses.property_id and p.landlord_id=rb_property_expenses.landlord_id)
);
create policy rb_expenses_void on public.rb_property_expenses for update to authenticated using (
 landlord_id=(select auth.uid()) and not voided and exists(select 1 from public.landlords l where l.id=rb_property_expenses.landlord_id and l.status='approved')
) with check (
 landlord_id=(select auth.uid()) and voided and exists(select 1 from public.landlords l where l.id=rb_property_expenses.landlord_id and l.status='approved')
);
