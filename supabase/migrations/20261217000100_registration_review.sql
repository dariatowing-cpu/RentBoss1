begin;
create schema if not exists rentboss_private;
revoke all on schema rentboss_private from public, anon, authenticated;
create table rentboss_private.tenant_reviews (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null check (status in ('pending','approved','rejected'))
);
alter table rentboss_private.tenant_reviews enable row level security;

-- A requested role only adds an entry to the review queue.
create function public.registration_queue()
returns table (id uuid, full_name text, email text, account_type text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admin_users a where a.user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
  return query
  select u.id, coalesce(l.full_name::text, u.raw_user_meta_data->>'full_name'),
         u.email::text, 'landlord'::text, coalesce(l.status::text, 'pending')
  from auth.users u left join public.landlords l on l.id=u.id
  where u.deleted_at is null and (l.id is not null or u.raw_user_meta_data->>'requested_role'='landlord')
  union all
  select u.id, u.raw_user_meta_data->>'full_name', u.email::text, 'tenant'::text,
         coalesce(t.status, 'pending')
  from auth.users u left join rentboss_private.tenant_reviews t on t.user_id=u.id
  where u.deleted_at is null and (t.user_id is not null or u.raw_user_meta_data->>'requested_role'='tenant')
  order by 5, 2;
end;
$$;

create function public.review_registration(target uuid, kind text, decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare applicant record;
begin
  if not exists (select 1 from public.admin_users a where a.user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
  if decision is null or decision not in ('approved','pending','rejected') then
    raise exception 'Invalid decision';
  end if;
  select * into applicant from public.registration_queue() q
    where q.id=target and q.account_type=kind;
  if not found then raise exception 'Registration no longer available'; end if;
  if kind='landlord' then
    update public.landlords set status=decision where id=target;
    if not found then
      insert into public.landlords(id,full_name,status)
      values(target,coalesce(applicant.full_name,applicant.email),decision);
    end if;
  else
    insert into rentboss_private.tenant_reviews values(target,decision)
    on conflict(user_id) do update set status=excluded.status;
  end if;
end;
$$;

create function public.tenant_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from rentboss_private.tenant_reviews
    where user_id=auth.uid() and status='approved');
$$;
revoke all on function public.registration_queue(), public.review_registration(uuid,text,text),
  public.tenant_approved() from public, anon, authenticated;
grant execute on function public.registration_queue(), public.review_registration(uuid,text,text),
  public.tenant_approved() to authenticated;
commit;
