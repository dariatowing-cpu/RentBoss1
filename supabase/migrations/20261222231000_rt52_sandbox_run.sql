-- Isolated, one-shot synthetic vendor order ledger; no applicant data.
create table public.rb_rt52_sandbox_run (
  id text primary key check (id = 'premier-doc-fixture-v1'),
  package_id integer not null default 52 check (package_id = 52),
  state text not null check (state in ('reserved','submitted','rejected','unknown')),
  provider_id text check (provider_id is null or provider_id ~ '^[0-9]{1,30}$'),
  application_status text check (application_status is null or application_status in ('Pending','Processing','Completed','Error','Canceled','Cancelled','Unknown')),
  report_count integer check (report_count >= 0),
  completed_count integer check (completed_count >= 0 and completed_count <= report_count),
  http_status integer check (http_status between 100 and 599),
  updated_at timestamptz not null default now()
);
alter table public.rb_rt52_sandbox_run enable row level security;
revoke all on table public.rb_rt52_sandbox_run from public, anon, authenticated;
grant select, insert, update on table public.rb_rt52_sandbox_run to service_role;
