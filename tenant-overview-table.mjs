// Compact landlord-only tenant summary. Amounts are recorded rent, never inferred from test payments.
const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined&&text!==null)e.textContent=String(text);if(cls)e.className=cls;return e;};
const cents=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))||Number(v)<0||!Number.isSafeInteger(Math.round(Number(v)*100))?null:Math.round(Number(v)*100);
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&Number.isFinite(Date.parse(v));
export function summarizeTenant(group,model,today=localDate()){
 const apps=group.applications||[],leases=group.leases||[];
 const properties=[...new Set([...leases.map(x=>x.propertyId),...apps.map(x=>x.property_id)].filter(Boolean))];
 const starts=leases.map(l=>l.start).filter(validDate).sort(),start=starts[0]||null;
 const rows=(model.monthly||[]).filter(r=>group.tenantId&&r.tenant_id===group.tenantId&&leases.some(l=>l.propertyId===r.property_id));
 let received=0,validRows=0,overdue=0;
 const keys=new Set();
 for(const r of rows){
  const key=r.property_id+':'+r.rent_month;if(keys.has(key))continue;keys.add(key);
  const paid=cents(r.received),due=cents(r.rent_due);
  if(paid===null||due===null)continue;
  received+=paid;validRows++;if(validDate(r.due_date)&&r.due_date<today&&due>paid)overdue+=due-paid;
 }
 const snapshot=(model.balances||[]).filter(r=>leases.some(l=>l.leaseId===r.lease_id&&l.source===r.source)).some(r=>validDate(r.due_date)&&r.due_date<today&&cents(r.balance)>0&&cents(r.rent_due)!==null&&cents(r.received)!==null&&cents(r.balance)===Math.max(0,cents(r.rent_due)-cents(r.received))&&!rows.some(v=>v.due_date===r.due_date&&v.lease_id===r.lease_id));
 const repairCount=model.repairs===null||model.repairs===undefined?null:(model.repairs||[]).filter(r=>r.kind==='repair'&&properties.includes(r.property_id)).length;
 const active=leases.filter(l=>l.period==='Active signed lease'||l.period?.startsWith('Extension recorded')||l.period?.startsWith('End recorded'));
 const occupancy=active.length?'Current signed lease':leases.some(l=>l.period==='Reserved')?'Reserved':leases.length?'Past / review occupancy':'Applicant only';
 const status=[...new Set(apps.map(a=>a.status).filter(Boolean))].join(', ');
 const tenure=start&&start<=today?Math.max(0,Math.floor((Date.parse(today)-Date.parse(start))/86400000)):null;
 const rents=(active.length?active:leases).filter(l=>cents(l.rent)!==null).map(l=>({propertyId:l.propertyId,rent:l.rent}));
 return {apps,leases,properties,start,tenure,occupancy,status,received:validRows?received/100:null,overdue:overdue/100,snapshot,repairCount,rents,rows,ledgerAvailable:Array.isArray(model.monthly)};
}
function reveal(root,key){
 const target=[...root.querySelectorAll('details[id]')].find(x=>x.id==='tenant-record-'+key);
 if(target){target.open=true;const archive=target.closest('details[data-rb-archived-tenants]');if(archive)archive.open=true;target.focus({preventScroll:true});target.scrollIntoView({behavior:'smooth',block:'start'});}
}
export function renderTenantTable(root,model,{propertyShortLabel,openProperty,money}){
 const style=E('style');style.textContent='.rb-tenant-table-wrap{overflow-x:auto;margin:12px 0 20px}.rb-tenant-table{border-collapse:collapse;width:100%;font-size:14px}.rb-tenant-table th,.rb-tenant-table td{padding:9px 12px;border-bottom:1px solid #d1ded8;vertical-align:top;text-align:left}.rb-tenant-table th{background:#124e40;color:white;white-space:nowrap}.rb-tenant-table a,.rb-tenant-table button.link{color:#12534b;text-decoration:underline}.rb-rent-overdue{color:#a11122;font-weight:750}.rb-tenant-table td:first-child{min-width:130px}.rb-tenant-table td{min-width:100px}.rb-tenant-table td:last-child{min-width:150px}.rb-tenant-table small{display:block;margin-top:4px}.rb-monthly-rent-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}.rb-monthly-rent-form label{display:grid;gap:4px}.rb-monthly-rent-form input,.rb-monthly-rent-form select{min-width:0;width:100%;box-sizing:border-box}';
 const wrap=E('div',undefined,'rb-tenant-table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','Scrollable tenant overview');
 const table=E('table',undefined,'rb-tenant-table'),head=E('thead'),hr=E('tr'),body=E('tbody');
 for(const text of ['Tenant','Phone','Email','Status','Rent start','Apartment','Monthly rent','Total recorded paid','Overdue']){const th=E('th',text);th.scope='col';hr.append(th);}head.append(hr);table.append(head,body);
 for(const g of model.groups){
  const s=summarizeTenant(g,model),app=s.apps[0],lease=s.leases[0],tr=E('tr'),who=E('td'),link=E('a',lease?.name||app?.applicant_name||'Unnamed applicant');
  link.href='#tenantSection';link.onclick=e=>{e.preventDefault();reveal(root,g.key);};who.append(link);if(g.archived)who.append(E('small','Archived'));
  const property=E('td');for(const id of s.properties){const a=E('a',propertyShortLabel(id));a.href='#propertySection';a.onclick=e=>{e.preventDefault();openProperty?.(id);};property.append(a,E('br'));}if(!s.properties.length)property.textContent='—';
  const status=E('td',s.occupancy);if(s.status)status.append(E('small','Application: '+s.status));
  const started=E('td',s.start||'—');if(s.tenure!==null&&s.occupancy==='Current signed lease')started.append(E('small',s.tenure+' days since lease start'));
  const rents=E('td');if(s.rents.length)for(const r of s.rents)rents.append(E('div',money(r.rent)+(s.rents.length>1?' · '+propertyShortLabel(r.propertyId):'')));else rents.textContent='—';
  const total=E('td',s.received!==null?money(s.received):s.ledgerAvailable?'No monthly records':'Unavailable');
  const overdue=E('td',s.overdue>0?money(s.overdue)+' past due':s.snapshot?'Recorded past-due balance':s.rows.length?'No recorded overdue balance':'Not verified',s.overdue>0||s.snapshot?'rb-rent-overdue':undefined);
  if(s.snapshot&&s.overdue>0)overdue.append(E('small','Additional balance recorded; review before combining.'));
  tr.append(who,E('td',s.leases.find(x=>x.phone)?.phone||app?.applicant_phone||'—'),E('td',s.leases.find(x=>x.email)?.email||app?.applicant_email||'—'),status,started,property,rents,total,overdue);body.append(tr);
 }
 wrap.append(table);root.append(style,wrap,E('p','Totals are from verified monthly rent records only. A red overdue label requires a recorded past-due balance. No real payments are initiated.'));
}
export function mountMonthlyRent(host,group,model,{client,owner,active,refresh,propertyShortLabel,money}){
 const s=summarizeTenant(group,model),details=E('details');details.append(E('summary','Rent payment history & screening details'));
 const income=s.apps.find(a=>a.monthly_income!==null&&a.monthly_income!==undefined);
 details.append(E('p','Self-reported monthly income: '+(income?money(income.monthly_income):'Not provided')),E('p','Credit score: not recorded in the tenant directory. Review authorized screening records.'),E('p','References: no reference fields connected.'),E('p','Repairs for linked properties: '+(s.repairCount===null?'Unavailable':s.repairCount)+' · Costs not recorded in repair log.'));
 const notes=s.apps.map(a=>a.landlord_notes).filter(Boolean);for(const note of notes)details.append(E('p','Application note: '+note));
 if(!s.ledgerAvailable){details.append(E('p','Monthly rent history is not available. No totals were calculated.'));host.append(details);return;}
 if(s.rows.length)for(const r of [...s.rows].sort((a,b)=>String(b.rent_month).localeCompare(String(a.rent_month))))details.append(E('p',[r.rent_month,propertyShortLabel(r.property_id),'Due '+money(r.rent_due),'Received '+money(r.received)].join(' · ')));
 else details.append(E('p','No monthly payment records saved yet.'));
 const eligible=s.leases.filter(l=>l.tenantId===group.tenantId&&l.propertyId&&l.tenantId);
 if(!eligible.length){host.append(details);return;}
 const form=E('form',undefined,'rb-monthly-rent-form'),selector=E('select'),month=E('input'),dueDate=E('input'),due=E('input'),received=E('input'),status=E('p');status.role='status';
 for(const [i,l] of eligible.entries()){const o=E('option',propertyShortLabel(l.propertyId)+' · '+(l.start||'Signed lease'));o.value=String(i);selector.append(o);}
 month.type='month';month.required=true;month.value=localDate().slice(0,7);dueDate.type='date';dueDate.required=true;
 for(const i of [due,received]){i.type='number';i.min='0';i.max='1000000';i.step='0.01';i.required=true;}
 function field(label,input){const f=E('label',label);f.append(input);form.append(f);}
 field('Signed lease',selector);field('Rent month',month);field('Due date',dueDate);field('Rent due ($)',due);field('Total received this month ($)',received);
 const save=E('button','Save recorded monthly rent');save.type='submit';form.append(save,status);
 function fill(){const l=eligible[Number(selector.value)||0],r=s.rows.find(x=>x.property_id===l.propertyId&&x.rent_month===month.value+'-01');dueDate.value=r?.due_date||'';due.value=r?.rent_due??l.rent??'';received.value=r?.received??'';}
 selector.onchange=fill;month.onchange=fill;fill();
 form.onsubmit=async e=>{e.preventDefault();if(!active())return;const l=eligible[Number(selector.value)||0],d=cents(due.value),p=cents(received.value);if(!l||!validDate(month.value+'-01')||!validDate(dueDate.value)||d===null||p===null)return;
  save.disabled=true;status.textContent='Saving…';try{const payload={landlord_id:owner,tenant_id:group.tenantId,property_id:l.propertyId,lease_source:l.source,lease_id:l.leaseId,rent_month:month.value+'-01',due_date:dueDate.value,rent_due:d/100,received:p/100};
   const {data,error}=await client.from('rb_tenant_monthly_rent').upsert(payload,{onConflict:'landlord_id,tenant_id,property_id,rent_month'}).select('id').single();if(error||!data?.id)throw Error('Could not verify the saved record.');if(active())await refresh();
  }catch{if(active())status.textContent='Could not save monthly rent. Review permissions and retry.';}finally{save.disabled=false;}
 };
 details.append(E('p','Enter the verified amount received for the entire month, including partial payments. Saving the same apartment/month updates that month rather than counting it twice.'),form);host.append(details);
}
