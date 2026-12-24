alter table private.rb_invite_signups add column signup_role text check (signup_role in ('tenant','landlord'));
update private.rb_invite_signups s set signup_role=case when exists(select 1 from public.landlords l where l.id=s.member_id) then 'landlord' else 'tenant' end;
alter table private.rb_invite_signups alter column signup_role set not null;
CREATE OR REPLACE FUNCTION private.rb_link_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 meta jsonb:=new.raw_user_meta_data;
 token text:=meta->>'rb_invite';
 given text;
begin
 if token is null or token !~ '^[0-9a-f]{32}$' or coalesce(meta->>'requested_role','') not in ('tenant','landlord') then return new; end if;
 if meta->'rb_share_first_name'='true'::jsonb then
  given:=substring(trim(meta->>'full_name') from '^([[:alpha:]]{1,40})([[:space:]]|$)');
 end if;
 insert into private.rb_invite_signups(member_id,owner_id,first_name,signup_role)
 select new.id,c.owner_id,given,meta->>'requested_role' from private.rb_invite_codes c
 where c.code=token and c.owner_id<>new.id
 on conflict(member_id) do nothing;
 return new;
end $function$
;
create table private.rb_referral_rewards (
 id uuid primary key default gen_random_uuid(),
 member_id uuid unique references auth.users(id) on delete set null,
 owner_id uuid not null references private.rb_invite_codes(owner_id) on delete cascade,
 signup_date date not null,
 invoice text not null unique check(invoice ~ '^in_[A-Za-z0-9]{6,128}$'),
 verified_at timestamptz not null default now(), verified_by uuid not null,
 paid_at timestamptz, paid_by uuid, payout_ref text,
 check (owner_id<>member_id), check ((paid_at is null)=(payout_ref is null))
);
alter table private.rb_referral_rewards enable row level security;
revoke all on private.rb_referral_rewards from public,anon,authenticated;
create index rb_referral_reward_owner on private.rb_referral_rewards(owner_id);
create view private.rb_referral_rows as
with members as (
 select s.owner_id,s.member_id,s.signup_role,s.first_name,(u.created_at at time zone 'UTC')::date as signup_date,u.email,t.status as tenant_status
 from private.rb_invite_signups s join auth.users u on u.id=s.member_id
 left join public.rb_tenant_reviews t on t.id=s.member_id
 where u.email_confirmed_at is not null and u.deleted_at is null
)
select coalesce(m.owner_id,r.owner_id) owner_id,m.member_id,coalesce(m.signup_role,'landlord') signup_role,m.first_name,m.email,
 coalesce(m.signup_date,r.signup_date) signup_date,r.id reward_id,r.invoice,r.paid_at,
 case when r.paid_at is not null then 'Reward paid'
      when r.id is not null then 'Paid membership · reward due'
      when m.signup_role='landlord' then 'Awaiting verified membership payment'
      when m.tenant_status='approved' then 'Approved tenant'
      else 'Tenant signup' end as status,
 case when r.id is not null and r.paid_at is null then 1000 else 0 end as due_cents
 from members m full join private.rb_referral_rewards r on r.member_id=m.member_id and r.owner_id=m.owner_id;
revoke all on private.rb_referral_rows from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.rb_my_referrals()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=auth.uid(); token text; members jsonb;
begin
 if me is null or not exists(select 1 from auth.users where id=me and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<now())) then raise insufficient_privilege; end if;
 insert into private.rb_invite_codes(owner_id) values(me) on conflict(owner_id) do nothing;
 select code into token from private.rb_invite_codes where owner_id=me;

 select coalesce(jsonb_agg(jsonb_build_object('name',first_name,'date',signup_date,'role',signup_role,'status',status,'due_cents',due_cents) order by signup_date desc,member_id),'[]'::jsonb) into members from private.rb_referral_rows where owner_id=me;
 return jsonb_build_object('code',token,'signups',members,'due_cents',(select count(*)*1000 from private.rb_referral_rewards where owner_id=me and paid_at is null));
end $function$;
create function private.rb_manage_referrals(action text, target uuid, proof text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if private.is_admin() is not true then raise insufficient_privilege; end if;
 if action='verify' then
  if proof is null or proof !~ '^in_[A-Za-z0-9]{6,128}$' then raise exception 'Enter the Stripe invoice ID for the paid membership.'; end if;
  insert into private.rb_referral_rewards(member_id,owner_id,signup_date,invoice,verified_by)
  select s.member_id,s.owner_id,(u.created_at at time zone 'UTC')::date,proof,auth.uid()
  from private.rb_invite_signups s join public.landlords l on l.id=s.member_id join auth.users u on u.id=s.member_id
  where s.member_id=target and s.signup_role='landlord' and u.deleted_at is null and u.email_confirmed_at is not null
  on conflict do nothing;
  if not found then raise exception 'Ineligible signup or duplicate invoice or reward.'; end if;
 elsif action='settle' then
  if proof is null or length(trim(proof)) not between 3 and 100 then raise exception 'Payment reference required.'; end if;
  update private.rb_referral_rewards set paid_at=now(),paid_by=auth.uid(),payout_ref=trim(proof)
   where id=target and paid_at is null;
  if not found then raise exception 'No outstanding reward.'; end if;
 elsif action is distinct from 'list' then raise exception 'Unknown action'; end if;
 select coalesce(jsonb_agg(to_jsonb(x)||jsonb_build_object('inviter',a.email) order by x.signup_date desc),'[]'::jsonb) into result from private.rb_referral_rows x join auth.users a on a.id=x.owner_id;
 return result;
end $$;
create function public.rb_manage_referrals(action text default 'list',target uuid default null,proof text default null)
returns jsonb language sql security invoker set search_path='' as $$select private.rb_manage_referrals(action,target,proof);$$;
revoke all on function private.rb_manage_referrals(text,uuid,text), public.rb_manage_referrals(text,uuid,text) from public,anon;
grant execute on function private.rb_manage_referrals(text,uuid,text), public.rb_manage_referrals(text,uuid,text) to authenticated;