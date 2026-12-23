import {inlineDeletion} from './record-cleanup.js?v=delete-all2';
import {managementPayload} from './tenant-management.js?v=1';

const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined&&text!==null)e.textContent=String(text);if(cls)e.className=cls;return e;};
const B=(text,fn,cls='secondary')=>{const b=E('button',text,cls);b.type='button';b.onclick=fn;return b;};
const L=(text,input)=>{const e=E('label',text);e.append(input);return e;};
const key=l=>l.source+':'+l.id;
const archiveKey=l=>l.lease_source+':'+l.lease_id;
export const unsigned=l=>l.source==='draft'&&l.status==='draft'&&!l.landlord_signed_at&&!l.tenant_signed_at&&!l.landlord_signature&&!l.tenant_signature&&!l.sent_at;
export const fullySigned=l=>['completed','signed'].includes(l.status)&&!!l.landlord_signed_at&&!!l.tenant_signed_at&&!!String(l.landlord_signature||'').trim()&&!!String(l.tenant_signature||'').trim();
export const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;

async function data(request){const r=await request;if(r.error)throw Error(r.error.message||'Database request failed');return r.data;}
async function readAll(client,table,fields,owner){
 const rows=[];
 for(let offset=0;;offset+=200){
  const page=await data(client.from(table).select(fields).eq('landlord_id',owner).order(table==='rb_lease_archives'?'lease_id':'id').range(offset,offset+199));
  if(!Array.isArray(page))throw Error('Invalid record list');
  rows.push(...page);if(page.length<200)return rows;
 }
}
const common='id,landlord_id,property_id,tenant_name,status,monthly_rent,lease_start,lease_end,landlord_signed_at,tenant_signed_at,landlord_signature,tenant_signature';
async function allLeases(client,owner){
 const [drafts,ny]=await Promise.all([
  readAll(client,'lease_drafts',common+',tenant_id,sent_at',owner),
  readAll(client,'lease_agreements',common+',tenant_user_id,property_address',owner)
 ]);
 return [...drafts.map(x=>({...x,source:'draft'})),...ny.map(x=>({...x,source:'ny'}))].filter(l=>l.landlord_id===owner);
}
async function archives(client,owner){return readAll(client,'rb_lease_archives','landlord_id,lease_source,lease_id,archived_at',owner);}

// Keep archived agreements accessible, including original signature/download actions.
export async function groupArchivedLeases(client,root,source,owner,active){
 try{
  const ids=new Set((await archives(client,owner)).filter(a=>a.lease_source===source).map(a=>a.lease_id));
  if(!active()||!root.isConnected)return;
  const prefix=source==='ny'?'ny-lease-':'linked-lease-';
  const cards=[...root.children].filter(c=>c.id.startsWith(prefix)&&ids.has(c.id.slice(prefix.length)));
  if(!cards.length)return;
  const wrapper=E('details');wrapper.dataset.rbLeaseArchive='true';
  wrapper.append(E('summary','Archived agreements ('+cards.length+')'));
  cards.forEach(c=>wrapper.append(c));root.append(wrapper);
 }catch{/* Missing migration or a failed archive read must never hide agreements. */}
}

export function proposalPayload(l,mode,{effective,start,end,rent,terms,recordedEnd}){
 if(!fullySigned(l))throw Error('Select an agreement signed by both parties.');
 const lease={source:l.source,leaseId:l.id,tenantId:l.source==='ny'?l.tenant_user_id:l.tenant_id,start:l.lease_start,end:l.lease_end,recordedEnd};
 if(mode==='edit')return managementPayload({leases:[lease]},lease,'edit',terms,effective,'draft',false);
 if(mode!=='renew')throw Error('Invalid proposal action.');
 if(!validDate(start)||!validDate(end)||end<=start)throw Error('Choose valid renewal dates, with the end after the start.');
 if([l.lease_end,recordedEnd].filter(Boolean).some(previous=>start<=previous))throw Error('Renewal must start after the existing or recorded lease end.');
 const amount=Number(rent);
 if(String(rent??'').trim()===''||!Number.isFinite(amount)||amount<=0||amount>99999999)throw Error('Enter a valid positive monthly rent.');
 const notes=String(terms||'').trim();
 if(!notes)throw Error('Describe the renewal terms.');
 const body='Renewal proposed for '+start+' through '+end+'\nProposed monthly rent: $'+amount.toFixed(2)+'\n\n'+notes;
 return managementPayload({leases:[lease]},lease,'extend',body,end,'draft',false);
}

