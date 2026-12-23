// RentBoss1 overdue rent reminders. No delivery or credit-reporting API.
import {fetchDirectory} from './tenants-directory.js?v=1';

export const SUBJECT='Important notice — overdue rent';
export const DEFAULT_NOTICE='Dear [Tenant Name],\n\nOur records show that your rent balance of [Outstanding Balance] for [Property] is overdue (oldest due date: [Due Date]). Please arrange payment or contact us within the next three days. If you have already paid or believe the balance is incorrect, please let us know so we can review it.\n\nYour landlord is responsible for the mortgage, utilities, maintenance and other property expenses. We aim to provide a decent place to live, but we are not a social services agency. If you are unable to pay, please contact us to discuss payment options. For housing assistance on Long Island, call 211; Suffolk County temporary housing assistance: (631) 854-9517 (weekdays), or (631) 854-9100 after hours. In New York City, call 311 for Homebase or the Coalition for the Homeless at 1-888-358-2384.\n\nAny future credit reporting must be separately authorized and legally permitted. This notice does not report your rent to a credit bureau and is not an eviction notice or statutory rent demand.\n\nThank you for your cooperation.\n\nSincerely,\n[Landlord Name]\n[Landlord Contact]\nRentBoss1.com';
const required=['Tenant Name','Outstanding Balance','Property','Due Date','Landlord Name'];
export const money=v=>Number(v).toLocaleString('en-US',{style:'currency',currency:'USD'});
export function nyDate(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function isOverdue(row,today=nyDate()){
 return !!row && /^\d{4}-\d{2}-\d{2}$/.test(row.due_date) && row.due_date<today && Number(row.balance)>0;
}
export function countdown(confirmed,now=Date.now()){
 const ms=new Date(confirmed).getTime()+72*3600000-now;
 if(!Number.isFinite(ms))return 'Deadline unavailable';
 if(ms<=0)return '3-day follow-up window ended';
 const hours=Math.ceil(ms/3600000);
 return Math.floor(hours/24)+'d '+hours%24+'h remaining';
}
export function buildNotice(template,tenant,balance,landlord){
 if(!required.every(k=>template.includes('['+k+']')))throw Error('Keep the required tenant, balance, property, due date and landlord placeholders.');
 const fields={'Tenant Name':tenant.name,'Outstanding Balance':money(balance.balance),'Property':tenant.property,'Due Date':balance.due_date,'Landlord Name':landlord.name,'Landlord Contact':landlord.contact||''};
 let message=template.replace(/\[([^\]]+)\]/g,(_,key)=>Object.hasOwn(fields,key)?fields[key]:'['+key+']');
 if(/\[[^\]]+\]/.test(message))throw Error('Resolve all placeholders before preparing a notice.');
 if(!/not (an? )?(eviction notice|statutory rent demand)/i.test(message))message+='\n\nThis is an informal payment reminder, not an eviction notice or statutory rent demand.';
 if(!message.trim()||message.length>4000)throw Error('Keep the filled message between 1 and 4,000 characters.');
 return message;
}
export function composer(channel,recipient,message,ua=''){
 if(channel==='email'){
  if(!/^[^\s@,;?&#\r\n]+@[^\s@,;?&#\r\n]+\.[^\s@,;?&#\r\n]+$/.test(recipient))throw Error('A valid single email address is required.');
  return 'mailto:'+encodeURIComponent(recipient)+'?subject='+encodeURIComponent(SUBJECT)+'&body='+encodeURIComponent(message);
 }
 if(channel!=='sms')throw Error('Unsupported channel.');
 const phone=String(recipient).replace(/[\s().-]/g,'');
 if(!/^\+?\d{7,15}$/.test(phone))throw Error('A valid single phone number is required.');
 return 'sms:'+phone+(/iPhone|iPad|iPod/i.test(ua)?'&':'?')+'body='+encodeURIComponent(message);
}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,cb)=>{const n=el('button',text);n.type='button';n.onclick=cb;return n};
const field=(title,input)=>{const label=el('label',title);label.append(input);return label};
const isbn=(v)=>Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=9999999999.99;
const key=t=>t.source+':'+t.leaseId;
async function all(client,table,owner){
 const rows=[];for(let i=0;;i+=200){const {data,error}=await client.from(table).select('*').eq('landlord_id',owner).order('id').range(i,i+199);if(error)throw Error(error.message);rows.push(...data);if(data.length<200)return rows;}
}
const request=async p=>{const {data,error}=await p;if(error)throw Error(error.message);return data};
export function roster(directory,tenancies,properties){
 const labels=new Map(properties.map(p=>[p.id,[p.property_name,p.address,p.unit_number].filter(Boolean).join(' · ')]));
 const entries=[],seen=new Set(),known=new Set();
 for(const group of directory.groups){
  for(const l of group.leases){
   const identity=group.key+':'+(l.propertyId||l.leaseId);
   if(seen.has(identity))continue;seen.add(identity);
   if(l.tenantId)known.add(l.tenantId+':'+l.propertyId);
   entries.push({...l,property:labels.get(l.propertyId)||l.propertyAddress||'Property not recorded'});
  }
 }
 for(const t of tenancies){
  if(known.has(t.id+':'+t.property_id))continue;
  entries.push({source:'tenancy',leaseId:t.id,name:t.full_name||'Unnamed tenant',email:t.email||'',phone:t.phone||'',rent:t.monthly_rent,propertyId:t.property_id,property:labels.get(t.property_id)||'Property not recorded',period:t.status||'Tenant record'});
 }
 return entries;
}
export async function mountUnpaidRent(client,root,{owner,landlord,properties,active}){
 const valid=()=>active()&&root.isConnected;
 const start=el('p','Loading tenant rent balances…');root.replaceChildren(start);
 let directory,tenancies,balances,notices;
 try{[directory,tenancies,balances,notices]=await Promise.all([fetchDirectory(client,owner),all(client,'tenants',owner),all(client,'rb_unpaid_rent_balances',owner),all(client,'rb_unpaid_rent_notices',owner)]);}
 catch(e){if(valid())start.textContent='Unable to load unpaid rent: '+e.message;return ()=>{};}
 if(!valid())return ()=>{};
 const tenants=roster(directory,tenancies,properties);
 const balanceMap=new Map(balances.map(b=>[b.source+':'+b.lease_id,b]));
 const selected=new Set(), cards=el('div'), status=el('p'), selection=el('p'), queue=el('div'), history=el('div'), editor=el('textarea'), allBox=el('input');
 status.setAttribute('role','status');editor.rows=12;editor.maxLength=3500;
 const templateKey='rb-unpaid-template:'+owner;
 try{editor.value=localStorage.getItem(templateKey)||DEFAULT_NOTICE;}catch{editor.value=DEFAULT_NOTICE;}
 const saveTemplate=btn('Save notice template',()=>{try{localStorage.setItem(templateKey,editor.value);status.textContent='Template saved on this browser.';}catch{status.textContent='This browser cannot save templates.';}});
 const reset=btn('Reset template',()=>{editor.value=DEFAULT_NOTICE;status.textContent='Default template restored.';});
 allBox.type='checkbox';
 const prepare=btn('Prepare selected warnings',()=>prepareQueue());
 const listBox=new Map();
 function sync(){
  const eligible=tenants.filter(t=>isOverdue(balanceMap.get(key(t))));
  for(const t of tenants){const b=listBox.get(key(t));if(b){b.disabled=!isOverdue(balanceMap.get(key(t)));if(b.disabled)selected.delete(key(t));b.checked=selected.has(key(t));}}
  allBox.disabled=!eligible.length;allBox.checked=eligible.length>0&&eligible.every(t=>selected.has(key(t)));allBox.indeterminate=selected.size>0&&!allBox.checked;
  prepare.disabled=!selected.size;selection.textContent=selected.size+' selected · '+money(tenants.filter(t=>selected.has(key(t))).reduce((sum,t)=>sum+Number(balanceMap.get(key(t)).balance),0))+' outstanding';
 }
 allBox.onchange=()=>{selected.clear();if(allBox.checked)for(const t of tenants)if(isOverdue(balanceMap.get(key(t))))selected.add(key(t));sync();};
 function renderHistory(){
  history.replaceChildren();
  const ordered=[...notices].sort((a,b)=>String(b.confirmed_at).localeCompare(String(a.confirmed_at)));
  if(!ordered.length){history.append(el('p','No confirmed notices yet.'));return;}
  for(const n of ordered){
   const card=el('article',undefined,'item'),current=[...balanceMap.values()].find(b=>b.id===n.balance_id);
   card.append(el('strong',n.tenant_name+' · '+money(n.amount)),el('p',n.channel.toUpperCase()+' · '+n.recipient+' · landlord confirmed sent '+new Date(n.confirmed_at).toLocaleString()));
   card.append(el('p',current&&Number(current.balance)===0?'Current balance cleared':countdown(n.confirmed_at)));
   const details=el('details');details.append(el('summary','View notice'),el('pre',n.message));card.append(details);history.append(card);
  }
 }
 function renderCards(){
  cards.replaceChildren();listBox.clear();
  if(!tenants.length){cards.append(el('p','No linked tenants yet. Fully signed leases or existing tenant records will appear here.'));sync();return;}
  for(const t of tenants){
   const id=key(t),b=balanceMap.get(id),card=el('article',undefined,'item'),box=el('input');
   box.type='checkbox';box.setAttribute('aria-label','Select '+t.name);listBox.set(id,box);
   box.onchange=()=>{box.checked?selected.add(id):selected.delete(id);sync();};
   const name=el('label');name.append(box,el('strong',t.name+' · '+t.property));
   card.append(name,el('p',t.period+' · Monthly rent '+money(t.rent||0),'muted'),el('p',t.email||'No email recorded'),el('p',t.phone||'No phone recorded'));
   const amount=el('p',b?(isOverdue(b)?'Overdue: ':'Recorded balance: ')+money(b.balance):'Balance not verified');
   const due=el('input'),owed=el('input'),paid=el('input'),verify=el('input');
   due.type='date';due.value=b?.due_date||'';
   for(const input of [owed,paid])Object.assign(input,{type:'number',min:'0',max:'9999999999.99',step:'0.01',required:true,inputMode:'decimal'});
   owed.value=b?.rent_due??(Number(t.rent)>0?t.rent:'');paid.value=b?.received??'';
   verify.type='checkbox';
   const save=btn('Save verified balance',async()=>{
    if(!valid())return;
    if(!verify.checked||!due.value||owed.value===''||paid.value===''||!isbn(owed.value)||!isbn(paid.value)){status.textContent='Enter the actual due date, total rent due, payments received, and confirm the figures.';return;}
    save.disabled=true;
    try{
     const values={due_date:due.value,rent_due:Number(owed.value),received:Number(paid.value)};
     const current=balanceMap.get(id);
     const record=await request((current?client.from('rb_unpaid_rent_balances').update(values).eq('id',current.id):client.from('rb_unpaid_rent_balances').insert({...values,source:t.source,lease_id:t.leaseId})).select().single());
     if(!valid())return;balanceMap.set(id,record);selected.delete(id);queue.replaceChildren();renderCards();renderHistory();status.textContent='Verified tenant balance saved.';
    }catch(e){if(valid())status.textContent='Could not save balance: '+e.message;}finally{save.disabled=false;}
   });
   const individual=btn('Prepare warning',()=>{selected.clear();selected.add(id);sync();prepareQueue();});
   individual.disabled=!isOverdue(b);
   const financial=el('details');financial.append(el('summary',b?'Update verified balance':'Verify balance'),field('Oldest unpaid rent due date',due),field('Total rent due for unpaid period ($)',owed),field('Payments or credits already received ($)',paid),field('I checked the lease, payments and credits; this amount is accurate.',verify),save);
   if(t.propertyId&&tenants.filter(x=>x.propertyId===t.propertyId).length===1){
    financial.append(btn('Use saved property ledger totals for due month',()=>{
     if(!due.value){status.textContent='Enter the actual rent due date first.';return;}
     try{
      const [year,month]=due.value.split('-');
      const pair=JSON.parse(localStorage.getItem(['rb-rent-v1',owner,year,t.propertyId,Number(month)-1].join(':')));
      if(!Array.isArray(pair)||pair.length!==2||!pair.every(n=>Number.isSafeInteger(n)&&n>=0))throw Error();
      owed.value=pair[0]/100;paid.value=pair[1]/100;verify.checked=false;
      status.textContent='Property totals loaded as a suggestion. Confirm they apply to this tenant and this unpaid period before saving.';
     }catch{status.textContent='No valid saved property totals for that month on this browser.';}
    }));
   }
   card.append(amount,financial,individual);cards.append(card);
  }sync();
 }
 function prepareQueue(){
  if(!valid())return;
  queue.replaceChildren();
  const targets=tenants.filter(t=>selected.has(key(t))&&isOverdue(balanceMap.get(key(t))));
  if(!targets.length)return;
  if(!confirm('Confirm each selected balance is still accurate, all credits have been applied, and you will verify each recipient before sending. Prepare '+targets.length+' separate reminder(s)?'))return;
  queue.append(el('h3','Review individual warnings'),el('p','Open the email or SMS composer for each tenant, send it yourself, then record the notice. No message is sent automatically.'));
  for(const t of targets){
   const b=balanceMap.get(key(t)),card=el('article',undefined,'item'),preview=el('textarea'),note=el('p'),actions=el('div');
   preview.rows=8;preview.readOnly=true;
   let message;try{message=buildNotice(editor.value,t,b,landlord);}catch(e){status.textContent=e.message;queue.replaceChildren();return;}
   preview.value=message;card.append(el('h4',t.name+' · '+money(b.balance)),preview,actions,note);
   let attempt=null;
   const record=btn('Confirm sent and save history',async()=>{
    if(!valid()||!attempt)return;
    if(!confirm('Did you actually send this exact message to this tenant using your email or SMS app?'))return;
    record.disabled=true;
    try{
     const row=await request(client.from('rb_unpaid_rent_notices').insert({balance_id:b.id,channel:attempt.channel,tenant_name:t.name,recipient:attempt.recipient,amount:Number(b.balance),due_date:b.due_date,message,request_id:attempt.id}).select().single());
     if(!valid())return;notices.push(row);selected.delete(key(t));sync();renderHistory();card.replaceChildren(el('strong','Recorded as sent by landlord · '+t.name),el('p','Three-day follow-up window started.'));status.textContent='Notice recorded. Delivery is not independently verified.';
    }catch(e){if(valid())note.textContent='History could not be saved: '+e.message;record.disabled=false;}
   });record.disabled=true;
   for(const [channel,recipient,label] of [['email',t.email,'Open email'],['sms',t.phone,'Open SMS']]){
    let href;try{href=composer(channel,recipient,message,navigator.userAgent);}catch{actions.append(el('p',label+' unavailable — check tenant contact.'));continue;}
    const link=el('a',label,'button');link.href=href;
    link.onclick=e=>{
     if(!valid()||!isOverdue(balanceMap.get(key(t)))||balanceMap.get(key(t))!==b){e.preventDefault();note.textContent='Balance changed. Prepare the warning again.';return;}
     if(!confirm('Open '+channel+' to '+recipient+'? Confirm the recipient before sending.')){e.preventDefault();return;}
     attempt={channel,recipient,id:crypto.randomUUID()};record.disabled=false;note.textContent='Composer requested. Return here only after sending to record the warning.';
    };actions.append(link,' ');
   }
   card.append(record);queue.append(card);
  }
 }
 root.replaceChildren(el('p','Record accurate tenant-specific balances; a signed lease or missing payment record alone does not establish that rent is late.'),el('p','Informal reminders only. New York generally requires a separate certified-mail 5-day late notice and a properly served 14-day rent demand before nonpayment proceedings. No automatic credit reporting.','notice'),status,field('Check all tenants with verified overdue balances',allBox),selection,prepare,cards,el('h3','Editable warning template'),field('Notice text (keep the bracketed fields)',editor),saveTemplate,reset,queue,el('h3','Notice history and three-day follow-up'),history);
 renderCards();renderHistory();
 const timer=setInterval(()=>{if(valid())renderHistory();else clearInterval(timer);},60000);
 return ()=>clearInterval(timer);
}
