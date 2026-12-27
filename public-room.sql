-- Apply after online-members.sql, before releasing the public room frontend.
-- Shared room for approved, authenticated landlords and tenants only.
begin;
create table if not exists rb_chat_private.public_room (
 id bigint generated always as identity primary key,
 sender uuid not null references auth.users(id) on delete cascade,
 body text not null check (char_length(btrim(body)) between 1 and 2000),
 sent timestamptz not null default clock_timestamp(),
 token uuid not null,
 unique(sender,token)
);
create index if not exists rb_public_room_sender_sent on rb_chat_private.public_room(sender,sent desc);
alter table rb_chat_private.public_room enable row level security;
revoke all on rb_chat_private.public_room from public,anon,authenticated;
create or replace function public.rb_public_room(p_action text,p_after bigint default null,p_body text default null,p_client uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 msg text:=btrim(coalesce(p_body,''));
begin
 if me is null or not exists(select 1 from rb_chat_private.members where id=me) then
  raise insufficient_privilege;
 end if;
 if p_action='read' then
  insert into rb_chat_private.activity(member,seen) values(me,clock_timestamp())
  on conflict(member) do update set seen=excluded.seen;
  return jsonb_build_object(
   'online',(select coalesce(jsonb_agg(jsonb_build_object('name',m.label,'role',m.kind,'mine',m.id=me) order by m.kind,m.label,m.id),'[]'::jsonb)
    from rb_chat_private.members m join rb_chat_private.activity a on a.member=m.id
    where a.seen>clock_timestamp()-interval '45 seconds'),
   'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'name',q.label,'role',q.kind,'mine',q.sender=me,'body',q.body,'at',q.sent) order by q.id),'[]'::jsonb)
    from (select r.id,r.sender,r.body,r.sent,m.label,m.kind from rb_chat_private.public_room r
      join rb_chat_private.members m on m.id=r.sender
      where p_after is null or r.id>p_after
      order by case when p_after is null then r.id end desc,r.id asc limit 100) q)
  );
 elsif p_action='send' then
  if p_client is null or char_length(msg) not between 1 and 2000 then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended('rb-public-room:'||me::text,0));
  if exists(select 1 from rb_chat_private.public_room where sender=me and token=p_client and body=msg) then return 'true'::jsonb; end if;
  if exists(select 1 from rb_chat_private.public_room where sender=me and token=p_client) then raise invalid_parameter_value; end if;
  if (select count(*) from rb_chat_private.public_room where sender=me and sent>clock_timestamp()-interval '1 minute')>=20 then raise invalid_parameter_value; end if;
  insert into rb_chat_private.public_room(sender,body,token) values(me,msg,p_client);
  return 'true'::jsonb;
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.rb_public_room(text,bigint,text,uuid) from public,anon;
grant execute on function public.rb_public_room(text,bigint,text,uuid) to authenticated;
commit;
