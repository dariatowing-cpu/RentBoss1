-- Install only: no account is deleted until an administrator confirms in RentBoss1.
BEGIN;
CREATE OR REPLACE FUNCTION private.rb_delete_account_impl(p_kind text, p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_email text;
  v_role text;
  v_app_ids uuid[];
  v_req_ids uuid[];
  v_lease_ids uuid[];
BEGIN
  IF auth.uid() IS NULL OR private.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('tenant','landlord') OR p_id IS NULL THEN
    RAISE EXCEPTION 'Invalid account';
  END IF;
  IF p_id = auth.uid() OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=p_id)
      OR EXISTS (SELECT 1 FROM public.admins WHERE id=p_id) THEN
    RAISE EXCEPTION 'Administrator accounts are protected';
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
  SELECT CASE WHEN email_confirmed_at IS NOT NULL THEN lower(email) END,
         raw_user_meta_data->>'requested_role'
    INTO v_email, v_role FROM auth.users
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

  SELECT coalesce(array_agg(a.id),ARRAY[]::uuid[]) INTO v_app_ids
  FROM public.applications a
  WHERE (p_kind='landlord' AND a.landlord_id=p_id)
     OR (p_kind='tenant' AND (a.tenant_id=p_id OR
         (a.tenant_id IS NULL AND v_email IS NOT NULL AND lower(a.applicant_email)=v_email)));

  SELECT coalesce(array_agg(r.id),ARRAY[]::uuid[]) INTO v_req_ids
  FROM public.rb_requests r
  WHERE (p_kind='landlord' AND r.owner_id=p_id)
     OR (p_kind='tenant' AND r.applicant=p_id);

  SELECT coalesce(array_agg(l.id),ARRAY[]::uuid[]) INTO v_lease_ids
  FROM public.lease_drafts l
  WHERE (p_kind='landlord' AND l.landlord_id=p_id)
     OR (p_kind='tenant' AND l.tenant_id=p_id)
     OR l.application_id=ANY(v_app_ids);

  IF EXISTS (SELECT 1 FROM public.lease_agreements
    WHERE landlord_id=p_id OR tenant_user_id=p_id) THEN
    RAISE EXCEPTION 'Protected lease agreement exists. Archive this account instead.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.lease_drafts l WHERE l.id=ANY(v_lease_ids)
       AND (l.status IS DISTINCT FROM 'draft' OR l.landlord_signed_at IS NOT NULL
            OR l.tenant_signed_at IS NOT NULL))
     OR EXISTS (SELECT 1 FROM public.lease_signature_audit WHERE lease_id=ANY(v_lease_ids)) THEN
    RAISE EXCEPTION 'Protected lease or signature audit exists. Archive instead.';
  END IF;
  IF to_regclass('rb_inbox_private.leases') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM rb_inbox_private.leases l
      WHERE (l.request_id=ANY(v_req_ids) OR l.draft_id=ANY(v_lease_ids))
      AND (l.tenant_signed_at IS NOT NULL OR l.landlord_signed_at IS NOT NULL
           OR l.tenant_signature IS NOT NULL OR l.landlord_signature IS NOT NULL)) THEN
      RAISE EXCEPTION 'Protected signed inbox lease exists. Archive instead.';
    END IF;
    DELETE FROM rb_inbox_private.leases
      WHERE request_id=ANY(v_req_ids) OR draft_id=ANY(v_lease_ids);
  END IF;
  IF to_regclass('rb_lease_private.executions') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM rb_lease_private.executions e
       WHERE e.landlord=p_id OR e.tenant=p_id) THEN
      RAISE EXCEPTION 'Protected sent PDF lease exists. Archive instead.';
    END IF;
  END IF;

  IF to_regclass('rb_inbox_private.messages') IS NOT NULL THEN
    DELETE FROM rb_inbox_private.messages WHERE request_id=ANY(v_req_ids);
  END IF;
  IF to_regclass('rb_inbox_private.request_state') IS NOT NULL THEN
    DELETE FROM rb_inbox_private.request_state WHERE request_id=ANY(v_req_ids);
  END IF;
  DELETE FROM public.rb_requests WHERE id=ANY(v_req_ids);
  DELETE FROM public.lease_drafts WHERE id=ANY(v_lease_ids);
  DELETE FROM public.screening_requests s
    WHERE (p_kind='landlord' AND s.landlord_id=p_id)
       OR (p_kind='tenant' AND to_jsonb(s)->>'tenant_id'=p_id::text)
       OR (to_jsonb(s)->>'application_id') IN
          (SELECT x::text FROM unnest(v_app_ids) AS x);
  DELETE FROM public.applications WHERE id=ANY(v_app_ids);
  DELETE FROM public.payments
    WHERE (p_kind='landlord' AND landlord_id=p_id)
       OR (p_kind='tenant' AND tenant_id=p_id);
  DELETE FROM public.rb_guest_inquiries
    WHERE (p_kind='landlord' AND landlord_id=p_id)
       OR (p_kind='tenant' AND v_email IS NOT NULL AND lower(guest_email)=v_email);
  IF p_kind='landlord' THEN
    DELETE FROM public.payment_settings WHERE landlord_id=p_id;
    DELETE FROM public.subscriptions WHERE landlord_id=p_id;
    DELETE FROM public.properties WHERE landlord_id=p_id;
    DELETE FROM public.landlords WHERE id=p_id;
  ELSE
    DELETE FROM public.tenants WHERE id=p_id;
  END IF;
  DELETE FROM public.rb_admin_archive WHERE profile_id=p_id AND kind=p_kind;
  -- Auth foreign keys cascade to sessions, tenant reviews, shared unsigned drafts, etc.
  DELETE FROM auth.users WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Matching login was not deleted'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION private.rb_delete_account_impl(text,uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rb_delete_account(p_kind text,p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RETURN private.rb_delete_account_impl(p_kind,p_id);
END;
$$;
REVOKE ALL ON FUNCTION public.rb_delete_account(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_delete_account(text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.rb_delete_accounts(p_kind text,p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid; v_count integer:=0;
BEGIN
  IF auth.uid() IS NULL OR private.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('landlord','tenant') OR
     p_ids IS NULL OR cardinality(p_ids)=0 OR array_position(p_ids,NULL::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid account selection';
  END IF;
  FOR v_id IN SELECT DISTINCT x FROM unnest(p_ids) AS x ORDER BY x LOOP
    PERFORM private.rb_delete_account_impl(p_kind,v_id);
    v_count:=v_count+1;
  END LOOP;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.rb_delete_accounts(text,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_delete_accounts(text,uuid[]) TO authenticated;

-- Preserve the previously installed return type (bigint).
CREATE OR REPLACE FUNCTION public.rb_clear_messages()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n bigint:=0; k bigint;
BEGIN
  IF auth.uid() IS NULL OR private.is_admin() IS NOT TRUE THEN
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
REVOKE ALL ON FUNCTION public.rb_clear_messages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_clear_messages() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT 'Account deletion repair installed' AS result;
