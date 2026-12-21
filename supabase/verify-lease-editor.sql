-- RentBoss1: read-only lease editor installation checks.
-- Run in Supabase SQL Editor. No data, policies, or functions are changed.
select 'lease_drafts row-level security' as check_name,
       case when exists (
         select 1 from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public'
           and c.relname = 'lease_drafts'
           and c.relrowsecurity
       ) then 'OK' else 'CHECK REQUIRED' end as status
union all
select 'landlord signing function',
       case when to_regprocedure(
         'public.rb_landlord_sign_first(uuid,text,boolean)'
       ) is not null then 'OK' else 'CHECK REQUIRED' end
union all
select 'send lease function',
       case when to_regprocedure(
         'public.send_rental_lease(uuid)'
       ) is not null then 'OK' else 'CHECK REQUIRED' end
union all
select 'portal approval function',
       case when to_regprocedure(
         'public.rb_approve_portal_for_lease(uuid)'
       ) is not null then 'OK' else 'CHECK REQUIRED' end
union all
select 'signed lease protection trigger',
       case when exists (
         select 1 from pg_trigger t
         where t.tgrelid = to_regclass('public.lease_drafts')
           and t.tgname = 'rentboss_protect_signed_lease'
           and t.tgenabled in ('O','A')
       ) then 'OK' else 'CHECK REQUIRED' end
union all
select 'signature audit trigger',
       case when exists (
         select 1 from pg_trigger t
         where t.tgrelid = to_regclass('public.lease_drafts')
           and t.tgname = 'rentboss_record_lease_signature'
           and t.tgenabled in ('O','A')
       ) then 'OK' else 'CHECK REQUIRED' end;
