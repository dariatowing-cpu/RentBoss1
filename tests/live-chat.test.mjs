import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const text=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const browser=text('live-conversation.mjs');
const {advanceChat,livePollMs}=await import('data:text/javascript;base64,'+Buffer.from(browser.replace(/\nmountLiveConversation\(\);?\n/g,'\n')).toString('base64'));
test('poll merges messages in ID order without duplicates, preserving large IDs as strings',()=>{
 const row=(id,body=id)=>({id,body});
 assert.deepEqual(advanceChat([row('9'),row('100')],[row('10'),row('100','updated'),row('100000000000000001')]),[row('9'),row('10'),row('100','updated'),row('100000000000000001')]);
 assert.equal(livePollMs,3000);
});
test('the live messenger mounts only in authorized landlord and tenant flows',()=>{
 const l=text('landlord.html'),t=text('tenant.html'),a=text('admin.html');
 assert.match(l,/mountLiveConversation\(\$\('rbLiveConversation'\),supabase,\(\)=>authorized&&userId===chatOwner\)/);
 assert.match(t,/mountLiveConversation\(document.getElementById\('rbLiveConversation'\),client,\(\)=>historyAllowed&&!portal.hidden\)/);
 assert.doesNotMatch(a,/rbLiveConversation|live-conversation.mjs/);
 assert.doesNotMatch(browser,/innerHTML|localStorage|sessionStorage/);
});
test('online contact opens a direct chat and sends without a property',async t=>{
 class Element {
  constructor(tag){this.tag=tag;this.children=[];this.isConnected=true;this.style={};}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  contains(child){return this.children.includes(child);}
  get options(){return this.children;}
  getClientRects(){return [1];}
  setAttribute(){}
 }
 const listeners={};
 const dom={createElement:tag=>new Element(tag),addEventListener(k,f){listeners[k]=f;},removeEventListener(k){delete listeners[k];}};
 Object.assign(globalThis,{document:dom,window:dom,Option:Element});
 const {mountLiveConversation}=await import('../live-conversation.mjs');
 const calls=[],root=new Element('div');
 const db={rpc:async(name,args)=>{
  calls.push([name,args]);
  return {data:name==='rb_direct_chat_v1'&&args.p_action==='list'?[{peer:'123',online:true,other_name:'Pat',other_role:'Tenant'}]:[]};
 }};
 const dispose=mountLiveConversation(root,db,()=>true);
 t.after(()=>{dispose();for(const k of ['window','document','Option'])delete globalThis[k];});
 const panel=root.children[0];
 panel.ontoggle();
 await new Promise(r=>setImmediate(r));
 const count=()=>calls.filter(([n,a])=>n==='rb_direct_chat_v1'&&a.p_action==='list').length;
 assert.equal(count(),1);
 panel.open=false;
 await listeners['rb-refresh-members']();
 await new Promise(r=>setImmediate(r));
 assert.equal(panel.open,true);
 assert.equal(count(),2);
 panel.children.find(x=>x.children[0]?.tag==='button').children[0].onclick();
 await new Promise(r=>setImmediate(r));
 const form=panel.children.find(x=>x.tag==='form');
 assert.equal(form.hidden,false);
 form.children[0].children[0].value='Hello';
 await form.onsubmit({preventDefault(){}});
 const [name,args]=calls.find(([,a])=>a.p_action==='send');
 assert.equal(name,'rb_direct_chat_v1');
 assert.equal(args.p_peer,'123');
 assert.equal(args.p_body,'Hello');
 assert.ok(!('p_property' in args));
});
