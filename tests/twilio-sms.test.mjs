import test from 'node:test';
import assert from 'node:assert/strict';
import {makeHandler} from '../supabase/functions/rentboss-sms/handler.mjs';
const id='11111111-1111-4111-8111-111111111111';
const account='AC'+'a'.repeat(32), key='SK'+'b'.repeat(32), secret='test-only-secret-not-a-real-key',from='+15005550006',to='+12125550123';
const conf={SUPABASE_URL:'https://example.supabase.test',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',TWILIO_ACCOUNT_SID:account,TWILIO_API_KEY_SID:key,TWILIO_API_KEY_SECRET:secret,TWILIO_FROM_NUMBER:from,TWILIO_TEST_TO_NUMBER:to};
function fixture({env={},admin=true,valid=true,owned=true,capable=true,providerStatus=201,transportFailure=false}={}){
 const calls=[],dates=new Set();const settings={...conf,...env};
 const fetcher=async(url,opts)=>{
  calls.push({url,opts});
  const reply=(body,status=200)=>new Response(JSON.stringify(body),{status});
  if(url.includes('/auth/v1/user'))return valid?reply({id}):reply({},401);
  if(url.includes('/admin_users?'))return reply(admin?[{user_id:id}]:[]);
  if(url.includes('IncomingPhoneNumbers.json'))return reply({incoming_phone_numbers:owned?[{phone_number:from,capabilities:{sms:capable}}]:[]});
  if(url.includes('rb_twilio_test_sends')){
   assert.equal(opts.headers.apikey,'service');
   if(opts.method==='PATCH')return reply({});
   const body=JSON.parse(opts.body);
   if(dates.has(body.test_date))return reply({},409);
   dates.add(body.test_date);return reply({},201);
  }
  if(url.endsWith('/Messages.json')){
   if(transportFailure)throw Error('network');
   assert.equal(opts.headers.Authorization,'Basic '+btoa(key+':'+secret));
   assert.equal(opts.body.get('From'),from);assert.equal(opts.body.get('To'),to);
   assert.match(opts.body.get('Body'),/administrator-requested SMS connection test/);
   return providerStatus===201?reply({sid:'SM'+'c'.repeat(32),status:'queued'},201):reply({code:21610,message:'private provider error'},providerStatus);
  }
  throw Error('unexpected URL '+url);
 };
 return {calls,handler:makeHandler({env:k=>settings[k],fetcher,now:()=>new Date('2026-12-25T01:00:00Z')})};
}
async function invoke(f,body,headers={authorization:'Bearer sample-token',origin:'https://rentboss1.com'}){
 const res=await f.handler(new Request('https://supabase.example/functions/v1/rentboss-sms',{method:'POST',headers,body:JSON.stringify(body)}));
 return {status:res.status,data:await res.json()};
}
const outbound=f=>f.calls.filter(c=>c.url.endsWith('/Messages.json'));
test('invalid JWT, non-admin, missing token, cross-origin and arbitrary destination fail closed',async()=>{
 for(const f of [fixture({admin:false}),fixture({valid:false})]){
  assert.ok([401,403].includes((await invoke(f,{operation:'test',confirm:true})).status));
  assert.equal(outbound(f).length,0);
 }
 const f=fixture();
 assert.equal((await invoke(f,{operation:'status'},{})).status,401);
 assert.equal((await invoke(f,{operation:'check'},{authorization:'Bearer t',origin:'https://other.example'})).status,403);
 assert.equal((await invoke(f,{operation:'test',confirm:true,to:'+12125550199'})).status,400);
 assert.ok(!f.calls.some(c=>c.url.includes('api.twilio.com')));
});
test('status and simulation redact credentials and perform no provider request',async()=>{
 const f=fixture({env:{TWILIO_API_KEY_SECRET:''}});
 const r=await invoke(f,{operation:'status'});
 assert.deepEqual(r.data,{configured:false,testEnabled:false,sender:null,testDestination:null,liveTenantMessaging:false});
 const s=await invoke(f,{operation:'simulate'});
 assert.equal(s.data.simulated,true);assert.equal(s.data.charged,false);
 assert.ok(!f.calls.some(c=>c.url.includes('api.twilio.com')));
 assert.ok(!JSON.stringify(s).includes(secret));
});
test('connection verifies sender with read-only request, not delivery or approval',async()=>{
 const f=fixture();
 const r=await invoke(f,{operation:'check'});
 assert.equal(r.data.connected,true);assert.equal(r.data.smsCapable,true);assert.equal(r.data.testEnabled,false);assert.equal(r.data.liveTenantMessaging,false);
 assert.equal(outbound(f).length,0);
 assert.equal((await invoke(f,{operation:'test',confirm:true})).status,403);
 assert.equal(outbound(f).length,0);
 const missing=fixture({owned:false});
 assert.equal((await invoke(missing,{operation:'check'})).data.result,'number_not_found');
});
test('test send requires explicit server toggle, confirmation, owned SMS sender, and one atomic reservation per day',async()=>{
 const f=fixture({env:{TWILIO_TEST_SEND_ENABLED:'true'}});
 assert.equal((await invoke(f,{operation:'test'})).status,403);
 const r=await invoke(f,{operation:'test',confirm:true});
 assert.equal(r.data.result,'accepted');assert.equal(r.data.providerStatus,'queued');assert.equal(r.data.deliveryVerified,false);
 assert.equal(outbound(f).length,1);
 assert.equal((await invoke(f,{operation:'test',confirm:true})).status,429);
 assert.equal(outbound(f).length,1);
 const incapable=fixture({env:{TWILIO_TEST_SEND_ENABLED:'true'},capable:false});
 assert.equal((await invoke(incapable,{operation:'test',confirm:true})).data.smsCapable,false);
 assert.equal(outbound(incapable).length,0);
});
test('provider failure or timeout is logged, never automatically retried or described as delivered',async()=>{
 for(const options of [{providerStatus:400},{transportFailure:true}]){
  const f=fixture({env:{TWILIO_TEST_SEND_ENABLED:'true'},...options});
  const r=await invoke(f,{operation:'test',confirm:true});
  assert.equal(r.data.deliveryVerified,false);
  assert.ok(['rejected','unknown'].includes(r.data.result));
  assert.ok(!JSON.stringify(r).includes('private provider error'));
  assert.equal((await invoke(f,{operation:'test',confirm:true})).status,429);
  assert.equal(outbound(f).length,1);
 }
});
