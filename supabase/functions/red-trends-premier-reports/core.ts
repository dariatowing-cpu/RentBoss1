// RedTrends v4 guide: callbacks are unsigned and are only a notification.
// Only the server's verified GET of a stored fictional order can update status.
export const APP_BASE='https://api.staging.redtrends.com/v4/applications';
export const REPORT_BASE='https://api.staging.redtrends.com/v4/reports';
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const providerId=(value:unknown):string|null=>{
 const s=typeof value==='string'?value:typeof value==='number'&&Number.isSafeInteger(value)?String(value):'';
 return /^[0-9]{1,30}$/.test(s)?s:null;
};
const hex=(a:Uint8Array)=>Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
export async function hashToken(token:string){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));}
export async function tokenMatches(token:string,expected:unknown){
 if(!/^[a-f0-9]{64}$/.test(token)||typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected))return false;
 const actual=await hashToken(token);let delta=0;
 for(let i=0;i<64;i++)delta|=actual.charCodeAt(i)^expected.charCodeAt(i);
 return delta===0;
}
export function webhookEvent(body:any,run:string,storedId:string){
 // Ignore all personal data and report fields in the untrusted body.
 if(body?.eventName==='reorder'&&body.yourReference===run&&providerId(body.applicationId)===storedId)return 'reorder';
 if(body?.eventName===undefined&&body?.status==='Completed'&&body?.extendedFields?.webhook_data?.yourReference===run&&providerId(body.id)===storedId)return 'completed';
 return null;
}
export async function boundedJSON(response:Request|Response,max:number){
 const stream=response.body;if(!stream)throw Error('missing body');
 const reader=stream.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('body too large');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
const statuses=new Set(['Pending','Processing','Completed','Error','Canceled','Cancelled']);
const status=(s:unknown)=>typeof s==='string'&&statuses.has(s)?s:'Unknown';
export function applicationSummary(body:any,id:string){
 if(providerId(body?.id)!==id||!Array.isArray(body.reports)||body.reports.length>30)throw Error('invalid application');
 const ids:string[]=[];
 for(const report of body.reports){const r=providerId(report?.id);if(!r||ids.includes(r))throw Error('invalid report list');ids.push(r);}
 const completion=body.reports.filter((r:any)=>r.status==='Completed').length;
 return {provider_id:id,application_status:status(body.status),report_count:ids.length,completed_count:completion,ids};
}
export async function fetchVerifiedReports(token:string,id:string,fetcher=fetch){
 if(!providerId(id)||!token)throw Error('invalid request');
 const get=async(url:string)=>fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});
 const app=await get(APP_BASE+'/'+id);
 if(app.status!==200){await app.body?.cancel();return {application_http_status:app.status,verified:false,application_verified:false};}
 const meta=applicationSummary(await boundedJSON(app,2_000_000),id);
 const {ids,...safeMeta}=meta;
 // Don't fetch consumer-report bodies until the verified application is complete.
 if(meta.application_status!=='Completed'||meta.completed_count!==ids.length||!ids.length){
  return {...safeMeta,application_http_status:200,application_verified:true,retrieved_count:0,retrieved_completed_count:0,disclaimer_required_count:0,payload_present_count:0,failed_count:0,verified:false};
 }
 let retrieved=0,completed=0,disclaimers=0,payloads=0,failed=0;
 // Limit simultaneous downloads and never store, log or return any report content.
 for(let i=0;i<ids.length;i+=3){
  await Promise.all(ids.slice(i,i+3).map(async rid=>{
   try{
    const response=await get(REPORT_BASE+'/'+rid);
    if(response.status!==200){await response.body?.cancel();failed++;return;}
    const report=await boundedJSON(response,5_000_000);
    if(providerId(report?.id)!==rid){failed++;return;}
    retrieved++;
    if(report.status==='Completed')completed++;
    if(report.needAgreeDisclaimer===true)disclaimers++;
    // Presence, not interpretation. An empty/withheld report is not marked available.
    if((report.response&&typeof report.response==='object'&&Object.keys(report.response).length>0)||(typeof report.html==='string'&&report.html.trim().length>0))payloads++;
   }catch{failed++;}
  }));
 }
 return {...safeMeta,application_http_status:200,application_verified:true,retrieved_count:retrieved,retrieved_completed_count:completed,disclaimer_required_count:disclaimers,payload_present_count:payloads,failed_count:failed,verified:retrieved===ids.length&&completed===ids.length&&failed===0};
}
