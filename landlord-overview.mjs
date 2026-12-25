export const countLabel=n=>Number.isSafeInteger(n)&&n>=0?String(n):'—';
export const pendingCount=rows=>rows.filter(r=>(r.status??'pending')==='pending').length;
export function signatureCount(rows,archived=new Set()){
 return rows.filter(r=>!archived.has(r.id)&&!r.completed_at&&!r.ended_at&&!r.archived_at&&(
  (['landlord_signed','sent'].includes(r.status)&&!(r.tenant_signed_at&&r.landlord_signed_at))||
  (r.status==='signed'&&Boolean(r.tenant_signed_at||r.tenant_signature)&&!r.landlord_signed_at&&!r.landlord_signature)
 )).length;
}
export function inboxCounts(rows,meta){
 const index=new Map(meta.map(r=>[r.id,r]));
 const active=rows.filter(r=>(index.get(r.id)?.folder??'inbox')==='inbox');
 return {pending:active.filter(r=>!r.declined&&(r.decision??'pending')==='pending').length,unread:active.filter(r=>index.get(r.id)?.unread===true).length};
}
export function overviewTab(id,tabs,editor=false){
 return editor||['editProperty','registerProperty'].includes(id)?'propertySection':tabs.includes(id)?id:'overviewSection';
}
export function quickNavTab(id){
 if(['overviewSection','propertySection','tenantSection'].includes(id))return id;
 if(['applicationSection','messageSection','leaseSection'].includes(id))return 'overviewSection';
 return 'moreSection';
}
