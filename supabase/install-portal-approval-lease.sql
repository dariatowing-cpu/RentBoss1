-- Link the older Portal Requests workflow to the existing landlord-first lease editor.
-- Run in the RentBoss1 SQL editor as the project owner; no existing leases are changed.
begin;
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
commit;
select 'INSTALLED' as portal_approval_lease_status
where to_regprocedure('public.rb_approve_portal_for_lease(uuid)') is not null;
