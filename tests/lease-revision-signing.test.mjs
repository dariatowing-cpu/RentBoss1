import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const ids={
 owner:'11111111-1111-4111-8111-111111111111',tenant:'22222222-2222-4222-8222-222222222222',other:'33333333-3333-4333-8333-333333333333',
 lease:'44444444-4444-4444-8444-444444444444',property:'55555555-5555-4555-8555-555555555555',app:'66666666-6666-4666-8666-666666666666'
};
const source=p=>readFile(new URL(p,import.meta.url),'utf8');
const rejection=/insufficient_privilege|permission denied/i;
test('revision review, two independently authenticated signatures, immutable history and canonical PDF access',async()=>{
 const db=new PGlite();
 try{
  await db.exec(await source('./fixtures/lease-schema.sql'));
  await db.exec("create table private.rb_master_release(singleton boolean primary key,enabled boolean);insert into private.rb_master_release values(true,false)");
  await db.exec(await source('../supabase/lease-revision-drafts-staging.sql'));
  await db.exec(await source('../supabase/lease-revision-signing-staging.sql'));
  await db.query("insert into public.landlords values ($1,'Landlord','approved'),($2,'Other Landlord','approved')",[ids.owner,ids.other]);
  await db.query("insert into public.properties values ($1,$2,'100 Sample St','Example','NY','2')",[ids.property,ids.owner]);
  await db.query("insert into public.lease_drafts(id,landlord_id,tenant_id,property_id,application_id,status,tenant_name,monthly_rent,lease_content,custom_terms,landlord_signature,tenant_signature,landlord_signed_at,tenant_signed_at) values ($1,$2,$3,$4,$5,'completed','Tenant',1200,'Original text','Original terms','Landlord','Tenant',now(),now())",[ids.lease,ids.owner,ids.tenant,ids.property,ids.app]);
  const original=(await db.query("select * from public.lease_drafts where id=$1",[ids.lease])).rows[0];
  const as=async(id,role='authenticated')=>{await db.exec('reset role');await db.exec('set role '+role);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);};
  const call=async(name,params)=>{const args=params.map((_,i)=>'$'+(i+1)).join(',');const result=await db.query('select public.'+name+'('+args+') as result',params);return result.rows[0].result;};
  const save=proposal=>call('rb_save_lease_revision_draft',[ids.lease,JSON.stringify(proposal)]);
  const preview=()=>call('rb_preview_revision',[ids.lease]);
  const list=()=>call('rb_list_lease_revisions',[ids.lease]);
  const publish=(h,s='Landlord',c=true)=>call('rb_landlord_sign_revision',[ids.lease,h,s,c]);
  const attest=h=>call('rb_record_revision_review',[ids.lease,h]);
  const tenantSign=(id,h,s='Tenant',c=true)=>call('rb_tenant_sign_revision',[id,h,s,c]);
  const pdf=id=>call('rb_read_revision_pdf',[id]);
  const prop={fields:{18:'Tenant',28:'Landlord',46:'1300',56:'1000',61:'Landlord',62:'Tenant',71:'Not applicable',75:true,76:false},content:'Revised wording',terms:'New clause'};
  await as(ids.owner);await save(prop);
  const first=await preview();assert.equal(first.snapshot.revision_no,1);assert.deepEqual(first.snapshot.proposal,prop);
  await assert.rejects(publish(first.agreement_sha256),/disabled pending release approval/);
  await assert.rejects(attest(first.agreement_sha256),rejection);
  await as(ids.tenant);assert.deepEqual(await list(),[]);await assert.rejects(preview(),/completed agreement|insufficient_privilege/);
  await as(ids.other);await assert.rejects(list(),rejection);
  await db.exec('reset role');await db.exec('update private.rb_master_release set enabled=true');
  await as(ids.owner);await assert.rejects(publish(first.agreement_sha256),/disabled pending release approval/);
  await db.exec('reset role');await db.exec('update private.rb_revision_release set enabled=true');
  await as(ids.owner);await assert.rejects(publish(first.agreement_sha256),/verified review PDF/);
  await as(null,'service_role');await attest(first.agreement_sha256);
  await as(ids.owner);await assert.rejects(publish(first.agreement_sha256,'Imposter'),/Signature must match/);await assert.rejects(publish(first.agreement_sha256,'Landlord',false),rejection);
  await save({...prop,terms:'Changed after preview'});await assert.rejects(publish(first.agreement_sha256),/Revision changed/);
  const changed=await preview();await as(null,'service_role');await attest(changed.agreement_sha256);
  await as(ids.owner);const revision=await publish(changed.agreement_sha256);assert.ok(revision);
  await assert.rejects(publish(changed.agreement_sha256),/already awaiting/);
  let row=(await list())[0];assert.equal(row.status,'sent');assert.equal(row.landlord_consent_version,'revision-consent-v1');assert.deepEqual(row.snapshot,changed.snapshot);
  await assert.rejects(tenantSign(revision,changed.agreement_sha256),rejection);
  await assert.rejects(pdf(revision),rejection);
  await as(ids.other);await assert.rejects(call('rb_get_lease_revision',[revision]),rejection);await assert.rejects(tenantSign(revision,changed.agreement_sha256),rejection);
  await as(ids.tenant);row=(await list())[0];assert.equal(row.id,revision);assert.equal(row.snapshot.proposal.terms,'Changed after preview');
  await assert.rejects(tenantSign(revision,'0'.repeat(64)),/Review the exact revision/);await assert.rejects(tenantSign(revision,changed.agreement_sha256,'Wrong'),/Signature must match/);
  await assert.rejects(tenantSign(revision,changed.agreement_sha256,'Tenant',false),rejection);
  await tenantSign(revision,changed.agreement_sha256);row=(await list())[0];assert.equal(row.status,'completed');assert.equal(row.tenant_consent_version,'revision-consent-v1');
  await assert.rejects(tenantSign(revision,changed.agreement_sha256),/already signed/);
  await assert.rejects(call('rb_store_revision_pdf',[revision,Buffer.from('%PDF-FAKE').toString('base64')]),rejection);
  const canonical=Buffer.from('%PDF-fixture bytes').toString('base64');
  await as(null,'service_role');const digest=await call('rb_store_revision_pdf',[revision,canonical]);assert.equal(digest.length,64);
  assert.equal(await call('rb_store_revision_pdf',[revision,Buffer.from('%PDF-other').toString('base64')]),digest);
  await as(ids.owner);const ownerPDF=await pdf(revision);assert.equal(ownerPDF.sha256,digest);
  await as(ids.tenant);assert.deepEqual(await pdf(revision),ownerPDF);
  await as(ids.other);await assert.rejects(pdf(revision),rejection);
  await as(ids.owner);await save({...prop,terms:'Second revision'});const second=await preview();assert.equal(second.snapshot.revision_no,2);assert.equal(second.snapshot.prior_revision_id,revision);assert.equal(second.snapshot.prior_revision_sha256,changed.agreement_sha256);
  await db.exec('reset role');assert.deepEqual((await db.query('select * from public.lease_drafts where id=$1',[ids.lease])).rows[0],original);
  await assert.rejects(db.query("update private.rb_signed_lease_revisions set snapshot='{}' where id=$1",[revision]),/immutable/);
  await assert.rejects(db.query("delete from private.rb_revision_pdfs where revision_id=$1",[revision]),/immutable/);
 }finally{await db.close();}
});
