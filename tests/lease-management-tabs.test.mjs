// Run: node --experimental-default-type=module --test tests/lease-management-tabs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {unsigned,fullySigned,validDate,proposalPayload} from '../lease-management-tabs.js';
const signed={id:'signed-lease',source:'draft',status:'completed',tenant_id:'tenant',lease_start:'2026-01-01',lease_end:'2026-12-31',landlord_signed_at:'2026-01-01',tenant_signed_at:'2026-01-02',landlord_signature:'Landlord',tenant_signature:'Tenant'};
test('only an unsigned, unsent draft is potentially deletable',()=>{
 const draft={id:'draft',source:'draft',status:'draft'};
 assert.equal(unsigned(draft),true);
 assert.equal(unsigned(signed),false);
 assert.equal(unsigned({...draft,sent_at:'2026-01-01'}),false);
 assert.equal(unsigned({...draft,landlord_signature:'Landlord'}),false);
 assert.equal(unsigned({...draft,source:'ny'}),false);
});
test('both signatures required for proposal',()=>{
 assert.equal(fullySigned(signed),true);
 assert.equal(fullySigned({...signed,tenant_signature:''}),false);
 assert.throws(()=>proposalPayload({...signed,tenant_signature:''},'edit',{effective:'2027-01-01',terms:'Test amendment'}));
});
test('amendment preserves original and is saved as unsigned proposal',()=>{
 const original=JSON.stringify(signed);
 const p=proposalPayload(signed,'edit',{effective:'2027-01-01',terms:'Proposed clause'});
 assert.equal(p.action,'edit');assert.equal(p.state,'draft');assert.equal(p.confirmed,false);assert.equal(p.lease_id,signed.id);
 assert.equal(JSON.stringify(signed),original);
});
test('renewal dates and rent validated; original unchanged',()=>{
 const original=JSON.stringify(signed);
 const options={start:'2027-01-01',end:'2027-12-31',rent:'1200',terms:'Reviewed terms'};
 const p=proposalPayload(signed,'renew',options);
 assert.equal(p.action,'extend');assert.equal(p.state,'draft');assert.equal(p.effective_date,options.end);assert.match(p.details,/\$1200\.00/);
 assert.throws(()=>proposalPayload(signed,'renew',{...options,start:'2026-12-31'}));
 assert.throws(()=>proposalPayload(signed,'renew',{...options,rent:'0'}));
 assert.throws(()=>proposalPayload(signed,'renew',{...options,recordedEnd:'2027-02-01'}));
 assert.equal(validDate('2027-02-30'),false);
 assert.equal(JSON.stringify(signed),original);
});
