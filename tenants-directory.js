// Read-only tenant directory. Existing signed lease rows are the source of truth.
const signed = l => !!(l.tenant_signed_at && l.landlord_signed_at &&
  String(l.tenant_signature || '').trim() && String(l.landlord_signature || '').trim() &&
  ['completed','signed','cancelled'].includes(l.status));
const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
export function todayLocal(now = new Date()) {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
export function leasePeriod(l,today = todayLocal()) {
  if(l.status==='cancelled') return 'Cancelled — review occupancy';
  const start=date(l.lease_start), end=date(l.lease_end);
  if(start && end && end<start) return 'Review lease dates';
  if(end && end<today) return 'Lease ended — review occupancy';
  if(start && start>today) return 'Reserved';
  if(start && end) return 'Active signed lease';
  return 'Signed — confirm lease dates';
}
const ownerMatch=(r,owner)=>!!owner && r.landlord_id===owner;
export function buildDirectory({owner,drafts=[],agreements=[],applications=[],endings=[],today=todayLocal()}) {
  const appById=new Map(applications.filter(a=>ownerMatch(a,owner)).map(a=>[a.id,a]));
  const groups=new Map(), byProperty=new Map(), pending=new Set();
  const ended=new Map(endings.filter(e=>ownerMatch(e,owner)).map(e=>[e.lease_source+":"+e.lease_id,e]));
  for(const [source,rows] of [['draft',drafts],['ny',agreements]]) {
    for(const l of rows) {
      if(!ownerMatch(l,owner)||!l.id) continue;
      if(!signed(l)) {
        if(l.property_id && ['sent','signed','landlord_signed','tenant_signed'].includes(l.status)) pending.add(l.property_id);
        continue;
      }
      const tenantId=source==='ny'?l.tenant_user_id:l.tenant_id;
      const a=appById.get(l.application_id);
      const contact=a && tenantId && a.tenant_id===tenantId && a.property_id===l.property_id ? a : null;
      const key=tenantId||source+':'+l.id;
      const ending=ended.get(source+":"+l.id);
      const entry={source,leaseId:l.id,tenantId,propertyId:l.property_id,
        name:l.tenant_name||contact?.applicant_name||'Unnamed tenant',
        email:l.tenant_email||contact?.applicant_email||'',phone:l.tenant_phone||contact?.applicant_phone||'',
        propertyAddress:l.property_address||'',rent:l.monthly_rent,deposit:l.security_deposit,
        start:l.lease_start,end:l.lease_end,period:ending?'Ended · '+ending.effective_on:leasePeriod(l,today),endedOn:ending?.effective_on||null,eligibleToEnd:!ending && l.status!=='cancelled' && !!l.property_id && (source==='draft'||l.status==='completed'),
        signedAt:l.tenant_signed_at>l.landlord_signed_at?l.tenant_signed_at:l.landlord_signed_at,key};
      if(!groups.has(key)) groups.set(key,{key,tenantId,leases:[]});
      groups.get(key).leases.push(entry);
      if(l.property_id) {
        if(!byProperty.has(l.property_id)) byProperty.set(l.property_id,[]);
        byProperty.get(l.property_id).push(entry);
      }
    }
  }
  const order=(a,b)=>String(b.signedAt).localeCompare(String(a.signedAt))||String(a.leaseId).localeCompare(String(b.leaseId));
  for(const g of groups.values()) g.leases.sort(order);
  for(const list of byProperty.values()) list.sort(order);
  return {groups:[...groups.values()].sort((a,b)=>a.leases[0].name.localeCompare(b.leases[0].name)),byProperty,pending};
}
const common='id,landlord_id,property_id,tenant_name,tenant_email,status,monthly_rent,security_deposit,lease_start,lease_end,tenant_signature,landlord_signature,tenant_signed_at,landlord_signed_at';
async function readAll(client,table,fields,owner) {
  const rows=[];
  for(let offset=0;;offset+=200) {
    const {data,error}=await client.from(table).select(fields).eq('landlord_id',owner).order('id').range(offset,offset+199);
    if(error) throw Error('Could not load '+table.replaceAll('_',' ')+'. Refresh to try again.');
    if(!Array.isArray(data)) throw Error('Invalid tenant directory response.');
    rows.push(...data);
    if(data.length<200) return rows;
  }
}
export async function fetchDirectory(client,owner) {
  if(!owner) throw Error('Sign in to view tenants.');
  const [drafts,agreements,applications,endings]=await Promise.all([
    readAll(client,'lease_drafts',common+',tenant_id,application_id',owner),
    readAll(client,'lease_agreements',common+',tenant_user_id,tenant_phone,property_address',owner),
    readAll(client,'applications','id,landlord_id,tenant_id,property_id,applicant_name,applicant_email,applicant_phone',owner),
    readAll(client,'rb_lease_endings','lease_source,lease_id,landlord_id,property_id,effective_on',owner)
  ]);
  return buildDirectory({owner,drafts,agreements,applications,endings});
}
const el=(tag,value,cls)=>{
  const e=document.createElement(tag);
  if(value!==undefined && value!==null)e.textContent=String(value);
  if(cls)e.className=cls;
  return e;
};
function button(label,callback) {
  const b=el('button',label);b.type='button';b.addEventListener('click',callback);return b;
}
function field(root,label,value) {
  if(value!==undefined&&value!==null&&value!=='')root.append(el('dt',label),el('dd',value));
}
export function renderDirectory(root,model,{propertyLabel,openLease,money}) {
  root.replaceChildren();
  if(!model.groups.length){root.append(el('p','No fully signed tenant leases yet. Tenants appear automatically after both parties sign.'));return;}
  for(const g of model.groups){
    const current=g.leases[0],card=el('article',undefined,'item');
    card.id='tenant-record-'+g.key;card.tabIndex=-1;
    card.append(el('h3',current.name),el('p',g.tenantId?'Tenant ID: '+g.tenantId:'No linked tenant account — review this signed lease.','muted'));
    const contact=el('dl',undefined,'details');
    field(contact,'Email',g.leases.find(l=>l.email)?.email);
    field(contact,'Phone',g.leases.find(l=>l.phone)?.phone);
    card.append(contact,el('h4','Signed leases'));
    for(const l of g.leases){
      const item=el('div',undefined,'item'),d=el('dl',undefined,'details');
      item.append(el('strong',l.propertyAddress||propertyLabel(l.propertyId)||'Property unavailable'),el('p',l.period,'application-status'));
      field(d,'Lease start',l.start||'Not recorded');field(d,'Contract end date',l.end||'Not recorded');field(d,'Actual end date',l.endedOn);
      field(d,'Monthly rent',money(l.rent));field(d,'Security deposit',money(l.deposit));field(d,'Signed on',String(l.signedAt||'').slice(0,10));
      item.append(d,button('View signed lease / download',()=>openLease(l)));
      card.append(item);
    }
    root.append(card);
  }
}
export function renderPropertyTenant(root,model,propertyId,openTenant) {
  root.replaceChildren();
  const list=model.byProperty.get(propertyId)||[];
  const current=list.filter(l=>!l.endedOn && l.period!=='Cancelled — review occupancy');
  if(!current.length){
    root.append(el('p',model.pending.has(propertyId)?'Lease pending — awaiting signatures':list.length?'Prior signed lease history':'No fully signed tenant lease on record','muted'));
  }
  const entries=current.length?current:list;
  if(current.length>1 && new Set(current.map(l=>l.tenantId||l.key)).size>1)
    root.append(el('p','Multiple signed tenant leases — review occupancy.','notice'));
  const seen=new Set();
  for(const l of entries){
    if(seen.has(l.key))continue;seen.add(l.key);
    const line=el('p');
    const link=el('a',l.name+(l.tenantId?' · Tenant ID: '+l.tenantId:' · Unlinked tenant'));
    link.href='#tenantSection';link.addEventListener('click',e=>{e.preventDefault();openTenant(l.key);});
    line.append(el('strong',l.period+' · '),link);root.append(line);
  }
}

