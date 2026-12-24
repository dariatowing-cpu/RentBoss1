CREATE OR REPLACE FUNCTION rb_lease_private.capture(src text, a jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 portal boolean := src='rb_requests';
 who uuid := coalesce(a->>'tenant_id',a->>'applicant')::uuid;
 owner uuid := coalesce(a->>'landlord_id',a->>'owner_id')::uuid;
 prop text := coalesce(a->>'property_id',a->>'property_code');
 b jsonb := case when portal then a->'answers' else a end;
 p jsonb; u jsonb; fullowner text; owneremail text; tenantname text;
begin
 if src='applications' and a->>'status' in ('rejected','ignored') then return; end if;
 if who is null or owner is null or who=owner or prop is null or a->>'id' is null then return; end if;
 select to_jsonb(x),l.full_name,h.email,h.raw_user_meta_data
 into p,fullowner,owneremail,u from public.properties x
 join public.landlords l on l.id=x.landlord_id join auth.users h on h.id=l.id
 where x.id::text=prop and x.landlord_id=owner and l.status='approved'
 and upper(trim(x.state::text)) in ('NY','NEW YORK');
 if not found then return; end if;
 -- Use application-provided data only. Never look up a tenant by typed email.
 tenantname:=coalesce(b->>'applicant_name',b->>'full_name');
 insert into rb_lease_private.drafts(ref,owner_id,tenant_id,property_label,shared,contacts)
 values(src||':'||(a->>'id'),owner,who,p->>'property_name',
 jsonb_strip_nulls(jsonb_build_object(
 '18',tenantname,'19',coalesce(b->>'applicant_email',b->>'email'),
 '20',coalesce(b->>'applicant_phone',b->>'phone'),
 '27',coalesce(b->>'current_address',concat_ws(', ',nullif(b->>'home_street',''),nullif(b->>'home_unit',''),nullif(b->>'home_city',''),nullif(b->>'home_state',''),nullif(b->>'home_zip',''))),
 '28',fullowner,'32',p->>'address','33',p->>'unit_number','34',p->>'city','35','NY',
 '36',coalesce(p->>'zip_code',p->>'zip',p->>'postal_code'),
 '37',coalesce(b->>'move_in_date',b->>'move'),'46',p->>'monthly_rent','56',p->>'security_deposit',
 '72',case when portal then b->>'occupants' end,'113',fullowner)),
 jsonb_strip_nulls(jsonb_build_object('29',owneremail,'30',u->>'phone','31',u->>'address',
 '101',u->>'phone','112',u->>'company_name')))
 on conflict(ref) do nothing;
end $function$
;