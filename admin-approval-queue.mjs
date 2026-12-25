const channels=Object.freeze({'#pending-landlords':{kind:'landlord',section:'adminLandlords'},'#pending-tenants':{kind:'tenant',section:'adminTenants'}});
export function queueTarget(hash){
 return Object.prototype.hasOwnProperty.call(channels,hash)?channels[hash]:null;
}
function stamp(row){
 const value=Date.parse(row.created_at??'');return Number.isFinite(value)?value:Infinity;
}
export function missingApprovalFields(row){
 const fields=[['full_name','name'],['email','email'],['phone','phone']];
 return [...fields.filter(([k])=>!String(row[k]??'').trim()).map(([,label])=>label),...(stamp(row)===Infinity?['registration date']:[])];
}
export function filterApprovalRows(rows,filter='all',protectedIds=new Set()){
 const selected=(Array.isArray(rows)?rows:[]).filter(r=>r.status!=='deleted'&&!protectedIds.has(String(r.id))&&(filter==='all'||r.status===filter));
 return filter==='pending'?selected.sort((a,b)=>(stamp(a)-stamp(b))||String(a.id).localeCompare(String(b.id))):selected;
}
