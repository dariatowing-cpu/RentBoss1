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
