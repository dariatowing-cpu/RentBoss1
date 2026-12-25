-- Freeze the original $10 value for previously earned rewards; only future credits get $100.
alter table private.rb_referral_rewards
 add column amount_cents integer not null default 1000
 check (amount_cents in (1000,10000));
alter table private.rb_referral_rewards alter column amount_cents set default 10000;

-- Existing credit functions omit the amount, so both use the new default.
-- Keep their eligibility, authorization and uniqueness protections unchanged.
create or replace view private.rb_referral_rows as
WITH members AS (
         SELECT s.owner_id,
            s.member_id,
            s.signup_role,
            s.first_name,
            (u.created_at AT TIME ZONE 'UTC'::text)::date AS signup_date,
            u.email,
            t.status AS tenant_status
           FROM private.rb_invite_signups s
             JOIN auth.users u ON u.id = s.member_id
             LEFT JOIN public.rb_tenant_reviews t ON t.id = s.member_id
          WHERE u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
        )
 SELECT COALESCE(m.owner_id, r.owner_id) AS owner_id,
    m.member_id,
    COALESCE(m.signup_role,
        CASE
            WHEN r.lease_id IS NOT NULL THEN 'tenant'::text
            ELSE 'landlord'::text
        END) AS signup_role,
    m.first_name,
    m.email,
    COALESCE(m.signup_date, r.signup_date) AS signup_date,
    r.id AS reward_id,
    r.invoice,
    r.paid_at,
        CASE
            WHEN r.paid_at IS NOT NULL THEN 'Reward paid'::text
            WHEN r.lease_id IS NOT NULL THEN 'Lease signed · reward due'::text
            WHEN r.id IS NOT NULL THEN 'Paid membership · reward due'::text
            WHEN m.signup_role = 'landlord'::text THEN 'Awaiting verified membership payment'::text
            WHEN m.tenant_status = 'approved'::text THEN 'Approved tenant'::text
            ELSE 'Tenant signup'::text
        END AS status,
        CASE
            WHEN r.id IS NOT NULL AND r.paid_at IS NULL THEN r.amount_cents
            ELSE 0
        END AS due_cents,
    r.amount_cents AS reward_cents
   FROM members m
     FULL JOIN private.rb_referral_rewards r ON r.member_id = m.member_id AND r.owner_id = m.owner_id;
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

 select coalesce(jsonb_agg(jsonb_build_object('name',first_name,'date',signup_date,'role',signup_role,'status',status,'due_cents',due_cents,'reward_cents',reward_cents) order by signup_date desc,member_id),'[]'::jsonb) into members from private.rb_referral_rows where owner_id=me;
 return jsonb_build_object('code',token,'signups',members,'due_cents',(select coalesce(sum(amount_cents),0) from private.rb_referral_rewards where owner_id=me and paid_at is null));
end $function$;

-- Confirm both credit functions still insert without overriding the default.
-- This assertion also protects against deployment to a mismatched schema.
do $$
begin
 if not exists (select 1 from pg_constraint where conrelid='private.rb_referral_rewards'::regclass and conname='rb_referral_rewards_member_id_key' and contype='u')
 or not exists (select 1 from pg_constraint where conrelid='private.rb_referral_rewards'::regclass and conname='rb_referral_rewards_invoice_key' and contype='u')
 or not exists (select 1 from pg_constraint where conrelid='private.rb_referral_rewards'::regclass and conname='rb_referral_rewards_lease_id_key' and contype='u') then
  raise exception 'Referral duplicate protection is missing';
 end if;
end $$;

-- Test on a temporary copy of the real ledger schema; never insert test accounts,
-- credits or payment records into production tables.
create temporary table rb_reward_100_check
 (like private.rb_referral_rewards including all) on commit drop;
do $$
declare
 owner uuid:=gen_random_uuid();
 landlord uuid:=gen_random_uuid();
 tenant uuid:=gen_random_uuid();
 invoice text:='in_Test100Fixture';
 signed_lease uuid:=gen_random_uuid();
begin
 insert into pg_temp.rb_reward_100_check(member_id,owner_id,signup_date,invoice,verified_by)
 values(landlord,owner,current_date,invoice,owner);
 insert into pg_temp.rb_reward_100_check(member_id,owner_id,signup_date,lease_id)
 values(tenant,owner,current_date,signed_lease);
 insert into pg_temp.rb_reward_100_check(member_id,owner_id,signup_date,lease_id,amount_cents,paid_at,paid_by,payout_ref)
 values(gen_random_uuid(),owner,current_date,gen_random_uuid(),1000,now(),owner,'historical-test');
 insert into pg_temp.rb_reward_100_check(member_id,owner_id,signup_date,invoice,verified_by,amount_cents)
 values(gen_random_uuid(),owner,current_date,'in_OldFixture',owner,1000);
 if (select count(*) from pg_temp.rb_reward_100_check where amount_cents=10000)<>2
 or (select sum(amount_cents) from pg_temp.rb_reward_100_check where paid_at is null)<>21000
 or (select sum(amount_cents) from pg_temp.rb_reward_100_check where paid_at is not null)<>1000 then
  raise exception 'Referral amounts or historical settlement totals are incorrect';
 end if;
 insert into pg_temp.rb_reward_100_check(member_id,owner_id,signup_date,lease_id)
 values(tenant,owner,current_date,gen_random_uuid()) on conflict do nothing;
 insert into pg_temp.rb_reward_100_check(member_id,owner_id,signup_date,lease_id)
 values(gen_random_uuid(),owner,current_date,signed_lease) on conflict do nothing;
 insert into pg_temp.rb_reward_100_check(member_id,owner_id,signup_date,invoice,verified_by)
 values(gen_random_uuid(),owner,current_date,invoice,owner) on conflict do nothing;
 if (select count(*) from pg_temp.rb_reward_100_check)<>4 then
  raise exception 'Duplicate member, lease or invoice reward was allowed';
 end if;
end $$;
drop table pg_temp.rb_reward_100_check;
