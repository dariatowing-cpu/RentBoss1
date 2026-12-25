import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {queueTarget,filterApprovalRows,missingApprovalFields} from '../admin-approval-queue.mjs';
test('approval links resolve to the correct pending queue',()=>{
 assert.deepEqual(queueTarget('#pending-tenants'),{kind:'tenant',section:'adminTenants'});
 assert.deepEqual(queueTarget('#pending-landlords'),{kind:'landlord',section:'adminLandlords'});
 assert.equal(queueTarget('constructor'),null);assert.equal(queueTarget('#adminTenants'),null);
 const html=readFileSync(new URL('../admin.html',import.meta.url),'utf8');
 for(const type of ['landlords','tenants'])assert.match(html,new RegExp('href="#pending-'+type+'"'));
});
test('pending accounts sort oldest first with undated records last; exclude protected and deleted',()=>{
 const rows=[{id:'new',status:'pending',created_at:'2026-12-25'},{id:'unknown',status:'pending'},{id:'old',status:'pending',created_at:'2026-12-23'},{id:'active',status:'approved'},{id:'admin',status:'pending',created_at:'2025-01-01'},{id:'deleted',status:'deleted'}];
 assert.deepEqual(filterApprovalRows(rows,'pending',new Set(['admin'])).map(x=>x.id),['old','new','unknown']);
 assert.deepEqual(filterApprovalRows(rows,'all',new Set(['admin'])).map(x=>x.id),['new','unknown','old','active']);
 assert.equal(rows[0].id,'new');
});
test('basic missing fields are informative, not an approval decision',()=>{
 assert.deepEqual(missingApprovalFields({full_name:'Fixture',email:'f@example.test',phone:' ',created_at:'bad'}),['phone','registration date']);
 assert.deepEqual(missingApprovalFields({full_name:'Fixture',email:'f@example.test',phone:'5550100',created_at:'2026-12-25'}),[]);
});
