import {apartmentPanel} from './apartments-posting.js?v=1';
// RentBoss1 guided advertising assistant. No third-party login, payment or submission automation.
export function estimateStay(nightly,nights,weeklyDiscount,monthlyDiscount,hostFee){
 const vals=[nightly,nights,weeklyDiscount,monthlyDiscount,hostFee];
 if(!vals.every(Number.isFinite)||nightly<=0||!Number.isInteger(nights)||nights<1||nights>365||[weeklyDiscount,monthlyDiscount,hostFee].some(v=>v<0||v>=100)||monthlyDiscount<weeklyDiscount)throw Error("Enter valid rates and discounts; monthly discount must be at least the weekly discount.");
 const discount=nights>=28?monthlyDiscount:nights>=7?weeklyDiscount:0;
 const gross=Math.round(nightly*nights*(1-discount/100)*100)/100;
 return {gross,net:Math.round(gross*(1-hostFee/100)*100)/100,discount};
}
export function nightlyFromRent(rent,markup){if(!Number.isFinite(rent)||rent<=0||!Number.isFinite(markup)||markup<0||markup>1000)throw Error("Enter a positive monthly rent and a markup between 0 and 1000%.");return Math.round(rent*12/365*(1+markup/100)*100)/100;}
export const freeSites=Object.freeze([
 ['zillow','Zillow / Trulia / HotPads','https://www.zillow.com/rental-manager/post-a-listing/','One standard listing reaches the three sites; confirm property eligibility.'],
 ['apartments','Apartments.com network','https://www.apartments.com/rental-manager/list-property-for-rent','Basic listing free; buildings of 5+ units may require sales assistance.'],
 ['zumper','Zumper','https://www.zumper.com/','Free quota and eligibility vary by market; decline upgrades.'],
 ['rentberry','Rentberry','https://rentberry.com/rental-property-listing','Free basic listing; paid partner syndication is optional.'],
 ['rentler','Rentler','https://www.rentler.com/pricing','One free listing; additional features may cost.'],
 ['beast','Rental Beast','https://rentalbeast.com/property-managers','Free listing; account and local eligibility required.'],
 ['spareroom','SpareRoom','https://www.spareroom.com/','Free eligible room listings; optional paid boosts.'],
 ['facebook','Facebook Marketplace','https://www.facebook.com/marketplace/','Manual rental ad using your own eligible account; choose free posting only.'],
 ['nextdoor','Nextdoor','https://business.nextdoor.com/en-us/getting-started/business-page','Free Business Page posts; use official sharing and review before publishing.'],
 ['dwellsy','Dwellsy','https://dwellsy.com/','Free feed program; partner connection needed before automatic posting.']
]);
export const paidSites=Object.freeze([
 ['zillow','Zillow Premium','https://www.zillow.com/rental-manager/','Optional premium upgrade; price shown by Zillow.'],
 ['apartments','Apartments.com Premium','https://www.apartments.com/rental-manager/list-property-for-rent','Optional premium listing; market-dependent price.'],
 ['zumper','Zumper Premium','https://www.zumper.com/','Paid plans and regional limits.'],
 ['rentberry','Rentberry promotion','https://rentberry.com/rental-property-listing','Optional promotion; provider displays final price.'],
 ['rentler','Rentler featured advertising','https://www.rentler.com/pricing','Optional listing promotions and paid features.'],
 ['spareroom','SpareRoom Bold Ad','https://www.spareroom.com/content/placeditadvert/listing-options/','Optional paid boost.'],
 ['rentalsource','RentalSource','https://www.rentalsource.com/pricing/','Paid subscription with partner syndication; review recurring billing.'],
 ['craigslist','Craigslist','https://www.craigslist.org/about/help/faqs/fees/','Local apartment posting fees may apply; use the official local posting flow.'],
 ['nextdoor','Nextdoor Ads','https://business.nextdoor.com/en-us/advertise','Optional paid ads; review budget and housing-ad requirements.']
]);
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
const button=(label,fn)=>{const b=el('button',label);b.type='button';b.className='secondary';b.addEventListener('click',fn);return b;};
const external=(label,url)=>{const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;};
const amount=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'});
const fields=['furnished','parking','wifi','private_entrance','utilities_included','pets_allowed','air_conditioning','kitchen','washer','dryer','dishwasher','pool','jacuzzi','hot_plate'];
function details(p,address,money){
 const amenities=fields.filter(k=>p[k]===true||p.rb_amenities?.[k]===true).map(k=>k.replaceAll('_',' '));
 return [p.property_name,address(p),p.property_type,'Monthly rent: '+money(p.monthly_rent),p.bedrooms!=null?'Bedrooms: '+p.bedrooms:'',p.bathrooms!=null?'Bathrooms: '+p.bathrooms:'',p.square_feet?'Square feet: '+p.square_feet:'',p.available_from?'Available from: '+p.available_from:'',amenities.length?'Amenities: '+amenities.join(', '):'',p.description||''].filter(Boolean).join('\n');
}
export function mountMarketAssistant(root,{getProperties,active,address,money,publicURL,copy,listingReady,nextdoorShareURL,photoURL,referenceSites=[]}){
 let mode='free',propertyId='',closed=false;const marks=new Set(),destinations=new Set(),submissionPlans=new Map();
 const controls=el('div');controls.className='rb-actions';
 const heading=el('h3','Marketing Assistant');
 const panel=el('div'),status=el('p');status.setAttribute('role','status');
 const picker=el('select');picker.setAttribute('aria-label','Property to advertise');
 const pickerLabel=el('label','Select available property');pickerLabel.append(picker);
 const alive=()=>!closed&&active()&&root.isConnected;
 const available=()=>getProperties().filter(p=>p?.id&&p.status==='available'&&listingReady(p));
 const current=()=>available().find(p=>String(p.id)===propertyId);
 const tabs=[['apartments','Apartments.com'],['free','Free Advertising'],['paid','Paid Advertising'],['all','All Advertising Websites'],['airbnb','Airbnb']];
 for(const [key,label] of tabs){const b=button(label,()=>{if(!alive())return;mode=key;status.textContent='';render();});b.dataset.mode=key;controls.append(b);}
 root.replaceChildren(heading,el('p','Prepare a listing once. Select one or more advertising websites, or choose Airbnb. No external ad is published or charged automatically.'),controls,pickerLabel,status,panel);
 picker.addEventListener('change',()=>{propertyId=picker.value;status.textContent='';render();});
 async function copyText(value){if(!alive()||!current())return;try{await copy(value);if(alive())status.textContent='Draft prepared. Review and paste it into the provider form.';}catch(e){if(alive())status.textContent=e.message||'Copy failed.';}}
 function render(){
  if(!alive())return;
  for(const b of controls.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  const properties=available();
  if(!properties.some(p=>String(p.id)===propertyId))propertyId='';
  const blank=el('option','Choose a public available listing');blank.value='';
  picker.replaceChildren(blank,...properties.map(p=>{const o=el('option',p.property_name+' — '+address(p));o.value=String(p.id);return o;}));picker.value=propertyId;
  panel.replaceChildren();
  if(mode==='paid')panel.append(el('p','Paid advertising is entirely optional. The landlord reviews the current price, taxes, renewal terms and eligibility, and pays the provider directly. RentBoss1 does not collect payment or select a paid upgrade.'));
  if(mode==='all')panel.append(el('p','Every directory destination is available for selection here. Some require a paid plan, an approved partner feed or special property eligibility. Selection does not authorize any fees or publish an ad.'));
  if(mode==='free')panel.append(el('p','Choose the standard/free posting route only; stop if a provider asks for payment. Free listing quotas and eligibility can vary. These are guided posting routes, not automatic feeds.'));
  const p=current();
  if(!p){panel.append(el('p','Choose a complete, currently available RentBoss1 property first.'));return;}
  if(mode==='airbnb'){airbnb(p);return;}
  const draft=details(p,address,money)+'\n\nProperty details and application: '+publicURL(p);
  panel.append(button('Copy full property draft',()=>copyText(draft)),external('View property and photos',publicURL(p)));
  const scopeMode=mode,scopeProperty=propertyId;
  const stillCurrent=()=>alive()&&current()&&mode===scopeMode&&propertyId===scopeProperty;
  const apartments=()=>apartmentPanel({p,amenities:fields,photoURL,el,button,external,active:()=>stillCurrent()&&current()===p});
  if(mode==='apartments'){panel.append(apartments());return;}
  const sites=scopeMode==='free'?freeSites:scopeMode==='paid'?paidSites:referenceSites;
  const scopeKey=id=>JSON.stringify([scopeProperty,scopeMode,id]);
  const planKey=JSON.stringify([scopeProperty,scopeMode]);
  const selectionBar=el('div');selectionBar.className='rb-actions';
  const checkAll=el('input');checkAll.type='checkbox';checkAll.dataset.websiteCheckAll='true';checkAll.setAttribute('aria-label','Check All Advertising Websites');
  const allLabel=el('label','Check All Advertising Websites');allLabel.className='rb-check';allLabel.prepend(checkAll);
  const count=el('span');count.setAttribute('aria-live','polite');
  const queue=el('div');queue.setAttribute('aria-live','polite');
  const group=el('div');group.className='grid';
  const entries=[];
  function syncSites(){
   const total=entries.filter(e=>destinations.has(scopeKey(e.id))).length;
   for(const e of entries)e.check.checked=destinations.has(scopeKey(e.id));
   checkAll.checked=entries.length>0&&total===entries.length;
   checkAll.indeterminate=total>0&&total<entries.length;
   checkAll.disabled=!entries.length;
   count.textContent=total+' of '+entries.length+' websites selected';
   prepare.disabled=!total;
   clear.disabled=!total;
   renderPlan();
  }
  function renderPlan(){
   const plan=submissionPlans.get(planKey);
   if(!plan){queue.replaceChildren();return;}
   const chosen=entries.filter(e=>plan.has(e.id)&&destinations.has(scopeKey(e.id)));
   if(!chosen.length){queue.replaceChildren();return;}
   const list=el('ul');
   const heading=el('h4','Selected websites — posting checklist');
   for(const e of chosen){
    const li=el('li');
    const message=marks.has(scopeKey(e.id))?'Landlord confirmed publication — not independently verified':e.id==='dwellsy'||e.name==='Dwellsy.com'?'Partner connection required — not submitted':e.id==='nextdoor'||e.name==='Nextdoor'?'Official share ready — review and publish on Nextdoor':'Manual posting required — not submitted';
    li.append(makeOpen(e),el('p',message));list.append(li);
   }
   const pending=chosen.filter(e=>!marks.has(scopeKey(e.id)));
   const next=pending[0];
   queue.replaceChildren(heading,el('p',chosen.length+' selected destinations. Automatic publishing is not connected. Use each provider’s own posting form, and confirm publication only after it succeeds.'),list);
   if(chosen.some(e=>e.id==='apartments'||e.name==='Apartments.com'))queue.append(apartments());
   if(next){queue.append(el('p','Next destination: '+next.name),makeOpen(next));}
   queue.append(button('Copy property draft again',()=>{if(stillCurrent())copyText(draft);}));
  }
  const prepare=button('Submit Selected Websites',()=>{
   if(!stillCurrent())return;
   const chosen=entries.filter(e=>destinations.has(scopeKey(e.id)));
   if(!chosen.length)return;
   submissionPlans.set(planKey,new Set(chosen.map(e=>e.id)));
   renderPlan();
   copyText(draft);
  });
  const clear=button('Uncheck All Websites',()=>{if(!stillCurrent())return;for(const e of entries)destinations.delete(scopeKey(e.id));submissionPlans.delete(planKey);syncSites();});
  checkAll.addEventListener('change',()=>{if(!stillCurrent())return;for(const e of entries){if(checkAll.checked)destinations.add(scopeKey(e.id));else destinations.delete(scopeKey(e.id));}syncSites();});
  selectionBar.append(allLabel,count,prepare,clear);
  panel.append(el('p','Submit Selected Websites prepares your property and starts a guided posting checklist. It does not transmit advertisements to websites without an approved publishing integration.'),selectionBar,queue,group);
  function makeOpen(e){
   const text=e.name+(scopeMode==='paid'?' — review pricing':scopeMode==='all'?' — check eligibility and fees':e.id==='dwellsy'?' — request feed access':' — open posting route');
   const a=external(text,e.destination);
   a.addEventListener('click',event=>{
    if(!stillCurrent()){event.preventDefault();return;}
    if(scopeMode!=='free'&&!confirm('Open '+e.name+'? Review eligibility, fees and any subscription terms. No payment is made by RentBoss1.'))event.preventDefault();
   });
   return a;
  }
  for(const [id,name,url,note] of sites){
   const card=el('article');card.className='item';const markKey=scopeKey(id);
   const check=el('input');check.type='checkbox';check.dataset.websiteChoice=id;check.setAttribute('aria-label','Select '+name+' for advertising');
   const selection=el('label','Select '+name);selection.className='rb-check';selection.prepend(check);
   check.addEventListener('change',()=>{if(!stillCurrent())return;if(check.checked)destinations.add(markKey);else destinations.delete(markKey);syncSites();});
   let destination=url;
   if((scopeMode==='free'&&id==='nextdoor')||(scopeMode==='all'&&name==='Nextdoor')){try{destination=nextdoorShareURL(p,publicURL,address,money);}catch{}}
   const entry={id,name,destination,check};entries.push(entry);
   card.append(selection,el('h4',name),el('p',note));
   if(scopeMode==='free'&&id==='dwellsy'){card.append(makeOpen(entry));group.append(card);continue;}
   const open=makeOpen(entry);
   open.textContent=scopeMode==='paid'?'Review provider pricing / checkout':scopeMode==='all'?'Check eligibility / posting route':'Open free posting route';
   const mark=el('input');mark.type='checkbox';mark.checked=marks.has(markKey);mark.dataset.publicationConfirmation='true';const label=el('label','I confirmed this ad is published (this session only)');label.prepend(mark);
   mark.addEventListener('change',()=>{if(!stillCurrent())return;if(mark.checked)marks.add(markKey);else marks.delete(markKey);renderPlan();});
   card.append(button('Copy draft',()=>{if(stillCurrent())copyText(draft);}),open,label);group.append(card);
  }
  syncSites();
  panel.append(el('p','Website selection is independent for each property and advertising section, and lasts for this session. Selecting a site does not confirm publication. Remove or update any external ads in the provider account when the rental is no longer available.'));
 }
 function airbnb(p){
  panel.append(el('h4','Airbnb — pricing and hosting assistant'),el('p','Listing creation is free; Airbnb charges a booking service fee. Short-stay prices below are illustrative, not live market quotes. Do not advertise an occupied unit or a rental you are not legally permitted to host.'));
  const form=el('div');form.className='grid';panel.append(form);
  function input(label,value,min,max,step=1){const l=el('label',label),i=el('input');i.type='number';i.value=String(value);i.min=String(min);i.max=String(max);i.step=String(step);l.append(i);form.append(l);return i;}
  const markup=input('Illustrative nightly premium over annualized monthly rent (%)',50,0,1000);
  const nightly=input('Nightly base price (USD) — replace with your comparable rate',nightlyFromRent(Number(p.monthly_rent),50),1,100000,.01);
  const weekly=input('Weekly discount (%)',10,0,99,.1),monthly=input('Monthly discount (%)',25,0,99,.1);
  const fee=input('Estimated host service fee (%) — verify your actual fee',15.5,0,99,.1);
  const min=input('Minimum stay (nights; verify local rules)',30,1,365),max=input('Maximum stay (nights; verify provider limit)',365,1,365);
  const duration=input('Custom stay (nights)',30,1,365);
  const result=el('div');result.setAttribute('aria-live','polite');panel.append(result);
  const consent=el('input');consent.type='checkbox';const consentLabel=el('label','I verified local permits, zoning, minimum stay, taxes, vacancy and hosting rights for this property.');consentLabel.prepend(consent);panel.append(consentLabel);
  const host=button('Open Airbnb hosting / create listing',()=>{if(!alive()||!current()||!consent.checked)return;window.open('https://www.airbnb.com/host/homes','_blank','noopener,noreferrer');});
  const copyPlan=button('Copy Airbnb listing and proposed price settings',()=>{if(!consent.checked||!alive()||!current())return;try{const v=values();const amen=fields.filter(k=>p[k]===true||p.rb_amenities?.[k]===true).map(k=>k.replaceAll('_',' '));const title=[p.property_name,p.property_type].filter(Boolean).join(' — ');const draft=[title,address(p),p.description||'',amen.length?'Amenities: '+amen.join(', '):'',p.bedrooms!=null?'Bedrooms: '+p.bedrooms:'',p.bathrooms!=null?'Bathrooms: '+p.bathrooms:'','Nightly base: '+amount(v.nightly),'Weekly discount: '+v.weekly+'%','Monthly discount: '+v.monthly+'%','Minimum / maximum stay: '+v.min+' / '+v.max+' nights'].filter(Boolean).join('\n');copyText(draft);}catch(e){status.textContent=e.message;}});
  panel.append(host,copyPlan,external('Compare similar Airbnb listings','https://www.airbnb.com/help/article/3399'),external('Airbnb dynamic pricing','https://www.airbnb.com/help/article/4302'),external('Airbnb monthly stays','https://www.airbnb.com/help/article/2729'),external('Airbnb host fees','https://www.airbnb.com/help/article/1857'),external('Airbnb hosting rules and permits','https://www.airbnb.com/help/article/376'));
  function values(){
   const v={nightly:nightly.valueAsNumber,weekly:weekly.valueAsNumber,monthly:monthly.valueAsNumber,fee:fee.valueAsNumber,min:min.valueAsNumber,max:max.valueAsNumber,duration:duration.valueAsNumber};
   if(![v.min,v.max,v.duration].every(n=>Number.isInteger(n)&&n>=1&&n<=365)||v.min>v.max)throw Error('Choose a valid minimum and maximum stay between 1 and 365 nights.');
   estimateStay(v.nightly,v.duration,v.weekly,v.monthly,v.fee);return v;
  }
  function update(){
   result.replaceChildren();host.disabled=true;copyPlan.disabled=true;
   try{
    const v=values();const table=el('table'),head=el('tr');
    for(const x of ['Stay','Gross booking estimate','After host fee only','Within chosen stay range?'])head.append(el('th',x));
    const thead=el('thead');thead.append(head);const body=el('tbody');
    for(const [label,n] of [['1 night',1],['7 nights',7],['28 nights',28],['30 nights',30],['90 nights',90],['180 nights',180],['365 nights',365],['Custom ('+v.duration+' nights)',v.duration]]){
     const q=estimateStay(v.nightly,n,v.weekly,v.monthly,v.fee),row=el('tr');
     for(const x of [label,amount(q.gross),amount(q.net),n>=v.min&&n<=v.max?'Yes':'No'])row.append(el('td',x));body.append(row);
    }
    table.append(thead,body);result.append(table,el('p','Estimates assume continuous occupancy and constant rates. Excludes taxes, cleaning, operating costs, vacancies, special discounts and other charges. Confirm the real quote and maximum stay in Airbnb; one-year stays may involve tenancy rights.'));
    host.disabled=!consent.checked;copyPlan.disabled=!consent.checked;
   }catch(e){result.append(el('p',e.message));}
  }
  markup.addEventListener('input',()=>{try{nightly.value=nightlyFromRent(Number(p.monthly_rent),markup.valueAsNumber);}catch{nightly.value='';}update();});
  for(const i of [nightly,weekly,monthly,fee,min,max,duration,consent])i.addEventListener('input',update);
  update();
 }
 render();
 return {refresh:render,close:()=>{closed=true;marks.clear();destinations.clear();submissionPlans.clear();root.replaceChildren();}};
}
