// Signed lease directory with optional private landlord management history.
import {applyTenantManagement,mountTenantActions} from './tenant-management.js?v=1';
import {renderTenantTable,mountMonthlyRent} from './tenant-overview-table.mjs?v=1';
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
export function buildDirectory({owner,drafts=[],agreements=[],applications=[],includeApplicants=false,today=todayLocal()}) {
  const appById=new Map(applications.filter(a=>ownerMatch(a,owner)).map(a=>[a.id,a]));
  const groups=new Map(), byProperty=new Map(), pending=new Set();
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
      const entry={source,leaseId:l.id,tenantId,propertyId:l.property_id,
        name:l.tenant_name||contact?.applicant_name||'Unnamed tenant',
        email:l.tenant_email||contact?.applicant_email||'',phone:l.tenant_phone||contact?.applicant_phone||'',
        propertyAddress:l.property_address||'',rent:l.monthly_rent,deposit:l.security_deposit,
        start:l.lease_start,end:l.lease_end,period:leasePeriod(l,today),
        signedAt:l.tenant_signed_at>l.landlord_signed_at?l.tenant_signed_at:l.landlord_signed_at,key};
      if(!groups.has(key)) groups.set(key,{key,tenantId,leases:[]});
      groups.get(key).leases.push(entry);
      if(l.property_id) {
        if(!byProperty.has(l.property_id)) byProperty.set(l.property_id,[]);
        byProperty.get(l.property_id).push(entry);
      }
    }
  }
  if(includeApplicants){
    for(const a of appById.values()){
      if(!a.id)continue;
      const key=a.tenant_id||'application:'+a.id;
      if(!groups.has(key))groups.set(key,{key,tenantId:a.tenant_id||null,leases:[],applications:[]});
      (groups.get(key).applications??=[]).push(a);
    }
    for(const g of groups.values())(g.applications??=[]).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))||String(a.id).localeCompare(String(b.id)));
  }
  const order=(a,b)=>String(b.signedAt).localeCompare(String(a.signedAt))||String(a.leaseId).localeCompare(String(b.leaseId));
  for(const g of groups.values()) g.leases.sort(order);
  for(const list of byProperty.values()) list.sort(order);
  return {groups:[...groups.values()].sort((a,b)=>String(a.leases[0]?.name||a.applications?.[0]?.applicant_name||'Unnamed applicant').localeCompare(String(b.leases[0]?.name||b.applications?.[0]?.applicant_name||'Unnamed applicant'))),byProperty,pending};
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
export async function fetchDirectory(client,owner,{management=false,includeApplicants=false}={}) {
  if(!owner) throw Error('Sign in to view tenants.');
  const [drafts,agreements,applications]=await Promise.all([
    readAll(client,'lease_drafts',common+',tenant_id,application_id',owner),
    readAll(client,'lease_agreements',common+',tenant_user_id,tenant_phone,property_address',owner),
    readAll(client,'applications','id,landlord_id,tenant_id,property_id,applicant_name,applicant_email,applicant_phone,status,created_at,monthly_income,landlord_notes',owner)
  ]);
  const model=buildDirectory({owner,drafts,agreements,applications,includeApplicants});
  if(includeApplicants){
    const [monthly,repairs,balances]=await Promise.allSettled([
      readAll(client,'rb_tenant_monthly_rent','id,landlord_id,tenant_id,property_id,lease_source,lease_id,rent_month,due_date,rent_due,received',owner),
      readAll(client,'rb_landlord_upkeep','id,landlord_id,property_id,kind,title,status,due_date',owner),
      readAll(client,'rb_unpaid_rent_balances','id,landlord_id,source,lease_id,due_date,rent_due,received,balance',owner)
    ]);
    model.monthly=monthly.status==='fulfilled'?monthly.value:null;model.repairs=repairs.status==='fulfilled'?repairs.value:null;model.balances=balances.status==='fulfilled'?balances.value:null;
  }
  if(management){
    try{const events=await readAll(client,'rb_tenant_management_events','id,landlord_id,lease_source,lease_id,tenant_id,action,state,effective_date,details,confirmed,created_at',owner);applyTenantManagement(model,events,todayLocal());model.managementReady=true;}
    catch{model.managementReady=false;}
  }
  return model;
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
export function renderDirectory(root,model,{propertyLabel,propertyShortLabel,openProperty,openLease,money,management,monthlyRent}) {
  root.replaceChildren();
  if(!model.groups.length){root.append(el('p','No tenants or rental applications to display.'));return;}
  if(management&&!model.managementReady)root.append(el('p','Tenant management history is unavailable. Refresh to retry; signed leases remain accessible.','notice'));
  if(propertyShortLabel)renderTenantTable(root,model,{propertyShortLabel,openProperty,money});
  const archived=el('details');archived.dataset.rbArchivedTenants='true';
  const archivedGroups=model.groups.filter(g=>g.archived);
  archived.append(el('summary','Archived tenants ('+archivedGroups.length+')'));
  for(const g of model.groups){
    const current=g.leases[0],app=g.applications?.[0],card=el('details',undefined,'item');
    card.id='tenant-record-'+g.key;card.tabIndex=-1;
    card.append(el('summary',(current?.name||app?.applicant_name||'Unnamed applicant')+' · Details'),el('p',g.tenantId?'Account ID: '+g.tenantId:'No linked account — verify identity.','muted'));
    if(!g.leases.length)card.append(el('p','Applicant — no fully signed lease.','application-status'));
    const contact=el('dl',undefined,'details');
    field(contact,'Email',g.leases.find(l=>l.email)?.email||app?.applicant_email);
    field(contact,'Phone',g.leases.find(l=>l.phone)?.phone||app?.applicant_phone);
    card.append(contact);
    if(management&&model.managementReady&&g.leases.length)mountTenantActions(card,g,{...management,propertyLabel});
    if(g.applications?.length){
      const section=el('details');
      section.append(el('summary','Rental applications ('+g.applications.length+')'));
      for(const application of g.applications){
        const item=el('div',undefined,'item');
        item.append(el('strong',propertyLabel(application.property_id)||'Property unavailable'),el('p',String(application.status||'Status unavailable')+' · '+String(application.created_at||'').slice(0,10),'muted'));
        field(item,'Self-reported monthly income',application.monthly_income==null?'Not provided':money(application.monthly_income));
        field(item,'Landlord notes',application.landlord_notes);
        section.append(item);
      }
      card.append(section);
    }
    if(monthlyRent)mountMonthlyRent(card,g,model,{...monthlyRent,propertyShortLabel,money});
    if(g.leases.length)card.append(el('h4','Signed leases'));
    for(const l of g.leases){
      const item=el('div',undefined,'item'),d=el('dl',undefined,'details');
      item.append(el('strong',l.propertyAddress||propertyLabel(l.propertyId)||'Property unavailable'),el('p',l.period,'application-status'));
      field(d,'Lease start',l.start||'Not recorded');field(d,'Original signed lease end',l.end||'Not recorded');
      if(l.recordedEnd)field(d,l.recordedEndAction==='extend'?'Recorded extension end':'Recorded termination date',l.recordedEnd);
      field(d,'Monthly rent',money(l.rent));field(d,'Security deposit',money(l.deposit));field(d,'Signed on',String(l.signedAt||'').slice(0,10));
      item.append(d,button('View signed lease / download',()=>openLease(l)));
      card.append(item);
    }
    (g.archived?archived:root).append(card);
  }
  if(archivedGroups.length){if(archivedGroups.length===model.groups.length)root.append(el('p','No tenants in the active directory.'));root.append(archived);}
}
export function renderPropertyTenant(root,model,propertyId,openTenant) {
  root.replaceChildren();
  const list=model.byProperty.get(propertyId)||[];
  const current=list.filter(l=>!['Lease ended — review occupancy','Cancelled — review occupancy'].includes(l.period));
  if(!current.length){
    root.append(el('p',model.pending.has(propertyId)?'Lease pending — awaiting signatures':list.length?'Prior signed lease — confirm availability':'No fully signed tenant lease on record','muted'));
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
