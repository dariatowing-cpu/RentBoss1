CREATE TABLE public.rb_tenant_management_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 landlord_id uuid NOT NULL DEFAULT auth.uid(),
 lease_source text NOT NULL CHECK (lease_source IN ('draft','ny')),
 lease_id uuid NOT NULL,
 tenant_id uuid,
 action text NOT NULL CHECK (action IN ('end','extend','edit','archive','restore','comment')),
 state text NOT NULL CHECK (state IN ('draft','recorded')),
 effective_date date,
 details text NOT NULL CHECK (length(btrim(details)) BETWEEN 1 AND 12000),
 confirmed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((action IN ('end','extend','edit') AND effective_date IS NOT NULL)
     OR (action IN ('archive','restore','comment') AND effective_date IS NULL)),
 CHECK ((action IN ('extend','edit') AND state='draft' AND NOT confirmed)
     OR (action IN ('end','extend','edit') AND state='recorded' AND confirmed)
     OR (action IN ('archive','restore','comment') AND state='recorded' AND NOT confirmed))
);
CREATE INDEX rb_tenant_management_owner_created ON public.rb_tenant_management_events(landlord_id,created_at,id);
ALTER TABLE public.rb_tenant_management_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rb_tenant_management_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.rb_tenant_management_events TO authenticated;
GRANT INSERT (lease_source,lease_id,tenant_id,action,state,effective_date,details,confirmed) ON public.rb_tenant_management_events TO authenticated;
CREATE POLICY rb_tenant_management_read ON public.rb_tenant_management_events FOR SELECT TO authenticated
 USING (landlord_id=(select auth.uid()) AND EXISTS(SELECT 1 FROM public.landlords l WHERE l.id=(select auth.uid()) AND l.status='approved'));
CREATE POLICY rb_tenant_management_insert ON public.rb_tenant_management_events FOR INSERT TO authenticated
 WITH CHECK (landlord_id=(select auth.uid()) AND EXISTS(SELECT 1 FROM public.landlords l WHERE l.id=(select auth.uid()) AND l.status='approved')
 AND (
 (lease_source='draft' AND EXISTS(
  SELECT 1 FROM public.lease_drafts l WHERE l.id=lease_id AND l.landlord_id=(select auth.uid())
  AND l.tenant_id IS NOT DISTINCT FROM rb_tenant_management_events.tenant_id
  AND l.status IN ('completed','signed','cancelled') AND l.landlord_signed_at IS NOT NULL AND l.tenant_signed_at IS NOT NULL
  AND nullif(btrim(l.landlord_signature),'') IS NOT NULL AND nullif(btrim(l.tenant_signature),'') IS NOT NULL
  AND (effective_date IS NULL OR l.lease_start IS NULL OR effective_date>=l.lease_start)
  AND (action<>'extend' OR l.lease_end IS NULL OR effective_date>l.lease_end)))
 OR (lease_source='ny' AND EXISTS(
  SELECT 1 FROM public.lease_agreements l WHERE l.id=lease_id AND l.landlord_id=(select auth.uid())
  AND l.tenant_user_id IS NOT DISTINCT FROM rb_tenant_management_events.tenant_id
  AND l.status IN ('completed','signed','cancelled') AND l.landlord_signed_at IS NOT NULL AND l.tenant_signed_at IS NOT NULL
  AND nullif(btrim(l.landlord_signature),'') IS NOT NULL AND nullif(btrim(l.tenant_signature),'') IS NOT NULL
  AND (effective_date IS NULL OR l.lease_start IS NULL OR effective_date>=l.lease_start)
  AND (action<>'extend' OR l.lease_end IS NULL OR effective_date>l.lease_end)))
 ));
COMMENT ON TABLE public.rb_tenant_management_events IS 'Private landlord management history. Recorded changes are landlord attestations of external legally effective agreements or termination, not electronic signatures. Original lease rows remain unchanged.';
