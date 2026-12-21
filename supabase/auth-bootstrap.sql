-- Empty project only. Follow with migrations/202612170003_approvals.sql.
create table public.admin_users(user_id uuid primary key references auth.users on delete cascade);
create table public.landlords(
 id uuid primary key references auth.users on delete cascade,
 full_name text not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected'))
);
alter table public.admin_users enable row level security;
alter table public.landlords enable row level security;
revoke all on public.admin_users, public.landlords from public,anon,authenticated;
grant select on public.admin_users, public.landlords to authenticated;
grant insert(id,full_name,status), update(status) on public.landlords to authenticated;
create policy own_admin on public.admin_users for select to authenticated using(user_id=auth.uid());
create policy read_profiles on public.landlords for select to authenticated
 using(id=auth.uid() or exists(select from public.admin_users where user_id=auth.uid()));
create policy request_profile on public.landlords for insert to authenticated
 with check(id=auth.uid() and status='pending');
create policy review_profiles on public.landlords for update to authenticated
 using(exists(select from public.admin_users where user_id=auth.uid()));
