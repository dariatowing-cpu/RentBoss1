// Landlord tenant management; original signed leases remain immutable.
export function applyTenantManagement(model,events,today){
 const byLease=new Map();
 for(const group of model.groups){
   group.events=[];group.archived=false;
   for(const lease of group.leases)byLease.set(lease.source+':'+lease.leaseId,{group,lease});
 }
 for(const event of [...events].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||String(a.id).localeCompare(String(b.id)))){
   const found=byLease.get(event.lease_source+':'+event.lease_id);
   if(!found)continue;
   const {group,lease}=found;
   if((event.tenant_id||null)!==(lease.tenantId||null))continue;
   group.events.push(event);
   if(event.state!=='recorded')continue;
   if(event.action==='archive'||event.action==='restore')group.archived=event.action==='archive';
   if(['end','extend'].includes(event.action)&&event.confirmed&&/^\d{4}-\d{2}-\d{2}$/.test(event.effective_date||'')){
     lease.recordedEnd=event.effective_date;
     lease.recordedEndAction=event.action;
     if(lease.period==='Cancelled — review occupancy')continue;
     lease.period=event.effective_date<today?'Lease ended — review occupancy':lease.start&&lease.start>today?'Reserved':event.action==='end'?'End recorded for '+event.effective_date:'Extension recorded — verify occupancy';
   }
 }
 return model;
}

