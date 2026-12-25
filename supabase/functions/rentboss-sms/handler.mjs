// RentBoss1 Twilio connection and bounded, administrator-only test.
// No tenant, landlord, or arbitrary recipient can be supplied by the caller.
const allowedOrigins=new Set(['https://rentboss1.com','https://www.rentboss1.com']);
const e164=/^\+[1-9]\d{7,14}$/;
const accountSid=/^AC[0-9a-f]{32}$/i;
const apiKeySid=/^SK[0-9a-f]{32}$/i;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const testBody='RentBoss1: This is an administrator-requested SMS connection test. No rent payment or rental action is required.';
function json(status,data,origin){
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowedOrigins.has(origin))Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'});
 return new Response(JSON.stringify(data),{status,headers});
}
function config(env){
 const account=env('TWILIO_ACCOUNT_SID')||'',key=env('TWILIO_API_KEY_SID')||'',secret=env('TWILIO_API_KEY_SECRET')||'',from=env('TWILIO_FROM_NUMBER')||'',to=env('TWILIO_TEST_TO_NUMBER')||'';
 const configured=accountSid.test(account)&&apiKeySid.test(key)&&secret.length>=16&&e164.test(from);
 const testEnabled=configured&&env('TWILIO_TEST_SEND_ENABLED')==='true'&&e164.test(to)&&to!==from;
 return {account,key,secret,from,to,configured,testEnabled};
}
function publicStatus(c){
 return {configured:c.configured,testEnabled:c.testEnabled,sender:c.configured?c.from:null,testDestination:c.testEnabled?'••••'+c.to.slice(-4):null,liveTenantMessaging:false};
}
function twilioHeaders(c){return {Authorization:'Basic '+btoa(c.key+':'+c.secret)};}
function apiUrl(c,path){return 'https://api.twilio.com/2010-04-01/Accounts/'+c.account+'/'+path;}
async function fetchJson(fetcher,url,options){
 const response=await fetcher(url,{...options,signal:AbortSignal.timeout(12000)});
 let body=null;try{body=await response.json();}catch{}
 return {ok:response.ok,status:response.status,body};
}
async function checkNumber(fetcher,c){
 const result=await fetchJson(fetcher,apiUrl(c,'IncomingPhoneNumbers.json?PhoneNumber='+encodeURIComponent(c.from)),{headers:twilioHeaders(c)});
 if(!result.ok)return {connected:false,smsCapable:false,result:result.status===401||result.status===403?'credentials_rejected':'provider_unavailable'};
 const number=Array.isArray(result.body?.incoming_phone_numbers)?result.body.incoming_phone_numbers.find(n=>n.phone_number===c.from):null;
 if(!number)return {connected:false,smsCapable:false,result:'number_not_found'};
 return {connected:true,smsCapable:number.capabilities?.sms===true,result:'verified_ownership'};
}
async function verifyAdmin(fetcher,env,token){
 const base=env('SUPABASE_URL'),anon=env('SUPABASE_ANON_KEY');
 if(!base||!anon)return {status:503};
 const headers={apikey:anon,Authorization:'Bearer '+token};
 const user=await fetchJson(fetcher,base+'/auth/v1/user',{headers});
 if(!user.ok||!uuid.test(user.body?.id||''))return {status:401};
 const id=user.body.id;
 const role=await fetchJson(fetcher,base+'/rest/v1/admin_users?select=user_id&user_id=eq.'+id+'&limit=1',{headers});
 if(!role.ok||!Array.isArray(role.body)||!role.body.some(row=>row.user_id===id))return {status:403};
 return {id,status:200};
}
function serviceHeaders(env){const key=env('SUPABASE_SERVICE_ROLE_KEY');return key?{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json','Prefer':'return=minimal'}:null;}
async function reserveTest(fetcher,env,id,day){
 const headers=serviceHeaders(env);if(!headers)return {ok:false,status:503};
 const result=await fetchJson(fetcher,env('SUPABASE_URL')+'/rest/v1/rb_twilio_test_sends',{method:'POST',headers,body:JSON.stringify({test_date:day,requested_by:id,state:'reserved'})});
 return {ok:result.ok,status:result.status===409?429:result.ok?200:503};
}
async function finishTest(fetcher,env,day,state,providerStatus,providerSid){
 const headers=serviceHeaders(env);if(!headers)return false;
 try{const r=await fetchJson(fetcher,env('SUPABASE_URL')+'/rest/v1/rb_twilio_test_sends?test_date=eq.'+day+'&state=eq.reserved',{method:'PATCH',headers,body:JSON.stringify({state,provider_status:providerStatus,provider_sid:providerSid,finished_at:new Date().toISOString()})});return r.ok;}catch{return false;}
}
export function makeHandler({env,fetcher=fetch,now=()=>new Date()}){
 return async req=>{
  const origin=req.headers.get('origin');
  const reply=(status,body)=>json(status,body,origin);
  if(origin&&!allowedOrigins.has(origin))return reply(403,{error:'origin_not_allowed'});
  if(req.method==='OPTIONS')return reply(200,{ok:true});
  if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
  const header=req.headers.get('authorization')||'';
  if(!/^Bearer [^\s]+$/.test(header))return reply(401,{error:'sign_in_required'});
  try{
   const auth=await verifyAdmin(fetcher,env,header.slice(7));
   if(auth.status!==200)return reply(auth.status,{error:auth.status===403?'administrator_required':'sign_in_required'});
   let data;try{
    const raw=await req.text();if(raw.length>1024)return reply(413,{error:'invalid_request'});
    data=JSON.parse(raw);
   }catch{return reply(400,{error:'invalid_request'});}
   if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!['operation','confirm'].includes(k)))return reply(400,{error:'invalid_request'});
   const c=config(env);
   if(data.operation==='status')return reply(200,publicStatus(c));
   if(data.operation==='simulate')return reply(200,{simulated:true,charged:false,message:testBody,result:'simulation_only_no_provider_request'});
   if(!['check','test'].includes(data.operation))return reply(400,{error:'unknown_operation'});
   if(!c.configured)return reply(200,{...publicStatus(c),result:'not_configured'});
   if(data.operation==='check'){
    const checked=await checkNumber(fetcher,c);
    return reply(200,{...publicStatus(c),...checked});
   }
   if(!c.testEnabled||data.confirm!==true)return reply(403,{error:'test_send_disabled'});
   const checked=await checkNumber(fetcher,c);
   if(!checked.connected||!checked.smsCapable)return reply(200,{...publicStatus(c),...checked});
   // Reserve first: a timeout or rejected attempt is not automatically retried.
   const day=now().toISOString().slice(0,10);
   const claim=await reserveTest(fetcher,env,auth.id,day);
   if(!claim.ok)return reply(claim.status,{error:claim.status===429?'daily_test_limit':'test_log_unavailable'});
   let sent;
   try{
    sent=await fetchJson(fetcher,apiUrl(c,'Messages.json'),{method:'POST',headers:{...twilioHeaders(c),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({From:c.from,To:c.to,Body:testBody})});
   }catch{
    const logged=await finishTest(fetcher,env,day,'unknown',null,null);
    return reply(200,{result:'unknown',logged,deliveryVerified:false});
   }
   if(!sent.ok){
    // Codes contain no message content or tenant details; never return raw provider errors.
    const code=Number.isInteger(sent.body?.code)?String(sent.body.code):null;
    const logged=await finishTest(fetcher,env,day,'rejected',code,null);
    return reply(200,{result:'rejected',code,logged,deliveryVerified:false});
   }
   const providerSid=/^SM[0-9a-f]{32}$/i.test(sent.body?.sid||'')?sent.body.sid:null;
   const providerStatus=['accepted','queued','sending','sent','delivered','failed','undelivered','canceled'].includes(sent.body?.status)?sent.body.status:null;
   const result=providerSid?'accepted':'unknown';
   const logged=await finishTest(fetcher,env,day,result,providerStatus,providerSid);
   return reply(200,{result,providerSid,providerStatus,deliveryVerified:providerStatus==='delivered',logged});
  }catch{return reply(503,{error:'service_unavailable'});}
 };
}
