begin;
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
      'apartment_count',u.raw_user_meta_data->>'apartment_count') else '{}'::jsonb end
  from auth.users u left join public.landlords l on l.id=u.id
  where u.deleted_at is null and (target is null or u.id=target)
    and ((landlord and l.id is not null) or
      (not landlord and l.id is null and u.raw_user_meta_data->>'requested_role'='tenant'))
  order by u.id limit 100 offset page_offset;
end $$;
revoke all on function public.rb_admin_profiles(text,uuid,jsonb,integer) from public, anon;
grant execute on function public.rb_admin_profiles(text,uuid,jsonb,integer) to authenticated;
commit;
