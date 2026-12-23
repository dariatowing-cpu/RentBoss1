CREATE OR REPLACE FUNCTION private.protect_signed_lease()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN

  IF TG_OP = 'DELETE' THEN
    IF OLD.status IS DISTINCT FROM 'draft'
       OR OLD.tenant_signed_at IS NOT NULL
       OR OLD.landlord_signed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Lease cannot be deleted';
    END IF;

    RETURN OLD;
  END IF;

  -- Drafts remain editable
  IF OLD.status = 'draft'
     AND OLD.tenant_signed_at IS NULL
     AND OLD.landlord_signed_at IS NULL THEN
    RETURN NEW;
  END IF;

  -- Landlord sends signed lease
  IF OLD.status = 'landlord_signed'
     AND NEW.status = 'sent'
     AND OLD.landlord_id = auth.uid()
     AND OLD.landlord_signed_at IS NOT NULL
     AND NEW.sent_at IS NOT NULL
     AND (
       to_jsonb(NEW) - ARRAY[
         'status',
         'sent_at',
         'updated_at',
         'tenant_id',
         'tenant_name',
         'tenant_email'
       ]
     ) = (
       to_jsonb(OLD) - ARRAY[
         'status',
         'sent_at',
         'updated_at',
         'tenant_id',
         'tenant_name',
         'tenant_email'
       ]
     ) THEN

    RETURN NEW;
  END IF;

  -- Tenant signs
  IF OLD.status = 'sent'
     AND NEW.status IN ('signed', 'completed')
     AND OLD.tenant_id = auth.uid()
     AND OLD.tenant_signed_at IS NULL
     AND NEW.tenant_signed_at IS NOT NULL
     AND NEW.tenant_signature IS NOT NULL
     AND (
       (
         OLD.landlord_signed_at IS NOT NULL
         AND NEW.status = 'completed'
       )
       OR
       (
         OLD.landlord_signed_at IS NULL
         AND NEW.status = 'signed'
       )
     )
     AND (
       to_jsonb(NEW) - ARRAY[
         'status',
         'tenant_signature',
         'tenant_signed_at',
         'updated_at'
       ]
     ) = (
       to_jsonb(OLD) - ARRAY[
         'status',
         'tenant_signature',
         'tenant_signed_at',
         'updated_at'
       ]
     ) THEN

    RETURN NEW;
  END IF;

  -- Preserve old landlord countersigning
  IF OLD.status = 'signed'
     AND NEW.status = 'completed'
     AND OLD.landlord_id = auth.uid()
     AND OLD.tenant_signed_at IS NOT NULL
     AND OLD.landlord_signed_at IS NULL
     AND NEW.landlord_signed_at IS NOT NULL
     AND NEW.landlord_signature IS NOT NULL
     AND (
       to_jsonb(NEW) - ARRAY[
         'status',
         'landlord_signature',
         'landlord_signed_at',
         'updated_at'
       ]
     ) = (
       to_jsonb(OLD) - ARRAY[
         'status',
         'landlord_signature',
         'landlord_signed_at',
         'updated_at'
       ]
     ) THEN

    RETURN NEW;
  END IF;

  RAISE EXCEPTION
    'Signed lease cannot be modified';

