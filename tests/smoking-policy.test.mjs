import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {smokingPolicy,selectSmokingPolicy,bindSmokingPolicy} from '../smoking-policy.js';
import {renderFields,saveDraft,tenantRequests} from '../rentals.js';
class Element extends EventTarget {
  constructor(tag){super();this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.value='';this.checked=false;this.disabled=false;this.textContent='';this.style={};}
  append(...children){for(const c of children){this.children.push(c);c.parentElement=this;}}
  prepend(...children){for(const c of children)c.parentElement=this;this.children.unshift(...children);}
  replaceChildren(...children){this.children=[];this.append(...children);}
  add(c){this.append(c);}
  setAttribute(){}
  querySelectorAll(s){return this.children.flatMap(c=>[c,...c.querySelectorAll('*')]).filter(c=>s==='*'||(s.startsWith('[data-')?Object.hasOwn(c.dataset,s.slice(6,-1).replace(/-([a-z])/g,(_,x)=>x.toUpperCase())):c.tagName===s.toUpperCase()));}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
globalThis.Option=class extends Element{constructor(label,value){super('option');this.textContent=label;this.value=value;}};
const elements=Object.fromEntries(['requests','checks','applicationForm','answers','formStatus'].map(k=>[k,new Element('div')]));
const form=elements.applicationForm;form.append(new Element('fieldset'));
form.elements=Object.fromEntries(['full_name','email','phone','code'].map(k=>[k,new Element('input')]));
globalThis.document={createElement:tag=>new Element(tag),getElementById:id=>elements[id]};
globalThis.location={search:''};
const none=new Element('input'),outside=new Element('input');
bindSmokingPolicy(none,outside);
none.checked=true;none.dispatchEvent(new Event('change'));
outside.checked=true;outside.dispatchEvent(new Event('change'));assert.equal(none.checked,false);
none.checked=true;none.dispatchEvent(new Event('change'));assert.equal(outside.checked,false);
assert.throws(()=>selectSmokingPolicy(true,true));
assert.equal(selectSmokingPolicy(false,false),'');
assert.equal(selectSmokingPolicy(true,false),'none');
assert.equal(selectSmokingPolicy(false,true),'outside');
assert.equal(smokingPolicy({rb_amenities:{smoking_policy:'outside'}}),'outside');
assert.equal(smokingPolicy({smoking_policy:'outside'}),'outside');
assert.equal(smokingPolicy({smoking_policy:['none']}),'');
for(const invalid of [null,{},'both',['none','outside'],'constructor'])assert.equal(smokingPolicy({rb_amenities:{smoking_policy:invalid}}),'');
const root=new Element('div');
renderFields(root,{smoke:true,does_not_smoke:true,age:'40'},{property:{rb_amenities:{smoking_policy:'none'}}});
let policies=root.querySelectorAll('[data-smoking-policy]');
assert.deepEqual(policies.map(x=>x.checked),[true,false]);
assert(policies.every(x=>x.parentElement.parentElement.disabled));
assert(root.querySelectorAll('[data-answer]').find(x=>x.dataset.answer==='does_not_smoke').checked);
let params;
await saveDraft({rpc:async(name,args)=>{params=args;return{data:true}}},root,{email:'t@example.test',phone:'123'},'code');
assert.equal(params.answers_in.does_not_smoke,true);
assert.equal(params.answers_in.smoke,true);
assert.equal(params.personal_in.age,'40');
assert(!('smoking_policy' in params.answers_in));
assert(!('none' in params.answers_in)&&!('outside' in params.answers_in));
root.querySelectorAll('[data-answer]').find(x=>x.dataset.answer==='does_not_smoke').checked=false;
await saveDraft({rpc:async(name,args)=>{params=args;return{data:true}}},root,{},'code');
assert(!('does_not_smoke' in params.answers_in));
renderFields(root,{smoke:true},{review:true});
assert.equal(root.querySelectorAll('[data-answer]').find(x=>x.dataset.answer==='does_not_smoke').checked,false);
assert(!root.querySelectorAll('[data-answer]').some(x=>x.dataset.answer==='smoke'));
const first='11111111-1111-1111-1111-111111111111', second='22222222-2222-2222-2222-222222222222';
const pending={};
const db={rpc:async()=>({data:[]}),auth:{getUser:async()=>({data:{user:{email:'t@example.test'}}})},from:table=>({select:columns=>{assert.equal(table,'rentboss_public_listings');assert.equal(columns,'smoking_policy');return {eq:(key,code)=>({maybeSingle:()=>new Promise(resolve=>pending[code]=resolve)})};}})};
await tenantRequests(db);
const code=form.elements.code;
code.value=first;const old=code.oninput();
code.value=second;const current=code.oninput();
pending[second]({data:{smoking_policy:'outside'}});await current;
pending[first]({data:{smoking_policy:'none'}});await old;
assert.deepEqual(elements.answers.querySelectorAll('[data-smoking-policy]').map(x=>x.checked),[false,true]);
code.value='';await code.oninput();
assert.deepEqual(elements.answers.querySelectorAll('[data-smoking-policy]').map(x=>x.checked),[false,false]);
const landlord=await readFile(new URL('../landlord.html',import.meta.url),'utf8');
assert.match(landlord,/extras\.smoking_policy=policy/);
assert.match(landlord,/bindSmokingPolicy\(\$\('smokingNone'\),\$\('smokingOutside'\)\)/);
console.log('PASS: exclusive landlord policy selection, read-only policy, independent tenant declaration, legacy draft preservation, private answer separation, and stale property lookup prevention.');
