import assert from 'node:assert/strict';
import {fixture,summary,vendor,BASE} from '../supabase/functions/red-trends-premier-sandbox/order.ts';
assert.equal(fixture().package.id,52);assert.equal(fixture().applicants[0].email,'jonathan@example.com');assert.equal(fixture().applicants[0].phone,'5555550011');assert.equal(fixture().extendedFields,undefined);
const calls=[];const fake=async (url,opts)=>{calls.push([url,opts]);return new Response('{}',{status:201});};
await vendor('fake','POST',undefined,fake);await vendor('fake','GET','123',fake);assert.equal(calls[0][0],BASE);assert.equal(calls[0][1].redirect,'error');assert.equal(JSON.parse(calls[0][1].body).package.id,52);assert.equal(calls[1][0],BASE+'/123');assert.equal(calls[1][1].body,undefined);
await assert.rejects(vendor('fake','GET','https://evil.test',fake));assert.equal(summary({id:'bogus'}),null);assert.deepEqual(summary({id:123,status:'Completed',reports:[{status:'Completed',response:{sensitive:'discard'}},{status:'Error'}],applicants:[{name:'discard'}]}),{provider_id:'123',application_status:'Completed',report_count:2,completed_count:1});
console.log('PASS: fixed Premier package 52, fictional-only data, sandbox URL, GET ID validation and report metadata redaction');
