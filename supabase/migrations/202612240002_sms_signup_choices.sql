-- Historical signup evidence only. Sending also requires number ownership,
-- current consent and a check against provider opt-outs.
create table rb_tenant_private.sms_signup_choices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  recorded_at timestamptz not null default now(),
  phone text not null,
  opted_in boolean not null,
  disclosure_version text not null,
  source_url text not null,
  check (not opted_in or phone ~ '^[+]1[2-9][0-9]{2}[2-9][0-9]{6}$')
);
alter table rb_tenant_private.sms_signup_choices enable row level security;
revoke all on rb_tenant_private.sms_signup_choices from public, anon, authenticated;

create function rb_tenant_private.record_sms_signup()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  m jsonb := new.raw_user_meta_data;
  number_text text := left(m->>'phone', 64);
  digits text := regexp_replace(number_text, '[^0-9]', '', 'g');
begin
  if m->>'requested_role'='tenant' and m->>'sms_form'='tenant-v1'
     and jsonb_typeof(m->'sms_opt_in')='boolean'
     and jsonb_typeof(m->'phone')='string' and not coalesce(new.is_anonymous,false) then
    if length(m->>'phone') <= 64 and number_text ~ '^[+]?[0-9 ().-]+$'
       and digits ~ '^1?[2-9][0-9]{2}[2-9][0-9]{6}$' then
      number_text := '+1'||right(digits,10);
    elsif m->'sms_opt_in'='true'::jsonb then
      return new;
    end if;
    insert into rb_tenant_private.sms_signup_choices
      (user_id,phone,opted_in,disclosure_version,source_url)
      values(new.id,number_text,(m->>'sms_opt_in')::boolean,'tenant-v1',
             'https://rentboss1.com/register.html?role=tenant');
  end if;
  return new;
end $$;
revoke all on function rb_tenant_private.record_sms_signup() from public, anon, authenticated;
create trigger rb_record_sms_signup after insert on auth.users
for each row execute function rb_tenant_private.record_sms_signup();
