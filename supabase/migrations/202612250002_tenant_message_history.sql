-- History is read-only and independent of the optional inbox and lease actions.
create function public.rb_tenant_history_v1(p_request_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('messages', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'sender', m.sender, 'body', m.body, 'created_at', m.created_at
    ) order by m.created_at, m.id), '[]'::jsonb)
    from rb_inbox_private.messages m where m.request_id = r.id
  ))
  from public.rb_requests r
  where r.id = p_request_id and r.owner_id is not null
    and r.applicant = auth.uid() and public.rb_tenant_status() = 'approved'
$$;
revoke all on function public.rb_tenant_history_v1(uuid) from public, anon;
grant execute on function public.rb_tenant_history_v1(uuid) to authenticated;
