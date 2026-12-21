-- RentBoss1 dashboard record cleanup. Install after account cleanup v2.
-- No account or record is deleted by installing this migration.
BEGIN;
DO $check$
DECLARE rel text;
BEGIN
  FOREACH rel IN ARRAY ARRAY['public.admin_users','public.landlords',
    'public.properties','public.applications','public.rb_requests','public.lease_drafts',
    'public.lease_agreements','public.lease_signature_audit','public.screening_requests',
    'public.payments','public.payment_settings','public.tenants','public.rb_guest_inquiries',
    'rb_inbox_private.messages','rb_inbox_private.request_state','rb_inbox_private.leases',
    'rb_lease_private.drafts','rb_lease_private.executions'] LOOP
    IF to_regclass(rel) IS NULL THEN RAISE EXCEPTION 'Record cleanup setup incomplete: %',rel; END IF;
  END LOOP;
END;
$check$;

CREATE OR REPLACE FUNCTION private.rb_record_cleanup_role_v1(p_view text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid();
BEGIN
  IF me IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id=me AND deleted_at IS NULL)
  THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF p_view='admin' AND EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=me)
  THEN RETURN me; END IF;
  IF p_view='landlord' AND EXISTS (SELECT 1 FROM public.landlords WHERE id=me AND status='approved')
  THEN RETURN me; END IF;
  IF p_view='tenant' AND public.rb_tenant_status()='approved'
  THEN RETURN me; END IF;
  RAISE EXCEPTION 'Approved account required';
END;
$$;
REVOKE ALL ON FUNCTION private.rb_record_cleanup_role_v1(text) FROM PUBLIC, anon, authenticated;

