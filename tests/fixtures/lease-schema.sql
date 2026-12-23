-- Minimal, deliberately fictional schema for exercising the verified signing functions.
-- Not a production schema dump. No production rows or credentials.
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth, private, public to authenticated;
grant execute on function auth.uid() to authenticated;
create function private.is_admin() returns boolean language sql stable as $$ select false $$;
create table public.landlords(id uuid primary key, full_name text, status text);
create table public.properties(id uuid primary key, landlord_id uuid, address text, city text, state text, unit_number text);
create table public.applications(id uuid primary key, landlord_id uuid, tenant_id uuid, property_id uuid, applicant_name text, applicant_email text, status text);
create table public.lease_drafts(id uuid primary key, landlord_id uuid not null, tenant_id uuid, property_id uuid, application_id uuid, tenant_name text, tenant_email text, lease_content text, custom_terms text, lease_start date, monthly_rent numeric, status text default 'draft', landlord_signature text, tenant_signature text, landlord_signed_at timestamptz, tenant_signed_at timestamptz, sent_at timestamptz, updated_at timestamptz default now());
create table public.lease_signature_audit(id uuid default gen_random_uuid() primary key, lease_id uuid, signer_id uuid, signer_role text, signature text, lease_content text, lease_snapshot jsonb, signed_at timestamptz, recorded_at timestamptz default now());
alter table public.lease_drafts enable row level security;
alter table public.lease_signature_audit enable row level security;
grant select,insert,update,delete on public.lease_drafts to authenticated;
grant select on public.lease_signature_audit to authenticated;
grant select on public.properties to authenticated;
create policy own_lease on public.lease_drafts for select to authenticated using (landlord_id=auth.uid() or (tenant_id=auth.uid() and status in ('sent','signed','completed')));
create policy create_lease on public.lease_drafts for insert to authenticated with check (landlord_id=auth.uid() and status='draft');
create policy update_lease on public.lease_drafts for update to authenticated using (landlord_id=auth.uid()) with check(landlord_id=auth.uid());
create policy delete_lease on public.lease_drafts for delete to authenticated using (landlord_id=auth.uid());
create policy audit_read on public.lease_signature_audit for select to authenticated using(exists(select from public.lease_drafts l where l.id=lease_id and (l.landlord_id=auth.uid() or l.tenant_id=auth.uid())));
