begin;
create table public.rb_rent_plans(
 id uuid primary key references public.lease_drafts(id),
 landlord uuid not null, tenant uuid not null, property uuid not null,
 cents integer not null check(cents>0), active boolean default true not null,
 email_on boolean default false not null, sms_on boolean default false not null,
 phone text, account text, customer text, checkout text, method text,
 consent_at timestamptz, revoked_at timestamptz, first_debit date
);
create unique index rb_one_active_rent on public.rb_rent_plans(property,tenant) where active;
create table public.rb_rent_months(
 plan uuid references public.rb_rent_plans(id), due date not null,
 cents integer not null check(cents>0), received integer not null default 0 check(received between 0 and cents),
 state text not null default 'open' check(state in ('open','submitting','processing','paid','failed','review')),
 intent text unique, primary key(plan,due)
);
create table public.rb_rent_events(
 plan uuid references public.rb_rent_plans(id), event text not null,
 at_time timestamptz default now(), actor uuid, detail jsonb, primary key(plan,event)
);
alter table public.rb_rent_plans enable row level security;
alter table public.rb_rent_months enable row level security;
alter table public.rb_rent_events enable row level security;
revoke all on public.rb_rent_plans,public.rb_rent_months,public.rb_rent_events from public,anon,authenticated;
grant select,insert,update on public.rb_rent_plans,public.rb_rent_months to service_role;
grant select,insert on public.rb_rent_events to service_role;
commit;