export function mountServices(root,owner,properties,active){
 const key='rb.services.v1.'+owner;
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const place=el('select',''),trade=el('select',''),near=el('a','Search nearby on Google Maps');
 for(const t of ['Plumber','Electrician','HVAC','Locksmith','Cleaner','Roofer','General contractor','Appliance repair','Pest control','Landscaper','Real estate attorney','Other'])trade.add(new Option(t,t));
 near.target='_blank';near.rel='noopener noreferrer';near.className='button';
 const list=el('div',''),status=el('p',''),form=el('form',''),name=el('input',''),phone=el('input','');
 const details=root.closest('details');
 let closed=false;
 const allowed=()=>!closed&&active();
 function read(){
  const rows=JSON.parse(localStorage.getItem(key)||'[]');
  if(!Array.isArray(rows))throw Error();
  return rows;
 }
 function save(rows){localStorage.setItem(key,JSON.stringify(rows));}
 function show(){
  if(!allowed())return;
  list.replaceChildren();status.textContent='';
  const property=properties().find(p=>String(p.id)===place.value);
  const area=[property?.city,property?.state].filter(Boolean).join(', ');
  near.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(trade.value+' '+(area||'near me'));
  near.textContent='Find '+trade.value.toLowerCase()+' · '+(area||'near me');
  try{
   for(const r of read().filter(r=>r.property===place.value)){
    const line=el('p',r.trade+' · '+r.name+' '),call=el('a',r.phone),remove=el('button','Remove');
    call.href='tel:'+String(r.phone).replace(/[^+0-9]/g,'');remove.type='button';remove.className='secondary';
    remove.onclick=()=>{
     if(!allowed()||!confirm('Remove this saved contact?'))return;
     try{save(read().filter(x=>x.id!==r.id));show();}catch{status.textContent='Unable to remove contact.';}
    };
    line.append(call,' ',remove);list.append(line);
   }
   if(!list.children.length)list.append(el('p','No saved contacts for this selection.'));
  }catch{status.textContent='Cannot read contacts in this browser.';}
 }
 function refresh(){
  if(!details.open||!allowed())return;
  const old=place.value;place.replaceChildren(new Option('General contacts',''));
  for(const p of properties())place.add(new Option([p.property_name,p.city,p.unit_number].filter(Boolean).join(' · ')||'Property',p.id));
  if([...place.options].some(o=>o.value===old))place.value=old;
  show();
 }
 for(const [field,label] of [[place,'Property'],[trade,'Trade'],[name,'Business or contact name'],[phone,'Phone']]){
  const l=el('label',label);l.append(field);form.append(l);
  if(field===trade)form.append(near);
 }
 name.required=phone.required=true;name.maxLength=100;phone.type='tel';phone.maxLength=26;
 phone.addEventListener('input',()=>phone.setCustomValidity(''));
 const submit=el('button','Save contact on this device');submit.type='submit';form.append(submit);
 form.onsubmit=e=>{
  e.preventDefault();if(!allowed())return;
  const digits=phone.value.replace(/\D/g,'');
  if(!/^\+?[\d ().-]+$/.test(phone.value)||digits.length<7||digits.length>15){phone.setCustomValidity('Enter a valid phone number.');phone.reportValidity();return;}
  if(!name.value.trim()){status.textContent='Enter a name.';return;}
  try{
   const rows=read();
   if(rows.some(r=>r.property===place.value&&r.trade===trade.value&&r.phone.replace(/\D/g,'')===digits)){status.textContent='Already saved.';return;}
   save([...rows,{id:crypto.randomUUID(),name:name.value.trim(),phone:phone.value,trade:trade.value,property:place.value}]);
   name.value=phone.value='';show();status.textContent='Saved on this device.';
  }catch{status.textContent='Could not save. Check browser storage.';}
 };
 status.setAttribute('role','status');place.onchange=trade.onchange=show;
 root.replaceChildren(el('p','Saved in this browser only, even after sign-out. Use a private device. Nearby searches use the city and state when available.'),form,status,list);
 details.addEventListener('toggle',refresh);refresh();
 return ()=>{closed=true;details.removeEventListener('toggle',refresh);root.replaceChildren();};
}
