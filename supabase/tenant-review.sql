-- Staging extension to master-lease-staging.sql. Only new unsigned master drafts opt in.
begin;
create table private.rb_review(
 id uuid primary key references public.lease_drafts(id) on delete restrict,
 owner_id uuid not null, people uuid[] not null, version integer not null default 1,
 phase text not null default 'review', packet jsonb not null, body text not null,
 terms text, proposals jsonb not null default '{}', signatures jsonb not null default '{}');
create table private.rb_review_history(
 id bigint generated always as identity primary key, lease_id uuid not null, actor uuid not null,
 action text not null, recorded_at timestamptz default clock_timestamp(), snapshot jsonb not null);
alter table private.rb_review enable row level security;
alter table private.rb_review_history enable row level security;
revoke all on private.rb_review,private.rb_review_history from public,anon,authenticated;
create function private.freeze_review_source() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from private.rb_review where id=old.id) then raise exception 'This draft is managed through tenant review';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
revoke all on function private.freeze_review_source() from public,anon,authenticated;
create trigger freeze_review_source before update or delete on public.lease_drafts for each row execute function private.freeze_review_source();
create function private.lease_review(op text,lid uuid,v int,arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); r private.rb_review%rowtype; l public.lease_drafts%rowtype;
 f jsonb; a jsonb; k text; i int; slot int; person uuid; nm text; m text:='[RentBoss1 NY PDF v1] ';
