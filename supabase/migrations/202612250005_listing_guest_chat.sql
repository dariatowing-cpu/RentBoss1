begin;
create schema if not exists rb_listing_chat_private;
revoke all on schema rb_listing_chat_private from public,anon,authenticated;

create table rb_listing_chat_private.threads (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete cascade,
 landlord_id uuid not null references auth.users(id) on delete cascade,
 token_hash bytea not null unique, name text not null, email text not null, phone text not null,
 created_at timestamptz not null default now(), last_at timestamptz not null default now()
);
create index rb_listing_chat_owner on rb_listing_chat_private.threads(landlord_id,last_at desc);
create index rb_listing_chat_property_rate on rb_listing_chat_private.threads(property_id,created_at desc);
create index rb_listing_chat_contact_rate on rb_listing_chat_private.threads(email,created_at desc);
create table rb_listing_chat_private.messages (
 id bigint generated always as identity primary key,
 thread_id uuid not null references rb_listing_chat_private.threads(id) on delete cascade,
 sender text not null check(sender in ('guest','landlord')),
 body text not null check(char_length(body) between 1 and 2000),
 client_id uuid not null, created_at timestamptz not null default now(),
 unique(thread_id,sender,client_id)
);
create index rb_listing_chat_thread_messages on rb_listing_chat_private.messages(thread_id,id desc);
alter table rb_listing_chat_private.threads enable row level security;
alter table rb_listing_chat_private.messages enable row level security;
revoke all on all tables in schema rb_listing_chat_private from public,anon,authenticated;
revoke all on all sequences in schema rb_listing_chat_private from public,anon,authenticated;

create function rb_listing_chat_private.eligible(owner_id uuid) returns boolean
 language sql stable set search_path='' as $$
 select exists(select 1 from public.landlords l join auth.users u on u.id=l.id
 where l.id=owner_id and l.status='approved' and u.deleted_at is null
 and (u.banned_until is null or u.banned_until <= now()))
 and not exists(select 1 from public.admin_users a where a.user_id=owner_id)
$$;
create function rb_listing_chat_private.transcript(tid uuid) returns jsonb
 language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id::text,'sender',m.sender,'body',m.body,'at',m.created_at) order by m.id),'[]'::jsonb)
 from (select id,sender,body,created_at from rb_listing_chat_private.messages
 where thread_id=tid order by id desc limit 100) m
$$;
create function rb_listing_chat_private.deliver(tid uuid,role_name text,body_text text,key_id uuid) returns jsonb
 language plpgsql set search_path='' as $$
 declare mid bigint; prior text;
 begin
 if key_id is null or char_length(btrim(coalesce(body_text,''))) not between 1 and 2000 then
   raise exception 'Enter a message between 1 and 2,000 characters.' using errcode='22023';
 end if;
 perform 1 from rb_listing_chat_private.threads where id=tid for update;
 select m.id,m.body into mid,prior from rb_listing_chat_private.messages m
 where m.thread_id=tid and m.sender=role_name and m.client_id=key_id;
 if found then
   if prior<>btrim(body_text) then raise exception 'Message key already used.' using errcode='22023'; end if;
   return jsonb_build_object('id',mid::text);
 end if;
 if (select count(*) from rb_listing_chat_private.messages m where m.thread_id=tid
     and m.sender=role_name and m.created_at>now()-interval '1 minute')>=12 then
   raise exception 'Please wait a minute before sending more messages.' using errcode='P0001';
 end if;
 insert into rb_listing_chat_private.messages(thread_id,sender,body,client_id)
 values(tid,role_name,btrim(body_text),key_id) returning id into mid;
 update rb_listing_chat_private.threads set last_at=clock_timestamp() where id=tid;
 return jsonb_build_object('id',mid::text);
 end
$$;
revoke all on all functions in schema rb_listing_chat_private from public,anon,authenticated;

