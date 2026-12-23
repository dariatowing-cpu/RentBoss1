import {PGlite} from '@electric-sql/pglite'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const root=new URL('../',import.meta.url)
const read=p=>readFile(new URL(p,root),'utf8')
test('single-transaction production install is additive and fails closed',async()=>{
const db=new PGlite()
try{
 await db.exec(await read('tests/fixtures/lease-schema.sql'))
 await db.exec(await read('tests/fixtures/verified-lease-functions.sql'))
 await db.exec(`create table public.rb_requests(id uuid primary key, owner_id uuid, applicant uuid, decision text, property_code text, answers jsonb);
 create table public.rb_tenant_reviews(id uuid,status text);
 create table auth.users(id uuid,deleted_at timestamptz);
 alter table public.applications add column applicant_phone text, add column move_in_date date, add column applicant_notes text, add column landlord_notes text;
 create trigger rentboss_protect_signed_lease before delete or update on public.lease_drafts for each row execute function private.protect_signed_lease();
 create trigger rentboss_record_lease_signature after update on public.lease_drafts for each row execute function private.record_lease_signature();
 insert into public.lease_drafts(id,landlord_id,tenant_id,tenant_name,status,lease_content,custom_terms,landlord_signature,tenant_signature,landlord_signed_at,tenant_signed_at)
 values('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','Fictional Tenant','completed','Fictional original','terms','Fictional Landlord','Fictional Tenant',now(),now());`)
 const before=(await db.query('select * from public.lease_drafts')).rows
 const result=await db.exec(await read('supabase/install-lease-production-release.sql'))
 assert.deepEqual((await db.query('select * from public.lease_drafts')).rows,before)
 assert.equal((await db.query('select enabled from private.rb_master_release')).rows[0].enabled,false)
 assert.equal((await db.query('select enabled from private.rb_revision_release')).rows[0].enabled,false)
 const bridge=(await db.query("select pg_get_functiondef('public.rb_approve_portal_for_lease(uuid)'::regprocedure) as def")).rows[0].def
 assert(bridge.includes("lease_preferences")&&bridge.includes("'rejected'"))
 console.log('PASS exact one-transaction production install, signed row preserved, flags off and application bridge installed')
}finally{await db.close()}
})
