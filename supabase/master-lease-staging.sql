-- STAGING ONLY: verified against vuhavhknmgyiyqfakfyj schema on 2026-12-22.
-- Do not apply to production until legal review and isolated integration tests pass.
begin;
create table if not exists private.rb_master_release (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into private.rb_master_release(singleton,enabled) values(true,false) on conflict do nothing;
revoke all on private.rb_master_release from public,anon,authenticated;

-- Existing private.record_lease_signature() remains authoritative for the audit.
-- Prevent both direct client status writes and legacy RPC signing of master drafts.
create or replace function private.rb_guard_master_signing()
returns trigger language plpgsql set search_path='' as $$
begin
  if (coalesce(old.lease_content,'') like '%"master":3%' or coalesce(new.lease_content,'') like '%"master":3%')
     and (old.landlord_signed_at is distinct from new.landlord_signed_at
       or old.tenant_signed_at is distinct from new.tenant_signed_at
       or old.landlord_signature is distinct from new.landlord_signature
       or old.tenant_signature is distinct from new.tenant_signature) then
    if current_setting('rentboss.master_signing',true) is distinct from old.id::text
       or current_user in ('anon','authenticated') then
      raise exception 'Use reviewed master lease signing';
    end if;
  end if;
  -- Sending may not rebind a master lease's tenant after signature.
  if coalesce(old.lease_content,'') like '%"master":3%' and old.landlord_signed_at is not null
    and (old.tenant_id is distinct from new.tenant_id or old.tenant_name is distinct from new.tenant_name
      or old.tenant_email is distinct from new.tenant_email) then
    raise exception 'Signed master lease party cannot change';
  end if;
  return new;
end $$;
revoke all on function private.rb_guard_master_signing() from public,anon,authenticated;
drop trigger if exists rb_guard_master_signing on public.lease_drafts;
create trigger rb_guard_master_signing before update on public.lease_drafts
for each row execute function private.rb_guard_master_signing();

create or replace function private.rb_sign_master_lease(
 p_lease_id uuid,p_role text,p_signature text,p_consent boolean,p_content text,p_terms text
) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.lease_drafts%rowtype; who uuid:=auth.uid(); signed_id uuid; packet jsonb;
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
