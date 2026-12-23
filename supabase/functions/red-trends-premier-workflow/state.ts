export const PACKAGE_ID=52;
export const CONSENT_VERSION='premier-52-fictional-v1';
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type Role='landlord'|'tenant';
export const publicFields='id,phase,version,payer,consented_at,application_status,report_count,completed_count,create_http_status,lookup_http_status,updated_at';
// Return only synthetic phase and counts, not account IDs or provider report bodies.
export const safe=(r:any)=>({application_id:r.id,phase:r.phase,version:r.version,payer:r.payer,consented_at:r.consented_at,application_status:r.application_status,report_count:r.report_count,completed_count:r.completed_count,create_http_status:r.create_http_status,lookup_http_status:r.lookup_http_status,updated_at:r.updated_at});
export function transition(role:Role, row:any, body:any):Record<string,unknown>|null{
  if(!Number.isInteger(body?.version)||body.version!==row.version)return null;
  if(role==='landlord'&&row.phase==='new'&&body.action==='invite'&&body.confirmed===true&&['landlord','tenant'].includes(body.payer))return {phase:'invited',payer:body.payer};
  if(role==='tenant'&&row.phase==='invited'&&body.action==='consent'&&body.confirmed===true)return {phase:'consented',consented_at:new Date().toISOString(),consent_version:CONSENT_VERSION};
  if(role==='tenant'&&row.phase==='invited'&&body.action==='decline')return {phase:'declined'};
  if(role==='landlord'&&row.phase==='consented'&&row.consented_at&&row.consent_version===CONSENT_VERSION&&body.action==='submit'&&body.confirm_free===true)return {phase:'reserved'};
  return null;
}
export function reportPhase(meta:{application_status:string,report_count:number,completed_count:number}){return meta.application_status==='Completed'&&meta.report_count>0&&meta.completed_count===meta.report_count?'completed':'submitted';}

