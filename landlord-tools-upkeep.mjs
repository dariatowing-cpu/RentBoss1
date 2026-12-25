export function groupUpkeep(entries,leases){
 const entriesByDate=[...entries].sort((a,b)=>a.due_date.localeCompare(b.due_date));
 const renewals=leases.filter(l=>l.lease_end).map(l=>({id:l.id,property_id:l.property_id,due_date:String(l.lease_end).slice(0,10),kind:'renewal',title:'Scheduled lease end',status:'open'}));
 return {calendar:[...entriesByDate.filter(x=>x.kind==='event'||x.status==='open'),...renewals].sort((a,b)=>a.due_date.localeCompare(b.due_date)),repairs:entriesByDate.filter(x=>x.kind==='repair')};
}
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const read=async q=>{const r=await q;if(r.error)throw Error(r.error.message);return r.data??[];};
export function mountUpkeepTools(root,client,ownerId,allowed){
 let closed=false,version=0,working=false;
 const live=()=>!closed&&root.isConnected&&Boolean(allowed?.());
 if(!live())return {refresh:async()=>{},close(){}};
 const note=node('p');note.setAttribute('role','status');
 const stage=node('div');
 const refreshButton=node('button','Refresh calendar and repairs');refreshButton.type='button';
 root.replaceChildren(node('h3','Property calendar and repairs'),node('p','Private to your landlord account. No emails, text messages, or tenant requests are sent.'),refreshButton,note,stage);
 const own=table=>client.from(table);
 async function refresh(){
  if(!live())return;
  const ticket=++version;
  note.textContent='Loading calendar and repairs…';stage.setAttribute('aria-busy','true');refreshButton.disabled=true;
  const start=new Date();start.setDate(start.getDate()-30);
  const day=start.toISOString().slice(0,10);
  const [properties,entries,leases]=await Promise.allSettled([
   read(own('properties').select('id,property_name,address').eq('landlord_id',ownerId).order('property_name')),
   read(own('rb_landlord_upkeep').select('id,property_id,kind,title,notes,due_date,status').eq('landlord_id',ownerId).order('due_date',{ascending:false}).limit(250)),
   read(own('lease_agreements').select('id,property_id,lease_end').eq('landlord_id',ownerId).not('completed_at','is',null).gte('lease_end',day).order('lease_end').limit(250))
  ]);
  if(!live()||ticket!==version)return;
  refreshButton.disabled=false;stage.removeAttribute('aria-busy');
  const propertyRows=properties.status==='fulfilled'?properties.value:[];
  const names=new Map(propertyRows.map(p=>[p.id,p.property_name||p.address||'Property']));
  const {calendar,repairs}=groupUpkeep(entries.status==='fulfilled'?entries.value:[],leases.status==='fulfilled'?leases.value:[]);
  const output=document.createDocumentFragment();
  function list(title,rows,{repair=false}={}){
   const section=node('section');section.append(node('h4',title));const ul=node('ul');
   for(const x of rows){
    const li=node('li');const time=node('time',x.due_date);time.dateTime=x.due_date;
    li.append(time,document.createTextNode(' · '+(names.get(x.property_id)||'Property unavailable')+' · '),node('strong',x.title));
    if(x.kind==='repair')li.append(document.createTextNode(x.status==='done'?' · Completed':' · Open'));
    if(x.notes)li.append(node('p',x.notes));
    if(repair){
     const b=node('button',x.status==='done'?'Reopen repair':'Mark repair complete');b.type='button';b.className='secondary';
     b.onclick=()=>mutate(()=>own('rb_landlord_upkeep').update({status:x.status==='done'?'open':'done'}).eq('id',x.id).eq('landlord_id',ownerId).select('id').single());
     li.append(b);
    }
    ul.append(li);
   }
   if(rows.length)section.append(ul);else section.append(node('p','No entries to show.'));
   output.append(section);
  }
  list('Calendar agenda',calendar);
  if(leases.status==='rejected')output.append(node('p','Scheduled lease dates could not be loaded. Your saved events can still be shown.'));
  list('Maintenance repair log',repairs,{repair:true});
  if(entries.status==='rejected')note.textContent='Calendar and repair storage is unavailable. No entries were changed.';
  else if(properties.status==='rejected')note.textContent='Properties could not load. Refresh before adding an entry.';
  else note.textContent='Showing up to 250 latest saved entries and up to 250 scheduled New York lease ends.';
  if(entries.status==='fulfilled'&&propertyRows.length){
   const form=node('form');form.append(node('h4','Add an event or repair'));
   function field(label,input){const l=node('label',label);l.append(input);form.append(l);}
   const property=node('select');property.required=true;
   property.append(new Option('Choose a property',''));
   for(const p of propertyRows)property.append(new Option(names.get(p.id),p.id));
   field('Property',property);
   const type=node('select');type.append(new Option('Calendar event','event'),new Option('Maintenance repair','repair'));field('Type',type);
   const title=node('input');title.required=true;title.maxLength=120;field('Title',title);
   const date=node('input');date.type='date';date.required=true;field('Due date',date);
   const text=node('textarea');text.maxLength=1500;field('Notes (optional)',text);
   const save=node('button','Save entry');save.type='submit';form.append(save);
   form.onsubmit=e=>{e.preventDefault();if(!live()||!title.value.trim()||!names.has(property.value))return;
    void mutate(()=>own('rb_landlord_upkeep').insert({property_id:property.value,kind:type.value,title:title.value.trim(),notes:text.value.trim(),due_date:date.value}).select('id').single());
   };output.append(form);
  }
  stage.replaceChildren(output);
 }
 async function mutate(work){
  if(!live()||working)return;
  working=true;
  try{await read(work());if(live()){await refresh();if(live()&&!/unavailable|could not/i.test(note.textContent))note.textContent='Saved.';}}
  catch{if(live())note.textContent='Could not save this change. Refresh and try again.';}
  finally{working=false;}
 }
 refreshButton.onclick=()=>void refresh();
 void refresh();
 return {refresh,close(){closed=true;version++;root.replaceChildren();}};
}
