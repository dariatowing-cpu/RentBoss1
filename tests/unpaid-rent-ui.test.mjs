import assert from 'node:assert/strict';
import {mountUnpaidRent} from '../unpaid-rent.js';
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.isConnected=true;this.attributes={};this.value='';this.checked=false;this.disabled=false;this.textContent='';}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this.attributes[k]=v}
}
globalThis.document={createElement:t=>new Element(t)};
globalThis.confirm=()=>true;
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
const owner='landlord-test';
const rows={lease_drafts:[],lease_agreements:[],applications:[],tenants:[{id:'t1',landlord_id:owner,property_id:'p',full_name:'Fictional A',email:'a@example.invalid',phone:'+15555550123',monthly_rent:1500,status:'active'},{id:'t2',landlord_id:owner,property_id:'q',full_name:'Fictional B',email:'b@example.invalid',phone:'+15555550124',monthly_rent:1200,status:'active'}],rb_unpaid_rent_balances:[{id:'b1',landlord_id:owner,source:'tenancy',lease_id:'t1',due_date:'2020-01-01',rent_due:1500,received:500,balance:1000}],rb_unpaid_rent_notices:[]};
const client={from(table){let payload;const chain={select(){return chain},eq(){return chain},order(){return chain},range(){return Promise.resolve({data:rows[table]})},insert(p){payload=p;return chain},single(){let row={...payload,id:'n1',confirmed_at:new Date().toISOString()};rows[table].push(row);return Promise.resolve({data:row});}};return chain;}};
const root=new Element('div');
let close=await mountUnpaidRent(client,root,{owner,landlord:{name:'Fictional Landlord',contact:'landlord@example.invalid'},properties:[{id:'p',property_name:'Unit 1'},{id:'q',property_name:'Unit 2'}],active:()=>true});
function walk(n){return [n,...n.children.filter(x=>typeof x==='object').flatMap(walk)]}
try{
 const get=predicate=>walk(root).find(predicate);
 assert.equal(get(n=>n.attributes['aria-label']==='Select Fictional B').disabled,true);
 const check=get(n=>n.tagName==='label'&&n.textContent.startsWith('Check all')).children[0];
 check.checked=true;check.onchange();
 assert.equal(get(n=>n.attributes['aria-label']==='Select Fictional A').checked,true);
 get(n=>n.textContent==='Prepare selected warnings').onclick();
 const send=get(n=>n.textContent==='Confirm sent and save history');assert.equal(send.disabled,true);
 const a=get(n=>n.textContent==='Open email');assert.match(a.href,/a%40example.invalid/);
 a.onclick({preventDefault(){}});assert.equal(send.disabled,false);
 await send.onclick();assert.equal(rows.rb_unpaid_rent_notices.length,1);assert.equal(rows.rb_unpaid_rent_notices[0].recipient,'a@example.invalid');
 assert.ok(get(n=>n.textContent==='Recorded as sent by landlord · Fictional A'));
 console.log('PASS: simulated UI, selection, per-recipient composer, confirmation and history');
}finally{close();}
