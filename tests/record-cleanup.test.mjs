import assert from 'node:assert/strict';
import {deleteRecords,verifyCleanupReceipt} from '../record-cleanup.js';
const calls=[];let reply={data:{deleted_ids:['b','a'],deleted_count:2}};
const fake={rpc:async(name,args)=>{calls.push({name,args});return reply}};
assert.equal(await deleteRecords(fake,'landlord','properties',['a','b']),2);
assert.deepEqual(calls[0],{name:'rb_record_cleanup_v1',args:{p_view:'landlord',p_kind:'properties',p_ids:['a','b']}});
assert.equal(verifyCleanupReceipt({deleted_ids:['a','a'],deleted_count:2},['a','b']),false);
assert.equal(verifyCleanupReceipt({deleted_ids:['x'],deleted_count:1},['a']),false);
await assert.rejects(deleteRecords(fake,'tenant','lease_drafts',['a','a']),/distinct/);
reply={error:{message:'Protected lease'}};await assert.rejects(deleteRecords(fake,'tenant','lease_drafts',['a']),/Protected lease/);
reply={data:{deleted_ids:['x'],deleted_count:1}};await assert.rejects(deleteRecords(fake,'admin','messages',['a']),/exact records/);
reply={error:{message:'Blocked',details:'constraint',hint:'Remove dependencies',code:'23503'}};
await assert.rejects(deleteRecords(fake,'admin','properties',['a']),/Blocked.*constraint.*Remove dependencies.*23503/);
console.log('PASS: bulk selection, ownership scope, error handling and exact receipt tests');
import {cleanupCandidates} from '../record-cleanup.js';
const offsets=[];
const timeline={rpc:async(name,args)=>{
  assert.equal(name,'rb_landlord_messages_v1');
  offsets.push(args.p_offset);
  return {data:args.p_offset===0?
    Array.from({length:100},(_,i)=>({kind:'messages',record_id:String(i),sender:i?'landlord':'tenant'})):
    [{kind:'guest_messages',record_id:'0',sender:'guest'}]};
}};
const combined=await cleanupCandidates(timeline,'landlord','all_messages');
assert.deepEqual(offsets,[0,100]);
assert.equal(combined.length,101);
assert.equal(combined[0].sender,'tenant');
assert.equal(combined[100].kind,'guest_messages');
console.log('PASS: all landlord message pages and overlapping IDs across categories');
