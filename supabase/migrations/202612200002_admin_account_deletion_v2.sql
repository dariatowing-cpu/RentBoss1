-- RentBoss1 account cleanup v2. Run in the project SQL editor as postgres.
-- Installation does not delete accounts. No signed or sent lease is removed.
BEGIN;
CREATE SCHEMA IF NOT EXISTS private;
DO $preflight$
DECLARE rel text;
BEGIN
  FOREACH rel IN ARRAY ARRAY['public.admin_users','public.landlords','public.tenants',
    'public.properties','public.applications','public.rb_requests','public.lease_drafts',
    'public.lease_agreements','public.lease_signature_audit','public.screening_requests',
    'public.payments','public.payment_settings','public.subscriptions',
    'public.rb_guest_inquiries','public.rb_tenant_reviews'] LOOP
    IF to_regclass(rel) IS NULL THEN
      RAISE EXCEPTION 'RentBoss1 setup incomplete: missing %; no changes installed',rel;
    END IF;
  END LOOP;
END;
$preflight$;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.admin_users FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS public.rb_admin_archive (
  kind text NOT NULL CHECK (kind IN ('tenant','landlord')),
  profile_id uuid NOT NULL,
  PRIMARY KEY (kind, profile_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS rb_admin_archive_kind_profile_v2 ON public.rb_admin_archive(kind,profile_id);
ALTER TABLE public.rb_admin_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rb_admin_archive FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rb_admin_archive TO authenticated;
DROP POLICY IF EXISTS rb_archive_admin_v2 ON public.rb_admin_archive;
DROP POLICY IF EXISTS rb_archive_guard_v2 ON public.rb_admin_archive;
CREATE POLICY rb_archive_admin_v2 ON public.rb_admin_archive FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=auth.uid()));
CREATE POLICY rb_archive_guard_v2 ON public.rb_admin_archive AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=auth.uid()));

