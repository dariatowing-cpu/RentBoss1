import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
import {uuid,providerId,tokenMatches,webhookEvent,boundedJSON,fetchVerifiedReports} from './core.ts';
declare const EdgeRuntime:{waitUntil:(promise:Promise<unknown>)=>void};
const url=Deno.env.get('SUPABASE_URL')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const table=()=>admin.from('rb_rt52_workflows');
const select='id,version,phase,provider_id,package_id,webhook_token_hash,webhook_received_at,webhook_reorder_at,webhook_verified_at,report_checked_at';
const response=(data:Record<string,unknown>,status=200)=>new Response(JSON.stringify({...data,mode:'sandbox',fictional_only:true,paid_orders_enabled:false,package_id:52}),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
function serverKey(key:string){if(!key)return false;if(service&&key===service)return true;try{return key.startsWith('sb_secret_')&&Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}')).some(v=>v===key);}catch{return false;}}
async function lookup(id:string){
 const {data,error}=await table().select(select).eq('id',id).eq('package_id',52).maybeSingle();
 if(error)throw Error('lookup');return data;
}
async function verify(row:any,callback=false){
 const token=Deno.env.get('RED_TRENDS_STAGING_TOKEN')?.trim();
 if(!token||!providerId(row?.provider_id)||!['submitted','completed'].includes(row.phase))return {status:409,body:{error:'No verified fictional order or sandbox token'}};
 const report=await fetchVerifiedReports(token,row.provider_id);
 if(!report.application_verified)return {status:502,body:{error:'Application lookup not verified',application_http_status:report.application_http_status}};
 const now=new Date().toISOString();
 const patch={
  application_status:report.application_status,report_count:report.report_count,completed_count:report.completed_count,
  lookup_http_status:200,phase:report.application_status==='Completed'&&report.report_count>0&&report.completed_count===report.report_count?'completed':'submitted',
  report_checked_at:now,report_retrieved_count:report.retrieved_count,report_completed_get_count:report.retrieved_completed_count,
  report_disclaimer_count:report.disclaimer_required_count,report_payload_count:report.payload_present_count,report_failed_count:report.failed_count,
  ...(callback?{webhook_verified_at:now}:{}),version:row.version+1,updated_at:now
 };
 const {data,error}=await table().update(patch).eq('id',row.id).eq('version',row.version).eq('provider_id',row.provider_id).select('id').maybeSingle();
 if(error||!data)return {status:409,body:{error:'Status changed during read-only verification; refresh existing order'}};
 // Never send callback token, raw report, applicant info, report identifiers, or attachments.
 return {status:200,body:{run_id:row.id,application_status:report.application_status,report_count:report.report_count,completed_count:report.completed_count,
  retrieved_count:report.retrieved_count,retrieved_completed_count:report.retrieved_completed_count,disclaimer_required_count:report.disclaimer_required_count,
  payload_present_count:report.payload_present_count,failed_count:report.failed_count,application_http_status:200,report_get_verified:report.verified,
  webhook_received:!!row.webhook_received_at,webhook_verified:callback||!!row.webhook_verified_at}};
}
async function callback(req:Request,params:URLSearchParams){
 const run=params.get('run')||'',token=params.get('hook')||'';
 if([...params.keys()].length!==2||!uuid.test(run)||!/^[a-f0-9]{64}$/.test(token))return response({error:'Unavailable'},404);
 const row=await lookup(run);
 if(!row||!await tokenMatches(token,row.webhook_token_hash)||!providerId(row.provider_id)||!['submitted','completed'].includes(row.phase))return response({error:'Unavailable'},404);
 let body:any;try{body=await boundedJSON(req,256_000);}catch{return response({error:'Invalid notification'},400);}
 const event=webhookEvent(body,run,row.provider_id);
 if(!event)return response({error:'Invalid notification'},400);
 // A separately latched event prevents duplicate processing. No body data or links are stored.
 const field=event==='completed'?'webhook_received_at':'webhook_reorder_at';
 const {data,error}=await table().update({[field]:new Date().toISOString()}).eq('id',run).eq('provider_id',row.provider_id).is(field,null).select('id').maybeSingle();
 if(error)return response({error:'Notification not recorded'},503);
 if(data){
  // Re-read stored binding, independently GET application and completed reports.
  EdgeRuntime.waitUntil((async()=>{try{const fresh=await lookup(run);if(fresh)await verify(fresh,true);}catch{/* no body, token or sensitive data in logs; manual status fallback */}})());
 }
 return response({acknowledged:true},202);
}
Deno.serve(async(req)=>{
 if(req.method!=='POST')return response({error:'POST required'},405);
 try{
  const params=new URL(req.url).searchParams;
  if(params.has('hook')||params.has('run'))return await callback(req,params);
  // Admin tester only. Never accepts a provider application ID or a report ID.
  if(!serverKey(req.headers.get('apikey')||'')&&!(service&&req.headers.get('authorization')==='Bearer '+service))return response({error:'Server key required'},401);
  const body=await boundedJSON(req,1024);
  if(!body||Object.keys(body).length!==2||body.action!=='verify_test'||typeof body.run_id!=='string'||!uuid.test(body.run_id))return response({error:'Invalid fictional test ID'},400);
  const row=await lookup(body.run_id);
  if(!row)return response({error:'Test unavailable'},404);
  if(row.report_checked_at&&Date.now()-new Date(row.report_checked_at).getTime()<30000)return response({error:'Wait 30 seconds before checking again'},429);
  const result=await verify(row);return response(result.body,result.status);
 }catch{return response({error:'Sandbox verification unavailable'},502);}
});
