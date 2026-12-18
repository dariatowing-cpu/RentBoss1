-- Run after 202612180001_shared_leases.sql
begin;
create table if not exists rb_lease_private.executions(
 ref text primary key references rb_lease_private.drafts(ref),
 revision int not null, document bytea not null, digest text not null,
 landlord uuid not null, tenant uuid not null, sent_at timestamptz not null default clock_timestamp(),
 tenant_name text not null, landlord_name text not null,
 tenant_signed timestamptz, landlord_signed timestamptz,
 consent_text text not null default 'I reviewed this lease, agree to its terms and intend my typed name to be my electronic signature.',
 check(tenant<>landlord), check(landlord_signed is null or tenant_signed is not null)
);
alter table rb_lease_private.executions enable row level security;
revoke all on rb_lease_private.executions from public,anon,authenticated;

-- Protect against older clients writing through the draft RPC.
create or replace function rb_lease_private.guard_execution() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from rb_lease_private.executions where ref=old.ref) then
   raise exception 'This lease has already been sent. Refresh leases.';
 end if;
 return new;
end $$;
revoke all on function rb_lease_private.guard_execution() from public,anon,authenticated;
drop trigger if exists rb_lock_sent on rb_lease_private.drafts;
create trigger rb_lock_sent before update on rb_lease_private.drafts
 for each row execute function rb_lease_private.guard_execution();

create or replace function public.rb_pdf_signing(
 view_as text, op text default 'list', target text default null, rev int default null,
 fields jsonb default null, pdf64 text default null, fingerprint text default null,
 typed_name text default null, consent boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); d rb_lease_private.drafts; e rb_lease_private.executions;
 payload bytea; owner boolean:=view_as='landlord'; expected text;
begin
 if me is null or view_as is null or view_as not in ('tenant','landlord') then raise insufficient_privilege; end if;
 if owner then
   if not exists(select from public.landlords where id=me and status='approved') then raise insufficient_privilege; end if;
 elsif public.rb_tenant_status() is distinct from 'approved' then raise insufficient_privilege;
 end if;
 if op='list' then
   return coalesce((select jsonb_agg(to_jsonb(x)-'document'-'landlord'-'tenant')
      from rb_lease_private.executions x where (case when owner then x.landlord else x.tenant end)=me),'[]');
 end if;
 select * into d from rb_lease_private.drafts where ref=target
   and (case when owner then owner_id else tenant_id end)=me for update;
 if not found or d.revision is distinct from rev then raise exception 'Lease changed or unavailable. Refresh leases.'; end if;
 select * into e from rb_lease_private.executions where ref=target for update;
 if op='send' then
   if not owner or found then raise exception 'Lease cannot be sent.'; end if;
   if not (exists(select from public.applications a where 'applications:'||a.id::text=target
     and a.landlord_id=me and a.tenant_id=d.tenant_id and a.status='approved')
     or exists(select from public.rb_requests r where 'rb_requests:'||r.id::text=target
     and r.owner_id=me and r.applicant=d.tenant_id and r.decision='approved'))
   then raise exception 'Approve the linked application before sending.'; end if;
   if fields is null or length(trim(coalesce(fields->>'18',''))) not between 1 and 120
     or length(trim(coalesce(fields->>'113',''))) not between 1 and 120
     or nullif(trim(fields->>'32'),'') is null or nullif(trim(fields->>'37'),'') is null
     or coalesce(fields->>'46','') !~ '^[0-9]+([.][0-9]{1,2})?$'
     or (fields->>'46')::numeric<=0 or fields ?| array['21','24','116']
     then raise exception 'Enter one tenant, one authorized signer, address, start date and rent.'; end if;
   if pdf64 is null or length(pdf64)>7000000 then raise exception 'Invalid PDF size.'; end if;
   payload:=decode(pdf64,'base64');
   if substring(payload from 1 for 5)<>convert_to('%PDF-','UTF8') or octet_length(payload)<1000
     or encode(sha256(payload),'hex') is distinct from fingerprint then raise exception 'PDF verification failed.'; end if;
   perform public.rb_shared_leases('landlord',target,rev,fields);
   insert into rb_lease_private.executions(ref,revision,document,digest,landlord,tenant,tenant_name,landlord_name)
     values(target,rev+1,payload,fingerprint,me,d.tenant_id,trim(fields->>'18'),trim(fields->>'113')) returning * into e;
 elsif e.ref is null or e.revision<>rev or fingerprint is distinct from e.digest then
   raise exception 'Reopen the current signing copy.';
 elsif op='read' then
   return jsonb_build_object('pdf',encode(e.document,'base64'));
 elsif op='sign' then
   expected:=case when owner then e.landlord_name else e.tenant_name end;
   if consent is not true or trim(typed_name) is distinct from expected then
     raise exception 'Type the exact signer name and confirm consent.'; end if;
   if owner and e.tenant_signed is not null and e.landlord_signed is null then
     update rb_lease_private.executions set landlord_signed=clock_timestamp() where ref=target returning * into e;
   elsif not owner and e.tenant_signed is null then
     update rb_lease_private.executions set tenant_signed=clock_timestamp() where ref=target returning * into e;
   else raise exception 'Signature already recorded or out of order. Refresh leases.'; end if;
 else raise exception 'Invalid action.';
 end if;
 return to_jsonb(e)-'document'-'tenant'-'landlord';
end $$;
revoke all on function public.rb_pdf_signing(text,text,text,int,jsonb,text,text,text,boolean) from public,anon;
grant execute on function public.rb_pdf_signing(text,text,text,int,jsonb,text,text,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
