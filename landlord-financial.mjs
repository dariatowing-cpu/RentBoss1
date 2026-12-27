// Landlord-only accounting summary. No payment processor, estimated rent or test payments.
const USD=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money=n=>USD.format(n/100);
const categories=['Repair','Utilities','Insurance','Taxes','Management','Other'];
export function cents(value){
 const s=String(value??'');if(!/^\d+(?:\.\d{1,2})?$/.test(s))return null;
 const [w,f='']=s.split('.'),n=Number(w)*100+Number(f.padEnd(2,'0'));
 return Number.isSafeInteger(n)?n:null;
}
export function validDate(s){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s??'')))return false;
 const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
export const nyDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function summarize({owner,properties,rents,expenses,period,today}){
 if(!/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(period)||!validDate(today))throw Error('Invalid period');
 const map=new Map(), seenRent=new Set(),seenExpense=new Set();
 const bucket=id=>{
  if(!map.has(id))map.set(id,{id,name:'Historical / unavailable property',due:0,received:0,overdue:0,expenses:0,repairs:0,rentCount:0,expenseCount:0});
  return map.get(id);
 };
 for(const p of properties)if(p.landlord_id===owner&&p.id)bucket(p.id).name=[p.property_name,p.unit_number?'Unit '+p.unit_number:''].filter(Boolean).join(' · ')||'Unnamed property';
 let invalid=0;
 for(const r of rents){
  if(r.landlord_id!==owner||!r.property_id||!String(r.rent_month||'').startsWith(period))continue;
  const d=cents(r.rent_due),p=cents(r.received),key=[r.tenant_id,r.property_id,r.rent_month].join(':');
  if(!r.tenant_id||!validDate(r.rent_month)||!r.rent_month.endsWith('-01')||!validDate(r.due_date)||d===null||p===null){invalid++;continue;}
  if(seenRent.has(key)){invalid++;continue;}seenRent.add(key);
  const b=bucket(r.property_id);b.due+=d;b.received+=p;b.rentCount++;
  if(r.due_date<today)b.overdue+=Math.max(0,d-p);
 }
 for(const e of expenses){
  if(e.landlord_id!==owner||e.voided===true||!e.property_id||!String(e.expense_date||'').startsWith(period))continue;
  const n=cents(e.amount);
  if(!e.id||!validDate(e.expense_date)||n===null||n<=0||!categories.includes(e.category)||seenExpense.has(e.id)){invalid++;continue;}
  seenExpense.add(e.id);const b=bucket(e.property_id);b.expenses+=n;b.expenseCount++;
  if(e.category==='Repair')b.repairs+=n;
 }
 const rows=[...map.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(r=>({...r,net:r.received-r.expenses}));
 const totals={due:0,received:0,overdue:0,expenses:0,repairs:0,net:0,rentCount:0,expenseCount:0};
 for(const r of rows)for(const k of Object.keys(totals))totals[k]+=r[k];
 return {rows,totals,invalid};
}
export function csvCell(v){let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/u.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
export function summaryCSV(model,period){
 const fields=['due','received','overdue','repairs','expenses','net'];
 const val=(r,k)=>(r[k]/100).toFixed(2);
 return [['Period','Property','Recorded due USD','Recorded received USD','Recorded overdue USD','Repair expenses USD','All expenses USD','Recorded net USD','Rent records','Expense records'],...model.rows.map(r=>[period,r.name,...fields.map(k=>val(r,k)),r.rentCount,r.expenseCount])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
function E(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
function btn(label,action){const b=E('button',label);b.type='button';b.addEventListener('click',action);return b;}
function label(text,child){const l=E('label',text);l.append(child);return l;}
function opt(value,text){const o=E('option',text);o.value=value;return o;}
async function all(client,table,fields,owner,active){
 const rows=[];
 for(let start=0;active();start+=200){
  const {data,error}=await client.from(table).select(fields).eq('landlord_id',owner).order('id').range(start,start+199);
  if(error||!Array.isArray(data))throw Error('Records unavailable');
  rows.push(...data.filter(r=>r.landlord_id===owner));
  if(data.length<200)return rows;
 }
 throw Error('Session changed');
}
function download(name,csv){const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=E('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function mountFinancialTools(root,client,owner,allowed){
 const host=E('section'),controls=E('div'),status=E('p'),output=E('div'),form=E('form'),formStatus=E('p'),expenseList=E('div');
 status.setAttribute('role','status');formStatus.setAttribute('role','status');
 const mode=E('select');mode.append(opt('month','Monthly'),opt('year','Annual'));
 const month=E('input');month.type='month';month.value=nyDate().slice(0,7);
 const year=E('input');year.type='number';year.min='1900';year.max='9999';year.value=nyDate().slice(0,4);
 const yearLabel=label('Year',year);yearLabel.hidden=true;
 const monthLabel=label('Month',month);
 const prop=E('select');prop.required=true;prop.append(opt('','Select property'));
 const date=E('input');date.type='date';date.required=true;date.value=nyDate();date.max=nyDate();
 const cat=E('select');categories.forEach(c=>cat.append(opt(c,c)));
 const desc=E('input');desc.required=true;desc.maxLength=200;
 const amount=E('input');amount.required=true;amount.type='number';amount.min='0.01';amount.max='1000000';amount.step='0.01';
 const save=E('button','Record expense');save.type='submit';save.disabled=true;
 const style=E('style');style.textContent='.rb-fin-controls,.rb-fin-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;align-items:end}.rb-fin-controls label,.rb-fin-form label{display:grid;gap:4px}.rb-fin-controls [hidden]{display:none!important}.rb-fin-totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:12px 0}.rb-fin-card{padding:14px;border:1px solid #cbdad6;border-radius:8px}.rb-fin-card strong{display:block;font-size:1.25rem;margin-top:5px}.rb-fin-scroll{overflow:auto;margin:12px 0}.rb-fin-scroll table{border-collapse:collapse;width:100%;font-size:14px}.rb-fin-scroll th,.rb-fin-scroll td{padding:9px;border-bottom:1px solid #cbdad6;text-align:left;white-space:nowrap}.rb-fin-scroll th{background:#164e43;color:#fff}.rb-fin-red{color:#a11}.rb-fin-form input,.rb-fin-form select{width:100%;min-width:0;box-sizing:border-box}';
 controls.className='rb-fin-controls';form.className='rb-fin-form';controls.append(label('View',mode),monthLabel,yearLabel,btn('Refresh',()=>void refresh()));
 form.append(label('Property',prop),label('Paid expense date',date),label('Category',cat),label('Description',desc),label('Amount (USD)',amount),save);
 host.append(style,E('p','Rent totals use manually verified monthly rent records only. Expenses are landlord-entered paid costs. Recorded net is a partial accounting total, not complete profit or tax advice.'),controls,status,output,E('h3','Record property expense'),form,formStatus,E('h3','Recorded expenses for this period'),expenseList);
 root.replaceChildren(host);
 let closed=false,version=0,properties=[],rents=[],expenses=[],loaded=false;
 const active=(v)=>!closed&&root.contains(host)&&allowed()&&(v===undefined||v===version);
 const period=()=>mode.value==='year'?year.value:month.value;
 function render(){
  if(!active()||!loaded)return;
  output.replaceChildren();expenseList.replaceChildren();
  let model;try{model=summarize({owner,properties,rents,expenses,period:period(),today:nyDate()});}catch{status.textContent='Choose a valid month or year.';return;}
  status.textContent=model.totals.rentCount+' monthly rent records · '+model.totals.expenseCount+' expense records'+(model.invalid?' · '+model.invalid+' invalid or duplicate records excluded':'');
  const kpis=E('div');kpis.className='rb-fin-totals';
  for(const [title,key] of [['Rent recorded received','received'],['Recorded overdue','overdue'],['Repair expenses','repairs'],['Total recorded expenses','expenses'],['Recorded net','net']]){
   const box=E('div');box.className='rb-fin-card';const value=E('strong',money(model.totals[key]));if(key==='overdue'&&model.totals[key]>0)value.className='rb-fin-red';box.append(E('span',title),value);kpis.append(box);
  }
  const scroll=E('div');scroll.className='rb-fin-scroll';scroll.tabIndex=0;scroll.setAttribute('aria-label','Financial summary by property');
  const table=E('table'),thead=E('thead'),tr=E('tr'),tbody=E('tbody');
  for(const title of ['Property','Rent due','Received','Overdue','Repairs','All expenses','Recorded net','Records']){const th=E('th',title);th.scope='col';tr.append(th);}thead.append(tr);
  for(const r of model.rows){const row=E('tr');row.append(E('td',r.name));for(const k of ['due','received','overdue','repairs','expenses','net']){const td=E('td',money(r[k]));if(k==='overdue'&&r[k]>0)td.className='rb-fin-red';row.append(td);}row.append(E('td',r.rentCount+' rent / '+r.expenseCount+' expense'));tbody.append(row);}
  table.append(thead,tbody);scroll.append(table);output.append(kpis,scroll,E('p','Zero with no records means no amounts recorded, not that rent or expenses were zero. Older balance snapshots and test payments are excluded to avoid double counting.'),btn('Download financial summary CSV',()=>{if(active())download('rentboss1-finances-'+period()+'.csv',summaryCSV(model,period()));}));
  const names=new Map(properties.map(p=>[p.id,p.property_name]));
  const selected=expenses.filter(e=>e.landlord_id===owner&&String(e.expense_date||'').startsWith(period())).sort((a,b)=>b.expense_date.localeCompare(a.expense_date));
  if(!selected.length)expenseList.append(E('p','No expenses recorded for this period.'));
  for(const e of selected){const item=E('article');item.className='item';item.append(E('p',[e.expense_date,names.get(e.property_id)||'Historical property',e.category,e.description,money(cents(e.amount)??0),e.voided?'Voided':null].filter(Boolean).join(' · ')));
   if(!e.voided){const b=btn('Void expense',async()=>{if(!active()||!window.confirm('Void this expense? Its audit record will remain.'))return;b.disabled=true;try{const {data,error}=await client.from('rb_property_expenses').update({voided:true}).eq('id',e.id).eq('landlord_id',owner).select('id').single();if(error||!data?.id)throw Error();if(active())await refresh();}catch{if(active()){b.disabled=false;formStatus.textContent='Could not void expense.';}}});item.append(b);}expenseList.append(item);}
 }
 async function refresh(){
  if(!active())return;const token=++version;loaded=false;save.disabled=true;status.textContent='Loading financial records…';output.replaceChildren();expenseList.replaceChildren();
  try{
   const data=await Promise.all([all(client,'properties','id,landlord_id,property_name,unit_number',owner,()=>active(token)),all(client,'rb_tenant_monthly_rent','id,landlord_id,tenant_id,property_id,rent_month,due_date,rent_due,received',owner,()=>active(token)),all(client,'rb_property_expenses','id,landlord_id,property_id,expense_date,category,description,amount,voided',owner,()=>active(token))]);
   if(!active(token))return;[properties,rents,expenses]=data;const old=prop.value;prop.replaceChildren(opt('','Select property'),...properties.map(p=>opt(p.id,[p.property_name,p.unit_number].filter(Boolean).join(' · ')||'Unnamed property')));prop.value=properties.some(p=>p.id===old)?old:'';loaded=true;save.disabled=!properties.length;render();
  }catch{if(active(token))status.textContent='Financial records unavailable. No totals were calculated.';}
 }
 mode.onchange=()=>{monthLabel.hidden=mode.value!=='month';yearLabel.hidden=mode.value!=='year';render();};month.onchange=render;year.onchange=render;
 form.onsubmit=async e=>{e.preventDefault();if(!active()||!loaded||save.disabled)return;const n=cents(amount.value);
  if(n===null||n<=0||n>100000000||!properties.some(p=>p.id===prop.value)||!validDate(date.value)||date.value>nyDate()||!categories.includes(cat.value)||!desc.value.trim()||desc.value.trim().length>200){formStatus.textContent='Enter a valid paid expense for your property.';return;}
  save.disabled=true;formStatus.textContent='Saving…';try{const {data,error}=await client.from('rb_property_expenses').insert({landlord_id:owner,property_id:prop.value,expense_date:date.value,category:cat.value,description:desc.value.trim(),amount:n/100}).select('id').single();if(error||!data?.id)throw Error();if(active()){amount.value='';desc.value='';formStatus.textContent='Expense recorded.';await refresh();}}catch{if(active())formStatus.textContent='Could not verify expense was saved. Refresh before retrying.';}finally{if(active()&&loaded)save.disabled=!properties.length;}
 };
 void refresh();
 return {refresh,close:()=>{closed=true;version++;if(root.contains(host))host.remove();}};
}
