create or replace function private.rb_check_marks()
returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_object_agg(a.id, a.tenant_id),'{}'::jsonb)
 from public.applications a
 where a.tenant_id is not null and auth.uid() is not null
 and (a.landlord_id = auth.uid() or exists(select 1 from public.admin_users where user_id=auth.uid()))
 and exists (
   select 1 from public.screening_requests s
   left join public.rb_redtrends_orders o on o.screening_request_id=s.id
   where s.application_id=a.id and s.landlord_id=a.landlord_id
   and ((o.environment='production' and lower(o.status) in ('completed','complete'))
     or (o.id is null and lower(s.status) in ('complete','completed') and s.completed_at is not null
       and lower(coalesce(s.provider,'')) !~ 'sandbox|test|simulat|red[ _-]*trends'))
 );
$$;
create or replace function public.rb_check_marks()
returns jsonb language sql stable security invoker set search_path = '' as $$
 select private.rb_check_marks();
$$;
revoke all on function private.rb_check_marks(), public.rb_check_marks() from public,anon;
grant execute on function private.rb_check_marks(), public.rb_check_marks() to authenticated;
