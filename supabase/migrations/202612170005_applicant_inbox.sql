begin;
-- Requires the existing rb_requests / rb_tenant_status rental portal migration.
create schema if not exists rb_inbox_private;
revoke all on schema rb_inbox_private from public, anon;
grant usage on schema rb_inbox_private to authenticated;

create table if not exists rb_inbox_private.request_state (
 request_id uuid primary key references public.rb_requests(id) on delete restrict,
 folder text not null default 'inbox' check(folder in ('inbox','archive','trash')),
 landlord_seen timestamptz, tenant_seen timestamptz
);
create table if not exists rb_inbox_private.messages (
 id bigint generated always as identity primary key,
 request_id uuid not null references public.rb_requests(id) on delete restrict,
 sender text not null check(sender in ('landlord','tenant','system')),
 body text not null check(length(body) between 1 and 8000),
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists rb_inbox_messages_request on rb_inbox_private.messages(request_id,created_at);
create table if not exists rb_inbox_private.leases (
 request_id uuid primary key references public.rb_requests(id) on delete restrict,
 draft_id uuid not null,
 property_label text not null,
 tenant_name text not null,
 state text not null,
 terms text not null,
 sent_at timestamptz not null default clock_timestamp(),
 tenant_signature text, tenant_signed_at timestamptz,
 landlord_signature text, landlord_signed_at timestamptz
);
alter table rb_inbox_private.request_state enable row level security;
alter table rb_inbox_private.messages enable row level security;
alter table rb_inbox_private.leases enable row level security;
revoke all on all tables in schema rb_inbox_private from public,anon,authenticated;
revoke all on all sequences in schema rb_inbox_private from public,anon,authenticated;

create or replace function rb_inbox_private.manage(
 op text, request_id uuid default null, input text default null, consent boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid := auth.uid();
 is_landlord boolean;
 is_tenant boolean;
 caller_role text;
 req public.rb_requests%rowtype;
 lease_draft jsonb;
 label text;
 result jsonb;
begin
 if me is null then raise insufficient_privilege; end if;
 is_landlord := exists(select 1 from public.landlords l where l.id=me and l.status='approved');
 is_tenant := coalesce(public.rb_tenant_status()='approved',false);
 if not is_landlord and not is_tenant then raise insufficient_privilege; end if;
 caller_role := case when is_landlord then 'landlord' else 'tenant' end;
 if op='list' then
   return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'property_name',r.property_name,'property_code',r.property_code,
      'decision',r.decision,'folder',case when is_landlord then coalesce(s.folder,'inbox') else 'inbox' end,
      'created_at',r.created_at,'lease_status',case when le.landlord_signed_at is not null then 'countersigned' when le.tenant_signed_at is not null then 'signed' when le.sent_at is not null then 'sent' end,
      'unread',case when is_landlord then
           s.landlord_seen is null or exists(select 1 from rb_inbox_private.messages m where m.request_id=r.id and m.sender in ('tenant','system') and m.created_at > coalesce(s.landlord_seen,'-infinity'::timestamptz))
           else exists(select 1 from rb_inbox_private.messages m where m.request_id=r.id and m.sender in ('landlord','system') and m.created_at > coalesce(s.tenant_seen,'-infinity'::timestamptz)) end
      ) order by r.created_at desc),'[]'::jsonb)
     from public.rb_requests r
     left join rb_inbox_private.request_state s on s.request_id=r.id
     left join rb_inbox_private.leases le on le.request_id=r.id
     where r.owner_id is not null and ((is_landlord and r.owner_id=me) or (not is_landlord and is_tenant and r.applicant=me)));
 end if;
 select r.* into req from public.rb_requests r where r.id=manage.request_id and r.owner_id is not null
  and ((is_landlord and r.owner_id=me) or (not is_landlord and is_tenant and r.applicant=me)) for update;
 if not found then raise insufficient_privilege; end if;
 -- The row lock serializes changes for this conversation.
 if op='thread' then
  return jsonb_build_object('messages',(select coalesce(jsonb_agg(jsonb_build_object('sender',m.sender,'body',m.body,'created_at',m.created_at) order by m.id),'[]'::jsonb) from rb_inbox_private.messages m where m.request_id=req.id),
   'lease',(select to_jsonb(le)-'draft_id' from rb_inbox_private.leases le where le.request_id=req.id));
 elsif op='seen' then
  insert into rb_inbox_private.request_state(request_id,landlord_seen,tenant_seen)
   values(req.id,case when is_landlord then clock_timestamp() end,case when not is_landlord then clock_timestamp() end)
   on conflict on constraint request_state_pkey do update set
   landlord_seen=case when is_landlord then excluded.landlord_seen else request_state.landlord_seen end,
   tenant_seen=case when not is_landlord then excluded.tenant_seen else request_state.tenant_seen end;
 elsif op='folder' and is_landlord and input in ('inbox','archive','trash') then
  insert into rb_inbox_private.request_state(request_id,folder) values(req.id,input)
    on conflict on constraint request_state_pkey do update set folder=excluded.folder;
 elsif op='message' and length(trim(coalesce(input,''))) between 1 and 8000 then
  if is_landlord and exists(select 1 from rb_inbox_private.request_state s where s.request_id=req.id and s.folder='trash') then raise exception 'Restore the application before messaging.'; end if;
  insert into rb_inbox_private.messages(request_id,sender,body) values(req.id,caller_role,trim(input));
 elsif op='send_lease' and is_landlord and consent and req.decision='approved' then
  select to_jsonb(d) into lease_draft from public.lease_drafts d where d.id::text=input and d.landlord_id=me and d.property_id::text=req.property_code and d.status='draft';
  if not found or length(trim(coalesce(lease_draft->>'custom_terms','')))=0 then raise exception 'Choose a saved draft for this property.'; end if;
  if lower(trim(coalesce(lease_draft->>'tenant_name',''))) <> lower(trim(coalesce(req.answers->>'full_name',''))) or length(trim(coalesce(req.answers->>'full_name','')))=0 then raise exception 'The draft tenant name must match the applicant.'; end if;
  select concat_ws(', ',p.address,p.city,p.state) into label from public.properties p where p.id::text=req.property_code and p.landlord_id=me;
  if not found then raise exception 'Property not found'; end if;
  insert into rb_inbox_private.leases(request_id,draft_id,property_label,tenant_name,state,terms)
  values(req.id,(lease_draft->>'id')::uuid,label,lease_draft->>'tenant_name',coalesce(lease_draft->>'state',''),lease_draft->>'custom_terms');
  insert into rb_inbox_private.messages(request_id,sender,body) values(req.id,'landlord','Congratulations! Your rental application has been approved. Your lease is ready in the My Lease tab. Please review the agreement and sign it electronically if you agree.');
 elsif op='sign' and not is_landlord and is_tenant and consent and length(trim(coalesce(input,''))) between 2 and 150 then
  update rb_inbox_private.leases le set tenant_signature=trim(input),tenant_signed_at=clock_timestamp()
   where le.request_id=req.id and le.tenant_signed_at is null;
  if not found then raise exception 'No unsigned lease found.'; end if;
  insert into rb_inbox_private.messages(request_id,sender,body) values(req.id,'tenant','I have signed the lease electronically.');
 elsif op='countersign' and is_landlord and consent and length(trim(coalesce(input,''))) between 2 and 150 then
  update rb_inbox_private.leases le set landlord_signature=trim(input),landlord_signed_at=clock_timestamp()
   where le.request_id=req.id and le.tenant_signed_at is not null and le.landlord_signed_at is null;
  if not found then raise exception 'No tenant-signed lease available.'; end if;
  insert into rb_inbox_private.messages(request_id,sender,body) values(req.id,'landlord','The lease has been countersigned.');
 else raise insufficient_privilege;
 end if;
 return 'true'::jsonb;
end $$;
revoke all on function rb_inbox_private.manage(text,uuid,text,boolean) from public,anon;
grant execute on function rb_inbox_private.manage(text,uuid,text,boolean) to authenticated;
create or replace function public.rb_inbox_api(op text, request_id uuid default null, input text default null, consent boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
 select rb_inbox_private.manage(op,request_id,input,consent)
$$;
revoke all on function public.rb_inbox_api(text,uuid,text,boolean) from public,anon;
grant execute on function public.rb_inbox_api(text,uuid,text,boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
