-- Apply after live chat v1
create table rb_chat_private.activity (
 member uuid primary key references auth.users on delete cascade, seen timestamptz not null
);
create index on rb_chat_private.activity(seen);
create table rb_chat_private.direct (
 id bigint generated always as identity primary key,
 sender uuid not null references auth.users on delete cascade,
 recipient uuid not null references auth.users on delete cascade,
 body text not null, sent timestamptz default now(), token uuid not null,
 unique(sender,token), check(sender<>recipient)
);
create index on rb_chat_private.direct(sender,recipient,id);
create index on rb_chat_private.direct(recipient,sender,id);
alter table rb_chat_private.activity enable row level security;
alter table rb_chat_private.direct enable row level security;
revoke all on rb_chat_private.activity, rb_chat_private.direct from public,anon,authenticated;

create view rb_chat_private.members as
select u.id, case when l.id is null then 'Tenant' else 'Landlord' end as kind,
left(coalesce(nullif(trim(l.full_name),''),nullif(trim(u.raw_user_meta_data->>'full_name'),''),'Member'),60) as label
from auth.users u
left join public.landlords l on l.id=u.id and l.status='approved'
where (l.id is not null or exists(select from public.rb_tenant_reviews t where t.id=u.id and t.status='approved'))
and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
and not exists(select from public.admin_users a where a.user_id=u.id);
revoke all on rb_chat_private.members from public,anon,authenticated;

create function public.rb_member_chat(p_action text,p_peer uuid default null,p_after bigint default null,p_body text default null,p_client uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 cutoff timestamptz:=now()-interval '45 seconds';
begin
 if not exists(select from rb_chat_private.members where id=me) then raise insufficient_privilege; end if;
 if p_action='pulse' then
  insert into rb_chat_private.activity values(me,now()) on conflict(member) do update set seen=excluded.seen;
  return 'true';
 end if;
 if p_action='list' then
  return (select coalesce(jsonb_agg(to_jsonb(c) order by c.online desc,c.other_name,c.peer),'[]') from (
   select m.id as peer,m.label as other_name,m.kind as other_role,coalesce(a.seen>cutoff,false) as online
   from rb_chat_private.members m left join rb_chat_private.activity a on a.member=m.id
   where m.id<>me and (a.seen>cutoff or exists(select from rb_chat_private.direct d
    where (sender=me and recipient=m.id) or (recipient=me and sender=m.id)))
  ) c);
 end if;
 if p_peer=me or not exists(select from rb_chat_private.members where id=p_peer) or
 (not exists(select from rb_chat_private.activity where member=p_peer and seen>cutoff)
 and not exists(select from rb_chat_private.direct where (sender=me and recipient=p_peer) or (recipient=me and sender=p_peer)))
 then raise insufficient_privilege; end if;
 if p_action='read' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',x.id::text,'mine',x.sender=me,'at',x.sent,'body',x.body) order by x.id),'[]')
  from (select * from rb_chat_private.direct where ((sender=me and recipient=p_peer) or (recipient=me and sender=p_peer))
   and (p_after is null or id>p_after) order by case when p_after is null then id end desc,id limit 250) x);
 elsif p_action='send' then
  if p_client is null or coalesce(length(trim(p_body)),0) not between 1 and 2000
   or (select count(*) from rb_chat_private.direct where sender=me and sent>now()-interval '1 minute')>=30
  then raise invalid_parameter_value; end if;
  insert into rb_chat_private.direct(sender,recipient,body,token) values(me,p_peer,trim(p_body),p_client)
  on conflict(sender,token) do nothing;
  return 'true';
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.rb_member_chat(text,uuid,bigint,text,uuid) from public,anon;
grant execute on function public.rb_member_chat(text,uuid,bigint,text,uuid) to authenticated;
