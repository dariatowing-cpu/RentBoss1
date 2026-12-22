import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const owner='11111111-1111-4111-8111-111111111111',tenant='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333',lease='44444444-4444-4444-8444-444444444444',unsigned='55555555-5555-4555-8555-555555555555';
const file=p=>readFile(new URL(p,import.meta.url),'utf8');
test('isolated PostgreSQL revision draft is private, owner-only and leaves signed lease intact',async()=>{
 const db=new PGlite();
 try{
  await db.exec(await file('./fixtures/lease-schema.sql'));
  await db.exec(await file('../supabase/lease-revision-drafts-staging.sql'));
  await db.query('insert into public.landlords values ($1,$2,$3),($4,$5,$3)',[owner,'Landlord','approved',other,'Other landlord']);
  await db.query("insert into public.lease_drafts(id,landlord_id,tenant_id,status,lease_content,custom_terms,landlord_signature,tenant_signature,landlord_signed_at,tenant_signed_at) values ($1,$2,$3,'completed','Original','Original terms','Landlord','Tenant',now(),now())",[lease,owner,tenant]);
  await db.query("insert into public.lease_drafts(id,landlord_id,tenant_id,status) values ($1,$2,$3,'draft')",[unsigned,owner,tenant]);
  const before=(await db.query('select * from public.lease_drafts where id=$1',[lease])).rows[0];
  const as=async id=>{await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
  const get=id=>db.query('select public.rb_get_lease_revision_draft($1) as draft',[id]);
  const save=(id,proposal)=>db.query('select public.rb_save_lease_revision_draft($1,$2::jsonb)',[id,JSON.stringify(proposal)]);
  const proposed={fields:{61:'Tenant',71:'Not applicable',46:'1400'},content:'Revised rental terms',terms:'Additional clause'};
  await as(owner);
  assert.equal((await get(lease)).rows[0].draft,null);
  await save(lease,proposed);
  assert.deepEqual((await get(lease)).rows[0].draft.proposal,proposed);
  await assert.rejects(save(unsigned,proposed),/permission denied|insufficient[_ ]privilege/i);
  await assert.rejects(save(lease,{...proposed,fields:{104:'Forged'}}),/Invalid revision field/);
  await assert.rejects(db.query('select * from private.rb_lease_revision_drafts'),/permission denied/i);
  await as(other);await assert.rejects(get(lease),/permission denied|insufficient[_ ]privilege/i);await assert.rejects(save(lease,proposed),/permission denied|insufficient[_ ]privilege/i);
  await as(tenant);await assert.rejects(get(lease),/permission denied|insufficient[_ ]privilege/i);
  await db.exec('reset role');
  const after=(await db.query('select * from public.lease_drafts where id=$1',[lease])).rows[0];
  assert.deepEqual(after,before);
 }finally{await db.close();}
});
