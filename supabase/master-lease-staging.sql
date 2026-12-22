-- STAGING ONLY: verified against vuhavhknmgyiyqfakfyj schema on 2026-12-22.
-- Do not apply to production until legal review and isolated integration tests pass.
begin;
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
drop trigger if exists rb_guard_master_signing on public.lease_drafts;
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
commit;
