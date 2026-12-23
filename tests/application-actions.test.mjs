import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {landlordRequests} from '../rentals.js';
import {landlordInbox} from '../applicant-inbox.js';
import {packPreferences} from '../lease-options.js';
class Element {
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.value='';this.textContent='';this.disabled=false;this.checked=false;this.hidden=false;this.attributes={};this.style={};this.classList={add:cls=>{this.className=(this.className||'')+' '+cls}}}
  append(...children){for(const child of children){this.children.push(child);if(child instanceof Element){child.parentElement=this;}}}
  prepend(...children){for(const child of children){if(child instanceof Element)child.parentElement=this;}this.children.unshift(...children);}
  insertBefore(child,before){if(child instanceof Element)child.parentElement=this;this.children=this.children.filter(x=>x!==child);const index=this.children.indexOf(before);this.children.splice(index<0?this.children.length:index,0,child);}
  replaceChildren(...children){this.children=[];this.textContent='';this.append(...children);}
  setAttribute(key,value){this.attributes[key]=value;}
  add(option){this.append(option);}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);}
  querySelectorAll(selector){return this.children.filter(x=>x instanceof Element).flatMap(x=>[x,...x.querySelectorAll('*')]).filter(x=>selector==='*'||(selector==='[data-answer]'&&'answer' in x.dataset)||(selector==='[data-private]'&&'private' in x.dataset)||x.tagName===selector.toUpperCase());}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  scrollIntoView(){}
  get lastChild(){return this.children.at(-1);}
}
globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>text,hidden:false};
globalThis.Option=class extends Element{constructor(text,value){super('option');this.textContent=text;this.value=value;}};
globalThis.window={addEventListener(){}};
let confirmed=true;globalThis.confirm=()=>confirmed;
const originalSetInterval=globalThis.setInterval;globalThis.setInterval=()=>0;
const btn=(root,label)=>root.querySelectorAll('button').find(b=>b.textContent===label);
const card=root=>root.querySelectorAll('div').find(e=>(e.className||'').includes('rb-applicant'));
let decision='pending',calls=[],opened=[];
const answers={full_name:'Test Applicant',email:'tenant@example.test',phone:'5550100',move:'2027-01-01',age:'40'};
const property={id:'test-property',property_name:'Studio',address:'Example Street',state:'NY',description:'A very long description'};
const db={rpc:async(name,params)=>{
  calls.push([name,params]);
  if(name==='rb_requests_api'){
    if(params.op==='inbox')return{data:[{id:'request1',answers,property_code:property.id,property_name:'Studio',decision}]};
    if(params.op==='decide'){decision=params.choice;return{data:true};}
  }
  if(name==='rb_inbox_api'&&params.op==='list')return{data:[{id:'request1',folder:'inbox'}]};
  throw Error('Unexpected RPC '+name+' '+params.op);
}};
for(const withPreferences of [false,true])for(const enhanced of [false,true]){
  if(withPreferences)answers.lease_preferences=packPreferences('',{61:'Tenant',125:true});else delete answers.lease_preferences;
  calls=[];decision='pending';opened=[];
  const root=new Element('div'),openPortalLease=async id=>opened.push(id);
  if(enhanced)await landlordInbox(db,root,{properties:[property],openPortalLease});
  else await landlordRequests(db,root,[property],openPortalLease);
  assert(card(root),'Applicant card is visible');
  const options=card(root).querySelectorAll('details').find(d=>d.dataset.leasePreferences);
  assert.equal(!!options,withPreferences,'Only submitted lease preferences should appear');
  if(withPreferences){assert.equal(options.querySelectorAll('select').find(x=>x.attributes['aria-label']==='Electric').value,'Tenant');assert.equal(options.querySelectorAll('input').find(x=>x.attributes['aria-label']==='Venmo').checked,true);}
  for(const label of ['Approve Tenant','Deny','Sign Lease'])assert(btn(card(root),label),label+' is on applicant card');
  assert.equal(card(root).querySelector('details').open,undefined,'Actions are not inside a collapsed application');
  assert.equal(card(root).querySelectorAll('[data-private]').length,0,'Private applicant fields not rendered');
  assert(btn(card(root),'Sign Lease').disabled,'A pending application cannot be signed');
  confirmed=false;await btn(card(root),'Approve Tenant').onclick();assert.equal(decision,'pending');
  confirmed=true;await btn(card(root),'Approve Tenant').onclick();assert.equal(decision,'approved');assert(!btn(card(root),'Sign Lease').disabled);
  await btn(card(root),'Sign Lease').onclick();assert.deepEqual(opened,['request1']);
  await btn(card(root),'Deny').onclick();assert.equal(decision,'rejected');assert(btn(card(root),'Sign Lease').disabled);
  assert(calls.some(([name,args])=>name==='rb_requests_api'&&args.op==='decide'&&args.request_id==='request1'));
}
globalThis.setInterval=originalSetInterval;
const html=await readFile(new URL('../landlord.html',import.meta.url),'utf8');
assert(html.indexOf('id="inbox"')<html.indexOf('id="applications"'),'Portal submissions appear before the listing application subsection');
assert.match(html,/listingApplicationGroup'\)\.hidden=!applications\.length/);
const direct=html.slice(html.indexOf('async function loadApplications(){'),html.indexOf('function safeHttps('));
assert.match(direct,/action\(approved\?'Approved ✓':'Approve Tenant'/);
assert.match(direct,/action\('Deny'/);
assert.match(direct,/action\('Sign Lease'/);
assert.match(direct,/await openApplicationLease\(a\)/);
console.log('PASS: portal and fallback inboxes show individual decisions, preserve private fields, honor confirmation, approve/deny and open the linked lease; property listing uses the same visible actions.');
