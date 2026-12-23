CREATE OR REPLACE FUNCTION public.rb_requests_api(op text, request_id uuid DEFAULT NULL::uuid, code text DEFAULT NULL::text, answers_in jsonb DEFAULT NULL::jsonb, personal_in jsonb DEFAULT NULL::jsonb, choice text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me uuid := auth.uid();
 tenant text := public.rb_tenant_status();
 owner uuid;
 label text;
 result jsonb;
begin
 if me is null then raise insufficient_privilege; end if;
 if op='counts' and exists(select 1 from public.admin_users where user_id=me) then
   return (select jsonb_build_object('sent',count(*),'invited',count(invited_at)) from public.rb_requests where owner_id is not null);
 end if;
 if op='draft' and tenant in ('pending','approved') then
   if jsonb_typeof(answers_in) is distinct from 'object' or jsonb_typeof(personal_in) is distinct from 'object'
    or length(answers_in::text)+length(personal_in::text)>40000
    or coalesce(trim(answers_in->>'phone'),'')='' or coalesce(answers_in->>'email','') !~ '^[^ @]+@[^ @]+$'
    or length(code)>100 then raise exception 'Check email, phone and form length.'; end if;
   insert into public.rb_requests(applicant,answers,personal,property_code) values(me,answers_in,personal_in,code)
   on conflict (applicant) where owner_id is null do update set answers=excluded.answers,personal=excluded.personal,property_code=excluded.property_code;
   return 'true';
 end if;
 if tenant='approved' then
   if op='mine' then
     return (select coalesce(jsonb_agg((to_jsonb(r) - 'owner_id' || jsonb_build_object('is_draft',r.owner_id is null)) order by created_at desc),'[]') from public.rb_requests r where applicant=me);
   elsif op='decline' then
     update public.rb_requests set declined=true,screening_url=null where id=request_id and applicant=me and invited_at is not null;
     if found then return 'true'; end if;
   elsif op in ('lookup','send') then
     select p.landlord_id,p.property_name into owner,label from public.properties p join public.landlords l on l.id=p.landlord_id
     where p.id::text=code and p.status is distinct from 'archived' and l.status='approved' and l.id<>me;
     if not found then raise exception 'Check the property code with your landlord.'; end if;
     if op='lookup' then return jsonb_build_object('label',label,'owner',owner); end if;
     if choice is distinct from owner::text then raise exception 'Please verify the property again.'; end if;
     insert into public.rb_requests(applicant,owner_id,property_code,property_name,answers)
     select me,owner,code,label,answers from public.rb_requests where applicant=me and owner_id is null and property_code=code
     and not exists(select 1 from public.rb_requests where applicant=me and owner_id=owner and property_code=code and decision='pending');
     if not found then raise exception 'Check your draft or existing pending request.'; end if;
     return 'true';
   end if;
 end if;
 if exists(select 1 from public.landlords where id=me and status='approved') then
   if op='inbox' then
     return (select coalesce(jsonb_agg(to_jsonb(r)-'personal'-'applicant'-'screening_url' order by created_at desc),'[]') from public.rb_requests r where owner_id=me);
   elsif op='invite' and choice ~ '^https://(www[.])?(mysmartmove[.]com|turbotenant[.]com|avail[.]co|apartments[.]com)/[^[:space:]]+$' and length(choice)<=2048 then
     update public.rb_requests set screening_url=choice,invited_at=now() where id=request_id and owner_id=me and not declined and decision='pending';
     if found then return 'true'; end if;
   elsif op='decide' and choice in ('approved','rejected','pending') then
     update public.rb_requests set decision=choice where id=request_id and owner_id=me;
     if found then return 'true'; end if;
   end if;
 end if;
 raise insufficient_privilege;
end $function$
;