CREATE OR REPLACE FUNCTION private.rb_delete_account_impl_v2(p_kind text, p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_prop_ids uuid[];
  v_protected boolean;
  v_role text;
  v_app_ids uuid[];
  v_req_ids uuid[];
  v_lease_ids uuid[];
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=auth.uid()) THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('tenant','landlord') OR p_id IS NULL THEN
    RAISE EXCEPTION 'Invalid account';
  END IF;
  IF p_id = auth.uid() OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=p_id)
      THEN
    RAISE EXCEPTION 'Administrator accounts are protected';
  END IF;

  IF to_regclass('public.admins') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.admins WHERE id=$1)' INTO v_protected USING p_id;
    IF v_protected THEN RAISE EXCEPTION 'Administrator accounts are protected'; END IF;
  END IF;

  -- Serialize cleanup and prevent concurrent writes to lease records during checks.
  PERFORM pg_catalog.pg_advisory_xact_lock(76183);
  LOCK TABLE public.lease_drafts, public.lease_agreements,
    public.lease_signature_audit IN SHARE ROW EXCLUSIVE MODE;
  IF to_regclass('rb_inbox_private.leases') IS NOT NULL THEN
    LOCK TABLE rb_inbox_private.leases IN SHARE ROW EXCLUSIVE MODE;
  END IF;
  IF to_regclass('rb_lease_private.executions') IS NOT NULL THEN
    LOCK TABLE rb_lease_private.executions IN SHARE ROW EXCLUSIVE MODE;
  END IF;
  IF to_regclass('rb_lease_private.drafts') IS NOT NULL THEN
    LOCK TABLE rb_lease_private.drafts IN SHARE ROW EXCLUSIVE MODE;
  END IF;
  LOCK TABLE public.properties, public.applications, public.rb_requests, public.tenants,
    public.landlords IN SHARE ROW EXCLUSIVE MODE;
  SELECT raw_user_meta_data->>'requested_role'
    INTO v_role FROM auth.users
    WHERE id=p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Matching login not found'; END IF;
  IF p_kind='landlord' THEN
    IF NOT EXISTS (SELECT 1 FROM public.landlords WHERE id=p_id) THEN
      RAISE EXCEPTION 'Landlord profile not found';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.landlords WHERE id=p_id) OR
       (v_role IS DISTINCT FROM 'tenant' AND
        NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_id)) THEN
      RAISE EXCEPTION 'Selected login is not a tenant';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.landlords WHERE id=p_id) AND
     EXISTS (SELECT 1 FROM public.tenants WHERE id=p_id) THEN
    RAISE EXCEPTION 'Account has multiple roles; review manually';
  END IF;
  IF p_kind='landlord' AND EXISTS
    (SELECT 1 FROM public.tenants WHERE landlord_id=p_id) THEN
    RAISE EXCEPTION 'Landlord has linked tenancy records. Resolve or delete the selected tenants separately before deleting this landlord.';
  END IF;

  SELECT coalesce(array_agg(id),ARRAY[]::uuid[]) INTO v_prop_ids
  FROM public.properties WHERE p_kind='landlord' AND landlord_id=p_id;

  SELECT coalesce(array_agg(a.id),ARRAY[]::uuid[]) INTO v_app_ids
  FROM public.applications a
  WHERE (p_kind='landlord' AND a.landlord_id=p_id)
     OR a.property_id=ANY(v_prop_ids)
     OR (p_kind='tenant' AND a.tenant_id=p_id);

  SELECT coalesce(array_agg(r.id),ARRAY[]::uuid[]) INTO v_req_ids
  FROM public.rb_requests r
  WHERE (p_kind='landlord' AND r.owner_id=p_id)
     OR r.property_code IN (SELECT x::text FROM unnest(v_prop_ids) AS x)
     OR (p_kind='tenant' AND r.applicant=p_id);

  SELECT coalesce(array_agg(l.id),ARRAY[]::uuid[]) INTO v_lease_ids
  FROM public.lease_drafts l
  WHERE (p_kind='landlord' AND l.landlord_id=p_id)
     OR (p_kind='tenant' AND l.tenant_id=p_id)
     OR l.property_id=ANY(v_prop_ids)
     OR l.application_id=ANY(v_app_ids);

  IF EXISTS (SELECT 1 FROM public.lease_agreements
    WHERE landlord_id=p_id OR tenant_user_id=p_id
      OR to_jsonb(lease_agreements)->>'property_id' IN (SELECT x::text FROM unnest(v_prop_ids) AS x)
      OR to_jsonb(lease_agreements)->>'application_id' IN (SELECT x::text FROM unnest(v_app_ids) AS x)) THEN
    RAISE EXCEPTION 'Protected lease agreement exists. Archive this account instead.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.lease_drafts l WHERE l.id=ANY(v_lease_ids)
       AND (l.status IS DISTINCT FROM 'draft' OR l.landlord_signed_at IS NOT NULL
            OR l.tenant_signed_at IS NOT NULL
            OR to_jsonb(l)->>'landlord_signature' IS NOT NULL
            OR to_jsonb(l)->>'tenant_signature' IS NOT NULL))
     OR EXISTS (SELECT 1 FROM public.lease_signature_audit a WHERE lease_id=ANY(v_lease_ids)
       OR p_id::text IN (to_jsonb(a)->>'actor_id',to_jsonb(a)->>'signer_id',to_jsonb(a)->>'user_id',to_jsonb(a)->>'signed_by')) THEN
    RAISE EXCEPTION 'Protected lease or signature audit exists. Archive instead.';
  END IF;
  IF to_regclass('rb_inbox_private.leases') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM rb_inbox_private.leases l
      WHERE (l.request_id=ANY(v_req_ids) OR l.draft_id=ANY(v_lease_ids))
      AND (l.sent_at IS NOT NULL OR l.tenant_signed_at IS NOT NULL OR l.landlord_signed_at IS NOT NULL
           OR l.tenant_signature IS NOT NULL OR l.landlord_signature IS NOT NULL)) THEN
      RAISE EXCEPTION 'Protected sent or signed inbox lease exists. Archive instead.';
    END IF;
    DELETE FROM rb_inbox_private.leases
      WHERE request_id=ANY(v_req_ids) OR draft_id=ANY(v_lease_ids);
  END IF;
  IF to_regclass('rb_lease_private.executions') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM rb_lease_private.executions e
       WHERE e.landlord=p_id OR e.tenant=p_id
          OR EXISTS (SELECT 1 FROM rb_lease_private.drafts d WHERE d.ref=e.ref
              AND (d.owner_id=p_id OR d.tenant_id=p_id))) THEN
      RAISE EXCEPTION 'Protected sent PDF lease exists. Archive instead.';
    END IF;
  END IF;

  IF to_regclass('rb_inbox_private.messages') IS NOT NULL THEN
    DELETE FROM rb_inbox_private.messages WHERE request_id=ANY(v_req_ids);
  END IF;
  IF to_regclass('rb_inbox_private.request_state') IS NOT NULL THEN
    DELETE FROM rb_inbox_private.request_state WHERE request_id=ANY(v_req_ids);
  END IF;
  IF to_regclass('rb_lease_private.drafts') IS NOT NULL THEN
    DELETE FROM rb_lease_private.drafts d
      WHERE d.owner_id=p_id OR d.tenant_id=p_id
        OR d.ref IN (SELECT 'applications:'||x::text FROM unnest(v_app_ids) AS x)
        OR d.ref IN (SELECT 'rb_requests:'||x::text FROM unnest(v_req_ids) AS x);
    -- A reference to any sent PDF is restrictive, causing the transaction to roll back.
  END IF;
  DELETE FROM public.rb_requests WHERE id=ANY(v_req_ids);
  DELETE FROM public.lease_drafts WHERE id=ANY(v_lease_ids);
  DELETE FROM public.screening_requests s
    WHERE (p_kind='landlord' AND s.landlord_id=p_id)
       OR (p_kind='tenant' AND to_jsonb(s)->>'tenant_id'=p_id::text)
       OR (to_jsonb(s)->>'application_id') IN
          (SELECT x::text FROM unnest(v_app_ids) AS x)
       OR (to_jsonb(s)->>'property_id') IN (SELECT x::text FROM unnest(v_prop_ids) AS x);
  DELETE FROM public.payments
    WHERE (p_kind='landlord' AND landlord_id=p_id)
       OR (p_kind='tenant' AND tenant_id=p_id)
       OR to_jsonb(payments)->>'property_id' IN (SELECT x::text FROM unnest(v_prop_ids) AS x);
  DELETE FROM public.applications WHERE id=ANY(v_app_ids);
  DELETE FROM public.rb_guest_inquiries
    WHERE (p_kind='landlord' AND landlord_id=p_id)
       OR property_id=ANY(v_prop_ids);
  -- Guest messages and applications identified only by email are not proof of account ownership.
  IF p_kind='landlord' THEN
    DELETE FROM public.payment_settings WHERE landlord_id=p_id;
    DELETE FROM public.subscriptions WHERE landlord_id=p_id;
    DELETE FROM public.properties WHERE landlord_id=p_id;
    DELETE FROM public.landlords WHERE id=p_id;
  ELSE
    DELETE FROM public.tenants WHERE id=p_id;
  END IF;
  DELETE FROM public.rb_admin_archive WHERE profile_id=p_id AND kind=p_kind;
  DELETE FROM public.rb_tenant_reviews WHERE id=p_id;
  -- Auth foreign keys cascade to sessions and other account-owned records.
  -- Any remaining restrictive foreign key or signed-lease trigger aborts the entire selection.
  DELETE FROM auth.users WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Matching login was not deleted'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION private.rb_delete_account_impl_v2(text,uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rb_delete_accounts_v2(p_kind text,p_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid; v_deleted uuid[]:=ARRAY[]::uuid[];
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=auth.uid()) THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('landlord','tenant') OR
     p_ids IS NULL OR cardinality(p_ids)=0 OR array_position(p_ids,NULL::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid account selection';
  END IF;
  FOR v_id IN SELECT DISTINCT x FROM unnest(p_ids) AS x ORDER BY x LOOP
    PERFORM private.rb_delete_account_impl_v2(p_kind,v_id);
    v_deleted:=array_append(v_deleted,v_id);
  END LOOP;
  RETURN jsonb_build_object('deleted_ids',to_jsonb(v_deleted),'deleted_count',cardinality(v_deleted));
END;
$$;
REVOKE ALL ON FUNCTION public.rb_delete_accounts_v2(text,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_delete_accounts_v2(text,uuid[]) TO authenticated;

-- Versioned endpoint avoids conflicting legacy RPC return types.
CREATE OR REPLACE FUNCTION public.rb_clear_messages_v2()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n bigint:=0; k bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=auth.uid()) THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  DELETE FROM public.rb_guest_inquiries;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF to_regclass('rb_inbox_private.messages') IS NOT NULL THEN
    DELETE FROM rb_inbox_private.messages;
    GET DIAGNOSTICS k=ROW_COUNT;
    n:=n+k;
  END IF;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.rb_clear_messages_v2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_clear_messages_v2() TO authenticated;
create or replace function public.rb_review_tenant(target uuid, decision text)
returns text language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.admin_users where user_id=auth.uid()) then
    raise insufficient_privilege;
  end if;
  if decision is null or decision not in ('approved','pending','rejected') then
    raise exception 'Invalid tenant decision';
  end if;
  if target is null or target=auth.uid() or exists(select 1 from public.admin_users where user_id=target) then
    raise exception 'Administrator accounts are protected';
  end if;
  insert into public.rb_tenant_reviews(id,status)
    select u.id,decision from auth.users u where u.id=target and u.deleted_at is null
      and u.raw_user_meta_data->>'requested_role'='tenant'
      and not exists(select 1 from public.landlords l where l.id=u.id)
    on conflict (id) do update set status=excluded.status;
  if not found then raise exception 'Tenant not found'; end if;
  return decision;
END;
$$;
REVOKE ALL ON FUNCTION public.rb_review_tenant(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_review_tenant(uuid,text) TO authenticated;

-- Disable the obsolete deletion endpoints, if previously installed.
DO $$ BEGIN
  IF to_regprocedure('public.rb_delete_account(text,uuid)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rb_delete_account(text,uuid) FROM PUBLIC, anon, authenticated;
  END IF;
  IF to_regprocedure('public.rb_clear_messages()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rb_clear_messages() FROM PUBLIC, anon, authenticated;
  END IF;
  IF to_regprocedure('public.rb_delete_accounts(text,uuid[])') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rb_delete_accounts(text,uuid[]) FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT 'Account deletion v2 and approval controls installed' AS result;