begin
 if u is null then raise insufficient_privilege;end if;
 if op='list' then
   return (select coalesce(jsonb_agg((to_jsonb(t)-'people'-'owner_id'-'proposals')||
     jsonb_build_object('slot',coalesce(array_position(people,u),0),'required',cardinality(people),
     'proposals',case when owner_id=u then proposals else jsonb_build_object(array_position(people,u)::text,proposals->array_position(people,u)::text) end)), '[]')
     from private.rb_review t where owner_id=u or u=any(people));
 end if;
 if op='invite' then
   select * into l from public.lease_drafts where id=lid and landlord_id=u and status='draft'
   and tenant_id is not null and tenant_id<>u and tenant_signed_at is null and landlord_signed_at is null
   and tenant_signature is null and landlord_signature is null for update;
   if not found or not exists(select from public.applications x join public.properties p on p.id=x.property_id
    join public.landlords o on o.id=x.landlord_id where x.id=l.application_id and x.tenant_id=l.tenant_id
    and x.landlord_id=u and p.landlord_id=u and x.property_id=l.property_id and x.status='approved' and o.status='approved')
    then raise insufficient_privilege; end if;
   if jsonb_typeof(arg) is distinct from 'array' or jsonb_array_length(arg)>2 then raise exception 'Invalid invitation list';end if;
   r.packet:=split_part(split_part(l.lease_content,m,2),chr(10),1)::jsonb;
   if r.packet->>'master' is distinct from '3' or r.packet->>'app' is distinct from l.application_id::text
    or r.packet->>'template' is distinct from 'b7115a5b1ab4e46c68f003d5ada5d8eba1e0d53c938bacca6e548d0d77c890d7'
    or l.lease_content is distinct from split_part(l.lease_content,m,1)||m||split_part(split_part(l.lease_content,m,2),chr(10),1)
    then raise exception 'Save the current master draft first';end if;
   f:=r.packet->'fields';
   if f->>'18' is distinct from l.tenant_name or (f->>'46')::numeric is distinct from l.monthly_rent
    or f->>'37' is distinct from l.lease_start::text or f ?| array['21','24','104','107','110','114','117','116']
    then raise exception 'Check unsigned draft and tenant details';end if;
   r.people:=array[l.tenant_id];
   for a in select value from jsonb_array_elements(arg) loop
    nm:=trim(a->>'name');
    select id into person from auth.users where lower(email)=lower(trim(a->>'email')) and email_confirmed_at is not null and deleted_at is null;
    if person is null or person=u or person=any(r.people) or coalesce(length(nm),0) not between 1 and 120 or nm ~ '[[:cntrl:]]'
     or not exists(select from public.rb_tenant_reviews where id=person and status='approved') then raise exception 'Use distinct approved tenant accounts with verified emails';end if;
    i:=18+3*cardinality(r.people);r.people:=array_append(r.people,person);
    f:=f||jsonb_build_object(i::text,nm,(i+1)::text,trim(a->>'email'));
   end loop;
   insert into private.rb_review(id,owner_id,people,packet,body,terms)
    values(lid,u,r.people,jsonb_set(r.packet,'{fields}',f),split_part(l.lease_content,m,1),l.custom_terms) returning * into r;
 else
   select * into r from private.rb_review where id=lid and (owner_id=u or u=any(people)) for update;
   if not found then raise insufficient_privilege;end if;
   if r.version is distinct from v then raise exception 'Lease changed. Refresh and review again.';end if;
   slot:=coalesce(array_position(r.people,u),0);f:=r.packet->'fields';
   if op='propose' and slot>0 and r.phase='review' then
    if jsonb_typeof(arg) is distinct from 'object' or arg-array['name','platform','payments','contact','other']<>'{}'::jsonb
     or jsonb_typeof(arg->'name') is distinct from 'string' or length(trim(arg->>'name')) not between 1 and 120
     or (arg->>'name') ~ '[[:cntrl:]]' or coalesce(arg->>'platform','invalid') not in ('','121','122','123','124')
     or jsonb_typeof(arg->'other') is distinct from 'string' or length(arg->>'other')>120 or (arg->>'other') ~ '[[:cntrl:]]'
     or jsonb_typeof(arg->'payments') is distinct from 'array' or jsonb_typeof(arg->'contact') is distinct from 'array'
     or not (arg->'payments' <@ '["49","50","51","52","53","54","55","125","126"]'::jsonb)
     or not (arg->'contact' <@ '["96","97","98","99","100"]'::jsonb)
     or ((arg->'contact' ? '100') and trim(arg->>'other')='') then raise exception 'Invalid tenant choices';end if;
    r.proposals:=r.proposals||jsonb_build_object(slot::text,arg);
   elsif op in ('approve','reject') and slot=0 and r.phase='review' then
    i:=(arg->>'slot')::int;a:=r.proposals->i::text;
    if a is null then raise exception 'No proposal';end if;
    if op='approve' then
     f:=f||jsonb_build_object((15+3*i)::text,trim(a->>'name'));
     foreach k in array array['121','122','123','124','49','50','51','52','53','54','55','125','126','96','97','98','99','100'] loop
      f:=f||jsonb_build_object(k,(a->>'platform'=k or (a->'payments')?k or (a->'contact')?k));
     end loop;
     f:=f||jsonb_build_object('102',case when (a->'contact')?'100' then trim(a->>'other') else '' end);
     r.packet:=r.packet||jsonb_build_object('fields',f,'revision',(r.packet->>'revision')::int+1);
    end if;
    r.proposals:=r.proposals-i::text;
   elsif op='cancel' and slot=0 and r.phase='review' then
    insert into private.rb_review_history(lease_id,actor,action,snapshot) values(lid,u,op,to_jsonb(r));
    delete from private.rb_review where id=lid;return 'true';
   elsif op='sign' and ((slot=0 and r.phase='review' and r.proposals='{}') or (slot>0 and r.phase='signing')) then
    if not exists(select from private.rb_master_release where singleton and enabled) then raise exception 'Master signing is disabled pending review';end if;
    nm:=f->>(case when slot=0 then 113 else 15+slot*3 end)::text;
    if r.signatures?slot::text or arg->'consent' is distinct from 'true'::jsonb or coalesce(length(trim(nm)),0)<1
     or trim(arg->>'signature') is distinct from nm then raise exception 'Consent and matching name required';end if;
    r.signatures:=r.signatures||jsonb_build_object(slot::text,jsonb_build_object('name',nm,'at',clock_timestamp(),'consent',true,'actor',u));
    r.phase:=case when (select count(*) from jsonb_object_keys(r.signatures))=cardinality(r.people)+1 then 'completed' else 'signing' end;
   else raise exception 'Action unavailable for this participant or phase';end if;
   update private.rb_review set version=version+1,phase=r.phase,packet=r.packet,proposals=r.proposals,signatures=r.signatures where id=lid returning * into r;
 end if;
 insert into private.rb_review_history(lease_id,actor,action,snapshot) values(lid,u,op,to_jsonb(r));
 return 'true';
end $$;
revoke all on function private.lease_review(text,uuid,int,jsonb) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.lease_review(text,uuid,int,jsonb) to authenticated;
create function public.rb_lease_review(op text,lid uuid default null,v int default null,arg jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$select private.lease_review(op,lid,v,arg)$$;
revoke all on function public.rb_lease_review(text,uuid,int,jsonb) from public,anon;
grant execute on function public.rb_lease_review(text,uuid,int,jsonb) to authenticated;
commit;
