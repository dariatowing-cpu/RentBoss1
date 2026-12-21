-- RentBoss1: allow deletion of applications with ONLY an unsigned shared draft.
-- No records are deleted by installing this update.
BEGIN;
DO $repair$
DECLARE
  c text;
  d text;
  old_c text;
  new_c text;
  old_d text;
  new_d text;
BEGIN
  c := pg_get_functiondef('private.rb_record_cleanup_candidates_v1(text,text)'::regprocedure);
  d := pg_get_functiondef('public.rb_record_cleanup_v1(text,text,text[],integer)'::regprocedure);
  IF position('/* rb unsigned shared draft repair */' in c)>0
     AND position('/* rb unsigned shared draft repair */' in d)>0 THEN
    RETURN;
  END IF;

  old_c := $old$AND NOT EXISTS (SELECT 1 FROM rb_lease_private.drafts d WHERE d.ref='applications:'||a.id::text)$old$;
  new_c := $new$AND NOT EXISTS (
          SELECT 1 FROM rb_lease_private.drafts d
          WHERE d.ref='applications:'||a.id::text
          AND (d.owner_id IS DISTINCT FROM a.landlord_id
            OR d.tenant_id IS DISTINCT FROM a.tenant_id
            OR EXISTS (SELECT 1 FROM rb_lease_private.executions e WHERE e.ref=d.ref)))
        /* rb unsigned shared draft repair */$new$;
  IF position(old_c in c)=0 THEN
    RAISE EXCEPTION 'Installed application eligibility differs; no changes made';
  END IF;
  c := replace(c,old_c,new_c);

  old_c := $old$AND NOT EXISTS (SELECT 1 FROM rb_lease_private.drafts d WHERE d.ref='rb_requests:'||r.id::text)$old$;
  new_c := $new$AND NOT EXISTS (
          SELECT 1 FROM rb_lease_private.drafts d
          WHERE d.ref='rb_requests:'||r.id::text
          AND (d.owner_id IS DISTINCT FROM r.owner_id
            OR d.tenant_id IS DISTINCT FROM r.applicant
            OR EXISTS (SELECT 1 FROM rb_lease_private.executions e WHERE e.ref=d.ref)))$new$;
  IF position(old_c in c)=0 THEN
    RAISE EXCEPTION 'Installed portal eligibility differs; no changes made';
  END IF;
  c := replace(c,old_c,new_c);

  old_d := $old$WHEN 'applications' THEN DELETE FROM public.applications WHERE id::text=ANY(checked_ids);$old$;
  new_d := $new$WHEN 'applications' THEN
      /* rb unsigned shared draft repair */
      DELETE FROM rb_lease_private.drafts d
      USING public.applications a
      WHERE a.id::text=ANY(checked_ids)
        AND d.ref='applications:'||a.id::text
        AND d.owner_id=a.landlord_id AND d.tenant_id=a.tenant_id
        AND NOT EXISTS (SELECT 1 FROM rb_lease_private.executions e WHERE e.ref=d.ref);
      DELETE FROM public.applications WHERE id::text=ANY(checked_ids);$new$;
  IF position(old_d in d)=0 THEN
    RAISE EXCEPTION 'Installed application cleanup differs; no changes made';
  END IF;
  d := replace(d,old_d,new_d);

  old_d := $old$WHEN 'portal_requests' THEN
      DELETE FROM rb_inbox_private.request_state$old$;
  new_d := $new$WHEN 'portal_requests' THEN
      DELETE FROM rb_lease_private.drafts d
      USING public.rb_requests r
      WHERE r.id::text=ANY(checked_ids)
        AND d.ref='rb_requests:'||r.id::text
        AND d.owner_id=r.owner_id AND d.tenant_id=r.applicant
        AND NOT EXISTS (SELECT 1 FROM rb_lease_private.executions e WHERE e.ref=d.ref);
      DELETE FROM rb_inbox_private.request_state$new$;
  IF position(old_d in d)=0 THEN
    RAISE EXCEPTION 'Installed portal cleanup differs; no changes made';
  END IF;
  d := replace(d,old_d,new_d);

  old_d := $old$RAISE EXCEPTION 'One or more records are protected, linked, missing or not yours. Nothing was deleted; refresh first.';$old$;
  new_d := $new$RAISE EXCEPTION 'Selected % records are no longer eligible; nothing was deleted.',p_kind
      USING HINT=CASE p_kind
        WHEN 'properties' THEN 'Remove eligible dependent applications, drafts, inquiries and payment instructions first. Protected leases and tenancies cannot be removed.'
        WHEN 'applications' THEN 'Check linked lease drafts, issued leases, screening requests and payment history.'
        WHEN 'portal_requests' THEN 'Check linked messages, lease drafts, sent leases and screening invitations.'
        ELSE 'Refresh the eligible list. Signed, issued, missing and unauthorized records cannot be deleted.'
      END;$new$;
  IF position(old_d in d)=0 THEN
    RAISE EXCEPTION 'Installed error handling differs; no changes made';
  END IF;
  d := replace(d,old_d,new_d);
  EXECUTE c;
  EXECUTE d;
END
$repair$;
REVOKE ALL ON FUNCTION private.rb_record_cleanup_candidates_v1(text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rb_record_cleanup_v1(text,text,text[],integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rb_record_cleanup_v1(text,text,text[],integer) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT 'Unsigned shared draft cleanup repair installed' AS result;
