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
create table if not exists public.rb_requests (
 id uuid primary key default gen_random_uuid(),
 applicant uuid not null references auth.users(id) on delete cascade,
 owner_id uuid, property_code text, property_name text,
 answers jsonb not null default '{}', personal jsonb not null default '{}',
 created_at timestamptz default now(), decision text default 'pending',
 screening_url text, invited_at timestamptz, declined boolean default false
);
alter table public.rb_requests enable row level security;
revoke all on public.rb_requests from public,anon,authenticated;
create unique index if not exists rb_one_draft on public.rb_requests(applicant) where owner_id is null;

create or replace function public.rb_requests_api(
 op text, request_id uuid default null, code text default null,
 answers_in jsonb default null, personal_in jsonb default null, choice text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid := auth.uid();
 tenant text := public.rb_tenant_status();
 owner uuid;
 label text;
 result jsonb;
begin
 if me is null then raise insufficient_privilege; end if;
 if op='counts' and exists(select 1 from public.admin_users where user_id=me) then
   return (select jsonb_build_object('sent',count(*),'invited',count(invited_at)) from public.rb_requests where owner_id is not null);
 end if;
 if op='draft' and tenant in ('pending','approved') then
   if jsonb_typeof(answers_in) is distinct from 'object' or jsonb_typeof(personal_in) is distinct from 'object'
    or length(answers_in::text)+length(personal_in::text)>40000
    or coalesce(trim(answers_in->>'phone'),'')='' or coalesce(answers_in->>'email','') !~ '^[^ @]+@[^ @]+$'
    or length(code)>100 then raise exception 'Check email, phone and form length.'; end if;
   insert into public.rb_requests(applicant,answers,personal,property_code) values(me,answers_in,personal_in,code)
   on conflict (applicant) where owner_id is null do update set answers=excluded.answers,personal=excluded.personal,property_code=excluded.property_code;
   return 'true';
 end if;
 if tenant='approved' then
   if op='mine' then
     return (select coalesce(jsonb_agg((to_jsonb(r) - 'owner_id' || jsonb_build_object('is_draft',r.owner_id is null)) order by created_at desc),'[]') from public.rb_requests r where applicant=me);
   elsif op='decline' then
     update public.rb_requests set declined=true,screening_url=null where id=request_id and applicant=me and invited_at is not null;
     if found then return 'true'; end if;
   elsif op in ('lookup','send') then
     select p.landlord_id,p.property_name into owner,label from public.properties p join public.landlords l on l.id=p.landlord_id
     where p.id::text=code and l.status='approved' and l.id<>me;
     if not found then raise exception 'Check the property code with your landlord.'; end if;
     if op='lookup' then return jsonb_build_object('label',label,'owner',owner); end if;
     if choice is distinct from owner::text then raise exception 'Please verify the property again.'; end if;
     insert into public.rb_requests(applicant,owner_id,property_code,property_name,answers)
     select me,owner,code,label,answers from public.rb_requests where applicant=me and owner_id is null and property_code=code
     and not exists(select 1 from public.rb_requests where applicant=me and owner_id=owner and property_code=code and decision='pending');
     if not found then raise exception 'Check your draft or existing pending request.'; end if;
     return 'true';
   end if;
 end if;
 if exists(select 1 from public.landlords where id=me and status='approved') then
   if op='inbox' then
     return (select coalesce(jsonb_agg(to_jsonb(r)-'personal'-'applicant'-'screening_url' order by created_at desc),'[]') from public.rb_requests r where owner_id=me);
   elsif op='invite' and choice ~ '^https://(www[.])?(mysmartmove[.]com|turbotenant[.]com|avail[.]co|apartments[.]com)/[^[:space:]]+$' and length(choice)<=2048 then
     update public.rb_requests set screening_url=choice,invited_at=now() where id=request_id and owner_id=me and not declined and decision='pending';
     if found then return 'true'; end if;
   elsif op='decide' and choice in ('approved','rejected','pending') then
     update public.rb_requests set decision=choice where id=request_id and owner_id=me;
     if found then return 'true'; end if;
   end if;
 end if;
 raise insufficient_privilege;
end $$;
revoke all on function public.rb_requests_api(text,uuid,text,jsonb,jsonb,text) from public,anon;
grant execute on function public.rb_requests_api(text,uuid,text,jsonb,jsonb,text) to authenticated;
commit;
