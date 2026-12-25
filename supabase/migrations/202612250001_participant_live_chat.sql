begin;
create schema if not exists rb_chat_private;
revoke all on schema rb_chat_private from public, anon, authenticated;
create table if not exists rb_chat_private.messages (
 id bigint generated always as identity primary key,
 property_id uuid not null references public.properties(id) on delete cascade,
 landlord_id uuid not null references auth.users(id) on delete cascade,
 tenant_id uuid not null references auth.users(id) on delete cascade,
 sender_id uuid not null, client_id uuid not null,
 body text not null check (char_length(body) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp(),
 check (landlord_id <> tenant_id and sender_id in (landlord_id,tenant_id)),
 unique(sender_id,client_id)
);
alter table rb_chat_private.messages enable row level security;
revoke all on rb_chat_private.messages from public, anon, authenticated;
create index if not exists rb_chat_pair_idx on rb_chat_private.messages(property_id,landlord_id,tenant_id,id desc);
create index if not exists rb_chat_rate_idx on rb_chat_private.messages(sender_id,created_at desc);
create or replace view rb_chat_private.connections as
 select a.property_id,a.landlord_id,a.tenant_id from public.applications a
 where a.status in ('pending','approved') and a.tenant_id is not null
 union
 select p.id,r.owner_id,r.applicant from public.rb_requests r
 join public.properties p on p.id::text=r.property_code and p.landlord_id=r.owner_id
 where r.decision in ('pending','approved') and r.applicant is not null
 union
 select l.property_id,l.landlord_id,l.tenant_id from public.lease_drafts l
 where l.landlord_signed_at is not null and l.tenant_signed_at is not null and l.status='completed'
 and (l.lease_end is null or l.lease_end>=current_date)
 union
 select l.property_id,l.landlord_id,l.tenant_user_id from public.lease_agreements l
 where l.landlord_signed_at is not null and l.tenant_signed_at is not null and l.status='completed'
 and (l.lease_end is null or l.lease_end>=current_date);
revoke all on rb_chat_private.connections from public, anon, authenticated;

create or replace function public.rb_live_chat_v1(
 p_action text, p_property uuid default null,p_landlord uuid default null,p_tenant uuid default null,
 p_after bigint default null,p_body text default null,p_client uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid := auth.uid();
 msg text;
 mid bigint;
 n integer;
begin
 if me is null or exists(select 1 from public.admin_users a where a.user_id=me)
    or not exists(select 1 from auth.users u where u.id=me and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
    or not (exists(select 1 from public.landlords l where l.id=me and l.status='approved')
           or coalesce(public.rb_tenant_status()='approved',false)) then
  raise insufficient_privilege using message='An approved landlord or tenant account is required.';
 end if;
 if p_action not in ('list','read','send') or p_action is null then raise exception 'Unknown chat action.' using errcode='22023'; end if;
 if p_action='list' then
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.latest desc nulls last,x.property_name,x.other_name),'[]'::jsonb)
    from (select c.property_id,c.landlord_id,c.tenant_id,
      coalesce(nullif(p.property_name,''),'Property')||case when nullif(p.unit_number,'') is not null then ' · Unit '||p.unit_number else '' end as property_name,
      case when c.landlord_id=me then left(coalesce(nullif(tu.raw_user_meta_data->>'full_name',''),'Tenant'),120) else coalesce(nullif(l.full_name,''),'Landlord') end as other_name,
      case when c.landlord_id=me then 'Tenant' else 'Landlord' end as other_role,
      last_message.created_at as latest
     from rb_chat_private.connections c
     join public.properties p on p.id=c.property_id and p.landlord_id=c.landlord_id
     join public.landlords l on l.id=c.landlord_id and l.status='approved'
     join public.rb_tenant_reviews tr on tr.id=c.tenant_id and tr.status='approved'
     join auth.users lu on lu.id=l.id and lu.deleted_at is null and (lu.banned_until is null or lu.banned_until<=now())
     join auth.users tu on tu.id=tr.id and tu.deleted_at is null and (tu.banned_until is null or tu.banned_until<=now())
     left join lateral (select m.created_at from rb_chat_private.messages m where m.property_id=c.property_id and m.landlord_id=c.landlord_id and m.tenant_id=c.tenant_id order by m.id desc limit 1) last_message on true
     where me in (c.landlord_id,c.tenant_id) and c.landlord_id<>c.tenant_id
      and not exists (select 1 from public.admin_users a where a.user_id in(c.landlord_id,c.tenant_id))
      and not exists (select 1 from public.landlords tl where tl.id=c.tenant_id)
     order by last_message.created_at desc nulls last,c.property_id,c.tenant_id limit 200) x);
 end if;
 if p_property is null or p_landlord is null or p_tenant is null or me not in(p_landlord,p_tenant)
   or p_landlord=p_tenant
   or exists(select 1 from public.admin_users a where a.user_id in(p_landlord,p_tenant))
   or exists(select 1 from public.landlords l where l.id=p_tenant)
   or not exists(
     select 1 from rb_chat_private.connections c
     join public.properties p on p.id=c.property_id and p.landlord_id=c.landlord_id
     join public.landlords l on l.id=c.landlord_id and l.status='approved'
     join public.rb_tenant_reviews tr on tr.id=c.tenant_id and tr.status='approved'
     join auth.users lu on lu.id=l.id and lu.deleted_at is null and (lu.banned_until is null or lu.banned_until<=now())
     join auth.users tu on tu.id=tr.id and tu.deleted_at is null and (tu.banned_until is null or tu.banned_until<=now())
     where c.property_id=p_property and c.landlord_id=p_landlord and c.tenant_id=p_tenant
   ) then raise insufficient_privilege using message='This conversation is not available to this account.'; end if;
 if p_action='read' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'body',q.body,'at',q.created_at,'mine',q.sender_id=me) order by q.id),'[]'::jsonb)
    from (select m.id,m.body,m.created_at,m.sender_id from rb_chat_private.messages m
      where m.property_id=p_property and m.landlord_id=p_landlord and m.tenant_id=p_tenant
        and (p_after is null or m.id>p_after)
      order by case when p_after is not null then m.id end asc, m.id desc limit 100) q);
 end if;
 msg:=btrim(coalesce(p_body,''));
 if p_client is null or char_length(msg) not between 1 and 2000 then raise exception 'Enter a message between 1 and 2,000 characters.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('rb-live-chat:'||me::text,0));
 select m.id into mid from rb_chat_private.messages m where m.sender_id=me and m.client_id=p_client
 and m.property_id=p_property and m.landlord_id=p_landlord and m.tenant_id=p_tenant and m.body=msg;
 if mid is not null then return jsonb_build_object('id',mid::text); end if;
 if exists(select 1 from rb_chat_private.messages m where m.sender_id=me and m.client_id=p_client) then
  raise exception 'Message key already used.' using errcode='22023';
 end if;
 select count(*) into n from rb_chat_private.messages m where m.sender_id=me and m.created_at>clock_timestamp()-interval '1 minute';
 if n>=20 then raise exception 'Please wait a minute before sending more messages.' using errcode='22023'; end if;
 insert into rb_chat_private.messages(property_id,landlord_id,tenant_id,sender_id,client_id,body)
 values(p_property,p_landlord,p_tenant,me,p_client,msg) returning id into mid;
 return jsonb_build_object('id',mid::text);
end $$;
revoke all on function public.rb_live_chat_v1(text,uuid,uuid,uuid,bigint,text,uuid) from public, anon, authenticated;
grant execute on function public.rb_live_chat_v1(text,uuid,uuid,uuid,bigint,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
