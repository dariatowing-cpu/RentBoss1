const listingPage='https://www.apartments.com/rental-manager/list-property-for-rent';
const clean=v=>String(v??'').trim();
export function apartmentFields(p,amenities){
 if(!p?.id||p.status!=='available'||!(Number(p.monthly_rent)>0))throw Error('Choose an available rental.');
 const features=amenities.filter(k=>p[k]===true||p.rb_amenities?.[k]===true).map(k=>k.replaceAll('_',' '));
 const description=[clean(p.description),features.length?'Amenities include '+features.join(', ')+'.':''].filter(Boolean).join('\n\n');
 return [
  ['Street address',p.address],['Unit',p.unit_number],['City',p.city],['State',p.state],
  ['ZIP code',p.zip_code||p.postal_code||p.zip],['Property type',p.property_type],
  ['Monthly rent ($)',p.monthly_rent],['Bedrooms',p.bedrooms],['Bathrooms',p.bathrooms],
  ['Square feet',p.square_feet],['Available from',p.available_from],['Listing name',p.property_name],['Description',description]
 ].map(([label,value])=>[label,clean(value)]);
}

export function apartmentPanel({p,amenities,active,photoURL,el,button,external}){
 const box=el('section');box.className='item';
 const valid=()=>box.isConnected&&active()&&p.status==='available';
 const note=el('p');note.setAttribute('role','status');
 const open=external('Open Apartments.com listing form',listingPage);
 open.onclick=e=>{if(!valid())e.preventDefault();};
 box.append(el('h4','Apartments.com • '+p.property_name),
  el('p','Review these fields, then open the listing form in a second tab. Copy each value and paste it into the matching field. Edits here last until you change the selection or refresh.'),
  open,note);
 const grid=el('div');grid.className='grid';box.append(grid);
 const inputs=[];
 for(const [label,value] of apartmentFields(p,amenities)){
  const row=el('div'),wrap=el('label',label),input=el(label==='Description'?'textarea':'input');
  if(label==='Description'){input.rows=6;row.style.gridColumn='1 / -1';}
  input.value=value;input.placeholder=label==='Unit'?'If applicable':'Check before posting';
  input.setAttribute('aria-label',label);
  wrap.append(input);row.append(wrap,button('Copy '+label,()=>copyField(inputs.indexOf(input))));
  inputs.push(input);grid.append(row);
 }
 let cursor=0;
 const next=button('Copy street address first',()=>copyField(cursor));
 async function copyField(index){
  if(!valid())return;
  const input=inputs[index],name=input.getAttribute('aria-label');
  if(!input.value.trim()){input.focus();note.textContent='Enter '+name+' first.';return;}
  try{await navigator.clipboard.writeText(input.value.trim());}
  catch{input.focus();input.select();note.textContent='Copy the selected text manually.';return;}
  if(!valid())return;
  note.textContent=name+' copied. Paste it in the matching field on Apartments.com.';
  cursor=inputs.findIndex((v,i)=>i>index&&v.value.trim());
  if(cursor<0)cursor=0;
  next.textContent='Copy next • '+inputs[cursor].getAttribute('aria-label');
 }
 box.insertBefore(next,grid);
 const slots=Array.from({length:10},(_,i)=>i+1).filter(i=>clean(p['photo_'+i]));
 const photos=el('div');photos.className='rb-actions';
 const progress=el('p');progress.setAttribute('role','status');
 box.append(el('h4','Listing photos ('+slots.length+')'),photos,progress);
 const filename=i=>'photo-'+String(i).padStart(2,'0')+'.jpg';
 async function getPhoto(i){
  if(!valid())throw Error();
  const url=await photoURL(p,i);
  if(!valid()||!url||!url.startsWith('https://'))throw Error();
  const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error();
  const blob=await r.blob();
  if(!valid()||!blob.size||blob.type!=='image/jpeg')throw Error();
  return blob;
 }
 if(window.showDirectoryPicker&&slots.length){
  const save=button('Save photos to a new folder',async()=>{
   if(!valid()||save.disabled)return;
   save.disabled=true;
   let count=0;
   try{
    const parent=await window.showDirectoryPicker({mode:'readwrite'});
    if(!valid())return;
    const dir=await parent.getDirectoryHandle('RentBoss1-'+crypto.randomUUID(),{create:true});
    for(const i of slots){
     if(!valid())return;
     progress.textContent='Saving photo '+i+'…';
     try{
      const blob=await getPhoto(i);
      const file=await dir.getFileHandle(filename(i),{create:true});
      const writer=await file.createWritable();
      if(!valid()){await writer.abort();return;}
      await writer.write(blob);await writer.close();count++;
     }catch{if(!valid())return;}
    }
    progress.textContent='Saved '+count+' of '+slots.length+' in '+dir.name+'. '+(count<slots.length?'Open any missing photos individually.':'Choose these files on Apartments.com.');
   }catch(e){progress.textContent=e.name==='AbortError'?'Folder selection cancelled.':'Use the individual photo buttons below.';}
   finally{save.disabled=false;}
  });
  photos.append(save);
 }
 for(const i of slots)photos.append(button('Get photo '+i,async()=>{
  if(!valid())return;
  try{
   const blob=await getPhoto(i);
   if(!valid())return;
   const link=el('a');link.href=URL.createObjectURL(blob);link.download=filename(i);link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }catch{
   try{
    if(!valid())return;
    const url=await photoURL(p,i);
    if(valid()&&url?.startsWith('https://'))progress.replaceChildren(external('Open photo '+i+' to save manually',url));
    else throw Error();
   }catch{progress.textContent='Photo unavailable. Check the property photos.';}
  }
 }));
 box.append(el('p','Check for an existing listing, verify availability, fees and contact details, upload your photos, then review and publish on Apartments.com. This tool does not submit or pay for an ad.'));
 return box;
}
