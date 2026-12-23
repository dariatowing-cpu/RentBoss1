-- Account directory and manual approval. No existing account or lease is deleted.
-- Designed for the current RentBoss1 production schema, with review rows authoritative.
alter table public.rb_tenant_reviews drop constraint if exists rb_tenant_reviews_status_check;
alter table public.rb_tenant_reviews add constraint rb_tenant_reviews_status_check check (status in ('pending','approved','rejected','suspended','deleted'));
alter table public.rb_tenant_reviews alter column status set default 'pending';

create or replace function rb_tenant_private.register_tenant()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.raw_user_meta_data->>'requested_role'='tenant' and not coalesce(new.is_anonymous,false) then
    insert into public.rb_tenant_reviews(id,status) values(new.id,'pending') on conflict(id) do nothing;
  end if;
  return new;
end $$;

create or replace trigger rb_auto_approve_tenant after insert on auth.users for each row execute function rb_tenant_private.register_tenant();

create or replace function rb_tenant_private.admin_accounts(target uuid default null, changes jsonb default null, page_offset integer default 0)
returns setof jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select from public.admin_users where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if page_offset is null or page_offset<0 then raise exception 'Invalid page'; end if;
  if changes is not null then
    if target is null or jsonb_typeof(changes)<>'object' or changes-array['full_name','phone']<>'{}'::jsonb or exists(select from jsonb_each(changes) where jsonb_typeof(value)<>'string' or length(value#>>'{}')>500) or (changes?'full_name' and length(trim(changes->>'full_name')) not between 1 and 150) then raise exception 'Invalid profile fields'; end if;
    update auth.users u set raw_user_meta_data=coalesce(u.raw_user_meta_data,'{}'::jsonb)||changes,updated_at=now()
    where u.id=target and u.deleted_at is null and not coalesce(u.is_anonymous,false) and u.email is not null
      and not exists(select from public.admin_users a where a.user_id=u.id) and not exists(select from public.admins a where a.id=u.id) and not exists(select from public.landlords l where l.id=u.id)
      and (u.raw_user_meta_data->>'requested_role' is null or u.raw_user_meta_data->>'requested_role'='tenant' or exists(select from public.rb_tenant_reviews r where r.id=u.id))
      and not exists(select from public.rb_tenant_reviews r where r.id=u.id and r.status='deleted');
    if not found then raise exception 'Tenant account unavailable'; end if;
  end if;
  return query select jsonb_build_object('id',u.id,'email',u.email,'created_at',u.created_at,'email_confirmed_at',u.email_confirmed_at,'last_sign_in_at',u.last_sign_in_at,'full_name',u.raw_user_meta_data->>'full_name','phone',coalesce(u.raw_user_meta_data->>'phone',u.phone),'status',coalesce(r.status,case when u.raw_user_meta_data->>'requested_role'='tenant' then 'pending' else 'Unassigned' end))
  from auth.users u left join public.rb_tenant_reviews r on r.id=u.id
  where u.deleted_at is null and not coalesce(u.is_anonymous,false) and u.email is not null and (target is null or u.id=target)
    and not exists(select from public.admin_users a where a.user_id=u.id) and not exists(select from public.admins a where a.id=u.id) and not exists(select from public.landlords l where l.id=u.id)
    and (r.id is not null or u.raw_user_meta_data->>'requested_role'='tenant' or u.raw_user_meta_data->>'requested_role' is null)
    and r.status is distinct from 'deleted'
  order by u.created_at desc nulls last,u.id limit 100 offset page_offset;
end $$;

create or replace function public.rb_admin_tenant_accounts(target uuid default null,changes jsonb default null,page_offset integer default 0)
returns setof jsonb language sql security invoker set search_path='' as $$ select * from rb_tenant_private.admin_accounts(target,changes,page_offset) $$;

create or replace function rb_tenant_private.review_tenant(target uuid, decision text)
returns text language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select from public.admin_users where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if decision='deleted' then raise exception 'Access-only deletion is disabled. Refresh the administrator page and use Delete Forever or Suspend.'; end if;
  if decision is null or decision not in ('approved','pending','rejected','suspended') then raise exception 'Invalid tenant status'; end if;
  if target is null or target=auth.uid() then raise exception 'Administrator accounts are protected'; end if;
  perform 1 from auth.users u where u.id=target and u.deleted_at is null and not coalesce(u.is_anonymous,false) and u.email is not null
    and not exists(select from public.admin_users a where a.user_id=u.id) and not exists(select from public.admins a where a.id=u.id) and not exists(select from public.landlords l where l.id=u.id)
    and (u.raw_user_meta_data->>'requested_role'='tenant' or u.raw_user_meta_data->>'requested_role' is null or exists(select from public.rb_tenant_reviews r where r.id=u.id)) for update;
  if not found then raise exception 'Tenant account unavailable'; end if;
  if exists(select from public.rb_tenant_reviews where id=target and status='deleted') then raise exception 'Deleted access is retained for history and cannot be reactivated'; end if;
  -- Only an explicit administrator decision creates a reviewed tenant account.
  insert into public.rb_tenant_reviews(id,status) values(target,decision) on conflict(id) do update set status=excluded.status;
  if decision='approved' then update auth.users set raw_user_meta_data=coalesce(raw_user_meta_data,'{}'::jsonb)||jsonb_build_object('requested_role','tenant'),updated_at=now() where id=target; end if;
  return decision;
end $$;

create or replace function public.rb_review_tenant(target uuid,decision text)
returns text language sql security invoker set search_path='' as $$ select rb_tenant_private.review_tenant(target,decision) $$;

revoke all on function rb_tenant_private.admin_accounts(uuid,jsonb,integer),rb_tenant_private.review_tenant(uuid,text),public.rb_admin_tenant_accounts(uuid,jsonb,integer),public.rb_review_tenant(uuid,text) from public,anon;
grant usage on schema rb_tenant_private to authenticated;
grant execute on function rb_tenant_private.admin_accounts(uuid,jsonb,integer),rb_tenant_private.review_tenant(uuid,text),public.rb_admin_tenant_accounts(uuid,jsonb,integer),public.rb_review_tenant(uuid,text) to authenticated;
