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
export function mountMarketAssistant(root,{owner,getProperties,active,address,money,publicURL,copy,listingReady,nextdoorShareURL,photoURL,referenceSites=[]}){
 let mode='free',propertyId='',closed=false;const marks=new Set(),destinations=new Set(),submissionPlans=new Map();
 const controls=el('div');controls.className='rb-actions';
 const heading=el('h3','Marketing Assistant');
 const panel=el('div'),status=el('p');status.setAttribute('role','status');
 const picker=el('select');picker.setAttribute('aria-label','Property to advertise');
 const pickerLabel=el('label','Select available property');pickerLabel.append(picker);
 const alive=()=>!closed&&active()&&root.isConnected;
 const available=()=>getProperties().filter(p=>p?.id&&p.status==='available'&&listingReady(p));
 const current=()=>available().find(p=>String(p.id)===propertyId);
 const tabs=[['post','Post a rental'],['network','Advertise across sites'],['apartments','Apartments.com'],['free','Free Advertising'],['paid','Paid Advertising'],['all','All Advertising Websites'],['airbnb','Airbnb']];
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
  if(mode==='post'){
   panel.append(postRental({p,owner,photoURL,publicURL,money,address,nextdoorShareURL,active:()=>alive()&&mode==='post'&&current()===p}));
   return;
  }
  if(mode==='airbnb'){airbnb(p);return;}
  const draft=details(p,address,money)+'\n\nProperty details and application: '+publicURL(p);
  panel.append(button('Copy full property draft',()=>copyText(draft)),external('View property and photos',publicURL(p)));
  const scopeMode=mode,scopeProperty=propertyId;
  const stillCurrent=()=>alive()&&current()&&mode===scopeMode&&propertyId===scopeProperty;
  const apartments=()=>apartmentPanel({p,amenities:fields,photoURL,el,button,external,active:()=>stillCurrent()&&current()===p});
  if(mode==='network'){panel.append(apartmentPanel({p,amenities:fields,photoURL,el,button,external,active:()=>stillCurrent()&&current()===p,network:{referenceSites,publicURL,nextdoorShareURL,address,money}}));return;}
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
 return {advertise:(id,tab='network')=>{if(!alive())return;mode=tab;propertyId=String(id);status.textContent='';render();root.scrollIntoView({block:'start'});},refresh:render,close:()=>{closed=true;marks.clear();destinations.clear();submissionPlans.clear();root.replaceChildren();}};
}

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

