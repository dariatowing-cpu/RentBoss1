-- RentBoss1 owner-reviewed production installation.
-- Target: original RentBoss1 Supabase project vuhavhknmgyiyqfakfyj.
-- Run this complete script once in SQL Editor, only on that project.
-- Installs new schema, private immutable documents and signing gates, and updates the
-- portal approval bridge to carry application lease options. No production rows
-- are changed by installation. Existing completed leases and audit records are checked.
-- Both live signing flags remain FALSE. A separate verified release step enables them.
begin;

create temporary table rb_protected_lease_release_baseline on commit drop as
select (select count(*) from public.lease_drafts) as lease_count,
       (select count(*) from public.lease_signature_audit) as audit_count,
       (select md5(coalesce(string_agg(md5(to_jsonb(l)::text),',' order by l.id),''))
          from public.lease_drafts l
          where l.landlord_signed_at is not null or l.tenant_signed_at is not null) as signed_digest;
do $$ begin
 if to_regclass('private.rb_master_release') is not null or to_regclass('private.rb_revision_release') is not null or to_regclass('private.rb_lease_revision_drafts') is not null or to_regclass('private.rb_signed_lease_revisions') is not null or to_regclass('private.rb_master_pdf') is not null then raise exception 'Release schema already exists; inspect before reapplying'; end if;
end $$;
-- Master lease schema; verified on isolated hosted staging.
-- Legal clearance confirmed by owner and isolated hosted tests passed. Flags remain off.

