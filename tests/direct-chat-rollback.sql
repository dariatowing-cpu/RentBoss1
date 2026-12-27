-- Staging only, after online_chat migration
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); r jsonb;
begin
insert into auth.users(id) values(a),(b),(c);
insert into public.landlords(id,status) values(a,'approved');
insert into public.rb_tenant_reviews(id,status) values(b,'approved'),(c,'approved') on conflict(id) do update set status='approved';
perform set_config('request.jwt.claim.sub',a::text,true);
perform public.rb_direct_chat_v1('pulse');
perform set_config('request.jwt.claim.sub',b::text,true);
perform public.rb_direct_chat_v1('pulse');
if not public.rb_direct_chat_v1('list') @> jsonb_build_array(jsonb_build_object('peer',a,'online',true)) then raise exception 'missing';end if;
perform public.rb_direct_chat_v1('send',a,null,'hi',k);
perform public.rb_direct_chat_v1('send',a,null,'hi',k);
perform set_config('request.jwt.claim.sub',a::text,true);
if not public.rb_direct_chat_v1('list') @> jsonb_build_array(jsonb_build_object('peer',b,'online',true)) then raise exception 'tenant missing';end if;
update rb_chat_private.presence set seen=now()-interval '1 minute' where account=b;
r:=public.rb_direct_chat_v1('read',b);
if jsonb_array_length(r)<>1 or r->0->>'body'<>'hi' then raise exception 'bad read'; end if;
perform public.rb_direct_chat_v1('send',b,null,'reply',gen_random_uuid());
perform set_config('request.jwt.claim.sub',c::text,true);
if public.rb_direct_chat_v1('read',a)<>'[]'::jsonb then raise exception 'leak';end if;
begin perform public.rb_direct_chat_v1('send',b,null,'blocked',gen_random_uuid());raise exception 'offline';exception when insufficient_privilege then null;end;
end $$;
rollback;