-- Only records passing ownership and dependency checks appear in the selectable list.
CREATE OR REPLACE FUNCTION private.rb_record_cleanup_candidates_v1(p_view text,p_kind text)
RETURNS TABLE(record_id text,label text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=private.rb_record_cleanup_role_v1(p_view);
BEGIN
  IF p_kind='guest_messages' THEN
    RETURN QUERY SELECT g.id::text,coalesce(g.guest_name,'Guest')||' · '||left(g.message,100)
      FROM public.rb_guest_inquiries g
      WHERE p_view='admin' OR (p_view='landlord' AND g.landlord_id=me);
  ELSIF p_kind='messages' THEN
    RETURN QUERY SELECT m.id::text,m.sender||' · '||left(m.body,100)
      FROM rb_inbox_private.messages m JOIN public.rb_requests r ON r.id=m.request_id
      WHERE p_view='admin' OR (p_view='landlord' AND r.owner_id=me AND m.sender='landlord')
          OR (p_view='tenant' AND r.applicant=me AND m.sender='tenant');
  ELSIF p_kind='lease_drafts' THEN
    RETURN QUERY SELECT d.id::text,coalesce(to_jsonb(d)->>'tenant_name','Lease draft')||' · '||left(d.id::text,8)
      FROM public.lease_drafts d
      WHERE (p_view='admin' OR (p_view='landlord' AND d.landlord_id=me) OR (p_view='tenant' AND d.tenant_id=me))
        AND d.status='draft' AND d.landlord_signed_at IS NULL AND d.tenant_signed_at IS NULL
        AND to_jsonb(d)->>'landlord_signature' IS NULL AND to_jsonb(d)->>'tenant_signature' IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.lease_signature_audit a WHERE a.lease_id=d.id)
        AND NOT EXISTS (SELECT 1 FROM rb_inbox_private.leases l WHERE l.draft_id=d.id)
        AND NOT EXISTS (SELECT 1 FROM public.lease_agreements l WHERE to_jsonb(l)->>'draft_id'=d.id::text
          OR (d.application_id IS NOT NULL AND to_jsonb(l)->>'application_id'=d.application_id::text));
  ELSIF p_kind='shared_drafts' THEN
    RETURN QUERY SELECT d.ref,coalesce(d.property_label,'Shared draft')||' · '||left(d.ref,30)
      FROM rb_lease_private.drafts d
      WHERE (p_view='admin' OR (p_view='landlord' AND d.owner_id=me) OR (p_view='tenant' AND d.tenant_id=me))
        AND NOT EXISTS (SELECT 1 FROM rb_lease_private.executions e WHERE e.ref=d.ref);
  ELSIF p_kind='applications' THEN
    RETURN QUERY SELECT a.id::text,coalesce(to_jsonb(a)->>'applicant_name','Rental application')||' · '||left(a.id::text,8)
      FROM public.applications a
      WHERE (p_view='admin' OR (p_view='landlord' AND a.landlord_id=me) OR (p_view='tenant' AND a.tenant_id=me))
        AND NOT EXISTS (SELECT 1 FROM public.lease_drafts d WHERE d.application_id=a.id)
        AND NOT EXISTS (SELECT 1 FROM public.lease_agreements l WHERE to_jsonb(l)->>'application_id'=a.id::text)
        AND NOT EXISTS (SELECT 1 FROM rb_lease_private.drafts d WHERE d.ref='applications:'||a.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.screening_requests s WHERE to_jsonb(s)->>'application_id'=a.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE to_jsonb(p)->>'application_id'=a.id::text);
  ELSIF p_kind='portal_requests' THEN
    RETURN QUERY SELECT r.id::text,coalesce(r.property_name,'Private application draft')||' · '||left(r.id::text,8)
      FROM public.rb_requests r
      WHERE (p_view='admin' OR (p_view='landlord' AND r.owner_id=me) OR (p_view='tenant' AND r.applicant=me))
        AND NOT EXISTS (SELECT 1 FROM rb_inbox_private.messages m WHERE m.request_id=r.id)
        AND NOT EXISTS (SELECT 1 FROM rb_inbox_private.leases l WHERE l.request_id=r.id)
        AND NOT EXISTS (SELECT 1 FROM rb_lease_private.drafts d WHERE d.ref='rb_requests:'||r.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.lease_drafts d WHERE to_jsonb(d)->>'request_id'=r.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.lease_agreements l WHERE to_jsonb(l)->>'request_id'=r.id::text)
        AND r.invited_at IS NULL;
  ELSIF p_kind='screening_requests' THEN
    RETURN QUERY SELECT s.id::text,'Screening request · '||left(s.id::text,8)
      FROM public.screening_requests s
      WHERE (p_view='admin' OR (p_view='landlord' AND s.landlord_id=me)
          OR (p_view='tenant' AND to_jsonb(s)->>'tenant_id'=me::text))
        AND lower(coalesce(to_jsonb(s)->>'status','')) IN ('draft','pending','cancelled','canceled')
        AND NOT EXISTS (SELECT 1 FROM public.lease_drafts d WHERE d.application_id::text=to_jsonb(s)->>'application_id'
          AND (d.status IS DISTINCT FROM 'draft' OR d.landlord_signed_at IS NOT NULL OR d.tenant_signed_at IS NOT NULL));
  ELSIF p_kind='payment_settings' THEN
    RETURN QUERY SELECT p.id::text,coalesce(to_jsonb(p)->>'payment_method',to_jsonb(p)->>'method','Payment instructions')||' · '||left(p.id::text,8)
      FROM public.payment_settings p WHERE p_view='admin' OR (p_view='landlord' AND p.landlord_id=me);
  ELSIF p_kind='properties' THEN
    RETURN QUERY SELECT p.id::text,coalesce(p.property_name,'Property')||' · '||coalesce(p.address,'')
      FROM public.properties p
      WHERE (p_view='admin' OR (p_view='landlord' AND p.landlord_id=me))
        AND NOT EXISTS (SELECT 1 FROM public.applications a WHERE a.property_id=p.id)
        AND NOT EXISTS (SELECT 1 FROM public.lease_drafts d WHERE d.property_id=p.id)
        AND NOT EXISTS (SELECT 1 FROM public.lease_agreements l WHERE to_jsonb(l)->>'property_id'=p.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.rb_requests r WHERE r.property_code=p.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.rb_guest_inquiries g WHERE g.property_id=p.id)
        AND NOT EXISTS (SELECT 1 FROM public.tenants t WHERE to_jsonb(t)->>'property_id'=p.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.screening_requests s WHERE to_jsonb(s)->>'property_id'=p.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.payments x WHERE to_jsonb(x)->>'property_id'=p.id::text)
        AND NOT EXISTS (SELECT 1 FROM public.payment_settings x WHERE to_jsonb(x)->>'property_id'=p.id::text);
  ELSE RAISE EXCEPTION 'Unsupported record category';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.rb_record_cleanup_candidates_v1(text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rb_record_cleanup_v1(p_view text,p_kind text,p_ids text[] DEFAULT NULL,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n bigint; checked_ids text[]; protected_before bigint[]; protected_after bigint[];
BEGIN
  PERFORM private.rb_record_cleanup_role_v1(p_view);
  IF p_ids IS NULL THEN
    IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Invalid page'; END IF;
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb)
      FROM (SELECT * FROM private.rb_record_cleanup_candidates_v1(p_view,p_kind)
      ORDER BY record_id LIMIT 100 OFFSET p_offset) c);
  END IF;
  IF cardinality(p_ids)=0 OR array_position(p_ids,NULL::text) IS NOT NULL THEN
    RAISE EXCEPTION 'Select records first';
  END IF;
  SELECT array_agg(DISTINCT x ORDER BY x) INTO checked_ids FROM unnest(p_ids) AS x;
  IF cardinality(checked_ids)<>cardinality(p_ids) THEN RAISE EXCEPTION 'Duplicate selection'; END IF;
  -- Same cleanup lock as the account deletion RPC, so the two operations cannot race.
  PERFORM pg_catalog.pg_advisory_xact_lock(76183);
  LOCK TABLE public.lease_drafts,public.lease_agreements,public.lease_signature_audit,
    rb_inbox_private.leases,rb_lease_private.executions,rb_lease_private.drafts,
    public.properties,public.applications,public.rb_requests,public.tenants,public.landlords,
    rb_inbox_private.messages,rb_inbox_private.request_state,public.rb_guest_inquiries,
    public.screening_requests,public.payments,public.payment_settings IN SHARE ROW EXCLUSIVE MODE;

  SELECT count(*) INTO n FROM private.rb_record_cleanup_candidates_v1(p_view,p_kind) c WHERE c.record_id=ANY(checked_ids);
  IF n<>cardinality(checked_ids) THEN
    RAISE EXCEPTION 'One or more records are protected, linked, missing or not yours. Nothing was deleted; refresh first.';
  END IF;
  -- Defense in depth: even a trigger or cascade must not remove protected records.
  SELECT ARRAY[(SELECT count(*) FROM public.lease_agreements),
    (SELECT count(*) FROM public.lease_signature_audit),
    (SELECT count(*) FROM public.lease_drafts WHERE status IS DISTINCT FROM 'draft' OR landlord_signed_at IS NOT NULL OR tenant_signed_at IS NOT NULL),
    (SELECT count(*) FROM rb_inbox_private.leases),
    (SELECT count(*) FROM rb_lease_private.executions),
    (SELECT count(*) FROM public.payments),
    (SELECT count(*) FROM public.landlords),(SELECT count(*) FROM public.tenants),
    (SELECT count(*) FROM auth.users)] INTO protected_before;

  CASE p_kind
    WHEN 'guest_messages' THEN DELETE FROM public.rb_guest_inquiries WHERE id::text=ANY(checked_ids);
    WHEN 'messages' THEN DELETE FROM rb_inbox_private.messages WHERE id::text=ANY(checked_ids);
    WHEN 'lease_drafts' THEN DELETE FROM public.lease_drafts WHERE id::text=ANY(checked_ids);
    WHEN 'shared_drafts' THEN DELETE FROM rb_lease_private.drafts WHERE ref=ANY(checked_ids);
    WHEN 'applications' THEN DELETE FROM public.applications WHERE id::text=ANY(checked_ids);
    WHEN 'portal_requests' THEN
      DELETE FROM rb_inbox_private.request_state WHERE request_id::text=ANY(checked_ids);
      DELETE FROM public.rb_requests WHERE id::text=ANY(checked_ids);
    WHEN 'screening_requests' THEN DELETE FROM public.screening_requests WHERE id::text=ANY(checked_ids);
    WHEN 'payment_settings' THEN DELETE FROM public.payment_settings WHERE id::text=ANY(checked_ids);
    WHEN 'properties' THEN DELETE FROM public.properties WHERE id::text=ANY(checked_ids);
    ELSE RAISE EXCEPTION 'Unsupported record category';
  END CASE;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>cardinality(checked_ids) THEN RAISE EXCEPTION 'Deletion count changed; nothing was deleted'; END IF;

  SELECT ARRAY[(SELECT count(*) FROM public.lease_agreements),
    (SELECT count(*) FROM public.lease_signature_audit),
    (SELECT count(*) FROM public.lease_drafts WHERE status IS DISTINCT FROM 'draft' OR landlord_signed_at IS NOT NULL OR tenant_signed_at IS NOT NULL),
    (SELECT count(*) FROM rb_inbox_private.leases),
    (SELECT count(*) FROM rb_lease_private.executions),
    (SELECT count(*) FROM public.payments),
    (SELECT count(*) FROM public.landlords),(SELECT count(*) FROM public.tenants),
    (SELECT count(*) FROM auth.users)] INTO protected_after;
  IF protected_after IS DISTINCT FROM protected_before THEN
    RAISE EXCEPTION 'Protected records changed; deletion rolled back';
  END IF;
  RETURN jsonb_build_object('deleted_ids',to_jsonb(checked_ids),'deleted_count',n);
END;
$$;
REVOKE ALL ON FUNCTION public.rb_record_cleanup_v1(text,text,text[],integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_record_cleanup_v1(text,text,text[],integer) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT 'Dashboard record cleanup installed' AS result;
