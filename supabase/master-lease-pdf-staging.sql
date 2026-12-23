-- STAGING ONLY. Apply after master-lease-staging.sql in isolated database.
-- Canonical PDF bytes may be written ONLY by a trusted renderer (service_role).
begin;
create table if not exists private.rb_master_pdf (
 lease_id uuid primary key references public.lease_drafts(id) on delete restrict,
 pdf bytea not null check(octet_length(pdf) between 5 and 10485760 and substring(pdf from 1 for 5)=convert_to('%PDF-','UTF8')),
 sha256 text generated always as (encode(sha256(pdf),'hex')) stored,
 created_at timestamptz default now() not null
);
alter table private.rb_master_pdf enable row level security;
revoke all on private.rb_master_pdf from public,anon,authenticated,service_role;
create or replace function private.rb_pdf_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Canonical signed PDF is immutable'; end $$;
revoke all on function private.rb_pdf_immutable() from public,anon,authenticated;
drop trigger if exists rb_pdf_immutable on private.rb_master_pdf;
create trigger rb_pdf_immutable before update or delete on private.rb_master_pdf for each row execute function private.rb_pdf_immutable();
create or replace function public.rb_store_master_pdf(p_lease_id uuid,p_pdf_base64 text) returns text
language plpgsql security definer set search_path='' as $$
declare result text;
begin
 if not exists(select from public.lease_drafts l where l.id=p_lease_id and l.status='completed' and l.landlord_signed_at is not null and l.tenant_signed_at is not null and l.lease_content ~ '"master"[[:space:]]*:[[:space:]]*3') then raise exception 'Lease not completed'; end if;
 if length(p_pdf_base64)>14000000 then raise exception 'PDF too large'; end if;
 insert into private.rb_master_pdf(lease_id,pdf) values(p_lease_id,decode(p_pdf_base64,'base64')) on conflict(lease_id) do nothing;
 select sha256 into result from private.rb_master_pdf where lease_id=p_lease_id;
 return result;
end $$;
revoke all on function public.rb_store_master_pdf(uuid,text) from public,anon,authenticated;
grant execute on function public.rb_store_master_pdf(uuid,text) to service_role;
create or replace function private.rb_read_master_pdf(p_lease_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select from public.lease_drafts l where l.id=p_lease_id and l.status='completed' and auth.uid() in(l.landlord_id,l.tenant_id)) then raise insufficient_privilege; end if;
 select jsonb_build_object('pdf',encode(pdf,'base64'),'sha256',sha256) into result from private.rb_master_pdf where lease_id=p_lease_id;
 return result;
end $$;
revoke all on function private.rb_read_master_pdf(uuid) from public,anon;
grant execute on function private.rb_read_master_pdf(uuid) to authenticated;
create or replace function public.rb_read_master_pdf(p_lease_id uuid) returns jsonb language sql set search_path='' as $$
 select private.rb_read_master_pdf(p_lease_id)
$$;
revoke all on function public.rb_read_master_pdf(uuid) from public,anon;
grant execute on function public.rb_read_master_pdf(uuid) to authenticated;
commit;
