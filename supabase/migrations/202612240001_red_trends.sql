-- No applicant identity fields, raw provider responses, report IDs or report content.
create table public.rb_red_trends_orders (
  application_id uuid primary key references public.applications(id) on delete restrict,
  landlord_id uuid not null,
  tenant_id uuid not null,
  property_id uuid not null,
  terms text not null,
  phase text not null check (phase in ('invited','declined','accepted','checkout','paid','submitting','review','pending','processing','completed','report_error')),
  revision integer not null default 1,
  zip text not null,
  phone text not null,
  invited_at timestamptz not null default now(),
  consented_at timestamptz,
  authorized_at timestamptz,
  checkout_id text unique,
  paid_at timestamptz,
  provider_id text unique,
  polled_at timestamptz,
  check (tenant_id <> landlord_id)
);
alter table public.rb_red_trends_orders enable row level security;
revoke all on public.rb_red_trends_orders from public, anon, authenticated;
grant select, insert, update on public.rb_red_trends_orders to service_role;
