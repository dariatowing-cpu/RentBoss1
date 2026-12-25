export const UPKEEP_FILE_LIMIT=10*1024*1024;
const upkeepTypes={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const fileKey=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$/;
export async function upkeepFileType(file){
 if(!file||!file.size||file.size>UPKEEP_FILE_LIMIT||!Object.hasOwn(upkeepTypes,file.type))return null;
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const begins=(...bytes)=>bytes.every((n,i)=>b[i]===n);
 const valid={'application/pdf':begins(37,80,68,70,45),'image/jpeg':begins(255,216,255),
  'image/png':begins(137,80,78,71,13,10,26,10),
  'image/webp':begins(82,73,70,70)&&[87,69,66,80].every((n,i)=>b[8+i]===n)}[file.type];
 return valid?upkeepTypes[file.type]:null;
}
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
  const now=new Date();
  const day=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
  const signed=table=>own(table).select('id,property_id,lease_end').eq('landlord_id',ownerId)
   .in('status',['signed','completed']).not('landlord_signed_at','is',null).not('tenant_signed_at','is',null)
   .not('landlord_signature','is',null).not('tenant_signature','is',null).gte('lease_end',day).order('lease_end').limit(250);
  const [properties,entries,nyLeases,draftLeases]=await Promise.allSettled([
   read(own('properties').select('id,property_name,address').eq('landlord_id',ownerId).order('property_name')),
   read(own('rb_landlord_upkeep').select('id,property_id,kind,title,notes,due_date,status').eq('landlord_id',ownerId).order('due_date',{ascending:false}).limit(250)),
   read(signed('lease_agreements')),
   read(signed('lease_drafts'))
  ]);
  const leaseRows=[];
  let lifecycleUnavailable=false;
  for(const [source,loaded] of [['ny',nyLeases],['draft',draftLeases]]){
   if(loaded.status!=='fulfilled'||!loaded.value.length)continue;
   const ids=loaded.value.map(r=>r.id);
   const [archives,events]=await Promise.allSettled([
    read(own('rb_lease_archives').select('lease_id').eq('landlord_id',ownerId).eq('lease_source',source).in('lease_id',ids)),
    read(own('rb_tenant_management_events').select('id,lease_id,action,effective_date,created_at').eq('landlord_id',ownerId)
     .eq('lease_source',source).eq('state','recorded').eq('confirmed',true).in('action',['end','extend']).in('lease_id',ids).order('created_at',{ascending:false}).order('id',{ascending:false}))
   ]);
   lifecycleUnavailable ||= archives.status==='rejected'||events.status==='rejected'||(events.status==='fulfilled'&&events.value.length>=1000);
   const archived=new Set(archives.status==='fulfilled'?archives.value.map(r=>r.lease_id):[]);
   const latest=new Map();
   if(events.status==='fulfilled')for(const event of events.value)if(event.effective_date&&!latest.has(event.lease_id))latest.set(event.lease_id,event);
   for(const row of loaded.value){
    if(archived.has(row.id))continue;
    const event=latest.get(row.id), date=event?.effective_date||row.lease_end;
    if(date>=day)leaseRows.push({...row,lease_end:date});
   }
  }
  if(!live()||ticket!==version)return;
  refreshButton.disabled=false;stage.removeAttribute('aria-busy');
  const propertyRows=properties.status==='fulfilled'?properties.value:[];
  const names=new Map(propertyRows.map(p=>[p.id,p.property_name||p.address||'Property']));
  const {calendar,repairs}=groupUpkeep(entries.status==='fulfilled'?entries.value:[],leaseRows);
  const output=document.createDocumentFragment();
  function attachFiles(item){
   const box=node('details'),summary=node('summary','Photos and receipts'),files=node('ul'),status=node('p');
   status.setAttribute('role','status');
   const folder=ownerId+'/'+item.id;
   const bucket=()=>client.storage.from('rb-landlord-upkeep-files');
   const picker=node('input');picker.type='file';picker.accept='image/jpeg,image/png,image/webp,application/pdf';
   const label=node('label','Choose a PDF, JPEG, PNG, or WebP file (up to 10 MB)');label.append(picker);
   const upload=node('button','Attach file');upload.type='button';
   const active=()=>live()&&ticket===version&&box.isConnected;
   async function loadFiles(){
    if(!active())return;
    status.textContent='Loading files…';files.replaceChildren();
    try{
     const rows=await read(bucket().list(folder,{limit:100,sortBy:{column:'created_at',order:'desc'}}));
     if(!active())return;
     for(const file of rows.filter(f=>fileKey.test(f.name))){
      const ext=file.name.split('.').pop();const li=node('li');
      const button=node('button','Download '+ext.toUpperCase()+' attachment');button.type='button';button.className='secondary';
      if(file.created_at){const date=String(file.created_at).slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(date))li.append(node('small',date+' '));}
      button.onclick=async()=>{
       if(!active())return;
       button.disabled=true;
       try{
        const blob=await read(bucket().download(folder+'/'+file.name));
        if(!active())return;
        if(!(blob instanceof Blob))throw Error('Missing download');
        // Always download, never render user-controlled bytes in the dashboard.
        const url=URL.createObjectURL(new Blob([blob],{type:'application/octet-stream'}));
        const a=node('a');a.href=url;a.download='repair-attachment.'+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
        status.textContent='Download started.';
       }catch{if(active())status.textContent='Could not download this attachment.';}
       finally{if(active())button.disabled=false;}
      };
      li.append(button);files.append(li);
     }
     status.textContent=files.childElementCount?'Showing up to 100 attachments.':'No attachments yet.';
    }catch{if(active())status.textContent='Attachment storage is unavailable.';}
   }
   upload.onclick=async()=>{
    if(!active()||upload.disabled)return;
    const file=picker.files?.[0];upload.disabled=true;
    try{
     const type=await upkeepFileType(file);
     if(!active())return;
     if(!type){status.textContent='Choose a valid PDF or photo under the 10 MB limit.';return;}
     status.textContent='Uploading…';
     await read(bucket().upload(folder+'/'+crypto.randomUUID()+'.'+type,file,{contentType:file.type,upsert:false}));
     if(active()){picker.value='';await loadFiles();if(active()&&files.childElementCount)status.textContent='Attachment saved privately.';}
    }catch{if(active())status.textContent='Could not attach the file. Check that storage is installed and try again.';}
    finally{if(active())upload.disabled=false;}
   };
   box.ontoggle=()=>{if(box.open)void loadFiles();};
   box.append(summary,node('p','Keep receipts here for your records. Only your approved landlord account can open these files; nothing is shared with tenants.'),label,upload,status,files);
   return box;
  }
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
     li.append(b,attachFiles(x));
    }
    ul.append(li);
   }
   if(rows.length)section.append(ul);else section.append(node('p','No entries to show.'));
   output.append(section);
  }
  list('Calendar agenda',calendar);
  if([nyLeases,draftLeases].some(x=>x.status==='rejected'))output.append(node('p','Some scheduled lease dates could not be loaded. Your saved events can still be shown.'));
  if(lifecycleUnavailable)output.append(node('p','Some archive or recorded change checks are unavailable. Confirm scheduled dates in Leases before relying on them.'));
  list('Maintenance repair log',repairs,{repair:true});
  if(entries.status==='rejected')note.textContent='Calendar and repair storage is unavailable. No entries were changed.';
  else if(properties.status==='rejected')note.textContent='Properties could not load. Refresh before adding an entry.';
  else note.textContent='Showing up to 250 latest saved entries and up to 250 scheduled ends from each signed lease source.';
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
