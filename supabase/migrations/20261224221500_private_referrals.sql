-- No balances or payouts. Attribution is set only at account creation.
create table private.rb_invite_codes (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 code text unique not null default replace(gen_random_uuid()::text,'-','')
);
create table private.rb_invite_signups (
 member_id uuid primary key references auth.users(id) on delete cascade,
 owner_id uuid not null references private.rb_invite_codes(owner_id) on delete cascade,
 first_name text,
 check (member_id<>owner_id)
);
create index rb_invite_owner on private.rb_invite_signups(owner_id);
alter table private.rb_invite_codes enable row level security;
alter table private.rb_invite_signups enable row level security;
revoke all on private.rb_invite_codes,private.rb_invite_signups from public,anon,authenticated;

create function private.rb_link_signup() returns trigger language plpgsql security definer set search_path='' as $$
declare
 meta jsonb:=new.raw_user_meta_data;
 token text:=meta->>'rb_invite';
 given text;
begin
 if token is null or token !~ '^[0-9a-f]{32}$' or coalesce(meta->>'requested_role','') not in ('tenant','landlord') then return new; end if;
 if meta->'rb_share_first_name'='true'::jsonb then
  given:=substring(trim(meta->>'full_name') from '^([[:alpha:]]{1,40})([[:space:]]|$)');
 end if;
 insert into private.rb_invite_signups(member_id,owner_id,first_name)
 select new.id,c.owner_id,given from private.rb_invite_codes c
 where c.code=token and c.owner_id<>new.id
 on conflict(member_id) do nothing;
 return new;
end $$;
revoke all on function private.rb_link_signup() from public,anon,authenticated;
create trigger rb_link_signup after insert on auth.users for each row
 when (new.raw_user_meta_data ? 'rb_invite') execute function private.rb_link_signup();

create function private.rb_my_referrals() returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); token text; members jsonb;
begin
 if me is null or not exists(select 1 from auth.users where id=me and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<now())) then raise insufficient_privilege; end if;
 insert into private.rb_invite_codes(owner_id) values(me) on conflict(owner_id) do nothing;
 select code into token from private.rb_invite_codes where owner_id=me;
 select coalesce(jsonb_agg(jsonb_build_object('name',s.first_name,'date',(u.created_at at time zone 'UTC')::date) order by u.created_at desc,s.member_id),'[]'::jsonb)
 into members from private.rb_invite_signups s join auth.users u on u.id=s.member_id
 where s.owner_id=me and u.email_confirmed_at is not null and u.deleted_at is null;
 return jsonb_build_object('code',token,'signups',members);
end $$;
create function public.rb_my_referrals() returns jsonb language sql security invoker set search_path='' as $$
 select private.rb_my_referrals();
$$;
revoke all on function private.rb_my_referrals(),public.rb_my_referrals() from public,anon;
grant execute on function private.rb_my_referrals(),public.rb_my_referrals() to authenticated;