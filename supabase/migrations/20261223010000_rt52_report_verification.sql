-- Extend only the isolated fictional workflow ledger. No production rental records.
alter table public.rb_rt52_workflows
 add column webhook_token_hash text check(webhook_token_hash is null or webhook_token_hash ~ '^[a-f0-9]{64}$'),
 add column webhook_received_at timestamptz,
 add column webhook_reorder_at timestamptz,
 add column webhook_verified_at timestamptz,
 add column report_checked_at timestamptz,
 add column report_retrieved_count integer check(report_retrieved_count>=0),
 add column report_completed_get_count integer check(report_completed_get_count>=0 and report_completed_get_count<=report_retrieved_count),
 add column report_disclaimer_count integer check(report_disclaimer_count>=0 and report_disclaimer_count<=report_retrieved_count),
 add column report_payload_count integer check(report_payload_count>=0 and report_payload_count<=report_retrieved_count),
 add column report_failed_count integer check(report_failed_count>=0);
-- Existing RLS and service-role-only grants remain in force.
revoke all on public.rb_rt52_workflows from public,anon,authenticated;
grant select,insert,update on public.rb_rt52_workflows to service_role;
