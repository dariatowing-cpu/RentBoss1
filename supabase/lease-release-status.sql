-- Apply AFTER the master and revision schemas in an isolated environment.
-- This RPC exposes only release state, never lease data or ability to enable flags.
begin;
create or replace function private.rb_lease_release_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then jsonb_build_object('master_enabled',false,'revision_available',false,'revision_enabled',false)
 else jsonb_build_object(
  'master_enabled',exists(select 1 from private.rb_master_release where singleton and enabled),
  'revision_available',true,
  'revision_enabled',exists(select 1 from private.rb_revision_release where singleton and enabled)
 ) end
$$;
revoke all on function private.rb_lease_release_status() from public,anon,authenticated,service_role;
grant execute on function private.rb_lease_release_status() to authenticated;
create or replace function public.rb_lease_release_status() returns jsonb
language sql stable security invoker set search_path='' as $$ select private.rb_lease_release_status() $$;
revoke all on function public.rb_lease_release_status() from public,anon,authenticated,service_role;
grant execute on function public.rb_lease_release_status() to authenticated;
notify pgrst,'reload schema';
commit;
