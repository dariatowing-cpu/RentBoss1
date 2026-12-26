create schema if not exists rb_chat_private;
revoke all on schema rb_chat_private from public,anon,authenticated;
create table rb_chat_private.presence (
 account uuid primary key references auth.users(id) on delete cascade,
 seen timestamptz not null
);
create table rb_chat_private.direct (
 id bigint generated always as identity primary key,
 sender uuid not null references auth.users(id) on delete cascade,
 recipient uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 2000),
 token uuid not null, sent timestamptz not null default clock_timestamp(),
 unique(sender,token), check(sender<>recipient)
);
create index on rb_chat_private.direct(sender,recipient,id desc);
create index on rb_chat_private.direct(recipient,sender,id desc);
alter table rb_chat_private.direct enable row level security;
alter table rb_chat_private.presence enable row level security;
revoke all on rb_chat_private.direct,rb_chat_private.presence from public,anon,authenticated;

create view rb_chat_private.members as
 select u.id,case when l.id is null then 'Tenant' else 'Landlord' end as role,
 left(regexp_replace(coalesce(nullif(split_part(trim(case when l.id is null then u.raw_user_meta_data->>'full_name' else l.full_name end),' ',1),''),'Member'),'.*@.*','Member'),36) as first_name,
 coalesce(p.seen>now()-interval '45 seconds',false) as online
 from auth.users u
 left join public.landlords l on l.id=u.id
 left join public.rb_tenant_reviews t on t.id=u.id
 left join rb_chat_private.presence p on p.account=u.id
 where (l.status='approved' or (l.id is null and t.status='approved'))
 and not exists(select from public.admin_users a where a.user_id=u.id)
 and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
revoke all on rb_chat_private.members from public,anon,authenticated;

create function public.rb_direct_chat_v1(p_action text,p_peer uuid default null,p_after bigint default null,
 p_body text default null,p_client uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); msg text:=btrim(p_body); mid bigint;
begin
 if not exists(select from rb_chat_private.members where id=me) then raise insufficient_privilege; end if;
 if p_action='pulse' then
   insert into rb_chat_private.presence values(me,now())
   on conflict(account) do update set seen=excluded.seen;
   return 'true'::jsonb;
 end if;
 if p_action='list' then
   return (select coalesce(jsonb_agg(to_jsonb(x) order by x.online desc,x.latest desc nulls last,x.other_name,x.peer),'[]')
    from (select m.id peer,m.role other_role,m.first_name other_name,m.online,h.latest
     from rb_chat_private.members m
     left join lateral (select max(d.sent) latest from rb_chat_private.direct d
       where (sender=me and recipient=m.id) or (sender=m.id and recipient=me)) h on true
     where m.id<>me and (m.online or h.latest is not null)) x);
 end if;
 if p_peer=me or not exists(select from rb_chat_private.members m where m.id=p_peer and
   (m.online or exists(select from rb_chat_private.direct where
     (sender=me and recipient=p_peer) or (sender=p_peer and recipient=me)))) then raise insufficient_privilege; end if;
 if p_action='read' then
   return (select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'mine',q.sender=me,'at',q.sent,'body',q.body) order by q.id),'[]')
    from (select * from rb_chat_private.direct where ((sender=me and recipient=p_peer) or (sender=p_peer and recipient=me))
     and (p_after is null or id>p_after) order by case when p_after is not null then id end asc,id desc limit 100) q);
 end if;
 if p_action is distinct from 'send' or p_client is null or msg is null or length(msg) not between 1 and 2000 then
   raise exception 'Invalid message' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('rb-direct:'||me::text,0));
 select id into mid from rb_chat_private.direct where sender=me and token=p_client and recipient=p_peer and body=msg;
 if mid is null then
   if (select count(*) from rb_chat_private.direct where sender=me and sent>now()-interval '1 minute')>=20 then
     raise exception 'Slow down' using errcode='22023';
   end if;
   insert into rb_chat_private.direct(sender,recipient,body,token) values(me,p_peer,msg,p_client) returning id into mid;
 end if;
 return jsonb_build_object('id',mid::text);
end $$;
revoke all on function public.rb_direct_chat_v1(text,uuid,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.rb_direct_chat_v1(text,uuid,bigint,text,uuid) to authenticated;
notify pgrst,'reload schema';
