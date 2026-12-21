-- OPTIONAL ROLLBACK TEST. Run only after v2 is installed.
-- Create two disposable tenant accounts and one disposable landlord in the app.
-- Use test account emails beginning rb-delete-test (e.g. your own mailbox aliases).
-- Replace the four NULL values below with the actual auth.users UUIDs.
-- All changes, including successful deletion tests, are rolled back.
BEGIN;
DO $test$
DECLARE
  admin_id uuid := NULL;
  tenant_a uuid := NULL;
  tenant_b uuid := NULL;
  landlord_a uuid := NULL;
  missing_id uuid := 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  result jsonb;
  before_count bigint;
  after_count bigint;
BEGIN
  IF admin_id IS NULL OR tenant_a IS NULL OR tenant_b IS NULL OR landlord_a IS NULL
    OR cardinality(ARRAY(SELECT DISTINCT x FROM unnest(ARRAY[admin_id,tenant_a,tenant_b,landlord_a]) x))<>4 THEN
    RAISE EXCEPTION 'Provide four distinct UUIDs for admin and disposable test accounts';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=admin_id) THEN
    RAISE EXCEPTION 'Supply the administrator UUID';
  END IF;
  IF (SELECT count(*) FROM auth.users WHERE id=ANY(ARRAY[tenant_a,tenant_b,landlord_a])
       AND lower(email) LIKE 'rb-delete-test%')<>3 THEN
    RAISE EXCEPTION 'Only dedicated rb-delete-test accounts are allowed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=ANY(ARRAY[tenant_a,tenant_b,landlord_a]))
     OR EXISTS (SELECT 1 FROM auth.users WHERE id=missing_id) THEN
    RAISE EXCEPTION 'Invalid test fixtures';
  END IF;
  SELECT count(*) INTO before_count FROM auth.users;
  PERFORM set_config('request.jwt.claim.sub',tenant_a::text,true);
  BEGIN
    PERFORM public.rb_delete_accounts_v2('tenant',ARRAY[tenant_b]);
    RAISE EXCEPTION 'TEST FAILURE: non-admin deletion accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM<>'Administrator required' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  BEGIN
    PERFORM public.rb_delete_accounts_v2('tenant',ARRAY[admin_id]);
    RAISE EXCEPTION 'TEST FAILURE: admin deletion accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM<>'Administrator accounts are protected' THEN RAISE; END IF;
  END;
  ASSERT public.rb_review_tenant(tenant_a,'approved')='approved';
  ASSERT public.rb_review_tenant(tenant_a,'pending')='pending';
  ASSERT public.rb_review_tenant(tenant_a,'rejected')='rejected';
  ASSERT public.rb_review_tenant(tenant_a,'approved')='approved';
  BEGIN
    PERFORM public.rb_delete_accounts_v2('tenant',ARRAY[tenant_a,missing_id]);
    RAISE EXCEPTION 'TEST FAILURE: missing ID accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM<>'Matching login not found' THEN RAISE; END IF;
  END;
  ASSERT EXISTS (SELECT 1 FROM auth.users WHERE id=tenant_a);
  BEGIN
    result:=public.rb_delete_accounts_v2('tenant',ARRAY[tenant_a]);
    ASSERT result->>'deleted_count'='1';
    ASSERT NOT EXISTS (SELECT 1 FROM auth.users WHERE id=tenant_a);
    ASSERT EXISTS (SELECT 1 FROM auth.users WHERE id=tenant_b);
    RAISE EXCEPTION 'ROLLBACK_SINGLE_TEST';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM<>'ROLLBACK_SINGLE_TEST' THEN RAISE; END IF;
  END;
  result:=public.rb_delete_accounts_v2('tenant',ARRAY[tenant_a,tenant_b]);
  ASSERT result->>'deleted_count'='2';
  ASSERT NOT EXISTS (SELECT 1 FROM auth.users WHERE id=ANY(ARRAY[tenant_a,tenant_b]));
  ASSERT NOT EXISTS (SELECT 1 FROM public.rb_requests WHERE applicant=ANY(ARRAY[tenant_a,tenant_b]));
  ASSERT NOT EXISTS (SELECT 1 FROM public.applications WHERE tenant_id=ANY(ARRAY[tenant_a,tenant_b]));
  result:=public.rb_delete_accounts_v2('landlord',ARRAY[landlord_a]);
  ASSERT result->>'deleted_count'='1';
  ASSERT NOT EXISTS (SELECT 1 FROM auth.users WHERE id=landlord_a);
  ASSERT NOT EXISTS (SELECT 1 FROM public.properties WHERE landlord_id=landlord_a);
  ASSERT NOT EXISTS (SELECT 1 FROM public.rb_requests WHERE owner_id=landlord_a);
  ASSERT NOT EXISTS (SELECT 1 FROM public.rb_guest_inquiries WHERE landlord_id=landlord_a);
  ASSERT EXISTS (SELECT 1 FROM auth.users WHERE id=admin_id);
  SELECT count(*) INTO after_count FROM auth.users;
  ASSERT after_count=before_count-3;
END;
$test$;
ROLLBACK;
SELECT 'Rollback test completed; no accounts permanently deleted' AS result;
