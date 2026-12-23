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
 constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.checked=false;this.disabled=false;this.dataset={};this.events={};this.attrs={};this.isConnected=true;}
 append(...nodes){this.children.push(...nodes);}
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
const mounted=mountMarketAssistant(root,{getProperties:()=>props,active:()=>active,address:p=>p.address,money:n=>'$'+n,publicURL:()=> 'https://rentboss1.com/property.html?id=test',copy:async s=>{copies.push(s)},listingReady:()=>true,nextdoorShareURL:()=> 'https://nextdoor.com/sharekit/'});
const picker=all(root).find(x=>x.tagName==='select');
assert.equal(picker.children.length,2);
picker.value=property.id;picker.fire('change');
assert(find(root,'h4','Zillow / Trulia / HotPads'));
assert(!find(root,'h4','Craigslist'));
find(root,'button','Paid Advertising').fire('click');
assert(find(root,'h4','Craigslist'));
const paid=all(root).find(x=>x.tagName==='a'&&x.textContent==='Review provider pricing / checkout');
let prevented=false;paid.fire('click',{preventDefault(){prevented=true;}});assert(prevented);
confirmed=true;prevented=false;paid.fire('click',{preventDefault(){prevented=true;}});assert(!prevented);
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
assert((await fs.readFile('landlord.html','utf8')).includes('./marketing.js?v=3'));
console.log('Marketing assistant calculations, simulated interactions, and integration checks passed.');
