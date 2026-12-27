-- Run only in an isolated/rollback-only verification transaction after the migration DDL and before COMMIT. Creates fictional fixtures and rolls back the transaction.
do $verify$
declare l1 uuid:=gen_random_uuid(); l2 uuid:=gen_random_uuid(); t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid(); contact_id uuid; request_id uuid; n int;
begin
 insert into auth.users(id) values(l1),(l2),(t1),(t2);
 insert into public.landlords(id,full_name,status) values(l1,'Fixture one','approved'),(l2,'Fixture two','approved');
 insert into public.rb_tenant_reviews(id,status) values(t1,'approved'),(t2,'approved') on conflict(id) do update set status='approved';
 insert into public.properties(id,landlord_id,property_name,address,city,state) values(p1,l1,'Fixture rental','Fixture only','West Islip','NY'),(p2,l2,'Fixture rental two','Fixture only','West Islip','NY');
 insert into public.lease_drafts(landlord_id,property_id,tenant_id,tenant_name,state,status,tenant_signed_at,landlord_signed_at,lease_start,lease_end) values(l1,p1,t1,'Fixture tenant','NY','completed',now(),now(),current_date-1,current_date+7);
 perform set_config('request.jwt.claim.sub',l1::text,true);
 execute 'set local role authenticated';
 insert into public.rb_service_contacts(landlord_id,name,category,property_ids) values(l1,'Fixture plumber','Plumber',array[p1]) returning id into contact_id;
 begin
 insert into public.rb_service_contacts(landlord_id,name,category,property_ids) values(l1,'Forbidden','Plumber',array[p2]);
 raise exception 'Cross-owner property allowed';
 exception when insufficient_privilege then null; end;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',l2::text,true); execute 'set local role authenticated';
 select count(*) into n from public.rb_service_contacts where id=contact_id;
 if n<>0 then raise exception 'Contact leaked'; end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',t1::text,true); execute 'set local role authenticated';
 select count(*) into n from public.rb_service_tenant_properties() where id=p1;
 if n<>1 then raise exception 'Eligible property missing'; end if;
 if exists(select 1 from public.rb_service_contacts where id=contact_id) then raise exception 'Contact leaked to tenant'; end if;
 insert into public.rb_service_maintenance(landlord_id,tenant_id,property_id,category,priority,description) values(l1,t1,p1,'Plumbing','Normal','Fictional request') returning id into request_id;
 begin
 insert into public.rb_service_maintenance(landlord_id,tenant_id,property_id,category,priority,description) values(l2,t1,p2,'Plumbing','Normal','Forbidden');
 raise exception 'Cross-owner request allowed';
 exception when insufficient_privilege then null; end;
 update public.rb_service_maintenance set status='Completed' where id=request_id;
 get diagnostics n=row_count; if n<>0 then raise exception 'Tenant changed request status'; end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',t2::text,true);execute 'set local role authenticated';
 if exists(select 1 from public.rb_service_maintenance where id=request_id) then raise exception 'Request leaked to outsider';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',l1::text,true);execute 'set local role authenticated';
 update public.rb_service_maintenance set status='Acknowledged',landlord_reply='Fixture reply',provider_id=contact_id where id=request_id;
 get diagnostics n=row_count; if n<>1 then raise exception 'Landlord could not update';end if;
 execute 'reset role';
 if has_table_privilege('anon','public.rb_service_contacts','SELECT') or has_table_privilege('anon','public.rb_service_maintenance','SELECT') then raise exception 'Anon read granted';end if;
end
$verify$;
select 'service role checks passed' as result;
rollback;
