// Maintenance stays inside the existing, server-authorized property thread.
export function mountRepairs(form,client,active){
 const {property,category,priority,description}=form.elements;
 const status=form.querySelector('output'),send=form.querySelector('[type=submit]');
 const refresh=form.querySelector('[type=button]');
 let links=[],retry,busy=false,closed=false;
 const valid=()=>!closed&&active();
 async function load(){
  if(!valid()||busy)return;
  busy=true;refresh.disabled=send.disabled=true;
  status.textContent='Checking property conversations…';
  const previous=property.value;
  property.replaceChildren(new Option('Select property and landlord',''));
  try{
   const {data,error}=await client.rpc('rb_live_chat_v1',{p_action:'list'});
   if(!valid())return;
   if(error||!Array.isArray(data))throw Error();
   links=data.filter(c=>c.other_role==='Landlord'&&c.property_id&&c.landlord_id&&c.tenant_id);
   for(const c of links){
    c.key=[c.property_id,c.landlord_id,c.tenant_id].join('/');
    property.add(new Option([c.property_name,c.other_name,'Ref '+c.property_id.slice(-6)].join(' · '),c.key));
   }
   property.value=links.some(c=>c.key===previous)?previous:'';
   send.disabled=!links.length;
   status.textContent=links.length?'Select the correct rental. Your request goes to that landlord in Messages.':'No linked property conversations. Contact your landlord directly.';
  }catch{if(valid())status.textContent='Could not load your rentals. Refresh or contact your landlord directly.';}
  finally{busy=false;refresh.disabled=false;}
 }
 async function submit(e){
  e.preventDefault();
  const c=links.find(x=>x.key===property.value);
  if(!valid()||busy||!c)return;
  if(!description.value.trim()){status.textContent='Describe the problem first.';return;}
  const body='Maintenance request · '+priority.value+' · '+category.value+'\n'+description.value.trim();
  if(!retry||retry.body!==body||retry.key!==c.key)retry={body,key:c.key,id:crypto.randomUUID()};
  busy=true;form.querySelector('fieldset').disabled=true;status.textContent='Sending…';
  try{
   const {data,error}=await client.rpc('rb_live_chat_v1',{p_action:'send',p_property:c.property_id,p_landlord:c.landlord_id,p_tenant:c.tenant_id,p_client:retry.id,p_body:body});
   if(!valid())return;
   if(error||!data?.id)throw Error();
   retry=null;form.reset();
   status.textContent='Sent to '+c.other_name+' for '+c.property_name+'. Open that property in Messages for replies.';
  }catch{if(valid())status.textContent='Delivery not confirmed. Retry without changing the request or contact your landlord.';}
  finally{busy=false;form.querySelector('fieldset').disabled=false;}
 }
 function open(e){if(e.detail==='maintenance')void load();}
 form.onsubmit=submit;refresh.onclick=load;
 document.addEventListener('rb-section',open);
 if(!form.closest('.hidden'))void load();
 return ()=>{closed=true;document.removeEventListener('rb-section',open);form.reset();property.replaceChildren();status.textContent='';send.disabled=true;refresh.onclick=null;form.onsubmit=e=>e.preventDefault();};
}
