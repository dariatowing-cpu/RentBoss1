import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pendingCount,signatureCount,inboxCounts,countLabel,overviewTab,quickNavTab} from '../landlord-overview.mjs';
test('only pending listing and visible portal applications count',()=>{
 assert.equal(pendingCount([{status:'pending'},{status:'approved'},{status:'rejected'}]),1);
 const rows=[{id:1,decision:'pending'},{id:2,decision:'approved'},{id:3,decision:'pending'},{id:4,declined:true}];
 assert.deepEqual(inboxCounts(rows,[{id:1,folder:'inbox',unread:true},{id:2,folder:'inbox',unread:true},{id:3,folder:'archive',unread:true},{id:6,folder:'inbox',unread:true}]),{pending:1,unread:2});
});
test('signature count excludes completed, unsigned, ended, and archived records',()=>{
 const rows=[{id:1,status:'landlord_signed',landlord_signed_at:'a'},{id:2,status:'signed',tenant_signed_at:'b'},{id:3,status:'completed'},{id:4,status:'draft'},{id:5,status:'sent'},{id:6,status:'sent',ended_at:'b'},{id:7,status:'sent',tenant_signed_at:'b',landlord_signed_at:'a'}];
 assert.equal(signatureCount(rows,new Set([5])),2);
 assert.equal(countLabel(null),'—');assert.equal(countLabel(0),'0');
});
test('navigation preserves existing sections, defaults to overview and retains the property editor',()=>{
 const tabs=['overviewSection','moreSection','propertySection','messageSection','leaseSection','screeningSection','tenantSection'];
 for(const tab of tabs)assert.equal(overviewTab(tab,tabs),tab);
 assert.equal(overviewTab('',tabs),'overviewSection');assert.equal(overviewTab('registerProperty',tabs,true),'propertySection');
 assert.equal(quickNavTab('leaseSection'),'overviewSection');assert.equal(quickNavTab('screeningSection'),'moreSection');
});
test('the overview and nav are inside the authorized dashboard, with valid link targets',()=>{
 const html=readFileSync(new URL('../landlord.html',import.meta.url),'utf8');
 assert.match(html,/<div id="dashboard" hidden>[\s\S]*?<section id="overviewSection"/);
 assert.match(html,/authorized=true;\$\('dashboard'\).hidden=false/);
 for(const id of ['applicationSection','messageSection','leaseSection','overviewSection','propertySection','tenantSection','moreSection']){
  assert.ok(html.includes('href="#'+id+'"'));assert.equal(html.split('id="'+id+'"').length,2);
 }
});
