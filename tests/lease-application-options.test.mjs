import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanPreferences,packPreferences,readPreferences,preferenceNotes,preferenceSummary,mountLeaseOptions} from '../lease-options.js';
import {prefillMaster,syncMaster,readPacket,withMaster,masterErrors} from '../master-lease.js';
import {revisionSeed} from '../lease-revision-draft.js';
const app={id:'a',landlord_id:'l',property_id:'p',applicant_name:'Fictional Tenant'};
const prop={id:'p',landlord_id:'l',state:'NY',address:'1 Example St',city:'Example',security_deposit:1000,utilities_included:true};
const landlord={full_name:'Fictional Landlord',address:'2 Example St'};
test('all eleven utility options survive application round trip',()=>{
 const choices=Object.fromEntries(Array.from({length:11},(_,i)=>[61+i,['Landlord','Tenant','Not applicable'][i%3]]));
 const notes=packPreferences('Hello',{...choices,125:true,126:false,98:true,121:true,104:'forged'});
 assert.deepEqual(readPreferences(notes),{...choices,125:true,126:false,98:true,121:true});
 assert.equal(preferenceNotes(notes),'Hello');
 assert.match(preferenceSummary(notes),/HOA or condo dues/);
 assert.doesNotMatch(preferenceSummary(notes),/forged/);
});
test('only known options, types, and mutually exclusive choices accepted',()=>{
 assert.deepEqual(cleanPreferences({61:'Unknown',91:true,104:'forged',18:'Changed',75:true,76:true,125:'true',89:20,98:true}),{98:true});
 assert.throws(()=>packPreferences('a'.repeat(3000),{61:'Tenant'}),/3,000/);
 assert.throws(()=>packPreferences('[RentBoss1 lease preferences v1] ',{61:'Tenant'}),/reserved/);
 assert.deepEqual(readPreferences('[RentBoss1 lease preferences v1] not-json'),{});
});
test('application choices prefill and landlord edits win; bound fields cannot be overridden',()=>{
 const a={...app,applicant_notes:packPreferences('',{61:'Tenant',62:'Landlord',71:'Not applicable',126:true,46:'1500',18:'Fake',75:false,76:true})};
 const f=prefillMaster(a,prop,landlord,'2027-01-01',1200);
 assert.equal(f[61],'Tenant');assert.equal(f[71],'Not applicable');assert.equal(f[46],'1200');assert.equal(f[18],app.applicant_name);assert.equal(f[76],true);
 let text=syncMaster('Original agreement',a,prop,landlord,'2027-01-01',1200);
 text=withMaster(text,a.id,{...readPacket(text,a.id).fields,61:'Landlord',56:'900'});
 const fields=readPacket(syncMaster(text,a,prop,landlord,'2027-01-01',1300),a.id).fields;
 assert.equal(fields[61],'Landlord');assert.equal(fields[56],'900');assert.equal(fields[46],'1300');
});
test('unsupported signer and fixed-term or smoking choices cannot be signed',()=>{
 let packet=readPacket(syncMaster('Original agreement',app,prop,landlord,'2027-01-01',1200),app.id);
 assert.match(masterErrors({...packet,fields:{...packet.fields,21:'Another Tenant'}}).join(' '),/one authenticated signer/);
 for(const patch of [{40:true},{38:'2028-01-01'},{83:true}])assert.match(masterErrors({...packet,fields:{...packet.fields,...patch}}).join(' '),/updated PDF template/);
});
test('revision seed copies terms but never signature values or signed record',()=>{
 const text=withMaster('Original wording',app.id,{18:'Fictional Tenant',61:'Tenant',104:'Tenant signature',114:'Landlord signature',105:'2027-01-01',7:'1200'});
 const lease={application_id:app.id,lease_content:text,custom_terms:'Original terms',landlord_signed_at:'2027-01-01',tenant_signed_at:'2027-01-01',landlord_signature:'Original signature'};
 const before=JSON.stringify(lease),seed=revisionSeed(lease);
 assert.equal(seed.fields[61],'Tenant');assert.equal(seed.fields[104],undefined);assert.equal(seed.fields[114],undefined);assert.equal(seed.fields[7],undefined);assert.equal(seed.terms,'Original terms');assert.doesNotMatch(seed.content,/Tenant signature|Landlord signature/);
 assert.equal(JSON.stringify(lease),before);
});