create table if not exists private.rb_master_release (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into private.rb_master_release(singleton,enabled) values(true,false) on conflict do nothing;
alter table private.rb_master_release enable row level security;
revoke all on private.rb_master_release from public,anon,authenticated;

create table if not exists private.rb_master_consent (
 lease_id uuid not null references public.lease_drafts(id) on delete restrict,
 signer_id uuid not null, signer_role text not null check(signer_role in ('landlord','tenant')),
 consent_version text not null, agreement_sha256 text not null, signed_at timestamptz not null default now(),
 primary key(lease_id,signer_role)
);
alter table private.rb_master_consent enable row level security;
revoke all on private.rb_master_consent from public,anon,authenticated,service_role;
-- Existing private.record_lease_signature() remains authoritative for the audit.
-- Prevent both direct client status writes and legacy RPC signing of master drafts.
create or replace function private.rb_guard_master_signing()
returns trigger language plpgsql set search_path='' as $$
begin
  if TG_OP='INSERT' then
    if coalesce(new.lease_content,'') ~ '"master"[[:space:]]*:[[:space:]]*3' and
      (new.status is distinct from 'draft' or new.landlord_signature is not null or new.tenant_signature is not null
      or new.landlord_signed_at is not null or new.tenant_signed_at is not null or new.sent_at is not null) then
      raise exception 'Master lease must be inserted unsigned';
    end if;
    return new;
  end if;
  if coalesce(old.lease_content,'') ~ '"master"[[:space:]]*:[[:space:]]*3'
     and not (coalesce(new.lease_content,'') ~ '"master"[[:space:]]*:[[:space:]]*3') then
    raise exception 'Master packet cannot be removed from existing master drafts';
  end if;
  if (coalesce(old.lease_content,'') ~ '"master"[[:space:]]*:[[:space:]]*3' or coalesce(new.lease_content,'') ~ '"master"[[:space:]]*:[[:space:]]*3')
     and (old.landlord_signed_at is distinct from new.landlord_signed_at
       or old.tenant_signed_at is distinct from new.tenant_signed_at
       or old.landlord_signature is distinct from new.landlord_signature
       or old.tenant_signature is distinct from new.tenant_signature
       or (old.status='draft' and new.status is distinct from 'draft')) then
    if current_setting('rentboss.master_signing',true) is distinct from old.id::text
       or current_user in ('anon','authenticated') then
      raise exception 'Use reviewed master lease signing';
    end if;
  end if;
  -- Sending may not rebind a master lease's tenant after signature.
  if coalesce(old.lease_content,'') ~ '"master"[[:space:]]*:[[:space:]]*3' and old.landlord_signed_at is not null
    and (old.tenant_id is distinct from new.tenant_id or old.tenant_name is distinct from new.tenant_name
      or old.tenant_email is distinct from new.tenant_email) then
    raise exception 'Signed master lease party cannot change';
  end if;
  return new;
end $$;
revoke all on function private.rb_guard_master_signing() from public,anon,authenticated;

create trigger rb_guard_master_signing before insert or update on public.lease_drafts
for each row execute function private.rb_guard_master_signing();

create or replace function private.rb_sign_master_lease(
 p_lease_id uuid,p_role text,p_signature text,p_consent boolean,p_content text,p_terms text
) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.lease_drafts%rowtype; f jsonb; rent numeric; deposit numeric; who uuid:=auth.uid(); signed_id uuid; packet jsonb;
begin
 if who is null or p_consent is distinct from true or p_role is null or p_role not in ('landlord','tenant') then raise insufficient_privilege; end if;
 if not exists(select 1 from private.rb_master_release where singleton and enabled) then
   raise exception 'Master lease signing is disabled pending staging tests and legal review';
 end if;
 select * into l from public.lease_drafts where id=p_lease_id
   and (case when p_role='landlord' then landlord_id else tenant_id end)=who for update;
 if not found or l.lease_content is distinct from p_content or coalesce(l.custom_terms,'') is distinct from coalesce(p_terms,'') then
   raise exception 'Lease changed or unavailable; reopen and review';
 end if;
 if (length(l.lease_content)-length(replace(l.lease_content,'[RentBoss1 NY PDF v1] ','')))<>length('[RentBoss1 NY PDF v1] ') then
   raise exception 'Invalid master packet';
 end if;
 packet:=split_part(split_part(l.lease_content,'[RentBoss1 NY PDF v1] ',2),chr(10),1)::jsonb;
 if packet->>'master' is distinct from '3' or packet->>'app' is distinct from l.application_id::text
   or packet->>'template' is distinct from 'b7115a5b1ab4e46c68f003d5ada5d8eba1e0d53c938bacca6e548d0d77c890d7' then
   raise exception 'Invalid master template or application';
 end if;
 if position('NEW YORK MANDATORY RIGHTS RIDER (staging draft, legal review required)' in l.lease_content)=0 then raise exception 'Protective rider absent'; end if;
 f:=packet->'fields';
 if jsonb_typeof(f) is distinct from 'object' or packet->>'legacy' is distinct from 'false' then raise exception 'Invalid master fields'; end if;
 if exists(select 1 from jsonb_each_text(f) as x(k,v) where k in ('21','22','23','24','25','26','116','104','105','107','108','110','111','114','115','117','118') and trim(v)<>'') then raise exception 'Only one authenticated signer per party is supported'; end if;
 if coalesce(f->>'40','false')='true' or coalesce(f->>'38','')<>'' or coalesce(f->>'41','false')='true' or coalesce(f->>'42','false')='true' or coalesce(f->>'82','false')='true' or coalesce(f->>'83','false')='true' then raise exception 'These options need an updated PDF template before signing'; end if;
 if coalesce(f->>'46','') !~ '^[0-9]+([.][0-9]{1,2})?$' or coalesce(f->>'56','') !~ '^[0-9]+([.][0-9]{1,2})?$' then raise exception 'Invalid rent or deposit'; end if;
 rent:=(f->>'46')::numeric; deposit:=(f->>'56')::numeric;
 if rent<=0 or deposit>rent or exists(select from jsonb_each_text(f) as x(k,v) where k in ('57','58','59') and trim(v)<>'' and v !~ '^0([.]0{1,2})?$') then raise exception 'Invalid security deposit or move-in fee'; end if;
 if coalesce(f->>'119','')<>'' and (f->>'119' !~ '^[0-9]+([.][0-9]{1,2})?$' or (f->>'119')::numeric>20) then raise exception 'Returned payment fee requires review'; end if;
 if coalesce(f->>'89','')<>'' and (f->>'89' !~ '^[0-9]+([.][0-9]{1,2})?$' or (f->>'89')::numeric>least(50,rent*.05)) then raise exception 'Late fee exceeds cap'; end if;
 if (coalesce(f->>'91','false')='true')=(coalesce(f->>'92','false')='true') or (f->>'91'='true' and coalesce(trim(f->>'93'),'')='') then raise exception 'Sprinkler disclosure incomplete'; end if;
 if (coalesce(f->>'94','false')='true')=(coalesce(f->>'95','false')='true') then raise exception 'Rent stabilization disclosure incomplete'; end if;
 if not exists(select from public.applications a join public.properties p on p.id=a.property_id join public.landlords o on o.id=a.landlord_id where a.id=l.application_id and a.status='approved' and a.landlord_id=l.landlord_id and a.tenant_id=l.tenant_id and a.property_id=l.property_id and p.landlord_id=l.landlord_id and a.applicant_name=l.tenant_name and o.status='approved' and lower(trim(o.full_name))=lower(trim(f->>'113')) and p.address=f->>'32' and upper(p.state) in ('NY','NEW YORK')) then raise exception 'Application or property binding changed'; end if;
 if lower(trim(p_signature)) is distinct from lower(trim(case when p_role='tenant' then l.tenant_name else packet->'fields'->>'113' end)) then
   raise exception 'Signature must match recorded legal name';
 end if;
 if packet->'fields'->>'18' is distinct from l.tenant_name
   or packet->'fields'->>'37' is distinct from l.lease_start::text
   or (packet->'fields'->>'46')::numeric is distinct from l.monthly_rent then raise exception 'Master field mismatch'; end if;
 if p_role='landlord' then
   if l.status<>'draft' or l.landlord_signed_at is not null or l.tenant_signed_at is not null then raise exception 'Not an unsigned draft'; end if;
 else
   if l.status<>'sent' or l.landlord_signed_at is null or l.tenant_signed_at is not null then raise exception 'Landlord must sign first'; end if;
 end if;
 perform set_config('rentboss.master_signing',l.id::text,true);
 if p_role='landlord' then
   signed_id:=private.rb_landlord_sign_first(l.id,p_signature,true);
 else
   signed_id:=private.sign_rental_lease(l.id,p_signature,true);
 end if;
 insert into private.rb_master_consent(lease_id,signer_id,signer_role,consent_version,agreement_sha256)
 values(l.id,who,p_role,'reviewed-electronic-signature-v1',encode(sha256(convert_to(jsonb_build_array(l.lease_content,coalesce(l.custom_terms,''))::text,'UTF8')),'hex'));
 perform set_config('rentboss.master_signing','',true);
 return signed_id;
end $$;
revoke all on function private.rb_sign_master_lease(uuid,text,text,boolean,text,text) from public,anon;
grant execute on function private.rb_sign_master_lease(uuid,text,text,boolean,text,text) to authenticated;
create or replace function public.rb_sign_master_lease(
 p_lease_id uuid,p_role text,p_signature text,p_consent boolean,p_content text,p_terms text
) returns uuid language sql set search_path='' as $$
 select private.rb_sign_master_lease(p_lease_id,p_role,p_signature,p_consent,p_content,p_terms)
$$;
revoke all on function public.rb_sign_master_lease(uuid,text,text,boolean,text,text) from public,anon;
grant execute on function public.rb_sign_master_lease(uuid,text,text,boolean,text,text) to authenticated;
notify pgrst,'reload schema';

-- Canonical master PDF storage, installed after master schema.
-- Canonical PDF bytes may be written ONLY by a trusted renderer (service_role).

create table if not exists private.rb_master_pdf (
 lease_id uuid primary key references public.lease_drafts(id) on delete restrict,
 pdf bytea not null check(octet_length(pdf) between 5 and 10485760 and substring(pdf from 1 for 5)=convert_to('%PDF-','UTF8')),
 sha256 text generated always as (encode(sha256(pdf),'hex')) stored,
 created_at timestamptz default now() not null
);
alter table private.rb_master_pdf enable row level security;
revoke all on private.rb_master_pdf from public,anon,authenticated,service_role;
create or replace function private.rb_pdf_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Canonical signed PDF is immutable'; end $$;
revoke all on function private.rb_pdf_immutable() from public,anon,authenticated;

create trigger rb_pdf_immutable before update or delete on private.rb_master_pdf for each row execute function private.rb_pdf_immutable();
create or replace function public.rb_store_master_pdf(p_lease_id uuid,p_pdf_base64 text) returns text
language plpgsql security definer set search_path='' as $$
declare result text;
begin
 if not exists(select from public.lease_drafts l where l.id=p_lease_id and l.status='completed' and l.landlord_signed_at is not null and l.tenant_signed_at is not null and l.lease_content ~ '"master"[[:space:]]*:[[:space:]]*3') then raise exception 'Lease not completed'; end if;
 if length(p_pdf_base64)>14000000 then raise exception 'PDF too large'; end if;
 insert into private.rb_master_pdf(lease_id,pdf) values(p_lease_id,decode(p_pdf_base64,'base64')) on conflict(lease_id) do nothing;
 select sha256 into result from private.rb_master_pdf where lease_id=p_lease_id;
 return result;
end $$;
revoke all on function public.rb_store_master_pdf(uuid,text) from public,anon,authenticated;
grant execute on function public.rb_store_master_pdf(uuid,text) to service_role;
create or replace function private.rb_read_master_pdf(p_lease_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select from public.lease_drafts l where l.id=p_lease_id and l.status='completed' and auth.uid() in(l.landlord_id,l.tenant_id)) then raise insufficient_privilege; end if;
 select jsonb_build_object('pdf',encode(pdf,'base64'),'sha256',sha256) into result from private.rb_master_pdf where lease_id=p_lease_id;
 return result;
end $$;
revoke all on function private.rb_read_master_pdf(uuid) from public,anon;
grant execute on function private.rb_read_master_pdf(uuid) to authenticated;
create or replace function public.rb_read_master_pdf(p_lease_id uuid) returns jsonb language sql set search_path='' as $$
 select private.rb_read_master_pdf(p_lease_id)
$$;
revoke all on function public.rb_read_master_pdf(uuid) from public,anon;
grant execute on function public.rb_read_master_pdf(uuid) to authenticated;

-- Never update the original signed lease or copy its signatures.
-- This stores a private draft proposal, not a signed or sent agreement.

create schema if not exists private;
create table if not exists private.rb_lease_revision_drafts (
  base_lease_id uuid primary key references public.lease_drafts(id) on delete restrict,
  landlord_id uuid not null,
  proposal jsonb not null,
  updated_at timestamptz not null default now()
);
alter table private.rb_lease_revision_drafts enable row level security;
revoke all on private.rb_lease_revision_drafts from public, anon, authenticated;
create or replace function public.rb_get_lease_revision_draft(p_lease_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare original public.lease_drafts%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.landlords where id=auth.uid() and status='approved') then raise insufficient_privilege; end if;
 select * into original from public.lease_drafts where id=p_lease_id and landlord_id=auth.uid();
 if not found or (original.landlord_signed_at is null and original.tenant_signed_at is null) then raise insufficient_privilege; end if;
 return (select jsonb_build_object('proposal',d.proposal,'updated_at',d.updated_at) from private.rb_lease_revision_drafts d where d.base_lease_id=p_lease_id and d.landlord_id=auth.uid());
end $$;
create or replace function public.rb_save_lease_revision_draft(p_lease_id uuid,p_proposal jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare original public.lease_drafts%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.landlords where id=auth.uid() and status='approved') then raise insufficient_privilege; end if;
 select * into original from public.lease_drafts where id=p_lease_id and landlord_id=auth.uid() for update;
 if not found or (original.landlord_signed_at is null and original.tenant_signed_at is null) then raise insufficient_privilege; end if;
 if jsonb_typeof(p_proposal) is distinct from 'object' or p_proposal - array['fields','content','terms'] <> '{}'::jsonb
    or jsonb_typeof(p_proposal->'fields') is distinct from 'object'
    or jsonb_typeof(p_proposal->'content') is distinct from 'string'
    or jsonb_typeof(p_proposal->'terms') is distinct from 'string'
    or length(p_proposal::text)>80000 then raise exception 'Invalid revision proposal'; end if;
 if exists(select 1 from jsonb_each(p_proposal->'fields') as f(k,v)
    where k not in ('17','18','19','20','21','22','23','24','25','26','27','28','29','30','31','32','33','34','35','36','37','38','39','40','41','42','43','44','46','47','49','50','51','52','53','54','55','56','57','58','59','60','61','62','63','64','65','66','67','68','69','70','71','72','73','74','75','76','77','78','79','80','81','82','83','84','85','86','87','88','89','90','91','92','93','94','95','96','97','98','99','100','101','102','112','113','116','119','120','121','122','123','124','125','126')
    or jsonb_typeof(v) not in ('string','boolean')) then raise exception 'Invalid revision field or signature data'; end if;
 insert into private.rb_lease_revision_drafts(base_lease_id,landlord_id,proposal)
 values(p_lease_id,auth.uid(),p_proposal)
 on conflict(base_lease_id) do update set proposal=excluded.proposal,updated_at=now();
 return p_lease_id;
end $$;
revoke all on function public.rb_get_lease_revision_draft(uuid) from public,anon;
revoke all on function public.rb_save_lease_revision_draft(uuid,jsonb) from public,anon;
grant execute on function public.rb_get_lease_revision_draft(uuid),public.rb_save_lease_revision_draft(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';

-- Install after master-lease-staging.sql and lease-revision-drafts-staging.sql.
-- No original lease or PDF is changed. Release flag remains disabled by default.

create table if not exists private.rb_revision_release (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into private.rb_revision_release values(true,false) on conflict do nothing;
alter table private.rb_revision_release enable row level security;
revoke all on private.rb_revision_release from public,anon,authenticated,service_role;
create table if not exists private.rb_signed_lease_revisions (
 id uuid primary key default gen_random_uuid(),
 base_lease_id uuid not null references public.lease_drafts(id) on delete restrict,
 revision_no integer not null check (revision_no > 0),
 landlord_id uuid not null,
 tenant_id uuid not null check (tenant_id <> landlord_id),
 snapshot jsonb not null,
 agreement_sha256 text not null check (agreement_sha256 ~ '^[a-f0-9]{64}$'),
 landlord_signature text not null,
 landlord_signed_at timestamptz not null default now(),
 landlord_consent_version text not null,
 tenant_signature text,
 tenant_signed_at timestamptz,
 tenant_consent_version text,
 status text not null default 'sent' check(status in ('sent','completed')),
 unique(base_lease_id,revision_no),
 check ((status='sent' and tenant_signature is null and tenant_signed_at is null and tenant_consent_version is null)
    or (status='completed' and tenant_signature is not null and tenant_signed_at is not null and tenant_consent_version is not null))
);
create unique index if not exists rb_one_pending_revision on private.rb_signed_lease_revisions(base_lease_id) where status='sent';
alter table private.rb_signed_lease_revisions enable row level security;
revoke all on private.rb_signed_lease_revisions from public,anon,authenticated,service_role;
create table if not exists private.rb_revision_reviews (
 base_lease_id uuid not null references public.lease_drafts(id) on delete restrict,
 agreement_sha256 text not null check(agreement_sha256 ~ '^[a-f0-9]{64}$'),
 reviewed_at timestamptz not null default now(),
 primary key(base_lease_id,agreement_sha256)
);
alter table private.rb_revision_reviews enable row level security;
revoke all on private.rb_revision_reviews from public,anon,authenticated,service_role;
create table if not exists private.rb_revision_pdfs (
 revision_id uuid primary key references private.rb_signed_lease_revisions(id) on delete restrict,
 pdf bytea not null check(octet_length(pdf) between 5 and 10485760 and substring(pdf from 1 for 5)=convert_to('%PDF-','UTF8')),
 sha256 text generated always as (encode(sha256(pdf),'hex')) stored,
 created_at timestamptz not null default now()
);
alter table private.rb_revision_pdfs enable row level security;
revoke all on private.rb_revision_pdfs from public,anon,authenticated,service_role;

create or replace function private.rb_guard_revision_history() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'Signed revision history is immutable'; end if;
 if old.status<>'sent' or new.status<>'completed'
 or (to_jsonb(old)-array['status','tenant_signature','tenant_signed_at','tenant_consent_version'])
    is distinct from (to_jsonb(new)-array['status','tenant_signature','tenant_signed_at','tenant_consent_version'])
 then raise exception 'Signed revision history is immutable'; end if;
 return new;
end $$;
revoke all on function private.rb_guard_revision_history() from public,anon,authenticated;

create trigger rb_revision_history_immutable before update or delete on private.rb_signed_lease_revisions
for each row execute function private.rb_guard_revision_history();
create or replace function private.rb_guard_revision_pdf() returns trigger
language plpgsql set search_path='' as $$ begin raise exception 'Signed revision PDF is immutable'; end $$;
revoke all on function private.rb_guard_revision_pdf() from public,anon,authenticated;

create trigger rb_revision_pdf_immutable before update or delete on private.rb_revision_pdfs
for each row execute function private.rb_guard_revision_pdf();

-- The original signed row and proposal are serialized under the original lease lock.
create or replace function private.rb_revision_snapshot(p_lease_id uuid) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare l public.lease_drafts%rowtype; d private.rb_lease_revision_drafts%rowtype;
 prior private.rb_signed_lease_revisions%rowtype; f jsonb; original_fields jsonb; property_row public.properties%rowtype;
 n integer; pair integer[]; selected_count integer; k text; v text; rent numeric; deposit numeric;
begin
 select * into l from public.lease_drafts where id=p_lease_id and landlord_id=auth.uid() for update;
 if not found or auth.uid() is null or not exists(select from public.landlords where id=auth.uid() and status='approved')
  or l.status<>'completed' or l.landlord_signed_at is null or l.tenant_signed_at is null
  or l.tenant_id is null or l.tenant_id=l.landlord_id or l.property_id is null or l.application_id is null
  or nullif(btrim(l.landlord_signature),'') is null or nullif(btrim(l.tenant_signature),'') is null
  or lower(btrim(l.tenant_signature)) is distinct from lower(btrim(l.tenant_name))
 then raise exception 'A completed agreement with two linked, original signers is required'; end if;
 select * into property_row from public.properties where id=l.property_id and landlord_id=l.landlord_id;
 if not found then raise exception 'The original property link is unavailable'; end if;
 if exists(select from private.rb_signed_lease_revisions where base_lease_id=l.id and status='sent') then
   raise exception 'A revision is already awaiting the tenant signature'; end if;
 select * into d from private.rb_lease_revision_drafts where base_lease_id=l.id and landlord_id=auth.uid();
 if not found then raise exception 'Save your revision draft before reviewing it'; end if;
 select * into prior from private.rb_signed_lease_revisions where base_lease_id=l.id and status='completed' order by revision_no desc limit 1;
 if prior.id is not null and d.updated_at<prior.tenant_signed_at then raise exception 'Draft predates the latest signed revision. Save and review an updated draft'; end if;
 f:=d.proposal->'fields';
 if nullif(btrim(d.proposal->>'content'),'') is null then raise exception 'Revised agreement wording is required'; end if;
 if length(d.proposal::text)>80000 then raise exception 'Revision too large'; end if;
 -- This workflow preserves the original two signing parties. Extra adults must use a separate verified signing workflow.
 if exists(select from jsonb_each_text(f) as x(k,v) where x.k in ('21','22','23','24','25','26','116') and btrim(x.v)<>'')
 then raise exception 'Additional signers require independent authenticated signing'; end if;
 if (nullif(btrim(f->>'18'),'') is not null and lower(btrim(f->>'18'))<>lower(btrim(l.tenant_name)))
 or (nullif(btrim(f->>'28'),'') is not null and lower(btrim(f->>'28'))<>lower(btrim(l.landlord_signature)))
 or (nullif(btrim(f->>'113'),'') is not null and lower(btrim(f->>'113'))<>lower(btrim(l.landlord_signature)))
 then raise exception 'Original signing parties cannot be changed in an amendment'; end if;
 -- Use original packet property fields, not a later listing edit, when available.
 if l.lease_content like '%[RentBoss1 NY PDF v1] %' then
  original_fields:=(split_part(split_part(l.lease_content,'[RentBoss1 NY PDF v1] ',2),chr(10),1)::jsonb)->'fields';
 else
  original_fields:=jsonb_build_object('32',property_row.address,'33',property_row.unit_number,'34',property_row.city,'35',property_row.state);
 end if;
 foreach n in array array[32,33,34,35,36] loop
  if nullif(btrim(f->>n::text),'') is not null and nullif(btrim(original_fields->>n::text),'') is not null
     and lower(btrim(f->>n::text))<>lower(btrim(original_fields->>n::text))
   then raise exception 'Original property cannot be changed in an amendment'; end if;
 end loop;
 foreach n in array array[61,62,63,64,65,66,67,68,69,70,71] loop
  if coalesce(f->>n::text,'') not in ('','Landlord','Tenant','Not applicable') then raise exception 'Invalid utility responsibility'; end if;
 end loop;
 foreach pair slice 1 in array array[[39,40,0],[41,42,0],[75,76,0],[81,82,83],[84,85,0],[91,92,0],[94,95,0]] loop
  select count(*) into selected_count from unnest(pair) as x(i) where f->>i::text in ('true','monthly-v1');
  if selected_count>1 then raise exception 'Choose only one option in each exclusive group'; end if;
 end loop;
 if exists(select from jsonb_each(f) x(k,v) where
    (x.k in ('39','40','41','42','49','50','51','52','53','54','55','75','76','81','82','83','84','85','91','92','94','95','96','97','98','99','100','121','122','123','124','125','126')
      and jsonb_typeof(x.v)<>'boolean' and not (x.k='39' and x.v='"monthly-v1"'::jsonb))
    or (x.k not in ('39','40','41','42','49','50','51','52','53','54','55','75','76','81','82','83','84','85','91','92','94','95','96','97','98','99','100','121','122','123','124','125','126') and jsonb_typeof(x.v)<>'string'))
 then raise exception 'Invalid lease field type'; end if;
 if f->>'40'='true' then
  if coalesce(f->>'38','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(nullif(f->>'37',''),l.lease_start::text) is null
   then raise exception 'Fixed term requires start and end dates'; end if;
  if (f->>'38')::date<=coalesce(nullif(f->>'37','')::date,l.lease_start)
   then raise exception 'Fixed term end date must be after start date'; end if;
 end if;
 -- Preserve the conservative financial validation used in the master workflow.
 rent:=l.monthly_rent;
 if coalesce(f->>'46','')<>'' then
   if f->>'46' !~ '^[0-9]+([.][0-9]{1,2})?$' then raise exception 'Invalid rent'; end if;
   rent:=(f->>'46')::numeric;
 end if;
 if rent is null or rent<=0 then raise exception 'Positive monthly rent required'; end if;
 foreach k in array array['47','56','57','58','59','60','89','119'] loop
  v:=f->>k;
  if coalesce(v,'')<>'' and v !~ '^[0-9]+([.][0-9]{1,2})?$' then raise exception 'Invalid monetary field %',k; end if;
 end loop;
 if coalesce(f->>'56','')<>'' and (f->>'56')::numeric>rent then raise exception 'Security deposit exceeds cap'; end if;
 if exists(select from jsonb_each_text(f) x(k,v) where x.k in ('57','58','59') and nullif(x.v,'') is not null and x.v !~ '^0([.]0{1,2})?$')
 then raise exception 'Additional deposits and move-in fees require review'; end if;
 if coalesce(f->>'89','')<>'' and (f->>'89')::numeric>least(50,rent*.05) then raise exception 'Late fee exceeds cap'; end if;
 if coalesce(f->>'119','')<>'' and (f->>'119')::numeric>20 then raise exception 'Returned payment fee requires review'; end if;
 return jsonb_build_object(
  'format','rentboss-amendment-v1','base_lease_id',l.id,'revision_no',coalesce(prior.revision_no,0)+1,
  'prior_revision_id',prior.id,'prior_revision_sha256',prior.agreement_sha256,
  'original_sha256',encode(sha256(convert_to(jsonb_build_array(l.id,l.lease_content,l.custom_terms,l.landlord_signature,l.landlord_signed_at,l.tenant_signature,l.tenant_signed_at)::text,'UTF8')),'hex'),
  'property_id',l.property_id,'property_address',concat_ws(', ',original_fields->>'32',nullif(original_fields->>'33',''),original_fields->>'34',original_fields->>'35',original_fields->>'36'),
  'landlord_name',btrim(l.landlord_signature),'tenant_name',btrim(l.tenant_signature),
  'proposal',d.proposal);
end $$;
revoke all on function private.rb_revision_snapshot(uuid) from public,anon,authenticated,service_role;

create or replace function private.rb_preview_revision(p_lease_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s jsonb;
begin
 s:=private.rb_revision_snapshot(p_lease_id);
 return jsonb_build_object('snapshot',s,'agreement_sha256',encode(sha256(convert_to(s::text,'UTF8')),'hex'));
end $$;
create or replace function private.rb_landlord_sign_revision(p_lease_id uuid,p_review_sha256 text,p_signature text,p_consent boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare s jsonb; h text; original public.lease_drafts%rowtype; result uuid;
begin
 if auth.uid() is null or p_consent is distinct from true then raise insufficient_privilege; end if;
 if not exists(select from private.rb_master_release where singleton and enabled) or not exists(select from private.rb_revision_release where singleton and enabled) then raise exception 'Live revision signing disabled pending release approval'; end if;
 s:=private.rb_revision_snapshot(p_lease_id);
 h:=encode(sha256(convert_to(s::text,'UTF8')),'hex');
 if h is distinct from p_review_sha256 then raise exception 'Revision changed; review the new PDF before signing'; end if;
 if not exists(select from private.rb_revision_reviews where base_lease_id=p_lease_id and agreement_sha256=h) then raise exception 'Generate the verified review PDF before signing'; end if;
 if lower(btrim(p_signature)) is distinct from lower(s->>'landlord_name') then raise exception 'Signature must match original landlord'; end if;
 select * into original from public.lease_drafts where id=p_lease_id;
 insert into private.rb_signed_lease_revisions(base_lease_id,revision_no,landlord_id,tenant_id,snapshot,agreement_sha256,landlord_signature,landlord_consent_version)
 values(p_lease_id,(s->>'revision_no')::integer,original.landlord_id,original.tenant_id,s,h,btrim(p_signature),'revision-consent-v1')
 returning id into result;
 delete from private.rb_lease_revision_drafts where base_lease_id=p_lease_id;
 return result;
end $$;
create or replace function private.rb_tenant_sign_revision(p_revision_id uuid,p_review_sha256 text,p_signature text,p_consent boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare r private.rb_signed_lease_revisions%rowtype;
begin
 if auth.uid() is null or p_consent is distinct from true then raise insufficient_privilege; end if;
 if not exists(select from private.rb_master_release where singleton and enabled) or not exists(select from private.rb_revision_release where singleton and enabled) then raise exception 'Live revision signing disabled pending release approval'; end if;
 select * into r from private.rb_signed_lease_revisions where id=p_revision_id and tenant_id=auth.uid() for update;
 if not found then raise insufficient_privilege; end if;
 if r.status<>'sent' then raise exception 'Revision already signed'; end if;
 if r.agreement_sha256 is distinct from p_review_sha256 then raise exception 'Review the exact revision before signing'; end if;
 if lower(btrim(p_signature)) is distinct from lower(r.snapshot->>'tenant_name') then raise exception 'Signature must match original tenant'; end if;
 update private.rb_signed_lease_revisions set status='completed',tenant_signature=btrim(p_signature),tenant_signed_at=clock_timestamp(),tenant_consent_version='revision-consent-v1' where id=r.id;
 return r.id;
end $$;

create or replace function private.rb_list_lease_revisions(p_lease_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select from public.lease_drafts l where l.id=p_lease_id and auth.uid() in(l.landlord_id,l.tenant_id) and l.status='completed') then raise insufficient_privilege; end if;
 return coalesce((select jsonb_agg(to_jsonb(r) order by r.revision_no desc) from private.rb_signed_lease_revisions r where r.base_lease_id=p_lease_id and auth.uid() in(r.landlord_id,r.tenant_id)),'[]'::jsonb);
end $$;
create or replace function private.rb_get_lease_revision(p_revision_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 select to_jsonb(r) into result from private.rb_signed_lease_revisions r where id=p_revision_id and auth.uid() in(r.landlord_id,r.tenant_id);
 if result is null then raise insufficient_privilege; end if;
 return result;
end $$;
create or replace function private.rb_read_revision_pdf(p_revision_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select from private.rb_signed_lease_revisions where id=p_revision_id and status='completed' and auth.uid() in(landlord_id,tenant_id)) then raise insufficient_privilege; end if;
 return (select jsonb_build_object('pdf',encode(pdf,'base64'),'sha256',sha256) from private.rb_revision_pdfs where revision_id=p_revision_id);
end $$;

-- Trusted PDF renderer alone attests successful preview and stores canonical final bytes.
create or replace function private.rb_record_revision_review(p_lease_id uuid,p_agreement_sha256 text) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into private.rb_revision_reviews(base_lease_id,agreement_sha256) values(p_lease_id,p_agreement_sha256) on conflict do nothing;
end $$;
create or replace function private.rb_store_revision_pdf(p_revision_id uuid,p_pdf_base64 text) returns text
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from private.rb_signed_lease_revisions where id=p_revision_id and status='completed') then raise exception 'Revision not completed'; end if;
 if length(p_pdf_base64)>14000000 then raise exception 'PDF too large'; end if;
 insert into private.rb_revision_pdfs(revision_id,pdf) values(p_revision_id,decode(p_pdf_base64,'base64')) on conflict(revision_id) do nothing;
 return (select sha256 from private.rb_revision_pdfs where revision_id=p_revision_id);
end $$;

-- Expose only invoker wrappers; privileged implementations stay in private schema.
revoke all on function private.rb_preview_revision(uuid) from public,anon,authenticated,service_role;
grant execute on function private.rb_preview_revision(uuid) to authenticated;
create or replace function public.rb_preview_revision(p_lease_id uuid) returns jsonb
language sql security invoker set search_path='' as $$ select private.rb_preview_revision(p_lease_id) $$;
revoke all on function public.rb_preview_revision(uuid) from public,anon,authenticated,service_role;
grant execute on function public.rb_preview_revision(uuid) to authenticated;
revoke all on function private.rb_landlord_sign_revision(uuid,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.rb_landlord_sign_revision(uuid,text,text,boolean) to authenticated;
create or replace function public.rb_landlord_sign_revision(p_lease_id uuid,p_review_sha256 text,p_signature text,p_consent boolean) returns uuid
language sql security invoker set search_path='' as $$ select private.rb_landlord_sign_revision(p_lease_id,p_review_sha256,p_signature,p_consent) $$;
revoke all on function public.rb_landlord_sign_revision(uuid,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.rb_landlord_sign_revision(uuid,text,text,boolean) to authenticated;
revoke all on function private.rb_tenant_sign_revision(uuid,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.rb_tenant_sign_revision(uuid,text,text,boolean) to authenticated;
create or replace function public.rb_tenant_sign_revision(p_revision_id uuid,p_review_sha256 text,p_signature text,p_consent boolean) returns uuid
language sql security invoker set search_path='' as $$ select private.rb_tenant_sign_revision(p_revision_id,p_review_sha256,p_signature,p_consent) $$;
revoke all on function public.rb_tenant_sign_revision(uuid,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.rb_tenant_sign_revision(uuid,text,text,boolean) to authenticated;
revoke all on function private.rb_list_lease_revisions(uuid) from public,anon,authenticated,service_role;
grant execute on function private.rb_list_lease_revisions(uuid) to authenticated;
create or replace function public.rb_list_lease_revisions(p_lease_id uuid) returns jsonb
language sql security invoker set search_path='' as $$ select private.rb_list_lease_revisions(p_lease_id) $$;
revoke all on function public.rb_list_lease_revisions(uuid) from public,anon,authenticated,service_role;
grant execute on function public.rb_list_lease_revisions(uuid) to authenticated;
revoke all on function private.rb_get_lease_revision(uuid) from public,anon,authenticated,service_role;
grant execute on function private.rb_get_lease_revision(uuid) to authenticated;
create or replace function public.rb_get_lease_revision(p_revision_id uuid) returns jsonb
language sql security invoker set search_path='' as $$ select private.rb_get_lease_revision(p_revision_id) $$;
revoke all on function public.rb_get_lease_revision(uuid) from public,anon,authenticated,service_role;
grant execute on function public.rb_get_lease_revision(uuid) to authenticated;
revoke all on function private.rb_read_revision_pdf(uuid) from public,anon,authenticated,service_role;
grant execute on function private.rb_read_revision_pdf(uuid) to authenticated;
create or replace function public.rb_read_revision_pdf(p_revision_id uuid) returns jsonb
language sql security invoker set search_path='' as $$ select private.rb_read_revision_pdf(p_revision_id) $$;
revoke all on function public.rb_read_revision_pdf(uuid) from public,anon,authenticated,service_role;
grant execute on function public.rb_read_revision_pdf(uuid) to authenticated;
revoke all on function private.rb_record_revision_review(uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.rb_record_revision_review(uuid,text) to service_role;
create or replace function public.rb_record_revision_review(p_lease_id uuid,p_agreement_sha256 text) returns void
language sql security invoker set search_path='' as $$ select private.rb_record_revision_review(p_lease_id,p_agreement_sha256) $$;
revoke all on function public.rb_record_revision_review(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.rb_record_revision_review(uuid,text) to service_role;
revoke all on function private.rb_store_revision_pdf(uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.rb_store_revision_pdf(uuid,text) to service_role;
create or replace function public.rb_store_revision_pdf(p_revision_id uuid,p_pdf_base64 text) returns text
language sql security invoker set search_path='' as $$ select private.rb_store_revision_pdf(p_revision_id,p_pdf_base64) $$;
revoke all on function public.rb_store_revision_pdf(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.rb_store_revision_pdf(uuid,text) to service_role;
grant usage on schema private to service_role;
notify pgrst,'reload schema';

-- Apply AFTER the master and revision schemas.
-- This RPC exposes only release state, never lease data or ability to enable flags.

create or replace function private.rb_lease_release_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then jsonb_build_object('master_enabled',false,'revision_available',false,'revision_enabled',false)
 else jsonb_build_object(
  'master_enabled',exists(select 1 from private.rb_master_release where singleton and enabled),
  'revision_available',true,
  'revision_enabled',exists(select 1 from private.rb_revision_release where singleton and enabled)
 ) end
$$;
revoke all on function private.rb_lease_release_status() from public,anon,authenticated,service_role;
grant execute on function private.rb_lease_release_status() to authenticated;
create or replace function public.rb_lease_release_status() returns jsonb
language sql stable security invoker set search_path='' as $$ select private.rb_lease_release_status() $$;
revoke all on function public.rb_lease_release_status() from public,anon,authenticated,service_role;
grant execute on function public.rb_lease_release_status() to authenticated;
notify pgrst,'reload schema';

-- Link the older Portal Requests workflow to the existing landlord-first lease editor.
-- Run in the RentBoss1 SQL editor as the project owner; no existing leases are changed.

create or replace function public.rb_approve_portal_for_lease(p_request_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  req public.rb_requests%rowtype;
  prop public.properties%rowtype;
  linked public.applications%rowtype;
  move_date date;
  already_issued boolean;
begin
  if me is null or not exists (
    select 1 from public.landlords l where l.id=me and l.status='approved'
  ) then raise insufficient_privilege; end if;
  select r.* into req from public.rb_requests r
    where r.id=p_request_id and r.owner_id=me for update;
  if not found or coalesce(req.decision,'') not in ('pending','approved','rejected') then
    raise exception 'This portal application is not available for approval.';
  end if;
  select p.* into prop from public.properties p
    where p.id::text=req.property_code and p.landlord_id=me;
  if not found then raise exception 'The application property is unavailable.'; end if;
  if req.applicant=me or not exists (
    select 1 from auth.users u join public.rb_tenant_reviews tr on tr.id=u.id
    where u.id=req.applicant and u.deleted_at is null and tr.status='approved'
      and not exists(select 1 from public.landlords l where l.id=u.id)
  ) then raise exception 'The applicant does not have an active approved tenant account.'; end if;
  if nullif(trim(req.answers->>'full_name'),'') is null then
    raise exception 'The applicant legal name is missing.';
  end if;
  -- Do not issue a second agreement when either legacy signing path already issued one.
  if to_regclass('rb_inbox_private.leases') is not null then
    execute 'select exists(select 1 from rb_inbox_private.leases where request_id=$1)'
      into already_issued using req.id;
    if already_issued then raise exception 'A portal lease already exists. Review it in the existing tenant conversation.'; end if;
  end if;
  if to_regclass('rb_lease_private.executions') is not null then
    execute 'select exists(select 1 from rb_lease_private.executions where ref=$1)'
      into already_issued using 'rb_requests:'||req.id::text;
    if already_issued then raise exception 'A New York agreement has already been issued. Review the existing lease.'; end if;
  end if;
  -- Serialize conversions for the same owner and tenant/property.
  perform pg_advisory_xact_lock(hashtextextended(me::text||':'||req.applicant::text||':'||prop.id::text,0));
  select a.* into linked from public.applications a where a.id=req.id for update;
  if found then
    if linked.landlord_id is distinct from me or linked.tenant_id is distinct from req.applicant
       or linked.property_id is distinct from prop.id then raise exception 'Conflicting application link.'; end if;
    if coalesce(linked.status::text,'') not in ('pending','approved','rejected') then raise exception 'Review the existing rental application before approving it.'; end if;
  else
    -- Never infer an identity by name/email or silently reuse a different application.
    if exists(select 1 from public.applications a where a.landlord_id=me
      and a.tenant_id=req.applicant and a.property_id=prop.id) then
      raise exception 'A rental application already exists for this tenant and property. Open it under Rental applications to avoid a duplicate lease.';
    end if;
    if nullif(req.answers->>'move','') is not null then
      begin move_date := (req.answers->>'move')::date;
      exception when invalid_datetime_format or datetime_field_overflow then move_date := null; end;
    end if;
    insert into public.applications
      (id,landlord_id,tenant_id,property_id,applicant_name,applicant_email,applicant_phone,move_in_date,applicant_notes,status)
    values
      (req.id,me,req.applicant,prop.id,trim(req.answers->>'full_name'),
       nullif(trim(req.answers->>'email'),''),nullif(trim(req.answers->>'phone'),''),move_date,case when length(req.answers->>'lease_preferences')<=3000 then req.answers->>'lease_preferences' end,'pending')
    returning * into linked;
  end if;
  if linked.status is distinct from 'approved' then
    perform public.review_rental_application(p_application_id=>linked.id,p_status=>'approved',p_notes=>linked.landlord_notes);
  end if;
  if not exists(select 1 from public.applications a where a.id=linked.id and a.landlord_id=me and a.status='approved') then
    raise exception 'The application could not be approved.';
  end if;
  update public.rb_requests set decision='approved' where id=req.id and owner_id=me;
  return linked.id;
end;
$$;
revoke all on function public.rb_approve_portal_for_lease(uuid) from public, anon;
grant execute on function public.rb_approve_portal_for_lease(uuid) to authenticated;
notify pgrst, 'reload schema';

select 'INSTALLED' as portal_approval_lease_status
where to_regprocedure('public.rb_approve_portal_for_lease(uuid)') is not null;


do $$
begin
 if not exists (
   select 1 from pg_temp.rb_protected_lease_release_baseline b
   where b.lease_count=(select count(*) from public.lease_drafts)
     and b.audit_count=(select count(*) from public.lease_signature_audit)
     and b.signed_digest=(select md5(coalesce(string_agg(md5(to_jsonb(l)::text),',' order by l.id),''))
      from public.lease_drafts l where l.landlord_signed_at is not null or l.tenant_signed_at is not null)
 ) then raise exception 'Original lease/audit verification failed; installation rolled back'; end if;
 if exists(select 1 from private.rb_master_release where enabled)
    or exists(select 1 from private.rb_revision_release where enabled)
 then raise exception 'Release gates must remain disabled during installation'; end if;
end $$;

commit;

select 'INSTALLED; original leases and audit records verified; signing disabled pending final release' as installation,
 (select enabled from private.rb_master_release where singleton) as master_enabled,
 (select enabled from private.rb_revision_release where singleton) as revision_enabled;
