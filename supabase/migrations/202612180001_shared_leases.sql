begin;
-- Restore the portal request endpoint only when it has never been installed.
do $setup$
begin
 if to_regprocedure('public.rb_requests_api(text,uuid,text,jsonb,jsonb,text)') is null then
   execute $portal$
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
$portal$;
 end if;
end $setup$;
-- Only the functions below may read the documents. Never grant client table access.
create schema if not exists rb_lease_private;
revoke all on schema rb_lease_private from public,anon,authenticated;
create table if not exists rb_lease_private.drafts (
 ref text primary key, owner_id uuid not null references auth.users(id) on delete cascade,
 tenant_id uuid not null references auth.users(id) on delete cascade,
 property_label text, shared jsonb not null, contacts jsonb not null,
 revision int not null default 1, changed timestamptz not null default now(),
 check(owner_id<>tenant_id)
);
alter table rb_lease_private.drafts enable row level security;
revoke all on rb_lease_private.drafts from public,anon,authenticated;

create or replace function rb_lease_private.capture(src text, a jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
 portal boolean := src='rb_requests';
 who uuid := coalesce(a->>'tenant_id',a->>'applicant')::uuid;
 owner uuid := coalesce(a->>'landlord_id',a->>'owner_id')::uuid;
 prop text := coalesce(a->>'property_id',a->>'property_code');
 b jsonb := case when portal then a->'answers' else a end;
 p jsonb; u jsonb; fullowner text; owneremail text; tenantname text;
begin
 if src='applications' and a->>'status' in ('rejected','ignored') then return; end if;
 if who is null or owner is null or who=owner or prop is null or a->>'id' is null then return; end if;
 select to_jsonb(x),l.full_name,h.email,h.raw_user_meta_data
 into p,fullowner,owneremail,u from public.properties x
 join public.landlords l on l.id=x.landlord_id join auth.users h on h.id=l.id
 where x.id::text=prop and x.landlord_id=owner and l.status='approved'
 and upper(trim(x.state::text)) in ('NY','NEW YORK');
 if not found then return; end if;
 -- Use application-provided data only. Never look up a tenant by typed email.
 tenantname:=coalesce(b->>'applicant_name',b->>'full_name');
 insert into rb_lease_private.drafts(ref,owner_id,tenant_id,property_label,shared,contacts)
 values(src||':'||(a->>'id'),owner,who,p->>'property_name',
 jsonb_strip_nulls(jsonb_build_object(
 '18',tenantname,'19',coalesce(b->>'applicant_email',b->>'email'),
 '20',coalesce(b->>'applicant_phone',b->>'phone'),
 '27',coalesce(b->>'current_address',concat_ws(', ',nullif(b->>'home_street',''),nullif(b->>'home_unit',''),nullif(b->>'home_city',''),nullif(b->>'home_state',''),nullif(b->>'home_zip',''))),
 '28',fullowner,'32',p->>'address','33',p->>'unit_number','34',p->>'city','35','NY',
 '36',coalesce(p->>'zip_code',p->>'zip',p->>'postal_code'),
 '37',coalesce(b->>'move_in_date',b->>'move'),'46',p->>'monthly_rent',
 '72',case when portal then b->>'occupants' end,'113',fullowner)),
 jsonb_strip_nulls(jsonb_build_object('29',owneremail,'30',u->>'phone','31',u->>'address',
 '101',u->>'phone','112',u->>'company_name')))
 on conflict(ref) do nothing;
end $$;

create or replace function rb_lease_private.on_submission()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform rb_lease_private.capture(tg_table_name,to_jsonb(new));
 return new;
end $$;
revoke all on function rb_lease_private.capture(text,jsonb),rb_lease_private.on_submission() from public,anon,authenticated;

do $$
declare src text;
begin
 foreach src in array array['applications','rb_requests'] loop
  if to_regclass('public.'||src) is null then continue; end if;
  execute format('drop trigger if exists rb_generate_lease on public.%I',src);
  execute format('create trigger rb_generate_lease after insert on public.%I for each row execute function rb_lease_private.on_submission()',src);
 end loop;
end $$;

create or replace function public.rb_shared_leases(view_as text, draft_ref text default null,
 expected_revision int default null, new_fields jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); result jsonb;
begin
 if me is null then raise insufficient_privilege; end if;
 if view_as='landlord' then
   if not exists(select 1 from public.landlords where id=me and status='approved') then raise insufficient_privilege; end if;
 elsif view_as='tenant' then
   if public.rb_tenant_status() is distinct from 'approved' then raise insufficient_privilege; end if;
 else raise insufficient_privilege;
 end if;
 -- An owner may explicitly prepare an older linked listing submission.
 if view_as='landlord' and new_fields is null and draft_ref like 'applications:%' then
   perform rb_lease_private.capture('applications',to_jsonb(a))
     from public.applications a where a.id::text=split_part(draft_ref,':',2)
       and a.landlord_id=me and a.tenant_id is not null and a.status in ('pending','approved');
 end if;
 if new_fields is not null then
   if view_as<>'landlord' then raise insufficient_privilege; end if;
   if jsonb_typeof(new_fields)<>'object' or length(new_fields::text)>32000
     or exists(select 1 from jsonb_each(new_fields) where key !~ '^(1[89]|[23][0-9]|4[0-7]|49|[5-9][0-9]|10[0-2]|11[236]|119|120)$'
       or jsonb_typeof(value) not in ('string','boolean') or length(value::text)>12500)
     or new_fields->>'35' is distinct from 'NY' then raise exception 'Invalid lease fields.'; end if;
   update rb_lease_private.drafts set shared=new_fields,contacts='{}',revision=revision+1,changed=clock_timestamp()
     where ref=draft_ref and owner_id=me and revision=expected_revision;
   if not found then raise exception 'Draft unavailable or changed. Refresh before editing.'; end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('ref',ref,'label',property_label,'revision',revision,
 'changed',changed,'fields',case when view_as='landlord' then shared||contacts else shared end)
 order by changed desc),'[]') into result from rb_lease_private.drafts
 where (case when view_as='landlord' then owner_id else tenant_id end)=me;
 return result;
end $$;
revoke all on function public.rb_shared_leases(text,text,int,jsonb) from public,anon;
grant execute on function public.rb_shared_leases(text,text,int,jsonb) to authenticated;
commit;
