-- RentBoss1: prevent duplicate linked agreements without modifying any lease.
-- Review duplicate groups first. Never delete signed agreements to satisfy this check.
select application_id, count(*) as agreements
from public.lease_drafts
where application_id is not null
group by application_id
having count(*) > 1;

begin;
-- Serialize installation against new lease writes; no policies are changed.
lock table public.lease_drafts in share mode;
do $$
begin
  if exists (
    select 1 from public.lease_drafts
    where application_id is not null
    group by application_id having count(*) > 1
  ) then
    raise exception 'Duplicate linked leases exist. Review the groups first; no leases were deleted.';
  end if;
  if not exists (
    select 1 from pg_class
    where oid = 'public.lease_drafts'::regclass and relrowsecurity
  ) then
    raise exception 'RLS is not enabled; repair security before continuing.';
  end if;
  if to_regprocedure('public.rb_landlord_sign_first(uuid,text,boolean)') is null
     or to_regprocedure('public.send_rental_lease(uuid)') is null
     or to_regprocedure('public.sign_rental_lease(uuid,text,boolean)') is null then
    raise exception 'A required signing or delivery RPC is missing; inspect existing workflow.';
  end if;
  if (select count(distinct tgname) from pg_trigger
      where tgrelid = 'public.lease_drafts'::regclass
      and tgname in ('rentboss_protect_signed_lease','rentboss_record_lease_signature')
      and tgenabled in ('O','A')) <> 2 then
    raise exception 'Required signature protection/audit trigger missing or disabled.';
  end if;
end $$;

create unique index if not exists rb_one_linked_lease_per_application
on public.lease_drafts (application_id)
where application_id is not null;

commit;

select 'duplicate prevention installed' as result,
       pg_get_indexdef('public.rb_one_linked_lease_per_application'::regclass) as index_definition;
