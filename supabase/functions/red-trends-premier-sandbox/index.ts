import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
import {PACKAGE_ID,RUN_ID,summary,vendor} from './order.ts';
const url=Deno.env.get('SUPABASE_URL')!;
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
function isServerKey(key:string){if(!key)return false;if(service&&key===service)return true;try{return key.startsWith('sb_secret_')&&Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}')).some(v=>v===key);}catch{return false;}}
const output=(v:Record<string,unknown>,status=200)=>new Response(JSON.stringify({...v,package_id:PACKAGE_ID,mode:'sandbox',paid_orders_enabled:false,fictional_only:true}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const fields='id,package_id,state,provider_id,application_status,report_count,completed_count,http_status,updated_at';
Deno.serve(async req=>{
  if(req.method!=='POST')return output({error:'POST required'},405);
  const apiKey=req.headers.get('apikey')||'', bearer=req.headers.get('authorization')||'';
  if(!isServerKey(apiKey)&&!(service&&bearer==='Bearer '+service))return output({error:'Server key required'},401);
  try{
    const raw=await req.text();if(raw.length>160)return output({error:'Invalid request'},400);
    let body;try{body=JSON.parse(raw)}catch{return output({error:'Invalid JSON'},400)}
    const create=body?.action==='create_test'&&body?.confirm_free===true&&Object.keys(body).length===2;
    const read=body?.action==='status'&&Object.keys(body).length===1;
    if(!create&&!read)return output({error:'Only fixed synthetic test or status allowed'},400);
    const token=Deno.env.get('RED_TRENDS_STAGING_TOKEN')?.trim();if(!token)return output({error:'Sandbox token not configured'},503);
    const db=createClient(url,service,{auth:{persistSession:false}});
    const table=db.from('rb_rt52_sandbox_run');
    if(create){
      const {error}=await table.insert({id:RUN_ID,package_id:PACKAGE_ID,state:'reserved'});
      if(error){if(error.code==='23505')return output({error:'A test was already reserved. Use status; never retry creation.'},409);return output({error:'Reservation failed; no order sent'},503);}
      // Reserve before sending; never retry uncertain orders, even on timeout.
      let patch:Record<string,unknown>={state:'unknown'};
      try{const res=await vendor(token,'POST');patch.http_status=res.status;
        if(res.status===201){const meta=summary(await res.json());if(meta)patch={...patch,...meta,state:'submitted'};}
        else if([400,401,403,422].includes(res.status))patch.state='rejected';
      }catch{/* Keep unknown reservation. No retry. */}
      const {data,error:save}=await table.update({...patch,updated_at:new Date().toISOString()}).eq('id',RUN_ID).select(fields).single();
      if(save)return output({error:'Order outcome requires manual reconciliation; never retry'},503);
      return output({run:data});
    }
    const {data:row,error}=await table.select(fields).eq('id',RUN_ID).maybeSingle();if(error)return output({error:'Status unavailable'},503);
    if(!row?.provider_id)return output({run:row||null});
    let res:Response;try{res=await vendor(token,'GET',row.provider_id);}catch{return output({run:row,lookup:'unavailable'});}
    if(!res.ok)return output({run:row,lookup_http_status:res.status});
    const meta=summary(await res.json());if(!meta||meta.provider_id!==row.provider_id)return output({run:row,lookup:'invalid_response'});
    const {data,error:save}=await table.update({...meta,updated_at:new Date().toISOString()}).eq('id',RUN_ID).select(fields).single();
    return save?output({error:'Status persistence failed'},503):output({run:data,lookup_http_status:res.status});
  }catch{return output({error:'Test unavailable. Check status before taking any further action.'},500);}
});
