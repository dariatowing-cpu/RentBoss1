-- Separate synthetic test data. No references to production rental applications,
-- leases, properties, tenant reviews or landlord profiles.
create table public.rb_rt52_workflows (
  id uuid primary key,
  landlord_id uuid,
  tenant_id uuid,
  package_id integer not null default 52 check(package_id=52),
  phase text not null check(phase in ('provisioning','new','invited','consented','declined','reserved','submitted','completed','rejected','unknown')),
  version integer not null default 0 check(version>=0),
  payer text check(payer in ('landlord','tenant')),
  consented_at timestamptz,
  consent_version text check(consent_version is null or consent_version='premier-52-fictional-v1'),
  provider_id text unique check(provider_id is null or provider_id ~ '^[0-9]{1,30}$'),
  application_status text check(application_status is null or application_status in ('Pending','Processing','Completed','Error','Canceled','Cancelled','Unknown')),
  report_count integer check(report_count>=0),
  completed_count integer check(completed_count>=0 and completed_count<=report_count),
  create_http_status integer check(create_http_status between 100 and 599),
  lookup_http_status integer check(lookup_http_status between 100 and 599),
  last_poll_at timestamptz,
  updated_at timestamptz not null default now(),
  check(landlord_id is null or tenant_id is null or landlord_id<>tenant_id),
  check(phase='provisioning' or (landlord_id is not null and tenant_id is not null)),
  check(phase not in ('reserved','submitted','completed','rejected','unknown') or (consented_at is not null and consent_version='premier-52-fictional-v1')),
  check(phase not in ('submitted','completed') or provider_id is not null)
);
alter table public.rb_rt52_workflows enable row level security;
revoke all on public.rb_rt52_workflows from public,anon,authenticated;
grant select,insert,update on public.rb_rt52_workflows to service_role;
