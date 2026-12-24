import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDirectory,fetchDirectory,leasePeriod,renderDirectory,renderPropertyTenant} from './tenants-directory.js';
const owner='owner-a',today='2026-12-22';
const row=(id,patch={})=>({id,landlord_id:owner,property_id:'p1',tenant_id:'t1',tenant_name:'Sample Tenant',application_id:'a1',status:'completed',tenant_signature:'Tenant',landlord_signature:'Landlord',tenant_signed_at:'2026-11-15T10:00:00Z',landlord_signed_at:'2026-11-14T10:00:00Z',lease_start:'2026-12-01',lease_end:'2027-12-01',monthly_rent:1000,...patch});
test('only two recorded signatures create a tenant; owner and application must match',()=>{
 const model=buildDirectory({owner,today,drafts:[
  row('1'),row('2',{tenant_id:'pending',property_id:'p2',status:'sent',tenant_signed_at:null}),
  row('3',{landlord_id:'owner-b',tenant_id:'other'}),row('4',{tenant_id:'forged',tenant_signature:''})
 ],applications:[{id:'a1',landlord_id:owner,tenant_id:'t1',property_id:'p1',applicant_phone:'555-0100'}]});
 assert.equal(model.groups.length,1);assert.equal(model.groups[0].leases[0].phone,'555-0100');
 assert.equal(model.byProperty.get('p1').length,1);assert.equal(model.pending.has('p2'),true);
 assert.equal(model.byProperty.has('p2'),false);
});
test('legacy lease identity, renewals and history are kept together',()=>{
 const model=buildDirectory({owner,today,drafts:[row('a'),row('b',{lease_start:'2025-01-01',lease_end:'2025-12-31'})],
 agreements:[row('c',{tenant_id:undefined,tenant_user_id:'t1',property_id:'p2',lease_start:'2027-01-01',lease_end:'2028-01-01'})]});
 assert.equal(model.groups.length,1);assert.equal(model.groups[0].leases.length,3);
 assert.deepEqual(new Set(model.groups[0].leases.map(l=>l.period)),new Set(['Active signed lease','Lease ended — review occupancy','Reserved']));
 assert.equal(model.byProperty.get('p2')[0].tenantId,'t1');
});
test('never infer vacancy or occupancy from missing dates; cancelled signed history retained',()=>{
 assert.equal(leasePeriod(row('a',{lease_end:null}),today),'Signed — confirm lease dates');
 assert.equal(leasePeriod(row('a',{lease_start:'2028-01-01'}),today),'Review lease dates');
 const model=buildDirectory({owner,today,drafts:[row('a',{status:'cancelled'})]});
 assert.equal(model.groups[0].leases[0].period,'Cancelled — review occupancy');
});
test('conflicting application identity or landlord never supplies contact information',()=>{
 const model=buildDirectory({owner,today,drafts:[row('a')],applications:[{id:'a1',landlord_id:owner,tenant_id:'other',property_id:'p1',applicant_phone:'private'}]});
 assert.equal(model.groups[0].leases[0].phone,'');
});
test('empty, unlinked and multiple tenants are handled without overwriting history',()=>{
 assert.equal(buildDirectory({owner,today}).groups.length,0);
 const model=buildDirectory({owner,today,drafts:[row('a'),row('b',{tenant_id:'t2'}),row('c',{tenant_id:null})]});
 assert.equal(model.groups.length,3);assert.equal(model.byProperty.get('p1').length,3);
 assert.equal(model.groups.find(g=>!g.tenantId).key,'draft:c');
});
test('read-only requests use owner filters and pagination',async()=>{
 const data=Array.from({length:201},(_,i)=>row(String(i),{tenant_id:'t'+i}));const calls=[];
 const client={from(table){return {select(fields){assert.ok(fields.includes('landlord_id'));return this},eq(k,v){assert.equal(k,'landlord_id');assert.equal(v,owner);return this},order(k){assert.equal(k,'id');return this},range(a,b){calls.push([table,a,b]);return Promise.resolve({data:table==='lease_drafts'?data.slice(a,b+1):[],error:null})}}}};
 const model=await fetchDirectory(client,owner);
 assert.equal(model.groups.length,201);assert.ok(calls.some(x=>x[0]==='lease_drafts'&&x[1]===200));
});
test('database errors are not presented as an empty roster',async()=>{
 const api={from(){return{select(){return this},eq(){return this},order(){return this},range(){return Promise.resolve({error:{message:'Denied'}})}}}};
 await assert.rejects(fetchDirectory(api,owner),/Could not load/);
 await assert.rejects(fetchDirectory(api,null),/Sign in/);
});

test('property and signed-lease links target the correct record, not an applicant name',()=>{
 class Element {
  constructor(tag){this.tagName=tag;this.dataset={};this.children=[];this.events={};this.textContent='';}
  append(...els){this.children.push(...els)}
  replaceChildren(...els){this.children=els}
  addEventListener(name,handler){this.events[name]=handler}
 }
 const previous=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
 const flatten=e=>[e,...e.children.flatMap(flatten)];
 try{
  const model=buildDirectory({owner,today,drafts:[row('lease-1',{tenant_name:'<img src=x onerror=alert(1)>'})]});
  let selected, opened;
  const directory=new Element('div'),property=new Element('div');
  renderDirectory(directory,model,{propertyLabel:()=> 'Unit A',money:v=>v==null?'':String(v),openLease:l=>opened=l});
  renderPropertyTenant(property,model,'p1',id=>selected=id);
  const link=flatten(property).find(e=>e.tagName==='a');
  assert.match(link.textContent,/Tenant ID: t1/);
  link.events.click({preventDefault(){}});assert.equal(selected,'t1');
  const b=flatten(directory).find(e=>e.tagName==='button');
  b.events.click();assert.equal(opened.leaseId,'lease-1');
  assert.equal(flatten(directory).find(e=>e.tagName==='h3').textContent,'<img src=x onerror=alert(1)>');
  assert.equal(flatten(directory).some(e=>e.tagName==='img'),false);
 }finally{globalThis.document=previous;}
});