create function public.rb_listing_guest_chat_v1(
 p_action text, p_property uuid, p_token uuid,
 p_body text default null, p_client uuid default null, p_name text default null,
 p_email text default null, p_phone text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
 declare
   owner_id uuid; t rb_listing_chat_private.threads%rowtype; token_digest bytea;
   guest_name text:=btrim(coalesce(p_name,'')); guest_email text:=lower(btrim(coalesce(p_email,'')));
   guest_phone text:=btrim(coalesce(p_phone,''));
 begin
 if p_action is null or p_action not in ('start','read','send') or p_token is null
    or substring(p_token::text from 15 for 1)<>'4' then
   raise exception 'This conversation is not available.' using errcode='42501';
 end if;
 token_digest:=sha256(convert_to(p_token::text,'UTF8'));
 if p_action='start' then
   -- A listing and contact each share one rate budget. Lock in the same order.
   perform pg_advisory_xact_lock(hashtextextended('rb-listing-start:'||coalesce(p_property::text,''),0));
 end if;
 select p.landlord_id into owner_id from public.properties p
 where p.id=p_property and p.status='available'
 and exists(select 1 from public.rentboss_public_listings v where v.id=p.id)
 and rb_listing_chat_private.eligible(p.landlord_id);
 if not found then raise exception 'This listing chat is not available.' using errcode='42501'; end if;
 select * into t from rb_listing_chat_private.threads x
 where x.token_hash=token_digest and x.landlord_id=owner_id and x.property_id=p_property
 and x.created_at>now()-interval '30 days';
 if found then
   if p_action='start' then return jsonb_build_object('id',t.id); end if;
   if p_action='read' then return rb_listing_chat_private.transcript(t.id); end if;
   return rb_listing_chat_private.deliver(t.id,'guest',p_body,p_client);
 end if;
 if p_action<>'start' then raise exception 'This conversation is not available.' using errcode='42501'; end if;
 if char_length(guest_name) not between 1 and 120 or char_length(guest_email) not between 3 and 254
    or guest_email !~ '^[^[:space:]@,;?&]+@[^[:space:]@,;?&]+[.][^[:space:]@,;?&]+$'
    or char_length(guest_phone) not between 1 and 50 or guest_phone !~ '[0-9]'
    or char_length(btrim(coalesce(p_body,''))) not between 1 and 2000 then
   raise exception 'Enter your name, email, phone and message.' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('rb-listing-email:'||guest_email,0));
 if (select count(*) from rb_listing_chat_private.threads x where x.property_id=p_property and x.created_at>now()-interval '10 minutes')>=25
 or (select count(*) from rb_listing_chat_private.threads x where x.email=guest_email and x.created_at>now()-interval '1 hour')>=8 then
   raise exception 'Too many recent inquiries. Please try again later.' using errcode='P0001';
 end if;
 insert into rb_listing_chat_private.threads(property_id,landlord_id,token_hash,name,email,phone)
 values(p_property,owner_id,token_digest,guest_name,guest_email,guest_phone)
 on conflict(token_hash) do nothing returning * into t;
 if not found then raise exception 'This conversation is not available.' using errcode='42501'; end if;
 perform rb_listing_chat_private.deliver(t.id,'guest',p_body,gen_random_uuid());
 return jsonb_build_object('id',t.id);
 end
$$;
create function public.rb_listing_landlord_chat_v1(
 p_action text, p_thread uuid default null, p_body text default null, p_client uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
 declare me uuid:=auth.uid();
 begin
 if me is null or not rb_listing_chat_private.eligible(me) then
   raise exception 'An approved landlord account is required.' using errcode='42501';
 end if;
 if p_action='list' then
   return (select coalesce(jsonb_agg(to_jsonb(q) order by q.last_at desc,q.id),'[]'::jsonb)
     from (select t.id,t.name,t.email,t.phone,t.property_id,
        coalesce(nullif(p.property_name,''),'Rental listing') as property_name,t.last_at,
        (p.status='available' and t.created_at>now()-interval '30 days'
           and exists(select 1 from public.rentboss_public_listings v where v.id=p.id)) as can_reply
       from rb_listing_chat_private.threads t join public.properties p
       on p.id=t.property_id and p.landlord_id=t.landlord_id
       where t.landlord_id=me order by t.last_at desc,t.id limit 100) q);
 end if;
 if not exists(select 1 from rb_listing_chat_private.threads t join public.properties p
   on p.id=t.property_id and p.landlord_id=t.landlord_id where t.id=p_thread and t.landlord_id=me) then
   raise exception 'This conversation is not available.' using errcode='42501';
 end if;
 if p_action='read' then return rb_listing_chat_private.transcript(p_thread); end if;
 if p_action<>'send' or p_action is null then raise exception 'Unknown chat action.' using errcode='22023'; end if;
 if not exists(select 1 from rb_listing_chat_private.threads t join public.properties p
   on p.id=t.property_id and p.landlord_id=t.landlord_id
   where t.id=p_thread and t.landlord_id=me and p.status='available'
   and t.created_at>now()-interval '30 days'
   and exists(select 1 from public.rentboss_public_listings v where v.id=p.id)) then
   raise exception 'This conversation is closed for replies.' using errcode='42501';
 end if;
 return rb_listing_chat_private.deliver(p_thread,'landlord',p_body,p_client);
 end
$$;
revoke all on function public.rb_listing_guest_chat_v1(text,uuid,uuid,text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.rb_listing_guest_chat_v1(text,uuid,uuid,text,uuid,text,text,text) to anon,authenticated;
revoke all on function public.rb_listing_landlord_chat_v1(text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.rb_listing_landlord_chat_v1(text,uuid,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
