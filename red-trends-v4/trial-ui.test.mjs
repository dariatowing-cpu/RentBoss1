import assert from 'node:assert/strict';
import {mountScreening} from './trial-ui.mjs';
import {readFileSync} from 'node:fs';
class Element {
  constructor(tag) { this.tagName=tag; this.children=[]; this.textContent=''; this.disabled=false; this.value=''; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children=[...nodes]; }
  setAttribute(k,v) { this[k]=v; }
}
globalThis.document={createElement:tag=>new Element(tag)};
let approved=true;
globalThis.confirm=()=>approved;
const wait=()=>new Promise(resolve=>setImmediate(resolve));
const walk=e=>[e,...e.children.flatMap(walk)];
const find=(e,t)=>walk(e).find(x=>x.textContent===t);
const allText=e=>walk(e).map(x=>x.textContent).join(' ');
const one='11111111-1111-4111-8111-111111111111';
const two='22222222-2222-4222-8222-222222222222';
let row={application_id:one,phase:'new',version:0,payer:null};
let safe=true, offline=false;
const calls=[];
const client={functions:{invoke:async(name,{body})=>{
  calls.push({name,body});
  assert.equal(name,'red-trends-v4-trial');
  if(offline)return {error:Error('offline')};
  if(!safe)return {data:{entries:[row]}};
  const meta={mode:'simulation',paid_orders_enabled:false};
  switch(body.action){
    case 'list':return{data:{...meta,entries:[row]}};
    case 'invite':row={...row,phase:'invited',version:1,payer:body.payer};break;
    case 'consent':row={...row,phase:'consented',version:2};break;
    case 'simulate':row={...row,phase:'simulated',version:3};break;
    case 'check_connection':return{data:{...meta,connection:{state:'verified'}}};
    default:throw Error('Unexpected action '+body.action);
  }
  return{data:meta};
}}};
const root=new Element('div');
let close=mountScreening(client,root,'landlord',two);await wait();
assert.match(allText(root),/not available for the staging trial/);
assert.equal(find(root,'Request simulated consent'),undefined);
find(root,'View other test applications').onclick();
assert.ok(find(root,'Request simulated consent'));
assert.ok(find(root,'Check sandbox connection'));
approved=false;
await find(root,'Request simulated consent').onclick();
assert.equal(calls.length,1);
approved=true;
await find(root,'Check sandbox connection').onclick();
assert.match(allText(root),/authentication verified/);
assert.deepEqual(calls.at(-1).body,{role:'landlord',action:'check_connection',ref:one,version:0});
await find(root,'Request simulated consent').onclick();
assert.equal(row.phase,'invited');
assert.equal(row.payer,'landlord');
assert.match(allText(root),/Awaiting test consent/);
close();
assert.equal(root.children.length,0);
close=mountScreening(client,root,'tenant');await wait();
assert.equal(find(root,'Check sandbox connection'),undefined);
await find(root,'Consent to simulation').onclick();
assert.equal(row.phase,'consented');
await find(root,'Simulate completion — $0').onclick();
assert.equal(row.phase,'simulated');
assert.match(allText(root),/Simulation complete/);
assert.equal(find(root,'Simulate completion — $0'),undefined);
offline=true;
await find(root,'Refresh').onclick();
assert.match(allText(root),/Trial action unavailable/);
assert.equal(find(root,'Simulation complete'),undefined);
offline=false;safe=false;
await find(root,'Refresh').onclick();
assert.match(allText(root),/staging-only function could not be verified/);
assert.equal(find(root,'Check sandbox connection'),undefined);
close();
assert.ok(calls.every(c=>c.name==='red-trends-v4-trial'&&!['submit','checkout','order'].includes(c.body.action)));
let resolveLate;
const delayed={functions:{invoke:()=>new Promise(resolve=>{resolveLate=resolve})}};
close=mountScreening(delayed,root,'landlord');close();
resolveLate({data:{mode:'simulation',paid_orders_enabled:false,entries:[row]}});
await wait();
assert.equal(root.children.length,0);
for(const file of ['landlord.html','tenant.html']){
  const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.match(html,/id="rtScreening"/);
  assert.match(html,/red-trends-v4\/trial-ui\.mjs\?v=2/);
  assert.ok(!html.includes("import('./screening.js"));
}
console.log('PASS: dashboard routing, no unintended applicant selection, simulated payer and consent workflow, fixed trial endpoint, fail-closed contract, unavailable service, stale mount protection, and no checkout or provider orders.');
