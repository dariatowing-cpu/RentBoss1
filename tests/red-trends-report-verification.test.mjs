import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_BASE,REPORT_BASE,providerId,hashToken,tokenMatches,webhookEvent,boundedJSON,applicationSummary,fetchVerifiedReports} from '../supabase/functions/red-trends-premier-reports/core.ts';
import {vendor} from '../supabase/functions/red-trends-premier-workflow/order.ts';
const ref='11111111-1111-4111-8111-111111111111',app='84358';
const ids=Array.from({length:9},(_,i)=>String(12345+i));
const reports=ids.map(id=>({id,status:'Completed'}));
const complete={id:app,status:'Completed',reports,applicants:[{name:'never return applicant'}]};
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
test('callback requires a token digest and the exact stored order correlation',async()=>{
 const secret='a'.repeat(64);const hash=await hashToken(secret);
 assert.notEqual(hash,secret);assert.equal(await tokenMatches(secret,hash),true);
 assert.equal(await tokenMatches('b'.repeat(64),hash),false);assert.equal(await tokenMatches(secret,'bad'),false);
 assert.equal(webhookEvent({id:app,status:'Completed',extendedFields:{webhook_data:{yourReference:ref}}},ref,app),'completed');
 assert.equal(webhookEvent({eventName:'reorder',applicationId:app,yourReference:ref,agtLink:'untrusted link'},ref,app),'reorder');
 assert.equal(webhookEvent({id:'123',status:'Completed',extendedFields:{webhook_data:{yourReference:ref}}},ref,app),null);
 assert.equal(webhookEvent({id:app,status:'Completed',extendedFields:{webhook_data:{yourReference:'another'}}},ref,app),null);
 assert.equal(providerId('../reports'),null);
 await assert.rejects(boundedJSON(new Response('x'.repeat(100)),10),/too large/);
});
test('GET application, then only its nine unique report IDs, no response details returned',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{calls.push([url,options]);if(url===APP_BASE+'/'+app)return response(complete);
 const id=url.split('/').at(-1);
 return response({id,status:'Completed',needAgreeDisclaimer:id===ids[0],response:id===ids[0]?{}:{secret:'never return result'},html:''});
 };
 const result=await fetchVerifiedReports('fixture-token',app,fetcher);
 assert.equal(result.verified,true);assert.equal(result.report_count,9);assert.equal(result.retrieved_count,9);assert.equal(result.disclaimer_required_count,1);assert.equal(result.payload_present_count,8);
 assert.equal(calls.length,10);assert.ok(calls.every(([u,o])=>u.startsWith(APP_BASE)||u.startsWith(REPORT_BASE)));assert.ok(calls.every(([u,o])=>o.method==='GET'&&o.redirect==='error'));
 assert.deepEqual(calls.slice(1).map(([u])=>u),ids.map(id=>REPORT_BASE+'/'+id));
 assert.doesNotMatch(JSON.stringify(result),/never return|fixture-token|12345|applicants/);
});
test('pending application, invalid/duplicate IDs, unavailable report, mismatch and disclaimer are handled safely',async()=>{
 let hits=0;
 const pending=await fetchVerifiedReports('fixture-token',app,async()=>{hits++;return response({...complete,status:'Processing',reports:[{id:ids[0],status:'Pending'}]})});
 assert.equal(hits,1);assert.equal(pending.verified,false);assert.equal(pending.report_count,1);
 assert.throws(()=>applicationSummary({...complete,reports:[{id:ids[0]},{id:ids[0]}]},app),/invalid report list/);
 const partial=await fetchVerifiedReports('fixture-token',app,async url=>url===APP_BASE+'/'+app?response(complete):url.endsWith(ids[0])?response({},404):url.endsWith(ids[1])?response({id:'wrong',status:'Completed'}):response({id:url.split('/').at(-1),status:'Completed',needAgreeDisclaimer:true,response:{}}));
 assert.equal(partial.retrieved_count,7);assert.equal(partial.failed_count,2);assert.equal(partial.verified,false);assert.equal(partial.disclaimer_required_count,7);assert.equal(partial.payload_present_count,0);
});
test('new sandbox POST registers the callback reference and remains pinned to package 52',async()=>{
 await vendor('test-token','POST',undefined,async (url,opt)=>{
  const data=JSON.parse(opt.body);assert.equal(data.package.id,52);assert.equal(data.applicants[0].email,'jonathan@example.com');
  assert.deepEqual(data.extendedFields.webhook_data,{url:'https://example.invalid/hook',yourReference:ref});
  assert.ok(url.startsWith('https://api.staging.redtrends.com/'));return response({},201);
 },{url:'https://example.invalid/hook',reference:ref});
});
