-- A single bounded administrator connection test per UTC day.
-- No tenant phone, content, or account credentials are stored here.
create table if not exists public.rb_twilio_test_sends (
 test_date date primary key,
 requested_by uuid not null,
 requested_at timestamptz not null default now(),
 finished_at timestamptz,
 state text not null check (state in ('reserved','accepted','rejected','unknown')),
 provider_status text check (length(provider_status)<=32),
 provider_sid text check (provider_sid is null or provider_sid ~ '^SM[0-9a-fA-F]{32}$')
);
alter table public.rb_twilio_test_sends enable row level security;
revoke all on table public.rb_twilio_test_sends from public, anon, authenticated;
grant select, insert, update on table public.rb_twilio_test_sends to service_role;
