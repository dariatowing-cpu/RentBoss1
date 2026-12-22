-- Transaction-only test in disposable staging with the existing synthetic properties and landlord schema.
begin;
create role authenticated; create role anon; create schema auth; create table auth.users(id uuid,email text,email_confirmed_at timestamptz,deleted_at timestamptz); create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub',true)::uuid$$; create table public.rb_tenant_reviews(id uuid,status text); create table public.landlords(id uuid,status text,full_name text); create table public.properties(id uuid,landlord_id uuid,address text,state text);
create schema if not exists private;
create table private.rb_master_release(singleton boolean,enabled boolean);
insert into private.rb_master_release values(true,true);
create table public.applications(id uuid,property_id uuid,landlord_id uuid,tenant_id uuid,status text,applicant_name text);
create table public.lease_drafts(id uuid primary key,application_id uuid,property_id uuid,landlord_id uuid,tenant_id uuid,tenant_name text,lease_start date,monthly_rent numeric,status text,tenant_signed_at timestamptz,landlord_signed_at timestamptz,tenant_signature text,landlord_signature text,lease_content text,custom_terms text);
-- INSTALL HERE
do $$
declare
 ownerid uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid();app uuid:=gen_random_uuid(); l uuid:=gen_random_uuid();x jsonb; rejected boolean;
begin
 insert into auth.users(id,email,email_confirmed_at) values(t,'t@example.invalid',now()),(b,'b@example.invalid',now()),(c,'c@example.invalid',now());
 insert into public.rb_tenant_reviews values(t,'approved'),(b,'approved'),(c,'approved');
 insert into public.landlords(id,status,full_name) values(ownerid,'approved','Owner');
 insert into public.properties(id,landlord_id,address,state) values(p,ownerid,'Example','NY');
 insert into public.applications values(app,p,ownerid,t,'approved','First');
 insert into public.lease_drafts(id,application_id,property_id,landlord_id,tenant_id,tenant_name,lease_start,monthly_rent,status,lease_content)
 values(l,app,p,ownerid,t,'First','2027-01-01',1000,'draft','NEW YORK MANDATORY RIGHTS RIDER (staging draft, legal review required) [RentBoss1 NY PDF v1] '||jsonb_build_object('master',3,'legacy',false,'app',app,'revision',3,'template','b7115a5b1ab4e46c68f003d5ada5d8eba1e0d53c938bacca6e548d0d77c890d7','fields','{"32":"Example","56":"500","92":true,"95":true,"18":"First","113":"Owner","46":"1000","37":"2027-01-01"}'::jsonb)::text);
 perform set_config('request.jwt.claim.sub',ownerid::text,true);
 perform public.rb_lease_review('invite',l,null,'[{"name":"Second","email":"b@example.invalid"},{"name":"Third","email":"c@example.invalid"}]');
 perform set_config('request.jwt.claim.sub',b::text,true);
 x:='{"name":"Corrected","platform":"121","payments":["125","126"],"contact":["98"],"other":""}';
 rejected:=false;begin perform public.rb_lease_review('propose',l,1,x||'{"46":"10"}');exception when raise_exception then rejected:=true;end;
 if not rejected then raise exception 'rent edit allowed';end if;
 perform public.rb_lease_review('propose',l,1,x);
 perform set_config('request.jwt.claim.sub',ownerid::text,true);
 rejected:=false;begin perform public.rb_lease_review('approve',l,1,'{"slot":2}');exception when raise_exception then rejected:=true;end;
 if not rejected then raise exception 'stale approval';end if;
 perform public.rb_lease_review('approve',l,2,'{"slot":2}');
 perform public.rb_lease_review('sign',l,3,'{"signature":"Owner","consent":true}');
 perform set_config('request.jwt.claim.sub',t::text,true);
 rejected:=false;begin perform public.rb_lease_review('sign',l,4,'{"signature":"Corrected","consent":true}');exception when raise_exception then rejected:=true;end;
 if not rejected then raise exception 'wrong signer';end if;
 perform public.rb_lease_review('sign',l,4,'{"signature":"First","consent":true}');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.rb_lease_review('sign',l,5,'{"signature":"Third","consent":true}');
 if public.rb_lease_review('list')->0->>'phase' is distinct from 'signing' then raise exception 'premature completion';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.rb_lease_review('sign',l,6,'{"signature":"Corrected","consent":true}');
 x:=public.rb_lease_review('list')->0;
 if x->>'phase' is distinct from 'completed' or x#>>'{packet,fields,125}' is distinct from 'true' or x#>>'{packet,fields,46}' is distinct from '1000' then raise exception 'bad completion';end if;
 rejected:=false;begin perform public.rb_lease_review('propose',l,7,'{}');exception when raise_exception then rejected:=true;end;
 if not rejected then raise exception 'completed edit';end if;
end $$;
rollback;
select 'passed' as tenant_review;