export function apartmentPanel({p,amenities,active,photoURL,el,button,external,network}){
 const box=el('section');box.className='item';
 const valid=()=>box.isConnected&&active()&&p.status==='available';
 const note=el('p');note.setAttribute('role','status');
 const open=external('Open Apartments.com listing form',listingPage);
 open.onclick=e=>{if(!valid())e.preventDefault();};
 if(network)box.append(el('h4',p.property_name),el('p','Check the unit, rent, bathroom count, size and move-in date. Edits are temporary and apply only to this draft.'),note);
 else box.append(el('h4','Apartments.com • '+p.property_name),
  el('p','Review these fields, then open the listing form in a second tab. Copy each value and paste it into the matching field. Edits here last until you change the selection or refresh.'),
  open,note);
 const grid=el('div');grid.className='grid';box.append(grid);
 const inputs=[];
 for(const [label,value] of rentalFields(p,amenities)){
  const row=el('div'),wrap=el('label',label),input=el(label==='Description'?'textarea':'input');
  if(label==='Description'){input.rows=6;row.style.gridColumn='1 / -1';}
  input.value=value;input.placeholder=label==='Unit'?'If applicable':'Check before posting';
  input.setAttribute('aria-label',label);
  wrap.append(input);row.append(wrap,button('Copy '+label,()=>copyField(inputs.indexOf(input))));
  inputs.push(input);grid.append(row);
 }
 if(network){
  const {referenceSites,publicURL,nextdoorShareURL,address,money}=network;
  const layout=el('div');layout.className='grid';
  const groups=[
   ['Apartments.com',listingPage,'Use the Apartments.com tab for guided entry and photo downloads.',referenceSites.filter(([id])=>id==='Apartments.com')],
   ['Rentler','https://www.rentler.com/','Check the listing limit before posting.',referenceSites.filter(([id])=>id==='Rentler.com')],
   ['Rentberry','https://rentberry.com/rental-property-listing','Review the basic listing and optional upgrades.',referenceSites.filter(([id])=>id==='Rentberry.com')],
   ['Zillow Rental Manager','https://www.zillow.com/rental-manager/post-a-listing/','Use one standard listing. Check for an existing feed first.',referenceSites.filter(([id])=>['Zillow','Trulia','HotPads'].includes(id))],
   ['Zumper / PadMapper','https://www.zumper.com/','Check Zumper syndication before creating a second listing. PadMapper placement depends on eligibility.',referenceSites.filter(([id])=>['Zumper.com','PadMapper'].includes(id))],
   ['Facebook Marketplace','https://www.facebook.com/marketplace/create/rental','Create a rental listing manually if available in your account.',referenceSites.filter(([id])=>id==='Facebook Marketplace')]
  ];
  function route(name,url,help,sites){
   const card=el('div');card.className='item';
   const a=external(name,url);
   a.onclick=e=>{if(!valid())e.preventDefault();};
   card.append(a,el('p',help));
   const details=el('details');details.append(el('summary',sites.length+' possible '+(sites.length===1?'destination':'destinations')),el('p',sites.map(s=>s[1]).join(' · ')));card.append(details);layout.append(card);
  }
  for(const group of groups)route(...group);
  try{route('Share on Nextdoor',nextdoorShareURL(p,publicURL,address,money),'Uses the saved public property. Review on your Business Page before posting.',referenceSites.filter(([id])=>id==='Nextdoor'));}catch{}
  const grouped=new Set([...groups.flatMap(group=>group[3].map(site=>site[0])),'Nextdoor']);
  const more=el('details');
  more.append(el('summary','Other rental sites and eligibility'));
  for(const [id,name,url,help] of referenceSites){
   if(grouped.has(id))continue;
   const row=el('p'),a=external(name,url);
   a.onclick=e=>{if(!valid())e.preventDefault();};
   row.append(a,el('span',' — '+help));more.append(row);
  }
  layout.append(more);
  const get=()=>inputs.map(n=>n.value.trim());
  const download=button('Download UI.Vision macro',()=>{
   if(!valid())return;
   try{
    const macro=createRentalMacro(get(),p.id);
    const a=el('a');a.download=macro.Name+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(macro,null,2)],{type:'application/json'}));a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    note.textContent='Import this snapshot in UI.Vision. Run it on the correct listing form only. Download a fresh copy after changes.';
   }catch(e){note.textContent=e.message;}
  });
  const copyAd=button('Copy full ad',async()=>{
   if(!valid())return;
   try{await navigator.clipboard.writeText(inputs.map(n=>n.value.trim()?n.getAttribute('aria-label')+': '+n.value.trim():'').filter(Boolean).join('\n')+'\n'+publicURL(p));note.textContent='Ad copied. Review each site’s link rules.';}
   catch{note.textContent='Use the individual copy buttons.';}
  });
  const tools=el('div');tools.className='rb-actions';tools.append(download,copyAd);
  box.insertBefore(el('h4','1. Check your listing details'),grid);
  box.append(el('h4','2. Fill your listing form'),tools,
   el('p','Import the JSON into UI.Vision, open the correct rental editor and run it on each step where permitted. It tries to fill uniquely matched blank fields on Zillow, Zumper, Rentler and Rentberry. Check all values and add photos yourself. Use Copy full ad for other sites.'),
   el('h4','3. Review and publish with each provider'),el('p','Check for an existing ad before publishing on each site. Each site decides where ads appear. No fees or publication are authorized by these buttons.'),layout);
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
 appendPhotos(box,p,valid,photoURL);
 if(!network)box.append(el('p','Check for an existing listing, verify availability, fees and contact details, upload your photos, then review and publish on Apartments.com. This tool does not submit or pay for an ad.'));
 return box;
}

function appendPhotos(box,p,valid,photoURL){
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
    progress.textContent='Saved '+count+' of '+slots.length+' in '+dir.name+'. '+(count<slots.length?'Open any missing photos individually.':'Choose these files on the listing site.');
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

}

