// Exact fictional values from RedTrends API v4 Developer Guide, pp. 28-32 & 59-60.
// No caller data, customer applicant or payment parameters are accepted.
export const PACKAGE_ID = 52;
export const RUN_ID = 'premier-doc-fixture-v1';
export const BASE = 'https://api.staging.redtrends.com/v4/applications';
export const fixture = () => ({package:{id:PACKAGE_ID}, applicants:[{firstname:'Jonathan',lastname:'Consumer',dob:'2000-12-25',email:'jonathan@example.com',ssn:'999-99-9990',phone:'5555550011',address:'1234 N Example Way #220',city:'Spokane',state:'WA',zip:'99208',extendedFields:{limelyte_drivers_license:{drivers_license_number:'test123',license_state:'AR'}}}],location:{phone:'5555550012',state:'CA',address:'123 Example Street',city:'Los Angeles',zip:'90001'}});
export function statusOf(value:unknown){return ['Pending','Processing','Completed','Error','Canceled','Cancelled'].includes(String(value))?String(value):'Unknown';}
export function summary(obj:any){const id=String(obj?.id??'');if(!/^[0-9]{1,30}$/.test(id))return null;const reports=Array.isArray(obj?.reports)?obj.reports:[];return {provider_id:id,application_status:statusOf(obj?.status),report_count:reports.length,completed_count:reports.filter((r:any)=>r?.status==='Completed').length};}
export async function vendor(token:string, method:'POST'|'GET',id?:string,fetcher=fetch,hook?:{url:string,reference:string}){if(method==='GET'&&!/^[0-9]{1,30}$/.test(id||''))throw Error('invalid id');return fetcher(method==='POST'?BASE:BASE+'/'+id,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({...fixture(),...(hook?{extendedFields:{webhook_data:{url:hook.url,yourReference:hook.reference}}}:{})})}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});}

