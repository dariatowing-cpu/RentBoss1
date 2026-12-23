import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
import {summary,vendor} from './order.ts';
import {PACKAGE_ID,CONSENT_VERSION,uuid,safe,transition,reportPhase} from './state.ts';
const url=Deno.env.get('SUPABASE_URL')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(url,service,options);
const allowed=new Set(['https://rentboss1.com','https://www.rentboss1.com','https://dariatowing-cpu.github.io']);
const table=()=>admin.from('rb_rt52_workflows');
const fields='id,landlord_id,tenant_id,package_id,phase,version,payer,consented_at,consent_version,provider_id,application_status,report_count,completed_count,create_http_status,lookup_http_status,last_poll_at,updated_at';
function serverKey(key:string){if(!key)return false;if(service&&key===service)return true;try{return key.startsWith('sb_secret_')&&Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}')).some(v=>v===key);}catch{return false;}}
const result=(data:Record<string,unknown>,status=200,origin='')=>new Response(JSON.stringify({...data,mode:'sandbox',package_id:PACKAGE_ID,paid_orders_enabled:false,fictional_only:true}),{status,headers:{'content-type':'application/json','cache-control':'no-store','access-control-allow-origin':allowed.has(origin)?origin:'null','access-control-allow-headers':'authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version','access-control-allow-methods':'POST, OPTIONS','vary':'Origin'}});
const actionKeys:Record<string,string[]>={list:['role','action'],invite:['role','action','ref','version','payer','confirmed'],consent:['role','action','ref','version','confirmed'],decline:['role','action','ref','version'],submit:['role','action','ref','version','confirm_free'],refresh:['role','action','ref','version']};
function exact(body:any,keys:string[]){return body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===keys.length&&keys.every(k=>Object.hasOwn(body,k));}
async function cas(id:string,version:number,phase:string,patch:Record<string,unknown>){
  return table().update({...patch,version:version+1,updated_at:new Date().toISOString()}).eq('id',id).eq('version',version).eq('phase',phase).select(fields).maybeSingle();
}
async function poll(row:any,out:(v:Record<string,unknown>,s?:number)=>Response){
 if(!['submitted','completed'].includes(row.phase)||!row.provider_id)return out({error:'No submitted order',entry:safe(row)},409);
 if(row.last_poll_at&&Date.now()-new Date(row.last_poll_at).getTime()<30000)return out({error:'Wait 30 seconds before checking again',entry:safe(row)},429);
 const token=Deno.env.get('RED_TRENDS_STAGING_TOKEN')?.trim();if(!token)return out({error:'Sandbox token missing'},503);
 const lock=await cas(row.id,row.version,row.phase,{last_poll_at:new Date().toISOString()});
 if(lock.error||!lock.data)return out({error:'Refresh conflict'},409);
 let patch:Record<string,unknown>={};
 try{const res=await vendor(token,'GET',row.provider_id);patch.lookup_http_status=res.status;if(res.ok){const meta=summary(await res.json());if(meta&&meta.provider_id===row.provider_id)patch={...patch,...meta,phase:reportPhase(meta)};}}catch{/* preserve metadata */}
 const saved=await cas(row.id,lock.data.version,row.phase,patch);if(saved.error||!saved.data)return out({error:'Lookup persistence failed'},503);
 return out({entry:safe(saved.data),notice:'Existing fictional order refreshed. No new order.'});
}
async function handler(req:Request):Promise<Response>{
 const origin=req.headers.get('origin')||'',out=(v:Record<string,unknown>,s=200)=>result(v,s,origin);
 if(origin&&!allowed.has(origin))return out({error:'Origin denied'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:result({},200,origin).headers});
 if(req.method!=='POST')return out({error:'POST required'},405);
 try{
  const raw=await req.text();if(raw.length>2048)return out({error:'Request too large'},413);
  let body;try{body=JSON.parse(raw)}catch{return out({error:'Invalid JSON'},400);}
  if(['run_test','status_test','provision_ui_test'].includes(body?.action)){
   const bearer=req.headers.get('authorization')||'';
   if(!serverKey(req.headers.get('apikey')||'')&&!(service&&bearer==='Bearer '+service))return out({error:'Server key required'},401);
   if(body.action==='status_test'){
    if(!exact(body,['action','run_id'])||typeof body.run_id!=='string'||!uuid.test(body.run_id))return out({error:'Invalid test ID'},400);
    const {data:row,error}=await table().select(fields).eq('id',body.run_id).maybeSingle();
    if(error||!row)return out({error:'Test unavailable'},404);
    return await poll(row,out);
   }
   return out({error:'Screening cannot create test accounts. Use an existing linked application.'},410);
  }
  if(!body||!['landlord','tenant'].includes(body.role)||!Object.hasOwn(actionKeys,body.action)||!exact(body,actionKeys[body.action]))return out({error:'Invalid sandbox action'},400);
  const bearer=req.headers.get('authorization')||'';
  if(!bearer.startsWith('Bearer '))return out({error:'Sign in'},401);
  const authClient=createClient(url,anon,options);
  const {data:{user},error:authErr}=await authClient.auth.getUser(bearer.slice(7));
  if(authErr||!user)return out({error:'Sign in'},401);
  // Admin-issued fixture metadata and exact server-side subject binding: no existing real account can order.
  const fixture=user.app_metadata?.rentboss_rt52_fixture;
  if(typeof fixture!=='string'||!uuid.test(fixture)||user.app_metadata?.rentboss_rt52_role!==body.role)return out({error:'Fictional test account required'},403);
  const roleColumn=body.role==='landlord'?'landlord_id':'tenant_id';
  let q=table().select(fields).eq('id',fixture).eq(roleColumn,user.id);
  if(body.action==='list'){
   const {data,error}=await q.maybeSingle();if(error)return out({error:'Lookup failed'},503);
   return out({entries:data&&data.phase!=='provisioning'&&(body.role==='landlord'||data.phase!=='new')?[safe(data)]:[]});
  }
  if(!uuid.test(body.ref)||body.ref!==fixture||!Number.isInteger(body.version))return out({error:'Invalid test application'},400);
  const {data:row,error:rowErr}=await q.maybeSingle();
  if(rowErr||!row)return out({error:'Unavailable'},404);
  if(body.version!==row.version)return out({error:'Refresh first'},409);
  const token=Deno.env.get('RED_TRENDS_STAGING_TOKEN')?.trim();
  if(body.action==='refresh')return await poll(row,out);
  const patch=transition(body.role,row,body);if(!patch)return out({error:'Action not allowed in this phase'},409);
  if(body.action==='submit'&&!token)return out({error:'Sandbox token missing; no order sent'},503);
  let hook: {url:string,reference:string}|undefined;
  if(body.action==='submit'){
   // Per-order 256-bit token; only its SHA-256 digest is stored. The vendor
   // echoes the reference; never expose the URL to portal clients.
   const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
   const secret=hex(crypto.getRandomValues(new Uint8Array(32)));
   patch.webhook_token_hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))));
   const endpoint=new URL('https://vuhavhknmgyiyqfakfyj.supabase.co/functions/v1/red-trends-premier-reports');
   endpoint.searchParams.set('run',row.id);endpoint.searchParams.set('hook',secret);
   hook={url:endpoint.href,reference:row.id};
  }
  const locked=await cas(row.id,row.version,row.phase,patch);
  if(locked.error||!locked.data)return out({error:'Refresh first'},409);
  if(body.action!=='submit')return out({entry:safe(locked.data),notice:'Fictional workflow updated; no payment or order sent.'});
  // Atomic compare-and-set reservation before POST. On uncertain outcomes NEVER retry.
  let update:Record<string,unknown>={phase:'unknown'};
  try{
   const res=await vendor(token!,'POST',undefined,fetch,hook);
   update.create_http_status=res.status;
   if(res.status===201){const meta=summary(await res.json());if(meta)update={...update,...meta,phase:reportPhase(meta)};}
   else if([400,401,403,422].includes(res.status))update.phase='rejected';
  }catch{/* reserved state remains non-retriable */}
  const saved=await cas(row.id,locked.data.version,'reserved',update);
  if(saved.error||!saved.data)return out({error:'Order may have been submitted. Do not retry; reconcile manually.'},503);
  return out({entry:safe(saved.data),notice:'Fictional order outcome recorded. No charge; never resubmit.'});
 }catch{return out({error:'Sandbox action unavailable; check existing status rather than retrying an order.'},500);}
}
Deno.serve(handler);