function downloadProposal(event,l,property,landlord){
 const body=['RENTBOSS1 — '+(event.action==='extend'?'LEASE RENEWAL / EXTENSION':'LEASE AMENDMENT'),'DRAFT PROPOSAL — NOT SIGNED','Original lease ID: '+l.id,'Landlord: '+landlord,'Tenant: '+(l.tenant_name||'Tenant'),'Property: '+property,'Effective / proposed end date: '+event.effective_date,'',event.details,'','Original signed agreement remains unchanged. Obtain any required signatures separately before treating this proposal as effective.'].join('\n');
 const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));const a=E('a');a.href=url;a.download='rentboss1-lease-proposal-'+event.id+'.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}

export function mountLeaseManagement(client,root,{owner,active,propertyLabel,landlordName,openEditor,openLease,onChanged}){
 root.replaceChildren();
 const bar=E('div',null,'rb-actions'),panel=E('div',null,'item'),status=E('p');
 bar.setAttribute('aria-label','Lease management actions');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const buttons=new Map();let mode=null,version=0,busy=false;
 const alive=()=>root.isConnected&&active();
 const current=v=>alive()&&v===version;
 const property=l=>l.property_address||propertyLabel(l.property_id)||'Property unavailable';
 const label=l=>(l.tenant_name||'Lease')+' · '+property(l)+' · '+(l.status||'unknown')+(l.lease_end?' · Ends '+l.lease_end:'');
 for(const [id,name] of [['delete','Delete'],['archive','Archive'],['edit','Edit'],['renew','Renew']]){
  const b=B(name,()=>{if(!busy&&alive()){mode=id;void load();}},id==='delete'?'danger':'secondary');
  b.setAttribute('aria-pressed','false');buttons.set(id,b);bar.append(b);
 }
 panel.hidden=true;root.append(bar,status,panel);
 function setBusy(value){busy=value;for(const b of buttons.values())b.disabled=value;}
 function card(l){const c=E('article',null,'item');c.append(E('strong',label(l)));return c;}
 async function load(){
  if(!mode||!alive()||busy)return;
  const token=++version,view=mode;setBusy(true);panel.hidden=false;panel.replaceChildren();status.textContent='Loading agreements…';
  for(const [id,b] of buttons)b.setAttribute('aria-pressed',String(id===view));
  try{
   const leases=await allLeases(client,owner);
   if(!current(token))return;
   const archived=await archives(client,owner).then(x=>new Set(x.map(archiveKey))).catch(e=>{if(view==='archive')throw e;return new Set();});
   if(!current(token))return;
   if(view==='delete'){
    panel.append(E('p','Permanently delete eligible unsigned drafts only. Signed, sent and protected agreements cannot be deleted.'));
    const controls=E('div'),list=E('div');panel.append(controls,list);
    const deletion=inlineDeletion(client,controls,'lease_drafts',{label:'lease drafts',canAct:()=>current(token),refresh:async n=>{
     if(!current(token))return;
     status.textContent=n+' unsigned draft(s) permanently deleted.';
     try{await onChanged();}catch{status.textContent+=' Refresh the dashboard to update other sections.';}
    }});
    for(const l of leases){
     const c=card(l);list.append(c);
     if(unsigned(l))deletion.attach(c,l.id,'Select unsigned draft');
     else c.append(E('p','Protected — use Archive instead.','muted'));
    }
    if(!leases.length)list.append(E('p','No lease agreements.'));
    await deletion.loadEligibility();
   }else if(view==='archive'){
    panel.append(E('p','Archive hides a lease from the main landlord list, not the tenant account. It does not end a tenancy or alter a signed agreement.'));
    const activeList=E('div'),archivedList=E('div');panel.append(E('h4','Active lease records'),activeList,E('h4','Archived lease records'),archivedList);
    for(const l of leases){
     const c=card(l),isArchived=archived.has(key(l)),button=B(isArchived?'Restore':'Archive',async()=>{
      if(!current(token)||busy)return;
      if(!confirm(isArchived?'Restore this lease to your main list?':'Archive this lease? The original agreement and tenant access remain unchanged.'))return;
      setBusy(true);button.disabled=true;
      try{
       const filter={landlord_id:owner,lease_source:l.source,lease_id:l.id};
       const result=isArchived?await data(client.from('rb_lease_archives').delete().eq('landlord_id',owner).eq('lease_source',l.source).eq('lease_id',l.id).select('lease_id').single()):await data(client.from('rb_lease_archives').insert(filter).select('lease_id').single());
       if(result?.lease_id!==l.id)throw Error('Database did not confirm the archive change.');
       if(!current(token))return;
       await onChanged();
       setBusy(false);await load();
       if(alive())status.textContent=isArchived?'Lease restored.':'Lease archived. Original agreement preserved.';
      }catch(e){if(current(token))status.textContent='Archive change not confirmed: '+e.message;}
      finally{if(current(token)){setBusy(false);button.disabled=false;}}
     });
     c.append(button,B('View original',()=>{if(current(token))void openLease(l);}));
     (isArchived?archivedList:activeList).append(c);
    }
    if(!activeList.children.length)activeList.append(E('p','No active lease records.'));
    if(!archivedList.children.length)archivedList.append(E('p','No archived lease records.'));
   }else{
    panel.append(E('p',view==='edit'?'Edit unsigned drafts directly. For signed leases, prepare a separate unsigned amendment.':'Prepare a new renewal proposal for an existing signed agreement. Original signed terms do not change.'));
    const events=await readAll(client,'rb_tenant_management_events','id,landlord_id,lease_source,lease_id,action,state,effective_date,details,confirmed,created_at',owner);
    if(!current(token))return;
    const list=E('div');panel.append(list);
    for(const l of leases){
     if(!(view==='edit'&&unsigned(l))&&!fullySigned(l))continue;
     const c=card(l);list.append(c);
     if(view==='edit'&&unsigned(l)){
      c.append(B('Edit unsigned draft',async()=>{if(!current(token)||busy)return;try{await openEditor(l);}catch(e){if(current(token))status.textContent=e.message;}}));continue;
     }
     const form=E('form'),terms=E('textarea'),effective=E('input'),start=E('input'),end=E('input'),rent=E('input');
     terms.required=true;terms.rows=4;terms.maxLength=9500;terms.placeholder='Enter all proposed clauses and changes.';
     effective.type=start.type=end.type='date';effective.required=start.required=end.required=true;
     rent.type='number';rent.min='0.01';rent.max='99999999';rent.step='0.01';rent.required=true;rent.value=l.monthly_rent??'';
     const relevant=events.filter(e=>e.lease_source===l.source&&e.lease_id===l.id);
     const recordedEnd=relevant.filter(e=>e.action==='extend'&&e.state==='recorded'&&e.confirmed).map(e=>e.effective_date).sort().at(-1);
     const toggle=E('details');toggle.append(E('summary',view==='renew'?'Prepare renewal':'Prepare amendment'));
     if(view==='renew')form.append(L('New lease start date',start),L('New lease end date',end),L('Proposed monthly rent ($)',rent));
     else form.append(L('Proposed effective date',effective));
     form.append(L('Proposed terms',terms));
     const submit=E('button','Save unsigned proposal');submit.type='submit';form.append(submit);
     form.onsubmit=async e=>{
      e.preventDefault();if(!current(token)||busy)return;
      setBusy(true);submit.disabled=true;
      try{
       const payload=proposalPayload(l,view,{effective:effective.value,start:start.value,end:end.value,rent:rent.value,terms:terms.value,recordedEnd});
       const saved=await data(client.from('rb_tenant_management_events').insert({...payload,landlord_id:owner}).select('id').single());
       if(!saved?.id)throw Error('Database did not confirm proposal.');
       if(!current(token))return;
       setBusy(false);await load();if(alive())status.textContent='Unsigned proposal saved. It has not been signed or sent.';
      }catch(err){if(current(token))status.textContent='Not saved: '+err.message;}
      finally{if(current(token)){setBusy(false);submit.disabled=false;}}
     };
     toggle.append(form,E('small','Obtain and retain the required signatures separately before treating this proposal as effective.'));
     c.append(toggle,B('View original',()=>{if(current(token))void openLease(l);}));
     const history=relevant.filter(e=>e.action===(view==='renew'?'extend':'edit')).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
     if(history.length){
      const h=E('details');h.append(E('summary','Proposal / change history ('+history.length+')'));
      for(const event of history){
       const entry=E('div',null,'item');entry.append(E('strong',event.state==='draft'?'Unsigned proposal':'Recorded change'),E('p',event.effective_date),E('p',event.details,'rb-pre'));
       if(event.state==='draft')entry.append(B('Download unsigned proposal',()=>{if(current(token))downloadProposal(event,l,property(l),landlordName);}));
       h.append(entry);
      }c.append(h);
     }
    }
    if(!list.children.length)list.append(E('p','No agreements eligible for this action.'));
   }
   if(current(token))status.textContent='';
  }catch(e){if(current(token)){panel.replaceChildren(E('p','Unable to load this action: '+e.message));status.textContent='Refresh to retry. Existing agreements remain unchanged.';}}
  finally{if(current(token))setBusy(false);}
 }
 return {refresh:()=>{if(mode&&!busy)return load();},close:()=>{version++;mode=null;root.replaceChildren();}};
}