export function managementPayload(group,lease,mode,body,date,state,confirmed,reference){
 if(!group.leases.includes(lease))throw Error('Select a lease from this tenant.');
 const details=String(body||'').trim(),ref=String(reference||'').trim();
 const base={lease_source:lease.source,lease_id:lease.leaseId,tenant_id:lease.tenantId||null,action:mode};
 if(['archive','restore'].includes(mode))return {...base,state:'recorded',effective_date:null,details:mode==='archive'?'Removed from active landlord tenant list. Account, tenancy and signed agreements retained.':'Restored to active landlord tenant list.',confirmed:false};
 if(!details||details.length>10000)throw Error('Enter details (up to 10,000 characters).');
 if(mode==='comment')return {...base,state:'recorded',effective_date:null,details,confirmed:false};
 if(!['end','extend','edit'].includes(mode)||!['draft','recorded'].includes(state))throw Error('Invalid action.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('Choose a valid date.');
 if(lease.start&&date<lease.start)throw Error('The date cannot be before the lease starts.');
 if(mode==='extend'&&[lease.end,lease.recordedEnd].filter(Boolean).some(end=>date<=end))throw Error('Choose a date later than the existing lease end.');
 if(mode==='end'&&state!=='recorded')throw Error('Only a confirmed lawful end may be recorded.');
 if(state==='recorded'&&(!confirmed||!ref||ref.length>1000))throw Error('Confirm the change and enter a reference to the retained signed agreement or lawful end.');
 return {...base,state,effective_date:date,details:state==='recorded'?details+'\n\nAgreement / evidence reference: '+ref:details,confirmed:state==='recorded'};
}

export function mountTenantActions(card,group,{propertyLabel,landlordName,saveEvent,active=()=>true,refresh=()=>{}}){
 const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined&&text!==null)e.textContent=String(text);if(cls)e.className=cls;return e;};
 const B=(label,fn,cls)=>{const b=E('button',label,cls);b.type='button';b.addEventListener('click',fn);return b;};
 const L=(label,input)=>{const l=E('label',label);l.append(input);return l;};
 const names={end:'End lease',extend:'Extend lease',archive:'Delete Tenant',restore:'Restore Tenant',edit:'Edit lease',comment:'Comments'};
 const root=E('section',null,'rb-tenant-management');root.setAttribute('aria-label','Tenant management');
 const bar=E('div',null,'rb-actions'),panel=E('div',null,'rb-compose'),status=E('p'),history=E('details');
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.hidden=true;
 const buttons=new Map();let busy=false,mode=null,chosen=group.leases[0];
 const isActive=()=>active()&&root.isConnected;
 function selection(){
   const s=E('select');for(const l of group.leases){
     const o=E('option',(l.propertyAddress||propertyLabel(l.propertyId)||'Property')+' · '+(l.start||'No start date')+' · '+(l.recordedEnd||l.end||'No end date'));
     o.value=l.source+':'+l.leaseId;s.append(o);
   }
   s.value=chosen.source+':'+chosen.leaseId;
   s.addEventListener('change',()=>{chosen=group.leases.find(l=>l.source+':'+l.leaseId===s.value)||group.leases[0];});
   return s;
 }
 function download(event){
   const l=group.leases.find(x=>x.source===event.lease_source&&x.leaseId===event.lease_id);
   if(!l||!isActive())return;
   const text=['RENTBOSS1 — '+(event.action==='extend'?'LEASE EXTENSION':'LEASE AMENDMENT'),event.state==='draft'?'DRAFT PROPOSAL — NOT SIGNED':'LANDLORD RECORD — NOT A SIGNED COPY','Original lease ID: '+l.leaseId,'Landlord: '+(landlordName||'Landlord'),'Tenant: '+l.name,'Property: '+(l.propertyAddress||propertyLabel(l.propertyId)||'Property'),'Original lease start: '+(l.start||'Not recorded'),'Original lease end: '+(l.end||'Not recorded'),(event.action==='extend'?'Proposed / recorded new end date: ':'Effective date: ')+event.effective_date,'',event.details,'','The original signed lease remains unchanged. Obtain and retain any required signatures separately.'].join('\n');
   const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=E('a');a.href=url;a.download='rentboss1-'+event.action+'-'+event.id+'.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 }
 function setBusy(value){busy=value;for(const c of [...bar.querySelectorAll('button'),...panel.querySelectorAll('button,input,textarea,select')])c.disabled=value;}
 async function persist(payload,message){
   if(busy||!isActive())return;
   setBusy(true);status.textContent='Saving…';
   try{await saveEvent(payload);status.textContent=message;
     if(isActive()){try{await refresh(payload.action==='archive'?null:group.key,message);}catch{status.textContent=message+' Refresh tenants to see the updated record.';}}
   }catch(e){if(isActive())status.textContent='Not saved: '+(e.message||'Database error');}
   finally{if(isActive())setBusy(false);}
 }
 function show(next,prefill=null){
   if(busy||!isActive())return;
   mode=next;panel.hidden=false;panel.replaceChildren();status.textContent='';
   for(const [key,btn] of buttons)btn.setAttribute('aria-pressed',String(key===mode));
   panel.append(E('h4',names[mode]));
   if(['archive','restore'].includes(mode)){
     panel.append(E('p',mode==='archive'?'Remove this tenant from your active tenant directory. The account, applications, signed leases, payment records and occupancy are not deleted or ended. Restore from Archived tenants at any time.':'Restore this tenant to your active directory. Existing leases and history are unchanged.'));
     panel.append(B(mode==='archive'?'Confirm removal from directory':'Restore to tenant directory',()=>{
       if(!confirm(mode==='archive'?'Remove this tenant from your active list? Existing leases and tenant access remain unchanged.':'Restore this tenant to your active list?'))return;
       void persist(managementPayload(group,group.leases[0],mode),'Tenant '+(mode==='archive'?'removed from active list.':'restored.'));
     },mode==='archive'?'danger':''));
     return;
   }
   if(prefill)chosen=group.leases.find(l=>l.source===prefill.lease_source&&l.leaseId===prefill.lease_id)||chosen;
   if(mode!=='comment')panel.append(L('Select signed lease',selection()));
   else panel.append(E('p','Private landlord comments. These are not sent to the tenant.'));
   const date=E('input');date.type='date';
   if(mode!=='comment')panel.append(L(mode==='end'?'Actual or lawfully agreed end date':mode==='extend'?'New lease end date':'Amendment effective date',date));
   const body=E('textarea');body.rows=5;body.maxLength=10000;
   body.placeholder=mode==='comment'?'Enter a factual note…':mode==='end'?'Reason and circumstances of the lawful lease end…':mode==='extend'?'Extension terms, including any changed rent or conditions…':'Clauses or terms to change, including rent, dates or conditions…';
   panel.append(L(mode==='comment'?'Comment':mode==='end'?'End-of-lease details':'Proposed terms / changes',body));
   if(prefill){date.value=prefill.effective_date||'';body.value=prefill.details||'';}
   const submit=(state,confirmed=false,reference='')=>{
     try{
       const payload=managementPayload(group,mode==='comment'?group.leases[0]:chosen,mode,body.value,date.value,state,confirmed,reference);
       if(mode!=='comment'&&state==='recorded'&&!confirm('Record this confirmed change? The original lease is not altered and this action does not create a legal notice or electronic signature.'))return;
       void persist(payload,mode==='comment'?'Private comment saved.':state==='draft'?'Draft amendment saved.':'Confirmed change recorded; original signed lease preserved.');
     }catch(e){status.textContent=e.message;}
   };
   if(mode==='comment'){panel.append(B('Save Comment',()=>submit('recorded')));return;}
   if(mode!=='end'){
     panel.append(E('p','Prepare a separate amendment. A draft is not binding or effective. Obtain any required signatures outside this feature before recording it as confirmed.'));
     panel.append(B('Save draft',()=>submit('draft')));
   }else panel.append(E('p','Record an already lawful or mutually agreed lease end. This is not a termination notice, eviction, or change to tenant access.'));
   const reference=E('input');reference.maxLength=1000;reference.placeholder='Reference to retained agreement or lawful end';
   const check=E('input');check.type='checkbox';
   const confirmedLabel=E('label',null,'rb-check');confirmedLabel.append(check,E('span',mode==='end'?'I confirm this is a lawful or mutually agreed end and I have retained the documentation.':'I confirm the required parties agreed to and signed this separate amendment, and I have retained the signed copy.'));
   panel.append(L('Agreement / evidence reference',reference),confirmedLabel,B(mode==='end'?'Record End of Lease':mode==='extend'?'Record Signed Extension':'Record Signed Amendment',()=>submit('recorded',check.checked,reference.value)));
 }
 for(const key of ['end','extend',group.archived?'restore':'archive','edit','comment']){
   const b=B(names[key],()=>show(key),key==='archive'?'danger':'secondary');b.setAttribute('aria-pressed','false');buttons.set(key,b);bar.append(b);
 }
 root.append(bar,panel,status);
 const events=[...(group.events||[])].reverse();history.append(E('summary','Comments & lease change history ('+events.length+')'));
 if(!events.length)history.append(E('p','No tenant management records yet.'));
 for(const event of events){
   const entry=E('article',null,'item');
   const title=event.action==='archive'?'Tenant removed from active list':event.action==='restore'?'Tenant restored':names[event.action]||event.action;
   entry.append(E('strong',title+(event.state==='draft'?' — draft':' — recorded')),E('p',new Date(event.created_at).toLocaleString()+(event.effective_date?' · Date: '+event.effective_date:''),'muted'),E('p',event.details,'rb-pre'));
   if(['extend','edit'].includes(event.action)){
     entry.append(B('Download '+(event.state==='draft'?'draft':'record'),()=>download(event),'secondary'));
     if(event.state==='draft')entry.append(B('Use draft',()=>{show(event.action,event);panel.scrollIntoView({block:'nearest'});},'secondary'));
   }
   history.append(entry);
 }
 root.append(history);card.append(root);return root;
}
