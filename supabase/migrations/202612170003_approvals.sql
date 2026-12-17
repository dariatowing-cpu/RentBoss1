begin;
revoke insert,update,delete,truncate on public.admin_users from public,anon,authenticated;
create table if not exists public.rb_tenant_reviews (
  id uuid primary key references auth.users(id) on delete cascade,
  status text not null check(status in ('pending','approved','rejected'))
);
alter table public.rb_tenant_reviews enable row level security;
revoke all on public.rb_tenant_reviews from public, anon, authenticated;

create or replace function public.rb_tenant_status()
returns text language sql stable security definer set search_path='' as $$
  select coalesce(r.status,'pending')
  from auth.users u left join public.rb_tenant_reviews r on r.id=u.id
  where u.id=auth.uid() and u.deleted_at is null
    and u.raw_user_meta_data->>'requested_role'='tenant'
    and not exists(select 1 from public.landlords l where l.id=u.id)
$$;

create or replace function public.rb_review_tenant(target uuid, decision text)
returns text language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.admin_users where user_id=auth.uid()) then
    raise insufficient_privilege;
  end if;
  insert into public.rb_tenant_reviews(id,status)
    select u.id,decision from auth.users u where u.id=target and u.deleted_at is null
      and u.raw_user_meta_data->>'requested_role'='tenant'
      and not exists(select 1 from public.landlords l where l.id=u.id)
    on conflict (id) do update set status=excluded.status;
  if not found then raise exception 'Tenant not found'; end if;
  return decision;
end $$;
revoke all on function public.rb_review_tenant(uuid,text), public.rb_tenant_status() from public,anon;
grant execute on function public.rb_review_tenant(uuid,text), public.rb_tenant_status() to authenticated;

-- Only administrators may assign approval or change an existing decision.
create or replace function public.rb_guard_landlord_status()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' and not exists(select 1 from public.admin_users where user_id=auth.uid()) then new.status:='pending'; return new; end if;
  if (tg_op='INSERT' and new.status is distinct from 'pending')
    or (tg_op='UPDATE' and (old.status is distinct from new.status or old.id is distinct from new.id)) then
    if not exists(select 1 from public.admin_users where user_id=auth.uid()) then
      raise insufficient_privilege;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists rb_guard_landlord_status on public.landlords;
create trigger rb_guard_landlord_status before insert or update on public.landlords
for each row execute function public.rb_guard_landlord_status();
-- Registration details for dashboard use. Never return arbitrary auth metadata.
create or replace function public.rb_admin_profiles(
  kind text, target uuid default null, changes jsonb default null,
  page_offset integer default 0
) returns setof jsonb
language plpgsql security definer set search_path = '' as $$
declare
  landlord boolean := kind = 'landlord';
  allowed text[] := array['full_name','phone'];
  matched integer;
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
  if kind is null or kind not in ('landlord','tenant') then raise exception 'Invalid role'; end if;
  if landlord then allowed := allowed || array['company_name','address','apartment_count']; end if;
  if changes is not null then
    if target is null or jsonb_typeof(changes) <> 'object' or changes - allowed <> '{}'::jsonb
      or exists (select 1 from jsonb_each(changes) where key <> 'apartment_count'
          and (jsonb_typeof(value) <> 'string' or length(changes->>key)>500))
      or (changes ? 'full_name' and length(trim(changes->>'full_name')) not between 1 and 150)
      or (changes ? 'apartment_count' and (jsonb_typeof(changes->'apartment_count') <> 'number'
          or (changes->>'apartment_count') !~ '^[0-9]+$'
          or (changes->>'apartment_count')::numeric > 1000000))
    then raise exception 'Invalid profile fields'; end if;
    if landlord and changes ? 'full_name' then
      update public.landlords set full_name = trim(changes->>'full_name') where id = target;
    end if;
    update auth.users u set raw_user_meta_data = coalesce(u.raw_user_meta_data,'{}'::jsonb) || changes,
      updated_at = now()
    where u.id = target and u.deleted_at is null and
      ((landlord and exists(select 1 from public.landlords l where l.id=u.id))
       or (not landlord and u.raw_user_meta_data->>'requested_role'='tenant'
           and not exists(select 1 from public.landlords l where l.id=u.id)));
    get diagnostics matched = row_count;
    if matched <> 1 then raise exception 'Profile unavailable'; end if;
  end if;
  return query
  select jsonb_build_object('id',u.id,'email',u.email,'created_at',u.created_at,
    'email_confirmed_at',u.email_confirmed_at,'last_sign_in_at',u.last_sign_in_at,
    'full_name',coalesce(l.full_name,u.raw_user_meta_data->>'full_name'),
    'referral_source',left(u.raw_user_meta_data->>'referral_source',253),
    'phone',u.raw_user_meta_data->>'phone') ||
    case when landlord then jsonb_build_object('status',l.status,
      'company_name',u.raw_user_meta_data->>'company_name',
      'address',u.raw_user_meta_data->>'address',
      'apartment_count',u.raw_user_meta_data->>'apartment_count') else jsonb_build_object('status',coalesce(r.status,'pending')) end
  from auth.users u left join public.landlords l on l.id=u.id
  left join public.rb_tenant_reviews r on r.id=u.id
  where u.deleted_at is null and (target is null or u.id=target)
    and ((landlord and l.id is not null) or
      (not landlord and l.id is null and u.raw_user_meta_data->>'requested_role'='tenant'))
  order by u.id limit 100 offset page_offset;
end $$;
revoke all on function public.rb_admin_profiles(text,uuid,jsonb,integer) from public, anon;
grant execute on function public.rb_admin_profiles(text,uuid,jsonb,integer) to authenticated;
commit;