// This function runs in UI.Vision on the current form, without RentBoss1 credentials.
function fillRentalForm(data){
 const allowed=['www.zillow.com','www.zumper.com','www.rentler.com','rentberry.com'];
 if(location.protocol!=='https:'||!allowed.includes(location.hostname)||window.top!==window.self)throw Error('Open an approved rental listing editor in the main tab.');
 if(document.querySelector('input[type=password],input[autocomplete^="cc-"]'))throw Error('Leave login and payment pages first.');
 const aliases=[
  ['street address','address line 1','property address','street','address','streetAddress','address1'],
  ['unit number','apartment number','unit','unitNumber','apt'],
  ['city','property city'],['state','property state'],['zip','zip code','postal code','zipcode'],
  ['property type','propertyType'],['monthly rent','rent','rent amount','monthlyRent','rent price'],
  ['beds','bedrooms','number of bedrooms','bedroom count'],['baths','bathrooms','number of bathrooms','bathroom count'],
  ['sqft','square feet','square footage','sq ft'],['available date','available from','date available','available on','availability date'],
  ['listing title','listing headline','property name','ad title'],['listing description','description','property description','rental description']
 ];
 const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const inputs=Array.from(document.querySelectorAll('input,textarea,select')).filter(n=>n.getClientRects().length&&!n.disabled&&!n.readOnly&&!n.closest('[hidden],[inert],[aria-hidden=true]')&&['text','number','textarea','select-one','date','tel'].includes(n.type));
 const identify=n=>{
  const names=[...Array.from(n.labels||[],l=>l.innerText),n.getAttribute('aria-label'),n.name,n.id,n.placeholder].map(norm);
  const matches=aliases.map((a,i)=>a.some(s=>names.includes(norm(s)))?i:-1).filter(i=>i>=0);
  return matches.length===1?matches[0]:-1;
 };
 const keys=inputs.map(identify);
 if(!keys.some(i=>[0,6,7,8,9,11,12].includes(i))||!/(rent|listing|property|unit details|add a home)/i.test(document.body.innerText))throw Error('No matching rental fields. Open the listing editor.');
 for(const i of [0,1,4]){
  if(data[i]&&inputs.some((n,k)=>keys[k]===i&&n.value.trim()&&norm(n.value)!==norm(data[i])))throw Error('Address or unit differs. Verify the listing.');
 }
 const filled=[];
 for(let i=0;i<data.length;i++){
  if(!data[i]||keys.indexOf(i)<0||keys.lastIndexOf(i)!==keys.indexOf(i))continue;
  const n=inputs[keys.indexOf(i)];
  if(!n.isConnected||n.value.trim()||n.disabled||!n.getClientRects().length)continue;
  let v=data[i];
  if(n.type==='select-one'){
   const option=Array.from(n.options).find(o=>!o.disabled&&o.value&&[o.value,o.text].some(s=>s.trim().toLowerCase()===v.toLowerCase()));
   if(!option)continue;
   v=option.value;
  }
  if(n.maxLength>0&&v.length>n.maxLength)continue;
  const proto=n.type==='textarea'?HTMLTextAreaElement.prototype:n.type==='select-one'?HTMLSelectElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto,'value').set.call(n,v);
  if(n.value!==v){Object.getOwnPropertyDescriptor(proto,'value').set.call(n,'');continue;}
  for(const name of ['input','change'])n.dispatchEvent(new Event(name,{bubbles:true}));
  if(n.value===v)filled.push(aliases[i][0]);
 }
 return filled.length?'Filled '+filled.join(', ')+'. Review all fields before publishing.':'No unique empty fields matched. Use the copy buttons.';
}
export function createRentalMacro(values,id){
 if(values.length!==13||!values[0]||!(Number(values[6])>0))throw Error('Enter the street address and monthly rent.');
 // Keep user text out of executable code and UI.Vision variable expansion.
 const payload=encodeURIComponent(JSON.stringify(values)).replace(/'/g,'%27');
 return {Name:'RentBoss1-'+String(id).replace(/[^a-z0-9-]/gi,'').slice(-12),Commands:[
  {Command:'executeScript',Target:'return ('+fillRentalForm.toString()+')(JSON.parse(decodeURIComponent("'+payload+'")));',Value:'rbResult',Description:'Fill blank fields on the current listing step'},
  {Command:'echo',Target:'$'+'{rbResult}',Value:'blue',Description:'Review the result'}
 ]};
}
function rentalFields(p,amenities){
 const rows=apartmentFields(p,amenities);
 const original=rows[0][1];
 let street=original;
 const zip=street.match(/\b\d{5}(?:-\d{4})?$/);
 if(zip&&street.length>zip[0].length+4){
  if(!rows[4][1])rows[4][1]=zip[0];
  if(rows[4][1]===zip[0])street=street.slice(0,zip.index).replace(/[,\s]+$/,'');
 }
 for(const key of [3,2]){
  const suffix=rows[key][1];
  if(suffix&&street.toLowerCase().endsWith(' '+suffix.toLowerCase()))street=street.slice(0,-suffix.length).replace(/[,\s]+$/,'');
 }
 if(street)rows[0][1]=street;
 if(!rows[7][1]&&/^studio$/i.test(rows[5][1]))rows[7][1]='0';
 return rows;
}

const direct='Listing tools',network='Partner distribution',review='Check access or fees';
const zillowPage=freeSites.find(([id])=>id==='zillow')[2];
const zumperPage='https://advertise.zumper.com/';
const apartmentsHelp='Check coverage with Apartments.com before creating another ad. Placement depends on the listing and plan.';
export const postingSites=[
 ['apartments','Apartments.com',listingPage,'Choose the basic listing if eligible. Larger buildings may need a sales representative.',direct],
 ['craigslist','Craigslist','https://post.craigslist.org/','Choose your area and housing category. Apartment ads cost $5 in the Boston, Chicago and NYC areas.',direct],
 ['zillow','Zillow',zillowPage,'Check standard listing eligibility. Look for your ad on Trulia and HotPads before posting again.',direct],
 ['facebook','Facebook Marketplace','https://www.facebook.com/marketplace/create/rental','Use an eligible account and skip paid boosts.',direct],
 ['nextdoor','Nextdoor','https://nextdoor.com/','Share the saved public listing from your Business Page. Review the original property details before posting. Draft edits above are separate.',direct],
 ['rentberry','Rentberry','https://rentberry.com/rental-property-listing','Review the basic listing and skip paid distribution.',direct],
 ['rentler','Rentler','https://www.rentler.com/','Use the landlord tools and check your free listing limit.',direct],
 ['zumper','Zumper',zumperPage,'Check the free quota in your market and whether PadMapper is included.',direct],
 ['spareroom','SpareRoom','https://www.spareroom.com/','Choose the appropriate room or eligible small rental category. Skip upgrades.',direct],
 ['finder','ApartmentFinder.com',listingPage,apartmentsHelp,network,'Apartments.com'],
 ['homeliving','ApartmentHomeLiving.com',listingPage,apartmentsHelp,network,'Apartments.com'],
 ['apartamentos','Apartamentos.com',listingPage,'Check Spanish-language distribution with Apartments.com.',network,'Apartments.com'],
 ['after55','After55.com','https://www.apartments.com/advertise/','Confirm senior housing eligibility and any advertising charges.',network,'Apartments.com advertising'],
 ['forrent','ForRent.com',listingPage,apartmentsHelp,network,'Apartments.com'],
 ['university','ForRentUniversity.com','https://www.forrentuniversity.com/advertise','Check student housing eligibility and plan requirements.',network],
 ['corporate','CorporateHousing.com','https://www.corporatehousing.com/','Check furnished corporate housing requirements and distribution options.',network],
 ['westside','WestsideRentals.com',listingPage,'Check Southern California coverage through Apartments.com.',network,'Apartments.com'],
 ['trulia','Trulia',zillowPage,'Check if your Zillow rental is already displayed on Trulia.',network,'Zillow Rental Manager'],
 ['hotpads','HotPads',zillowPage,'Check if your Zillow listing already appears on HotPads.',network,'Zillow Rental Manager'],
 ['padmapper','PadMapper',zumperPage,'Verify distribution through Zumper before creating another listing.',network,'Zumper'],
 ['guide','ApartmentGuide.com','https://www.apartmentguide.com/','Check advertising plans and overlap with Rent.com.',review],
 ['advisor','ApartmentAdvisor.com','https://www.apartmentadvisor.com/','Check whether a landlord account or listing feed is needed in your market.',review],
 ['realtor','Realtor.com','https://www.realtor.com/','Check rental advertising access, partner feeds and current fees.',review],
 ['redfin','Redfin','https://www.redfin.com/','Check rental distribution options and whether a feed already supplies this listing.',review],
 ['rent','Rent.com','https://www.rent.com/','Check advertising packages and pricing before signing up.',review],
 ['rentals','Rentals.com','https://www.rentals.com/','Check owner listing eligibility and any required plan.',review],
 ['dwellsy','Dwellsy','https://dwellsy.com/advertise','Ask about listing feed access and distinguish free listings from paid promotions.',review],
 ['beast','RentalBeast.com','https://www.rentalbeast.com/','Check property manager access and market eligibility.',review],
 ['source','RentalSource.com','https://www.rentalsource.com/advertise-with-us/','Review listing charges before proceeding.',review],
 ['roomsurf','Roomsurf.com','https://www.roomsurf.com/','Roommate matching service. No direct landlord posting route verified.',review],
 ['uloop','Uloop','https://www.uloop.com/','Review student housing advertising options and fees.',review],
 ['uwire','UWire.com','https://www.uwire.com/','College news service. No direct landlord posting route verified.',review],
 ['college','CollegeStudentApartments.com','https://www.collegestudentapartments.com/','Check campus coverage and student housing listing plans.',review]
];

const postingKey=(owner,id,site)=>JSON.stringify(['rb-posted',owner,id,site]);

export function removalChecklist(owner,id,active){
 const box=el('div');box.className='notice';
 if(!owner)return box;
 for(const [site,name] of postingSites){
  const key=postingKey(owner,id,site);
  try{if(!Number(localStorage.getItem(key)))continue;}catch{continue;}
  if(!box.children.length)box.append(el('strong','Remove ads at their source and verify partner removals before clearing reminders.'));
  const row=el('div');
  row.append(button('I removed the ad on '+name,()=>{
   if(!active()||!row.isConnected)return;
   try{localStorage.removeItem(key);}catch{row.append(el('p','Could not clear this reminder.'));return;}
   row.remove();
   if(box.children.length===1)box.remove();
  }));
  box.append(row);
 }
 return box;
}

// Keep the draft in memory. Only landlord-confirmed dates are stored locally.
function postRental({p,owner,photoURL,publicURL,money,address,nextdoorShareURL,active}){
 const box=el('section');
 const valid=()=>box.isConnected&&active();
 const title=el('input'),body=el('textarea');
 const beds=String(p.bedrooms)==='0'?'Studio':p.bedrooms?p.bedrooms+' BR':'';
 const location=[p.city,p.state].filter(Boolean).join(', ');
 title.value=[beds,p.bathrooms?p.bathrooms+' BA':'',p.property_type].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' ')||p.property_name;
 title.value+=' in '+location+' • '+money(p.monthly_rent)+'/month';
 body.rows=7;
 body.value=[location,'Monthly rent: '+money(p.monthly_rent),p.square_feet?p.square_feet+' sq ft':'',
  p.available_from?'Available from '+p.available_from:'',apartmentFields(p,fields).at(-1)[1]].filter(Boolean).join('\n');
 const message=el('p');message.setAttribute('role','status');
 box.append(el('h4','1. Prepare your ad'),el('p','Review the wording and remove private details. Edits last until you switch properties, change tabs or refresh.'));
 function copyButton(label,input){
  return button(label,async()=>{
   if(!valid())return;
   if(!input.value.trim()){input.focus();message.textContent='Enter a value first.';return;}
   try{await navigator.clipboard.writeText(input.value.trim());if(valid())message.textContent='Copied. Paste into the matching field on the listing site.';}
   catch{if(valid()){input.focus();input.select();message.textContent='Copy the selected text manually.';}}
  });
 }
 const link=el('input');link.value=publicURL(p);link.readOnly=true;
 for(const [name,input] of [['Ad title',title],['Description',body],['Application link (where allowed)',link]]){
  const label=el('label',name);label.append(input);
  box.append(label,copyButton('Copy '+name.toLowerCase(),input));
 }
 const save=button('Download ad text',()=>{
  if(!valid())return;
  if(!title.value.trim()||!body.value.trim()){message.textContent='Complete the title and description first.';return;}
  const a=el('a');a.download='rental-ad.txt';
  a.href=URL.createObjectURL(new Blob([title.value.trim()+'\n\n'+body.value.trim()],{type:'text/plain;charset=utf-8'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 });
 box.append(save,message);
 appendPhotos(box,p,valid,photoURL);
 const summary=el('p');summary.className='notice';summary.setAttribute('role','status');
 const cards=el('div');cards.className='grid';
 box.append(el('h4','2. Choose listing sites'),el('p','Open a site, paste the ad, upload photos and review before publishing. Choose a free option and stop if payment is required. Partner sites may display an existing ad. Mark each only after you verify it is live. Some sites provide information only.'),summary,cards);
 const sites=postingSites;
 const checks=[];
 const filter=el('select'),search=el('input'),matches=el('small');
 search.type='search';search.placeholder='Search by website';search.setAttribute('aria-label','Search by website');
 filter.setAttribute('aria-label','Filter websites');
 for(const group of ['All websites',direct,network,review,'Marked live']){
  const option=el('option',group);option.value=group;filter.append(option);
 }
 const filters=el('div');filters.className='grid';filters.append(search,filter);
 box.insertBefore(filters,cards);box.insertBefore(matches,cards);
 function narrow(){
  let count=0;
  checks.forEach((check,i)=>{
   const [,name,,,group]=sites[i];
   const include=(!filter.value||filter.value==='All websites'||filter.value===group||(filter.value==='Marked live'&&check.checked))
    &&name.toLowerCase().includes(search.value.trim().toLowerCase().replace(/\.(com|org)$/,''));
   cards.children[i].hidden=!include;
   if(include)count++;
  });
  matches.textContent=count+(count===1?' matching site':' matching sites');
 }
 search.addEventListener('input',narrow);filter.addEventListener('change',narrow);
 function update(){
  narrow();
  summary.textContent=checks.filter(c=>c.checked).length+' of '+sites.length+' marked live by you. This checklist is local to this browser. Update or remove ads on each site separately.';
 }
 for(const [id,name,url,help,group,provider] of sites){
  const card=el('article');card.className='item';
  let destination=url;
  if(id==='nextdoor'){
   try{destination=nextdoorShareURL(p,publicURL,address,money);}catch{destination=url;}
  }
  const open=external('Open '+(provider||name),destination);
  open.addEventListener('click',event=>{if(!valid())event.preventDefault();});
  card.append(el('small',group),el('h4',name),el('p',help));
  if(id==='craigslist')card.append(external('Check current fees','https://www.craigslist.org/about/help/posting_fees'),el('br'));
  card.append(open);
  if(provider){
   const domain=name.includes('.')?name.toLowerCase():name.toLowerCase()+'.com';
   card.append(el('br'),external('Check '+name,'https://'+(name==='HotPads'?'':'www.')+domain+'/'));
  }
  const mark=el('input'),label=el('label'),date=el('small');
  mark.type='checkbox';mark.setAttribute('aria-label','Confirmed live on '+name);
  checks.push(mark);label.append(mark,el('span','I verified this ad is live'));
  const key=postingKey(owner,p.id,id);
  function show(timestamp){
   mark.checked=Number.isFinite(timestamp)&&timestamp>0;
   date.textContent=mark.checked?'Marked '+new Date(timestamp).toLocaleDateString():'';
  }
  try{if(owner)show(Number(localStorage.getItem(key)));}catch{}
  mark.addEventListener('change',()=>{
   if(!valid())return;
   const timestamp=mark.checked?Date.now():0;
   show(timestamp);update();
   try{
    if(!owner)throw Error();
    if(timestamp)localStorage.setItem(key,String(timestamp));
    else localStorage.removeItem(key);
   }catch{date.textContent='Could not save this change. Keep a separate record.';}
  });
  card.append(label,date);cards.append(card);
 }
 update();
 return box;
}
