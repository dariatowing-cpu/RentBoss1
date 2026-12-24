begin;
do $$
declare
  uid uuid;
  item jsonb;
  expected int;
  amount int;
begin
  for item,expected in select * from (values
    ('{"requested_role":"tenant","sms_opt_in":true}'::jsonb,1),
    ('{"requested_role":"tenant","sms_opt_in":false}'::jsonb,1),
    ('{"requested_role":"tenant"}'::jsonb,0),
    ('{"requested_role":"tenant","sms_opt_in":"true"}'::jsonb,0),
    ('{"requested_role":"tenant","sms_opt_in":true,"phone":"123"}'::jsonb,0),
    ('{"requested_role":"tenant","sms_opt_in":true,"sms_form":null}'::jsonb,0)
  ) as cases(metadata,n) loop
    uid := gen_random_uuid();
    insert into auth.users(id,email,raw_user_meta_data) values
      (uid,uid::text||'@example.invalid','{"sms_form":"tenant-v1","phone":"(516) 555-0100"}'::jsonb||item);
    update auth.users set raw_user_meta_data='{"phone":"5165550101","sms_opt_in":true}' where id=uid;
    select count(*) into amount from rb_tenant_private.sms_signup_choices where user_id=uid;
    if amount<>expected or exists(select from rb_tenant_private.sms_signup_choices where user_id=uid
      and (phone<>'+15165550100' or to_jsonb(opted_in) is distinct from item->'sms_opt_in')) then
      raise exception 'Unexpected signup record';
    end if;
  end loop;
  if has_table_privilege('authenticated','rb_tenant_private.sms_signup_choices','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('anon','rb_tenant_private.sms_signup_choices','SELECT,INSERT,UPDATE,DELETE')
    then raise exception 'Unexpected client privileges'; end if;
end $$;
rollback;
