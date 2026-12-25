import {fetchDirectory} from './tenants-directory.js?v=management1';
import {roster} from './unpaid-rent.js?v=1';

export const csvCell=value=>{let s=String(value??'');if(/^[\s\u0000-\u001f\u0080-\u009f]*[=+@-]|^[\t\r\n]/u.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const nyDate=(date=new Date())=>{const parts=new Intl.DateTimeFormat('en',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const field=k=>parts.find(p=>p.type===k).value;return field('year')+'-'+field('month')+'-'+field('day');};
const cents=raw=>{if(!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(String(raw??'')))return null;const [whole,fraction='']=String(raw).split('.');const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));return Number.isSafeInteger(n)?n:null;};
const validDate=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s??'')))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;};
export function ledgerRecord(row,entry,today=nyDate()){
 const due=cents(row.rent_due),received=cents(row.received),balance=cents(row.balance);
 const valid=validDate(row.due_date)&&[due,received,balance].every(n=>n!==null)&&balance===Math.max(0,due-received);
 return {tenant:entry?.name||'Tenant not available',property:entry?.property||'Property not available',dueDate:validDate(row.due_date)?row.due_date:'',due,received,balance,valid,identified:!!entry?.name,overdue:valid&&balance>0&&row.due_date<today};
}
export const ledgerCSV=rows=>[['Tenant','Property','Due date','Rent due USD','Received USD','Balance USD','Status'],...rows.map(r=>[r.tenant,r.property,r.dueDate,...['due','received','balance'].map(key=>r.valid?(r[key]/100).toFixed(2):''),status(r)])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
const status=r=>!r.valid?'Unverified':r.overdue?'Overdue':r.balance>0?'Recorded balance':'No balance';
export function reminderPreview(r){
 if(!r.valid||!r.identified||!r.overdue)return null;
 return 'Hi '+r.tenant+',\n\nI’m checking in about the recorded rent balance of '+usd.format(r.balance/100)+' for '+r.property+', due '+r.dueDate+'. If you’ve already paid or believe this balance is incorrect, please let me know so I can review it. Thank you.';
}
async function all(client,table,fields,owner,active){
 const rows=[];
 for(let start=0;active();start+=200){
  const {data,error}=await client.from(table).select(fields).eq('landlord_id',owner).order('id').range(start,start+199);
  if(error||!Array.isArray(data))throw Error('Ledger query unavailable.');
  for(const row of data){if(row.landlord_id===owner)rows.push(row);}
  if(data.length<200)return rows;
 }
 return [];
}
function E(tag,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;}
export const paymentCSV=rows=>[['Amount USD','Due date','Payment date','Method','Recorded status'],...rows.map(r=>[cents(r.amount)===null?'':(cents(r.amount)/100).toFixed(2),r.due_date,r.payment_date,r.payment_method,r.status])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
function downloadCsv(name,csv){
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const link=E('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function button(label,cb){const el=E('button',label);el.type='button';el.addEventListener('click',cb);return el;}
export function mountLedgerTools(root,client,ownerId,allowed){
 if(!root||!client||!ownerId||typeof allowed!=='function'||!allowed())return {refresh:async()=>{},close:()=>{}};
 const panel=E('section'),title=E('h3','Verified rent balances'),note=E('p'),body=E('div');note.setAttribute('role','status');
 const history=E('section'),historyNote=E('p'),historyBody=E('div');historyNote.setAttribute('role','status');history.append(E('h3','Recorded payment history'),E('p','Statuses come from the payment records. A recorded payment is not automatically proof of settlement.'),historyNote,historyBody);
 panel.append(history,title,E('p','Shows recorded balances, not a payment history. An overdue label requires a recorded past due date and a verified positive balance. Reminder previews are informal drafts only; nothing is sent or reported.'),note,body);
 root.replaceChildren(panel);
 let closed=false,version=0;
 const active=token=>!closed&&root.contains(panel)&&allowed()&&(token===undefined||token===version);
 async function loadHistory(token){
  historyBody.replaceChildren();historyNote.textContent='Loading payment history…';
  try{
   const rows=await all(client,'payments','id,landlord_id,amount,due_date,payment_date,payment_method,status',ownerId,()=>active(token));
   if(!active(token))return;
   if(!rows.length){historyNote.textContent='No payment records found.';return;}
   rows.sort((a,b)=>String(b.payment_date||b.due_date||'').localeCompare(String(a.payment_date||a.due_date||'')));
   historyNote.textContent=rows.length+' payment record'+(rows.length===1?'':'s')+'.';
   historyBody.append(button('Download payment history CSV',()=>{if(active(token))downloadCsv('rentboss1-payment-history.csv',paymentCSV(rows));}));
   const list=E('ul');for(const r of rows.slice(0,25)){
    const amount=cents(r.amount);list.append(E('li',[amount===null?'Amount unavailable':usd.format(amount/100),r.payment_date?'Paid date: '+r.payment_date:null,r.due_date?'Due: '+r.due_date:null,r.payment_method,r.status?'Recorded status: '+r.status:null].filter(Boolean).join(' · ')));
   }historyBody.append(list);
   if(rows.length>25)historyBody.append(E('p','Showing the 25 most recent records. The CSV contains all records.'));
  }catch{if(active(token))historyNote.textContent='Payment history is unavailable.';}
 }
 async function refresh(){
  if(!active())return;
  const token=++version;body.replaceChildren();note.textContent='Loading recorded balances…';void loadHistory(token);
  try{
   const balances=await all(client,'rb_unpaid_rent_balances','id,landlord_id,source,lease_id,due_date,rent_due,received,balance',ownerId,()=>active(token));
   if(!active(token))return;
   if(!balances.length){note.textContent='No verified rent balances recorded yet.';return;}
   const people=await Promise.all([fetchDirectory(client,ownerId),all(client,'tenants','id,landlord_id,property_id,full_name,monthly_rent,status',ownerId,()=>active(token)),all(client,'properties','id,landlord_id,property_name,address,unit_number',ownerId,()=>active(token))]).then(args=>roster(...args)).catch(()=>[]);
   if(!active(token))return;
   const entries=new Map(people.map(t=>[t.source+':'+t.leaseId,t]));
   const rows=balances.map(b=>ledgerRecord(b,entries.get(b.source+':'+b.lease_id))).sort((a,b)=>Number(b.overdue)-Number(a.overdue)||a.dueDate.localeCompare(b.dueDate));
   note.textContent=rows.length+' recorded balance'+(rows.length===1?'':'s')+'.';
   body.append(button('Download balances CSV',()=>{
    if(!active(token))return;
    downloadCsv('rentboss1-verified-rent-balances.csv',ledgerCSV(rows));
   }));
   for(const record of rows){
    const item=E('article');item.className='item';
    item.append(E('h4',record.tenant+' · '+record.property),E('p',record.valid?(status(record)+' · '+usd.format(record.balance/100)+' · Due '+record.dueDate):'Recorded balance unavailable or unverified.'));
    const draft=reminderPreview(record);
    if(draft){
     const label=E('label','Reminder preview (not sent)');const area=E('textarea');area.rows=5;area.value=draft;area.readOnly=true;label.append(area);label.hidden=true;
     const toggle=button('Preview courtesy reminder',()=>{if(active(token)){label.hidden=!label.hidden;toggle.setAttribute('aria-expanded',String(!label.hidden));}});
     toggle.setAttribute('aria-expanded','false');item.append(toggle,label);
    }
    body.append(item);
   }
  }catch{if(active(token)){body.replaceChildren();note.textContent='Verified rent balances are unavailable. No overdue status or reminder can be calculated.';}}
 }
 panel.insertBefore(button('Refresh ledger',()=>void refresh()),note);
 void refresh();
 return {refresh,close:()=>{closed=true;version++;if(root.contains(panel))panel.remove();}};
}
