-- Staging only. Never update the original signed lease or copy its signatures.
-- This stores a private draft proposal, not a signed or sent agreement.
begin;
create schema if not exists private;
create table if not exists private.rb_lease_revision_drafts (
  base_lease_id uuid primary key references public.lease_drafts(id) on delete restrict,
  landlord_id uuid not null,
  proposal jsonb not null,
  updated_at timestamptz not null default now()
);
alter table private.rb_lease_revision_drafts enable row level security;
revoke all on private.rb_lease_revision_drafts from public, anon, authenticated;
create or replace function public.rb_get_lease_revision_draft(p_lease_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare original public.lease_drafts%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.landlords where id=auth.uid() and status='approved') then raise insufficient_privilege; end if;
 select * into original from public.lease_drafts where id=p_lease_id and landlord_id=auth.uid();
 if not found or (original.landlord_signed_at is null and original.tenant_signed_at is null) then raise insufficient_privilege; end if;
 return (select jsonb_build_object('proposal',d.proposal,'updated_at',d.updated_at) from private.rb_lease_revision_drafts d where d.base_lease_id=p_lease_id and d.landlord_id=auth.uid());
end $$;
create or replace function public.rb_save_lease_revision_draft(p_lease_id uuid,p_proposal jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare original public.lease_drafts%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.landlords where id=auth.uid() and status='approved') then raise insufficient_privilege; end if;
 select * into original from public.lease_drafts where id=p_lease_id and landlord_id=auth.uid() for update;
 if not found or (original.landlord_signed_at is null and original.tenant_signed_at is null) then raise insufficient_privilege; end if;
 if jsonb_typeof(p_proposal) is distinct from 'object' or p_proposal - array['fields','content','terms'] <> '{}'::jsonb
    or jsonb_typeof(p_proposal->'fields') is distinct from 'object'
    or jsonb_typeof(p_proposal->'content') is distinct from 'string'
    or jsonb_typeof(p_proposal->'terms') is distinct from 'string'
    or length(p_proposal::text)>80000 then raise exception 'Invalid revision proposal'; end if;
 if exists(select 1 from jsonb_each(p_proposal->'fields') as f(k,v)
    where k not in ('17','18','19','20','21','22','23','24','25','26','27','28','29','30','31','32','33','34','35','36','37','38','39','40','41','42','43','44','46','47','49','50','51','52','53','54','55','56','57','58','59','60','61','62','63','64','65','66','67','68','69','70','71','72','73','74','75','76','77','78','79','80','81','82','83','84','85','86','87','88','89','90','91','92','93','94','95','96','97','98','99','100','101','102','112','113','116','119','120','121','122','123','124','125','126')
    or jsonb_typeof(v) not in ('string','boolean')) then raise exception 'Invalid revision field or signature data'; end if;
 insert into private.rb_lease_revision_drafts(base_lease_id,landlord_id,proposal)
 values(p_lease_id,auth.uid(),p_proposal)
 on conflict(base_lease_id) do update set proposal=excluded.proposal,updated_at=now();
 return p_lease_id;
end $$;
revoke all on function public.rb_get_lease_revision_draft(uuid) from public,anon;
revoke all on function public.rb_save_lease_revision_draft(uuid,jsonb) from public,anon;
grant execute on function public.rb_get_lease_revision_draft(uuid),public.rb_save_lease_revision_draft(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
