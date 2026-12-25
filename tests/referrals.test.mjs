import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const token='3'.repeat(32),storage=new Map();
globalThis.sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
globalThis.location=new URL('https://rentboss1.com/?invite='+token+'&utm_source=facebook');
const a={href:'https://rentboss1.com/register.html?role=tenant'};
class Node {
 constructor(tag){this.tag=tag;this.children=[];this.isConnected=true}
 setAttribute(k,v){this[k]=v}
 replaceChildren(...v){this.children=v}
 append(...v){this.children.push(...v)}
}
globalThis.document={referrer:'',querySelectorAll:()=>[a],createElement:t=>new Node(t),getElementById:()=>null};
test('invitation survives registration and clears after signup',async()=>{
 const src=await import('../referral.js?landing');
 assert.equal(src.referralSource,'facebook');
 assert.equal(src.inviteCode,token);
 assert.equal(a.href,'https://rentboss1.com/register.html?role=tenant&invite='+token);
 globalThis.location=new URL('https://rentboss1.com/register.html');
 const next=await import('../referral.js?register');
 assert.equal(next.inviteCode,token);
 next.clearReferral();
 assert.equal(storage.size,0);
 globalThis.location.search='?invite=bad';
 assert.equal((await import('../referral.js?bad')).inviteCode,'');
});
test('menus and registration',()=>{
 for(const p of ['index','login','register','screening-preview','property','privacy','terms','referrals','landlord','tenant','admin'])assert.ok(read(p+'.html').includes('href="referrals.html">$100.00 For Referral')||read(p+'.html').includes('aria-current="page">$100.00 For Referral'));
 assert.match(read('portal-nav.js'),/\['referrals','My Referrals'\]/);
 assert.ok(read('portal-nav.js').includes("link('$100.00 For Referral','referrals.html'"));
 assert.match(read('register.html'),/rb_invite:inviteCode/);
});
test('only personal links are shared and names are private by default',async()=>{
 const {loadPanel,shareLinks,clearPanel}=await import('../referrals.js');
 const root=new Node('div');
 const url='https://rentboss1.com/?invite='+token;
 const links=shareLinks(url);
 const targets=new Map(links);
 for(const name of ['Facebook','WhatsApp','LinkedIn','X','Telegram','Threads','Bluesky','Reddit','Tumblr','LINE','Pinterest'])assert.equal(new URL(targets.get(name)).protocol,'https:');
 const gmail=new URL(targets.get('Email'));
 assert.equal(gmail.hostname,'mail.google.com');
 assert.equal(gmail.searchParams.get('view'),'cm');
 assert.equal(gmail.searchParams.get('su'),'Join me on RentBoss1');
 const body=gmail.searchParams.get('body');
 assert.ok(body.includes('$100 ')&&body.endsWith(url));
 for(const [userAgent,separator] of [['Android','?'],['iPhone','&']]){
  assert.equal(new Map(shareLinks(url,{userAgent})).get('Text message'),'sms:'+separator+'body='+encodeURIComponent(body));
 }
 for(const [,link] of links)assert.ok(decodeURIComponent(link).includes(url));
 const data={code:token,due_cents:10000,signups:[{role:'tenant',status:'Approved tenant',due_cents:0,name:null,date:'2026-12-24'},{role:'landlord',due_cents:10000,reward_cents:10000,name:'Sam',date:'2026-12-24'}]};
 await loadPanel(root,{rpc:async key=>{assert.equal(key,'rb_my_referrals');return {data}}});
 const videoUrl='https://youtube.com/shorts/uMiAnVLg2fQ?is=4HVVtjq4TP-9ry8b';
 const [personalHeading,personalField,videoActions,videoStatus]=root.children;
 assert.equal(personalHeading.textContent,'YouTube advertisement and your personal referral link');
 assert.equal(personalField.tag,'textarea');
 assert.equal(personalField.value,videoUrl+'\n\n'+url);
 assert.equal(personalField.readOnly,true);
 const [copyBoth,copyVideo,watchVideo]=videoActions.children;
 assert.equal(watchVideo.href,videoUrl);
 assert.equal(watchVideo.target,'_blank');
 assert.equal(watchVideo.rel,'noopener noreferrer');
 const captured=[];
 const clipboardDescriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async v=>captured.push(v)}});
 try{await copyBoth.onclick();assert.deepEqual(captured,[videoUrl+'\n\n'+url]);assert.equal(videoStatus.textContent,'Both links copied.');await copyVideo.onclick();assert.deepEqual(captured,[videoUrl+'\n\n'+url,videoUrl]);assert.equal(videoStatus.textContent,'YouTube advertisement link copied.');}
 finally{if(clipboardDescriptor)Object.defineProperty(navigator,'clipboard',clipboardDescriptor);else delete navigator.clipboard;}
 assert.ok(JSON.stringify(root).includes('Private member'));
 assert.ok(JSON.stringify(root).includes('Sam'));
 for(const v of ['Total due to you: $100.00','Approved tenant','Landlord','$0.00','table','3333','Show all sharing options','Share & Earn $100','Instagram','TikTok','YouTube','QR code'])assert.ok(JSON.stringify(root).includes(v),v);
 let resolve;
 const loading=loadPanel(root,{rpc:()=>new Promise(r=>resolve=r)});
 clearPanel(root);resolve({data});await loading;
 assert.equal(root.children.length,0);
});
test('new and historical reward amounts are displayed accurately',async()=>{
 const {rewardMessage}=await import('../referrals.js');
 for(const role of ['tenant','landlord']){
  assert.match(rewardMessage({role,due_cents:0}),/\$100\.00 when/);
  for(const cents of [1000,10000]){
   const dollars='$'+(cents/100).toFixed(2);
   assert.ok(rewardMessage({role,due_cents:cents,reward_cents:cents}).startsWith(dollars+' due to you'));
   assert.equal(rewardMessage({role,status:'Reward paid',due_cents:0,reward_cents:cents}),dollars+' reward paid');
  }
  assert.equal(rewardMessage({role,status:'Reward paid'}),'Reward paid · amount unavailable');
 }
});
test('admin settlement prompts use the credited amount and terms describe both events',()=>{
 const admin=read('admin.html');
 assert.ok(admin.includes("const amount=settle?'$'+(entry.due_cents/100).toFixed(2):'$100.00'"));
 assert.ok(admin.includes("Record '+amount+' paid"));
 assert.ok(admin.includes("No funds transferred"));
 const terms=read('terms.html');
 assert.ok(terms.includes('$100 USD'));
 assert.ok(terms.includes('first paid RentBoss1 membership verified'));
 assert.ok(terms.includes('first qualifying lease'));
 assert.ok(terms.includes('retain their original amount'));
});
