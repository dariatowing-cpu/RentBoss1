import assert from 'node:assert/strict';
import {inlineDeletion,cleanupCandidates,mountSentMessageDeletion,mountCategoryDeletion} from '../record-cleanup.js';
class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.checked=false;this.disabled=false;this.textContent='';this.isConnected=true;}
  setAttribute(){}
  contains(child){return this===child||this.children.some(x=>typeof x==='object'&&x.contains(child));}
  append(...children){for(const child of children){this.children.push(child);if(typeof child==='object')child.parent=this;}}
  prepend(child){this.children.unshift(child);child.parent=this;}
  replaceChildren(){this.children=[];}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);this.isConnected=false;}
}
globalThis.document={createElement:tag=>new Element(tag)};
let confirmed=false;globalThis.confirm=()=>confirmed;
const calls=[];
let response={data:{deleted_ids:['a'],deleted_count:1}};
const client={rpc:async(name,args)=>{calls.push(args);return args.p_ids?response:{data:[{record_id:'a',label:'Sent message'}]}}};
const root=new Element('div'),container=new Element('div'),a=new Element('article'),b=new Element('article');container.append(a,b);
let refreshed=0;const ui=inlineDeletion(client,root,'applications',{refresh:async n=>{refreshed=n},label:'applications'});
ui.attach(a,'a');ui.attach(b,'b');await ui.loadEligibility();
const [checkLabel,clear,del,count]=root.children[0].children;
const all=checkLabel.children[0],checkA=a.children[0].children[0],checkB=b.children[0].children[0];
assert.equal(checkA.disabled,false);assert.equal(checkB.disabled,true);assert.equal(del.disabled,true);
all.checked=true;all.onchange();
assert.equal(checkA.checked,true);assert.equal(checkB.checked,false);assert.equal(del.disabled,false);
assert.equal(count.textContent,'1 selected of 1 eligible');
clear.onclick();assert.equal(checkA.checked,false);assert.equal(del.disabled,true);
checkA.checked=true;checkA.onchange();await del.onclick();assert.equal(calls.length,1);
confirmed=true;response={error:{message:'Protected record',code:'P0001'}};await del.onclick();assert.equal(container.children.length,2);assert.match(root.children[1].textContent,/Deletion not confirmed/);
response={data:{deleted_ids:['a'],deleted_count:1}};await del.onclick();
assert.deepEqual(calls.at(-1),{p_view:'landlord',p_kind:'applications',p_ids:['a']});assert.equal(container.children.length,1);assert.equal(refreshed,1);
assert.equal(del.disabled,true);assert.equal(count.textContent,'0 selected of 0 eligible');
const rows=await cleanupCandidates(client,'landlord','messages');assert.deepEqual(rows,[{record_id:'a',label:'Sent message'}]);
const sent=new Element('div');await mountSentMessageDeletion(client,sent);
assert.equal(sent.children[0].textContent,'Sent application messages');assert.equal(sent.children[4].children.length,1);
console.log('PASS: inline selection, protected records, check all, uncheck all, cancellation, failed deletion, verified receipt, message list');

for(const view of ['tenant','admin']){
  const panel=new Element('div');
  response={data:{deleted_ids:['a'],deleted_count:1}};
  await mountCategoryDeletion(client,panel,'lease_drafts',{view,title:'Lease drafts',label:'leases'});
  const toolbar=panel.children[2],bar=toolbar.children[0];
  const selectAll=bar.children[0].children[0],deleteBtn=bar.children[2];
  selectAll.checked=true;selectAll.onchange();await deleteBtn.onclick();
  assert.deepEqual(calls.at(-1),{p_view:view,p_kind:'lease_drafts',p_ids:['a']});
}
console.log('PASS: tenant and administrator category deletion use the correct server role and exact IDs');
