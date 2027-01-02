import {mountMarketAssistant,removalChecklist} from './marketing-assistant.js?v=7';
// Marketing destinations are a directory, not authenticated feed integrations.
export const marketingPartners=Object.freeze([
 ['After55.com','https://www.after55.com/','Senior housing eligibility'],
 ['Apartamentos.com','https://www.apartamentos.com/','Spanish-language listings'],
 ['ApartmentAdvisor.com','https://www.apartmentadvisor.com/',''],
 ['ApartmentFinder.com','https://www.apartmentfinder.com/',''],
 ['ApartmentGuide.com','https://www.apartmentguide.com/',''],
 ['ApartmentHomeLiving.com','https://www.apartmenthomeliving.com/',''],
 ['Apartments.com','https://www.apartments.com/','Partner feeds and unit-count restrictions may apply'],
 ['CollegeStudentApartments.com','https://www.collegestudentapartments.com/','Student housing'],
 ['CorporateHousing.com','https://www.corporatehousing.com/','Corporate housing'],
 ['Craigslist.org','https://www.craigslist.org/','Posting fees may apply, including New York City markets'],
 ['Dwellsy.com','https://dwellsy.com/',''],
 ['ForRent.com','https://www.forrent.com/',''],
 ['ForRentUniversity.com','https://www.forrentuniversity.com/','Student housing'],
 ['Realtor.com','https://www.realtor.com/',''],
 ['Redfin.com','https://www.redfin.com/',''],
 ['Rent.com','https://www.rent.com/',''],
 ['RentalBeast.com','https://www.rentalbeast.com/',''],
 ['Rentals.com','https://www.rentals.com/',''],
 ['RentalSource.com','https://www.rentalsource.com/',''],
 ['Rentberry.com','https://rentberry.com/',''],
 ['Rentler.com','https://www.rentler.com/',''],
 ['Roomsurf.com','https://www.roomsurf.com/','Roommate and student housing'],
 ['Uloop.com','https://www.uloop.com/','Student listings'],
 ['UWire.com','https://www.uwire.com/','Student network; verify listing access'],
 ['WestsideRentals.com','https://www.westsiderentals.com/','Regional eligibility'],
 ['Zumper.com','https://www.zumper.com/','Active listing limits may apply'],
 ['SpareRoom.com','https://www.spareroom.com/','Rooms, studios and one-bedroom properties; check eligibility']
]);
export const optionalMarketingSites=Object.freeze([
 ['Zillow','https://www.zillow.com/rental-manager/','Zillow Rental Manager'],
 ['HotPads','https://hotpads.com/','Zillow network; publication subject to network rules'],
 ['Trulia','https://www.trulia.com/','Zillow network; publication subject to network rules'],
 ['Facebook Marketplace','https://www.facebook.com/marketplace/','Manual housing listing; third-party rental feeds are not supported'],
 ['Nextdoor','https://nextdoor.com/','Official ShareKit for business posts; sign in and review before posting'],
 ['PadMapper','https://www.padmapper.com/','Zumper network; check eligibility and avoid duplicate ads']
]);
const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined&&text!==null)e.textContent=String(text);if(cls)e.className=cls;return e;};
const B=(label,fn,cls)=>{const b=E('button',label,cls);b.type='button';b.onclick=fn;return b;};
function link(label,url){const a=E('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
export function marketingTransition(property,target){
 return (target==='available'&&property.status==='archived')||(target==='archived'&&property.status==='available');
}
export function listingMissingFields(p){
 const fields=[['property_name','property name'],['address','street address'],['city','city'],['state','state'],['description','description']];
 const missing=fields.filter(([key])=>!String(p[key]||'').trim()).map(([,label])=>label);
 const rent=Number(p.monthly_rent);
 if(!Number.isFinite(rent)||rent<=0)missing.push('valid monthly rent');
 if(!Array.from({length:10},(_,i)=>p['photo_'+(i+1)]).some(v=>String(v||'').trim()))missing.push('at least one photo');
 return missing;
}
export function listingReady(p){return listingMissingFields(p).length===0;}
export function listingText(p,url,address,money){
 const lines=[p.property_name||'Rental property',address(p),p.property_type,'Monthly rent: '+money(p.monthly_rent),p.bedrooms!=null?'Bedrooms: '+p.bedrooms:'',p.bathrooms!=null?'Bathrooms: '+p.bathrooms:'',p.square_feet?'Square feet: '+p.square_feet:'',p.available_from?'Available from: '+p.available_from:'',p.description||'', 'Details and rental application: '+url(p)];
 return lines.filter(Boolean).join('\n');
}
// Quote every cell and neutralize spreadsheet formulas, including after whitespace.
export function csvCell(value){
 let s=String(value??'');
 if(/^[\s\u0000-\u001f\u007f\u200b\uFEFF]*[=+\-@]/u.test(s)||/^[ ]*[\t\r\n]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
function exportPublicURL(p,url){
 try{
  const u=new URL(url(p));
  if(u.protocol==='https:'&&['rentboss1.com','www.rentboss1.com'].includes(u.hostname)&&!u.port&&!u.username&&!u.password&&u.pathname.endsWith('/property.html')&&(u.searchParams.get('slug')||u.searchParams.get('id')))return u.href;
 }catch{}
 return '';
}
export function selectedAdRows(properties,selected,url){
 return (properties||[]).filter(p=>p?.id&&selected.has(String(p.id))&&p.status==='available'&&listingReady(p)&&exportPublicURL(p,url));
}
export function listingCSV(properties,selected,url,address,money){
 const headers=['Property','Address','Property type','Monthly rent (USD)','Bedrooms','Bathrooms','Square feet','Available from','Public listing','External posting status','Ad text'];
 const data=selectedAdRows(properties,selected,url).map(p=>{
  const publicLink=exportPublicURL(p,url);
  return [p.property_name,address(p),p.property_type,Number(p.monthly_rent),p.bedrooms,p.bathrooms,p.square_feet,p.available_from,publicLink,'Draft - not published',listingText(p,()=>publicLink,address,money)];
 });
 return [headers,...data].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
// Official Nextdoor ShareKit (no API credentials). Keep the URL-encoded body
// within its documented 3500-character limit, and preserve the public listing link.
export function nextdoorShareURL(p,url,address,money){
 if(p?.status!=='available')throw Error('Publish the property on RentBoss1 before sharing.');
 const publicLink=new URL(url(p));
 if(publicLink.protocol!=='https:'||!['rentboss1.com','www.rentboss1.com'].includes(publicLink.hostname)||publicLink.username||publicLink.password||!publicLink.pathname.endsWith('/property.html'))throw Error('A valid RentBoss1 public listing link is required.');
 const intro=listingText({...p,description:''},()=>publicLink.href,address,money).split('\n').filter(line=>!line.startsWith('Details and rental application: ')).join('\n');
 const text=Array.from((intro+'\n'+String(p.description||'')).trim());
 const suffix='\nDetails and rental application: '+publicLink.href;
 const out=new URL('https://nextdoor.com/sharekit/');
 out.searchParams.set('source','rentboss1');
 // Truncate by Unicode code point, using the actual URL parameter encoding.
 function bodyValue(value){return new URLSearchParams({body:value}).toString().slice(5);}
 let prefix='';
 for(const ch of text){if(bodyValue(prefix+ch+suffix).length>3500)break;prefix+=ch;}
 if(bodyValue(suffix).length>3500)throw Error('The listing link is too long to share.');
 out.searchParams.set('body',prefix.trim()+suffix);
 return out.href;
}
export function mountMarketing(root,{owner,getProperties,active,changeStatus,address,money,publicURL,copy,photoURL}){
 let busy=false,selected=new Set(),closed=false;
 const alive=()=>!closed&&active()&&root.isConnected;
 const summary=E('div',null,'grid'),toolbar=E('div',null,'rb-actions'),list=E('div'),status=E('p');
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const checkAll=E('input');checkAll.type='checkbox';
 const allLabel=E('label',null,'rb-check');allLabel.append(checkAll,E('span','Check All Properties'));
 const start=B('Market Selected',()=>apply('available'));
 const stop=B('Stop Marketing Selected',()=>apply('archived'),'secondary');
 const clear=B('Clear Selection',()=>{selected.clear();render();},'secondary');
 const pack=B('Download selected ads',()=>{
  if(!alive()||busy)return;
  const chosen=selectedAdRows(rows(),selected,publicURL);
  if(!chosen.length){status.textContent='Choose a published, complete property with a valid public link first.';return;}
  const body=chosen.map(p=>listingText(p,publicURL,address,money)).join('\n\n--------------------\n\n');
  const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));
  const a=E('a');a.href=url;a.download='RentBoss1-listings.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  status.textContent=chosen.length+' ad drafts prepared. '+(selected.size-chosen.length)+' skipped. No external posts sent.';
 },'secondary');
 const csv=B('Download advertising spreadsheet',()=>{
  if(!alive()||busy)return;
  const chosen=selectedAdRows(rows(),selected,publicURL);
  if(!chosen.length){status.textContent='Choose a published, complete property with a valid public link first.';return;}
  const body=listingCSV(chosen,selected,publicURL,address,money);
  const url=URL.createObjectURL(new Blob(['\uFEFF',body],{type:'text/csv;charset=utf-8'}));
  const a=E('a');a.href=url;a.download='RentBoss1-advertising-drafts.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  status.textContent=chosen.length+' ad drafts exported. '+(selected.size-chosen.length)+' skipped. No external posts sent.';
 },'secondary');
 const exportCount=E('small',null,'muted');
 toolbar.append(allLabel,start,stop,clear,pack,csv,exportCount);
 const assistantRoot=E('section',null,'item');
 const directory=E('section',null,'item');
 directory.append(E('h3','Rental advertising websites'),E('p','Choose a site to review its eligibility, fees and posting options. These links do not publish ads.'));
 function addSites(title,sites){
  directory.append(E('h4',title));
  const group=E('div',null,'grid');
  for(const [name,url,note] of sites){const item=E('div',null,'item');item.append(link(name,url),E('p',name==='Nextdoor'?'Official ShareKit — user reviews and posts':'Manual posting / integration not connected','muted'));if(note)item.append(E('small',note));group.append(item);}
  directory.append(group);
 }
 addSites('Rental websites ('+marketingPartners.length+')',marketingPartners);
 addSites('Additional independent listing options',optionalMarketingSites);
 directory.append(link('Nextdoor Publishing API application','https://developer.nextdoor.com/reference/applying-for-access'),E('p','Nextdoor: use a Business Page for promotional posts. API-based publishing requires approval and account authorization. Facebook Marketplace: post and remove your own listings manually.','muted'));
 root.replaceChildren(E('p','Choose one or more properties below. Market Selected publishes eligible properties on RentBoss1; Stop Marketing Selected removes them from the public listing and application page while preserving leases, tenants, messages and property records.'),E('p','Choose Post a rental beside an available property to prepare an ad for Craigslist, Apartments.com and other sites. Publish and remove each ad on the site where you posted it.','notice'),summary,toolbar,status,list,assistantRoot,directory);
 const referenceSites=[...marketingPartners,...optionalMarketingSites].map(([name,url,note])=>[name,name,url,note||'Check eligibility, fees and listing access.']);
 const assistant=mountMarketAssistant(assistantRoot,{owner,getProperties,active:alive,address,money,publicURL,copy,listingReady,nextdoorShareURL,photoURL,referenceSites});
 function rows(){return (getProperties()||[]).filter(p=>p?.id);}
 function eligible(p){return ['available','archived'].includes(p.status);}
 function sync(){
  const items=rows(),selectable=items.filter(eligible),selectedRows=items.filter(p=>selected.has(String(p.id)));
  const count=selectable.filter(p=>selected.has(String(p.id))).length;
  checkAll.checked=selectable.length>0&&count===selectable.length;checkAll.indeterminate=count>0&&count<selectable.length;
  checkAll.disabled=busy||!alive()||!selectable.length;
  start.disabled=busy||!alive()||!selectedRows.some(p=>marketingTransition(p,'available')&&listingReady(p));
  stop.disabled=busy||!alive()||!selectedRows.some(p=>marketingTransition(p,'archived'));
  clear.disabled=busy||!selectedRows.length;
  const readyCount=selectedAdRows(selectedRows,selected,publicURL).length;
  pack.disabled=csv.disabled=busy||!alive()||!readyCount;
  exportCount.textContent=readyCount+' of '+selectedRows.length+' selected properties ready to export as ad drafts.';
 }
 function render(){
  if(!alive()||busy)return;
  const items=rows();
  selected=new Set([...selected].filter(id=>items.some(p=>String(p.id)===id&&eligible(p))));
  const marketed=items.filter(p=>p.status==='available').length;
  summary.replaceChildren(...[['Published on RentBoss1',marketed],['Not published',items.length-marketed]].map(([label,n])=>{const card=E('div',null,'item');card.append(E('strong',label),E('h2',n));return card;}));
  list.replaceChildren();
  root.querySelector("details[data-vacancy]")?.remove();
  const available=items.filter(p=>p.status==='available'&&Number(p.monthly_rent)>0);
  const estimate=available.reduce((sum,p)=>sum+Number(p.monthly_rent),0);
  if(available.length){
   const calc=E('details'),days=E('input'),output=E('output'),label=E('label','Vacant days per listing');
   days.type='number';days.min='0';days.max='365';days.step='1';days.value='30';
   const update=()=>{output.textContent=days.value&&days.validity.valid?money(estimate*Number(days.value)/30)+' estimated uncollected rent':'Enter 0 to 365 whole days.';};
   days.oninput=update;update();label.append(days);
   calc.append(E('summary','Estimate vacancy cost'),E('p',available.length+' available listings with asking rent. Assumes each is vacant for the same period using 30-day months. This estimate does not affect your ledger.'),label,output);
   summary.after(calc);calc.dataset.vacancy='true';
  }
  if(!items.length)list.append(E('p','No properties yet. Add a property under My Properties.'));
  for(const p of items){
   const row=E('article',null,'item'),check=E('input'),id=String(p.id);
   check.type='checkbox';check.checked=selected.has(id);check.disabled=!eligible(p);
   check.setAttribute('aria-label','Select '+(p.property_name||'property')+' for marketing');
   check.onchange=()=>{if(check.checked)selected.add(id);else selected.delete(id);sync();};
   const label=E('label',null,'rb-check');label.append(check,E('strong',p.property_name||'Property'));
   row.append(label,E('p',address(p)),E('p',money(p.monthly_rent)+' / month'),E('p',p.status==='available'?'Published on RentBoss1':p.status==='archived'?'Not marketed — archived on RentBoss1':'Unavailable for marketing: '+(p.status||'not set')));
   const missing=listingMissingFields(p);
   if(missing.length)row.append(E('small','Missing: '+missing.join(', ')+'.','muted'));
   else if(p.status==='available'&&!exportPublicURL(p,publicURL))row.append(E('small','A valid public listing link is needed to export ads.','muted'));
   if(p.status==='available'){
    if(listingReady(p))row.append(B('Post a rental',()=>{if(alive()&&!busy)assistant.advertise(p.id,'post');}),B('Advertise across sites',()=>{if(alive()&&!busy)assistant.advertise(p.id);}));
    row.append(link('View public listing',publicURL(p)),B('Copy public link',async()=>{if(alive())try{await copy(publicURL(p));status.textContent='Listing link copied.';}catch(e){status.textContent=e.message||'Copy failed.';}},'secondary'),B('Copy listing for external websites',async()=>{if(alive())try{await copy(listingText(p,publicURL,address,money));status.textContent='Listing text copied. Review and post it on the external website yourself.';}catch(e){status.textContent=e.message||'Copy failed.';}},'secondary'));
    if(listingReady(p)){
     try{
      row.append(link('Share on Nextdoor',nextdoorShareURL(p,publicURL,address,money)));
     }catch(e){row.append(E('small','Nextdoor sharing is unavailable for this listing: '+e.message,'muted'));}
     row.append(link('Open Facebook Marketplace','https://www.facebook.com/marketplace/'),E('small','Nextdoor: choose your Business Page and review the prefilled post before publishing. Facebook: copy the listing above, then create your rental listing and add photos manually. Remove external posts separately when marketing stops.','muted'));
    }
   }
   if(p.status!=='available'){
    const reminders=removalChecklist(owner,id,()=>alive()&&!busy);
    if(reminders.children.length)row.append(reminders);
   }
   list.append(row);
  }
  sync();
  assistant.refresh();
 }
 checkAll.onchange=()=>{if(busy||!alive())return;selected=checkAll.checked?new Set(rows().filter(eligible).map(p=>String(p.id))):new Set();render();};
 async function apply(target){
  if(busy||!alive())return;
  const chosen=rows().filter(p=>selected.has(String(p.id))&&marketingTransition(p,target)&&(target!=='available'||listingReady(p)));
  if(!chosen.length){status.textContent='No selected properties are eligible for this action. Complete listing details before starting marketing.';return;}
  const skipped=selected.size-chosen.length;
  busy=true;sync();
  for(const el of list.querySelectorAll('input,button'))el.disabled=true;
  try{
   const result=await changeStatus(chosen.map(p=>String(p.id)),target);
   if(!alive())return;
   if(result?.ok){selected.clear();status.textContent=result.message+(skipped?' '+skipped+' selected properties were already in the requested state or were not eligible.':'');}
   else status.textContent=result?.message||'No marketing change was confirmed.';
  }catch(e){if(alive())status.textContent=e.message||'Marketing update failed.';}
  finally{busy=false;if(alive())render();}
 }
 render();
 return {refresh:render,close:()=>{closed=true;selected.clear();assistant.close();root.replaceChildren();}};
}
