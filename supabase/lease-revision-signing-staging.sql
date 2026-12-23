-- Install after master-lease-staging.sql and lease-revision-drafts-staging.sql.
-- No original lease or PDF is changed. Release flag remains disabled by default.
begin;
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
drop trigger if exists rb_revision_history_immutable on private.rb_signed_lease_revisions;
create trigger rb_revision_history_immutable before update or delete on private.rb_signed_lease_revisions
for each row execute function private.rb_guard_revision_history();
create or replace function private.rb_guard_revision_pdf() returns trigger
language plpgsql set search_path='' as $$ begin raise exception 'Signed revision PDF is immutable'; end $$;
revoke all on function private.rb_guard_revision_pdf() from public,anon,authenticated;
drop trigger if exists rb_revision_pdf_immutable on private.rb_revision_pdfs;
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
commit;
