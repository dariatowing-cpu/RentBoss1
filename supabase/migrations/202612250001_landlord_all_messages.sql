-- Read-only timeline. Existing cleanup RPC remains responsible for deletion checks.
create function public.rb_landlord_messages_v1(p_offset integer default 0)
returns table(kind text, record_id text, sender text, contact text, property_name text,
              body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with caller as materialized (
    select private.rb_record_cleanup_role_v1('landlord') as uid
  )
  select * from (
    select 'messages'::text as kind, m.id::text as record_id, m.sender::text as sender,
           r.answers->>'full_name' as contact, r.property_name::text as property_name,
           m.body::text as body, m.created_at
    from rb_inbox_private.messages m
    join public.rb_requests r on r.id=m.request_id
    join caller on caller.uid=r.owner_id
    union all
    select 'guest_messages', g.id::text, 'guest', g.guest_name::text, g.property_name::text,
           g.message::text, g.created_at
    from public.rb_guest_inquiries g join caller on caller.uid=g.landlord_id
  ) as inbox
  order by inbox.created_at desc nulls last, inbox.kind, inbox.record_id
  limit 100 offset greatest(0,p_offset)
$$;
revoke all on function public.rb_landlord_messages_v1(integer) from public, anon;
grant execute on function public.rb_landlord_messages_v1(integer) to authenticated;