END;
$function$
;
CREATE OR REPLACE FUNCTION private.rb_landlord_sign_first(p_lease_id uuid, p_signature text, p_consent boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
  v_name text;
  v_user uuid := auth.uid();
BEGIN

  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Please sign in';
  END IF;

  IF p_consent IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Electronic signature consent required';
  END IF;

  SELECT trim(full_name)
  INTO v_name
  FROM public.landlords
  WHERE id = v_user
    AND status = 'approved'
  FOR SHARE;

  IF v_name IS NULL
     OR length(v_name) NOT BETWEEN 3 AND 200
     OR lower(v_name) = 'landlord' THEN
    RAISE EXCEPTION
      'An approved landlord profile with a legal name is required';
  END IF;

  IF coalesce(length(trim(p_signature)),0)
     NOT BETWEEN 3 AND 200 THEN
    RAISE EXCEPTION 'Enter your full legal name';
  END IF;

  IF lower(trim(p_signature))
     IS DISTINCT FROM lower(v_name) THEN
    RAISE EXCEPTION
      'Signature must match your landlord profile name: %',
      v_name;
  END IF;

  UPDATE public.lease_drafts l
  SET
    landlord_signature = trim(p_signature),
    landlord_signed_at = now(),
    status = 'landlord_signed',
    updated_at = now()
  FROM public.applications a
  WHERE l.id = p_lease_id
    AND l.landlord_id = v_user
    AND l.application_id = a.id
    AND a.landlord_id = l.landlord_id
    AND a.property_id = l.property_id
    AND a.status = 'approved'
    AND a.tenant_id IS NOT NULL
    AND l.tenant_id = a.tenant_id
    AND l.status = 'draft'
    AND l.tenant_signed_at IS NULL
    AND l.landlord_signed_at IS NULL
    AND length(trim(coalesce(l.lease_content,''))) > 0
  RETURNING l.id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION
      'Approved application and matching unsigned lease required';
  END IF;

  RETURN v_id;

END;
$function$
;
CREATE OR REPLACE FUNCTION private.record_lease_signature()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF OLD.tenant_signed_at IS NULL
       AND NEW.tenant_signed_at IS NOT NULL THEN

        IF auth.uid() IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Invalid tenant signer';
        END IF;

        INSERT INTO public.lease_signature_audit (
            lease_id,
            signer_id,
            signer_role,
            signature,
            lease_content,
            lease_snapshot,
            signed_at
        )
        VALUES (
            NEW.id,
            NEW.tenant_id,
            'tenant',
            NEW.tenant_signature,
            NEW.lease_content,
            to_jsonb(NEW),
            NEW.tenant_signed_at
        );
    END IF;

    IF OLD.landlord_signed_at IS NULL
       AND NEW.landlord_signed_at IS NOT NULL THEN

        IF auth.uid() IS DISTINCT FROM NEW.landlord_id THEN
            RAISE EXCEPTION 'Invalid landlord signer';
        END IF;

        INSERT INTO public.lease_signature_audit (
            lease_id,
            signer_id,
            signer_role,
            signature,
            lease_content,
            lease_snapshot,
            signed_at
        )
        VALUES (
            NEW.id,
            NEW.landlord_id,
            'landlord',
            NEW.landlord_signature,
            NEW.lease_content,
            to_jsonb(NEW),
            NEW.landlord_signed_at
        );
    END IF;

    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION private.send_rental_lease(p_lease_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
BEGIN

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in';
  END IF;

  UPDATE public.lease_drafts l
  SET
    tenant_id = a.tenant_id,
    tenant_name = a.applicant_name,
    tenant_email = a.applicant_email,
    status = 'sent',
    sent_at = now(),
    updated_at = now()
  FROM public.applications a
  WHERE l.id = p_lease_id
    AND l.landlord_id = auth.uid()
    AND a.id = l.application_id
    AND a.landlord_id = l.landlord_id
    AND a.property_id = l.property_id
    AND a.status = 'approved'
    AND a.tenant_id IS NOT NULL
    AND l.status = 'landlord_signed'
    AND l.landlord_signed_at IS NOT NULL
    AND l.tenant_signed_at IS NULL
  RETURNING l.id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION
      'Landlord must sign before sending';
  END IF;

  RETURN v_id;

END;
$function$
;
CREATE OR REPLACE FUNCTION private.sign_rental_lease(p_lease_id uuid, p_signature text, p_consent boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
BEGIN

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in';
  END IF;

  IF p_consent IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'Electronic signature consent required';
  END IF;

  IF coalesce(length(trim(p_signature)), 0)
     NOT BETWEEN 3 AND 200 THEN
    RAISE EXCEPTION 'Valid signature required';
  END IF;

  UPDATE public.lease_drafts
  SET
    tenant_signature = trim(p_signature),
    tenant_signed_at = now(),
    status = CASE
      WHEN landlord_signed_at IS NOT NULL
      THEN 'completed'
      ELSE 'signed'
    END,
    updated_at = now()
  WHERE id = p_lease_id
    AND tenant_id = auth.uid()
    AND status = 'sent'
    AND tenant_signed_at IS NULL
    AND length(
      trim(coalesce(lease_content, ''))
    ) > 0
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION
      'Lease unavailable or already signed';
  END IF;

  RETURN v_id;

END;
$function$
;
CREATE OR REPLACE FUNCTION public.rb_landlord_sign_first(p_lease_id uuid, p_signature text, p_consent boolean)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  SELECT private.rb_landlord_sign_first(
    p_lease_id,
    p_signature,
    p_consent
  );
$function$
;
CREATE OR REPLACE FUNCTION public.send_rental_lease(p_lease_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    SELECT private.send_rental_lease(p_lease_id);
$function$
;
CREATE OR REPLACE FUNCTION public.sign_rental_lease(p_lease_id uuid, p_signature text, p_consent boolean)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    SELECT private.sign_rental_lease(
        p_lease_id,
        p_signature,
        p_consent
    );
$function$
;
