alter table private.rb_referral_rewards
 alter column invoice drop not null, alter column verified_by drop not null,
 add column lease_id uuid unique,
 add constraint rb_reward_evidence check (
 (invoice is not null and verified_by is not null and lease_id is null) or
 (invoice is null and verified_by is null and lease_id is not null));
create or replace view private.rb_referral_rows as
with members as (
 select s.owner_id,s.member_id,s.signup_role,s.first_name,(u.created_at at time zone 'UTC')::date as signup_date,u.email,t.status as tenant_status
 from private.rb_invite_signups s join auth.users u on u.id=s.member_id
 left join public.rb_tenant_reviews t on t.id=s.member_id
 where u.email_confirmed_at is not null and u.deleted_at is null
)
select coalesce(m.owner_id,r.owner_id) owner_id,m.member_id,coalesce(m.signup_role,case when r.lease_id is not null then 'tenant' else 'landlord' end) signup_role,m.first_name,m.email,
 coalesce(m.signup_date,r.signup_date) signup_date,r.id reward_id,r.invoice,r.paid_at,
 case when r.paid_at is not null then 'Reward paid'
      when r.lease_id is not null then 'Lease signed · reward due'
      when r.id is not null then 'Paid membership · reward due'
      when m.signup_role='landlord' then 'Awaiting verified membership payment'
      when m.tenant_status='approved' then 'Approved tenant'
      else 'Tenant signup' end as status,
 case when r.id is not null and r.paid_at is null then 1000 else 0 end as due_cents
 from members m full join private.rb_referral_rewards r on r.member_id=m.member_id and r.owner_id=m.owner_id;
revoke all on private.rb_referral_rows from public,anon,authenticated;

create view private.rb_qualifying_leases as
select d.id,d.tenant_id as member_id, greatest(d.tenant_signed_at,d.landlord_signed_at) signed_at
from public.lease_drafts d
where d.status='completed' and d.tenant_id<>d.landlord_id
 and d.tenant_signed_at is not null and d.landlord_signed_at is not null
 and trim(d.tenant_signature)<>'' and trim(d.landlord_signature)<>''
 and exists(select from public.lease_signature_audit a where a.lease_id=d.id and a.signer_role='tenant' and a.signer_id=d.tenant_id)
 and exists(select from public.lease_signature_audit a where a.lease_id=d.id and a.signer_role='landlord' and a.signer_id=d.landlord_id)
union all
select l.id,l.tenant_user_id,l.completed_at
from public.lease_agreements l
where l.status='completed' and l.tenant_user_id<>l.landlord_id and l.completed_at is not null
 and l.tenant_signed_at is not null and l.landlord_signed_at is not null
 and l.tenant_esign_consent and l.landlord_esign_consent
 and trim(l.tenant_signature)<>'' and trim(l.landlord_signature)<>'';
revoke all on private.rb_qualifying_leases from public,anon,authenticated;

create function private.rb_credit_signed_lease(lease_key uuid) returns void
language sql security definer set search_path='' as $$
 insert into private.rb_referral_rewards(member_id,owner_id,signup_date,lease_id)
 select distinct on (s.member_id) s.member_id,s.owner_id,(u.created_at at time zone 'UTC')::date,l.id
 from private.rb_qualifying_leases l join private.rb_invite_signups s on s.member_id=l.member_id
 join auth.users u on u.id=s.member_id
 where (lease_key is null or l.id=lease_key) and s.signup_role='tenant'
 and u.email_confirmed_at is not null and u.deleted_at is null and s.owner_id<>s.member_id
 order by s.member_id,l.signed_at,l.id
 on conflict do nothing;
$$;
create function private.rb_lease_reward_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform private.rb_credit_signed_lease(new.id);
 return new;
end $$;
revoke all on function private.rb_credit_signed_lease(uuid), private.rb_lease_reward_trigger() from public,anon,authenticated;
-- AFTER triggers run alphabetically. Record both signature audit entries first.
create trigger zz_rb_completed_referral after update on public.lease_drafts
 for each row when (new.status='completed' and old.status is distinct from new.status)
 execute function private.rb_lease_reward_trigger();
create trigger zz_rb_completed_referral after update on public.lease_agreements
 for each row when (new.status='completed' and old.status is distinct from new.status)
 execute function private.rb_lease_reward_trigger();
select private.rb_credit_signed_lease(null);
