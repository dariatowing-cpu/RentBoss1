import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const load=async path=>import('data:text/javascript;base64,'+Buffer.from(await fs.readFile(path,'utf8')).toString('base64'));
const {estimateStay,nightlyFromRent,freeSites,paidSites,mountMarketAssistant}=await load('marketing-assistant.js');
assert.deepEqual(estimateStay(100,1,10,25,15.5),{gross:100,net:84.5,discount:0});
assert.equal(estimateStay(100,7,10,25,15.5).gross,630);
assert.equal(estimateStay(100,28,10,25,15.5).gross,2100);
assert.equal(estimateStay(100,365,10,25,15.5).gross,27375);
assert.equal(nightlyFromRent(1825,50),90);
for(const args of [[100,366,10,25,15.5],[100,0,10,25,15.5],[100,7,30,10,15.5],[100,7,10,25,100]])assert.throws(()=>estimateStay(...args));
assert(!freeSites.some(x=>['craigslist','rentalsource'].includes(x[0])));
assert(paidSites.some(x=>x[0]==='craigslist'));
assert(paidSites.some(x=>x[0]==='rentalsource'));
class Element{
 scrollIntoView(){}
 constructor(tag){this.style={};this.tagName=tag;this.children=[];this.textContent='';this.value='';this.checked=false;this.disabled=false;this.dataset={};this.events={};this.attrs={};this.isConnected=true;}
 append(...nodes){this.children.push(...nodes);}
 insertBefore(node,before){this.children.splice(this.children.indexOf(before),0,node);}
 prepend(...nodes){this.children.unshift(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,fn){this.events[k]=fn;}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value);}
 fire(k,event={}){this.events[k]?.(event);}
}
const all=(el)=>[el,...el.children.flatMap(all)];
const find=(root,tag,label)=>all(root).find(x=>x.tagName===tag&&x.textContent===label);
globalThis.document={createElement:tag=>new Element(tag)};
let opens=0,confirmed=false,copies=[];
globalThis.window={open(){opens++;}};
globalThis.confirm=()=>confirmed;
const property={id:'test-property',status:'available',property_name:'Fictional property',monthly_rent:1825,address:'Example address',description:'Test listing',property_type:'Studio'};
const root=new Element('section');
let props=[property,{...property,id:'archive',status:'archived'}],active=true;
const mounted=mountMarketAssistant(root,{getProperties:()=>props,active:()=>active,address:p=>p.address,money:n=>'$'+n,publicURL:()=> 'https://rentboss1.com/property.html?id=test',copy:async s=>{copies.push(s)},listingReady:()=>true,nextdoorShareURL:()=> 'https://nextdoor.com/sharekit/',referenceSites:[['Zillow','Zillow','https://www.zillow.com/','Check eligibility'],['Craigslist','Craigslist','https://www.craigslist.org/','Fees may apply'],['PadMapper','PadMapper','https://www.padmapper.com/','Partner listing'] ]});
const picker=all(root).find(x=>x.tagName==='select');
assert.equal(picker.children.length,2);
picker.value=property.id;picker.fire('change');
assert(find(root,'h4','Zillow / Trulia / HotPads'));
assert(!find(root,'h4','Craigslist'));
const choices=()=>all(root).filter(x=>x.dataset.websiteChoice);
const master=()=>all(root).find(x=>x.dataset.websiteCheckAll);
const prepare=()=>find(root,'button','Submit Selected Websites');
const published=()=>all(root).filter(x=>x.dataset.publicationConfirmation);
assert.equal(choices().length,freeSites.length);assert(prepare().disabled);assert(!master().checked);
master().checked=true;master().fire('change');assert(choices().every(x=>x.checked));assert(master().checked);assert(!prepare().disabled);assert(published().every(x=>!x.checked));
choices()[0].checked=false;choices()[0].fire('change');assert(master().indeterminate);assert(!master().checked);
prepare().fire('click');assert.equal(copies.length,1);assert.equal(opens,0);assert(find(root,'h4','Selected websites — posting checklist'));assert.equal(all(root).filter(x=>x.tagName==='li').length,freeSites.length-1);
assert(copies[0].includes('https://rentboss1.com/property.html?id=test'));assert(find(root,'p','Partner connection required — not submitted'));assert(find(root,'p','Official share ready — review and publish on Nextdoor'));assert(find(root,'p','Manual posting required — not submitted'));
published()[1].checked=true;published()[1].fire('change');assert(find(root,'p','Landlord confirmed publication — not independently verified'));
find(root,'button','Paid Advertising').fire('click');
assert(find(root,'h4','Craigslist'));assert(choices().every(x=>!x.checked));assert.equal(choices().length,paidSites.length);
master().checked=true;master().fire('change');assert(choices().every(x=>x.checked));assert(published().every(x=>!x.checked));assert.equal(opens,0);
find(root,'button','Free Advertising').fire('click');assert(!choices()[0].checked);assert(choices().slice(1).every(x=>x.checked));
find(root,'button','Uncheck All Websites').fire('click');assert(choices().every(x=>!x.checked));assert(prepare().disabled);assert(!find(root,'h4','Selected websites — posting checklist'));
find(root,'button','All Advertising Websites').fire('click');assert.equal(choices().length,3);assert(choices().every(x=>!x.checked));
master().checked=true;master().fire('change');assert(choices().every(x=>x.checked));assert(published().every(x=>!x.checked));
prepare().fire('click');assert.equal(all(root).filter(x=>x.tagName==='li').length,3);assert.equal(opens,0);
find(root,'button','Paid Advertising').fire('click');assert(choices().every(x=>x.checked));
const paid=all(root).find(x=>x.tagName==='a'&&x.textContent==='Review provider pricing / checkout');
let prevented=false;paid.fire('click',{preventDefault(){prevented=true;}});assert(prevented);
confirmed=true;prevented=false;paid.fire('click',{preventDefault(){prevented=true;}});assert(!prevented);
const second={...property,id:'second-property'};props.push(second);mounted.refresh();picker.value=second.id;picker.fire('change');assert(choices().every(x=>!x.checked));picker.value=property.id;picker.fire('change');assert(choices().every(x=>x.checked));
find(root,'button','Airbnb').fire('click');
const host=find(root,'button','Open Airbnb hosting / create listing');
assert(host.disabled);host.fire('click');assert.equal(opens,0);
const consent=all(root).find(x=>x.tagName==='input'&&x.type==='checkbox');consent.checked=true;consent.fire('input');assert(!host.disabled);host.fire('click');assert.equal(opens,1);
assert(all(root).some(x=>x.tagName==='td'&&x.textContent==='365 nights'));
assert.equal(property.monthly_rent,1825);
props=[];mounted.refresh();assert(!find(root,'button','Open Airbnb hosting / create listing'));
mounted.close();assert.equal(root.children.length,0);
const marketing=await fs.readFile('marketing.js','utf8');
assert(marketing.includes('mountMarketAssistant(assistantRoot'));
assert(marketing.includes('assistant.close()'));
assert(marketing.includes('Check All Properties'));
assert(marketing.includes('referenceSites=[...marketingPartners,...optionalMarketingSites]'));
assert(marketing.includes('PadMapper'));
assert.match(await fs.readFile('landlord.html','utf8'),/from '\.\/marketing\.js\?v=\d+'/);
const saved=new Map();
globalThis.localStorage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)};
const {removalChecklist}=await load('marketing-assistant.js');
props=[property,second];
const postings=mountMarketAssistant(root,{owner:'one',address:p=>p.address,active:()=>true,getProperties:()=>props,listingReady:()=>true,publicURL:()=> 'https://rentboss1.com/property.html',money:String});
const craigslistMark=()=>all(root).find(n=>n.attrs['aria-label']==='Confirmed live on Craigslist');
postings.advertise(property.id,'post');
assert.equal(find(root,'a','Open Craigslist').href,'https://post.craigslist.org/');
assert.match(find(root,'a','Open Apartments.com').href,/^https:\/\/www\.apartments\.com\//);
assert.equal(saved.size,0);
craigslistMark().checked=true;craigslistMark().fire('change');
assert.equal(saved.size,1);
postings.advertise(second.id,'post');assert(!craigslistMark().checked);
postings.advertise(property.id,'post');assert(craigslistMark().checked);
assert.equal(removalChecklist('two',property.id,()=>true).children.length,0);
assert(find(removalChecklist('one',property.id,()=>true),'button','I removed the ad on Craigslist'));
props=[];postings.refresh();assert(!craigslistMark());postings.close();
console.log('Marketing assistant calculations, simulated interactions, and integration checks passed.');
