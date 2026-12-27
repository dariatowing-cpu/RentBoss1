// Shared property-local professional searches and private maintenance tools.
export const trades=['Plumber','Electrician','Handyman / repairs','Heating and cooling','Cleaning service','Construction contractor','Roofer','Real estate attorney','Other'];
const issueCategories=['Plumbing','Electrical','Heating / cooling','Appliances','Construction','Other'];
const statuses=['Submitted','Acknowledged','Scheduled','Completed','Declined'];
const radii=[5,10,25,50];
export function searchLinks(trade,city,mi){
 const town=String(city||'').trim();
 if(!trades.includes(trade)||!town||town.length>100||!radii.includes(Number(mi))||/^\d+\s+\D/.test(town))return [];
 const q=trade+' near '+town+' within '+mi+' miles';
 return [{label:'Google Maps',url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q)},{label:'Bing Maps',url:'https://www.bing.com/maps?q='+encodeURIComponent(q)}];
}
export function vicinity(p){return [p?.city,p?.state].filter(Boolean).join(', ');}
export function safeWebsite(value){try{const u=new URL(String(value));return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
const E=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const label=(name,control)=>{const l=E('label',name);l.append(control);return l;};
const option=(value,name=value)=>{const x=E('option',name);x.value=value;return x;};
const select=(values)=>{const e=E('select');for(const v of values)e.append(option(v));return e;};
const input=(max,type='text')=>{const e=E('input');e.type=type;e.maxLength=max;return e;};
const button=(text,action)=>{const e=E('button',text);e.type='button';e.onclick=action;return e;};
const propertyName=p=>p.property_name||'Rental property';
const describe=(e,values)=>e.append(E('p',values.filter(Boolean).join(' · ')));
async function rows(client,table,fields,ownerKey,owner,alive){
 const all=[];
 for(let offset=0;alive();offset+=100){
  const {data,error}=await client.from(table).select(fields).eq(ownerKey,owner).order('id').range(offset,offset+99);
  if(error||!Array.isArray(data))throw Error('Unavailable');
  all.push(...data.filter(r=>r[ownerKey]===owner));
  if(data.length<100)return all;
 }
 throw Error('Session changed');
}
export function mountServiceTools(root,client,owner,allowed,{role='landlord'}={}){
 const landlord=role==='landlord';
 const host=E('section'),status=E('p'),search=E('div'),contactsBox=E('section'),requestsBox=E('section');
 status.setAttribute('role','status');
 const style=E('style');style.textContent='.rb-svc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;align-items:end}.rb-svc-grid label{display:grid;gap:4px;min-width:0}.rb-svc-grid input,.rb-svc-grid select,.rb-svc-grid textarea{min-width:0;width:100%;box-sizing:border-box}.rb-svc-item{padding:12px;border:1px solid #cbdad6;border-radius:8px;margin:8px 0;overflow-wrap:anywhere}.rb-svc-links{display:flex;gap:12px;flex-wrap:wrap}.rb-svc-item label{display:block;margin:8px 0}';
 host.append(style,E('h3','Find a Professional'));
 const property=E('select'),city=input(100),trade=select(trades),radius=select(radii.map(String)),links=E('div');radius.value='10';property.name='service-property';city.placeholder='City, state or ZIP';city.autocomplete='off';links.className='rb-svc-links';search.className='rb-svc-grid';
 search.append(label('Rental property',property),label('City / ZIP only',city),label('Service',trade),label('Approximate search area (miles)',radius));
 host.append(search,links,E('p','External map results are not vetted by RentBoss1; the radius is a search hint, not a verified distance filter. Only the chosen city or ZIP and service are shared when you open a link. Do not enter a street address. No booking or payment is made.'),status,contactsBox,requestsBox);
 root.replaceChildren(host);
 let live=true,version=0,properties=[],contacts=[],requests=[],editing=null;
 const ok=token=>live&&allowed()&&root.contains(host)&&(token===undefined||token===version);
 const getProperty=id=>properties.find(p=>p.id===id);
 function paintLinks(){links.replaceChildren();if(!ok())return;for(const x of searchLinks(trade.value,city.value,Number(radius.value))){const a=E('a','Search '+x.label);a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';links.append(a);}}
 property.onchange=()=>{city.value=vicinity(getProperty(property.value));paintLinks();};city.oninput=trade.onchange=radius.onchange=paintLinks;
 const refreshButton=button('Refresh directory and requests',()=>void refresh());host.insertBefore(refreshButton,status);
 const contactFields=['name','category','phone','email','website','service_area','notes','preferred','property_ids'];
 function contactsUI(){
  contactsBox.replaceChildren();if(!landlord)return;
  contactsBox.append(E('h3','My private service contacts'),E('p','Private to your landlord account. No contact details or private notes are shared automatically.'));
  const form=E('form');form.className='rb-svc-grid';
  const fields={name:input(120),category:input(60),phone:input(80),email:input(254,'email'),website:input(500,'url'),service_area:input(200),notes:E('textarea'),preferred:E('input'),property_ids: E('select')};
  fields.name.required=fields.category.required=true;fields.category.placeholder='e.g. '+trades[0];fields.notes.maxLength=2000;fields.preferred.type='checkbox';fields.property_ids.multiple=true;fields.property_ids.size=3;
  for(const p of properties)fields.property_ids.append(option(p.id,propertyName(p)));
  const current=contacts.find(c=>c.id===editing);
  if(current){for(const k of contactFields){if(k==='preferred')fields[k].checked=!!current[k];else if(k==='property_ids'){for(const opt of fields[k].options)opt.selected=(current[k]||[]).includes(opt.value);}else fields[k].value=current[k]||'';}}
  const titles={name:'Name / company',category:'Category',phone:'Telephone',email:'Email',website:'Website (https://)',service_area:'Service area',notes:'Private notes',preferred:'Preferred provider',property_ids:'Properties (none selected = all)'};
  for(const k of contactFields)form.append(label(titles[k],fields[k]));
  const save=E('button',current?'Save changes':'Add contact');save.type='submit';form.append(save);
  if(current)form.append(button('Cancel editing',()=>{editing=null;contactsUI();}));
  form.onsubmit=async e=>{e.preventDefault();if(!ok()||save.disabled)return;
   const payload={};for(const k of contactFields)payload[k]=k==='preferred'?fields[k].checked:k==='property_ids'?[...fields[k].selectedOptions].map(o=>o.value):fields[k].value.trim();
   if(!payload.name||!payload.category||(payload.website&&!safeWebsite(payload.website))){status.textContent='Enter a name, category and valid HTTP(S) website if provided.';return;}
   save.disabled=true;try{const query=current?client.from('rb_service_contacts').update(payload).eq('id',current.id).eq('landlord_id',owner):client.from('rb_service_contacts').insert({...payload,landlord_id:owner});const {data,error}=await query.select('id').single();if(error||!data?.id)throw Error();if(ok()){editing=null;await refresh();status.textContent='Contact saved.';}}catch{if(ok()){status.textContent='Save not confirmed. Refresh before retrying.';save.disabled=false;}}};
  contactsBox.append(form);
  if(!contacts.length)contactsBox.append(E('p','No saved contacts.'));
  for(const c of contacts.sort((a,b)=>Number(a.archived)-Number(b.archived)||Number(b.preferred)-Number(a.preferred)||a.name.localeCompare(b.name))){const item=E('article');item.className='rb-svc-item';item.append(E('strong',c.name));describe(item,[c.category,c.preferred?'Preferred':null,c.archived?'Archived':null,c.service_area,c.phone,c.email]);if(c.notes)item.append(E('p',c.notes));if(safeWebsite(c.website)){const a=E('a','Provider website');a.href=safeWebsite(c.website);a.target='_blank';a.rel='noopener noreferrer';item.append(a);}item.append(button('Edit contact',()=>{editing=c.id;contactsUI();}),button(c.archived?'Restore':'Archive',async()=>{if(!ok())return;const {data,error}=await client.from('rb_service_contacts').update({archived:!c.archived}).eq('landlord_id',owner).eq('id',c.id).select('id').single();if(!ok())return;if(error||!data?.id)status.textContent='Contact change not confirmed.';else await refresh();}));contactsBox.append(item);}
 }
 function requestUI(){
  requestsBox.replaceChildren();requestsBox.append(E('h3',landlord?'Tenant maintenance requests':'My maintenance requests'),E('p','For immediate danger, fire, or a gas emergency, leave the unsafe area and call local emergency services (911 in the US). This portal is not monitored for emergencies.'));
  if(!landlord){
   const form=E('form');form.className='rb-svc-grid';const rental=E('select');rental.required=true;rental.append(option('','Choose linked rental'));for(const p of properties)rental.append(option(p.id,propertyName(p)));
   const category=select(issueCategories),priority=select(['Normal','Urgent']),description=E('textarea');description.required=true;description.maxLength=2500;const submit=E('button','Submit request');submit.type='submit';submit.disabled=!properties.length;
   form.append(label('Property',rental),label('Issue',category),label('Priority',priority),label('Describe the problem',description),submit);requestsBox.append(form);
   if(!properties.length)requestsBox.append(E('p','An eligible signed current lease is required to submit an internal request. Contact your landlord directly if your rental is missing.'));
   form.onsubmit=async e=>{e.preventDefault();const p=getProperty(rental.value);if(!ok()||!p||submit.disabled||!description.value.trim())return;submit.disabled=true;try{const {data,error}=await client.from('rb_service_maintenance').insert({tenant_id:owner,landlord_id:p.landlord_id,property_id:p.id,category:category.value,priority:priority.value,description:description.value.trim()}).select('id').single();if(error||!data?.id)throw Error();if(ok()){await refresh();status.textContent='Request submitted.';}}catch{if(ok()){status.textContent='Submission not confirmed; refresh before retrying.';submit.disabled=false;}}};
  }
  if(!requests.length)requestsBox.append(E('p','No maintenance requests.'));
  for(const r of [...requests].sort((a,b)=>b.created_at.localeCompare(a.created_at))){const item=E('article');item.className='rb-svc-item';item.append(E('strong',(getProperty(r.property_id)?.property_name||'Linked rental')+' · '+r.category));describe(item,[r.priority,r.status,new Date(r.created_at).toLocaleString()]);item.append(E('p',r.description));if(r.landlord_reply)item.append(E('p','Landlord update: '+r.landlord_reply));
   if(landlord){const form=E('form');form.className='rb-svc-grid';const state=select(statuses),reply=E('textarea'),provider=E('select');state.value=r.status;reply.value=r.landlord_reply;reply.maxLength=2000;provider.append(option('','Unassigned'));for(const c of contacts.filter(c=>!c.archived||c.id===r.provider_id))provider.append(option(c.id,c.name));provider.value=r.provider_id||'';const save=E('button','Save update');save.type='submit';form.append(label('Status',state),label('Update visible to tenant (no private notes)',reply),label('Internal preferred provider',provider),save);form.onsubmit=async e=>{e.preventDefault();if(!ok()||save.disabled)return;save.disabled=true;const {data,error}=await client.from('rb_service_maintenance').update({status:state.value,landlord_reply:reply.value.trim(),provider_id:provider.value||null}).eq('landlord_id',owner).eq('id',r.id).select('id').single();if(!ok())return;if(error||!data?.id){status.textContent='Update not confirmed.';save.disabled=false;}else await refresh();};item.append(form);}
   requestsBox.append(item);
  }
 }
 async function refresh(){
  if(!ok())return;const token=++version;status.textContent='Loading your service tools…';contactsBox.replaceChildren();requestsBox.replaceChildren();
  try{
   const [p,c,r]=await Promise.all([landlord?rows(client,'properties','id,landlord_id,property_name,city,state','landlord_id',owner,()=>ok(token)):client.rpc('rb_service_tenant_properties').then(({data,error})=>{if(error||!Array.isArray(data))throw Error();return data;}),landlord?rows(client,'rb_service_contacts','*','landlord_id',owner,()=>ok(token)):Promise.resolve([]),rows(client,'rb_service_maintenance','*',landlord?'landlord_id':'tenant_id',owner,()=>ok(token))]);
   if(!ok(token))return;properties=p;contacts=c;requests=r;const old=property.value;property.replaceChildren(option('','Choose a property or enter city/ZIP'),...p.map(x=>option(x.id,propertyName(x))));property.value=p.some(x=>x.id===old)?old:(p.length===1?p[0].id:'');if(property.value&&!city.value)city.value=vicinity(getProperty(property.value));paintLinks();contactsUI();requestUI();status.textContent='Service tools ready.';
  }catch{if(ok(token)){status.textContent='Saved service tools unavailable. You can still search by city or ZIP.';paintLinks();}}
 }
 paintLinks();void refresh();return ()=>{live=false;++version;properties=[];contacts=[];requests=[];if(root.contains(host))host.remove();};
}
export const mountLandlordServices=(root,client,owner,allowed)=>mountServiceTools(root,client,owner,allowed,{role:'landlord'});
