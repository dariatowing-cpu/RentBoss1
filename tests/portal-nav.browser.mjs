// Actual local HTML modules with a synthetic, in-memory Supabase-compatible
// interface. No production account, remote data, payment or screening request.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PORTAL_NAV} from '../portal-nav.js';
const root=path.dirname(fileURLToPath(new URL('../config.js',import.meta.url)));
const fixture=`
let role=sessionStorage.getItem('fixture-role')||'guest';
const user={id:'11111111-1111-4111-8111-111111111111',email:'fixture@example.test',user_metadata:{full_name:'Fictional Tester',requested_role:'admin'}};
const current=()=>role==='guest'?null:user;
const callbacks=[];
const session=()=>current()?{user}:null;
const auth={
 getUser:async()=>({data:{user:current()},error:null}),
 getSession:async()=>({data:{session:session()},error:null}),
 onAuthStateChange(fn){callbacks.push(fn);queueMicrotask(()=>fn('INITIAL_SESSION',session()));return {data:{subscription:{unsubscribe(){}}}};},
 async signOut(){role='guest';sessionStorage.setItem('fixture-role',role);for(const cb of callbacks)cb('SIGNED_OUT',null);return {error:null};}
};
const properties=[];
function from(table){
 let single=false;
 const q={
 insert(record){if(table!=='properties')throw Error(table);properties.push({...record,id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});return q},
 update(record){if(table!=='properties')throw Error(table);Object.assign(properties[0],record);return q},
 select(){return q},eq(){return q},neq(){return q},not(){return q},is(){return q},in(){return q},or(){return q},match(){return q},order(){return q},limit(){return q},range(){return q},
 maybeSingle(){single=true;return q},single(){single=true;return q},
 then(resolve,reject){let data=[];
  if(table==='properties')data=structuredClone(properties);
  if(table==='admin_users')data=['admin','multi'].includes(role)?[{user_id:user.id}]:[];
  if(table==='landlords')data=['landlord','multi','pending'].includes(role)?[{id:user.id,status:role==='pending'?'pending':'approved',full_name:'Fictional Owner'}]:[];
  if(table==='rentboss_public_listings')data=[{id:'22222222-2222-4222-8222-222222222222',address:'22 Example Road',city:'Sample City',state:'NY',rent:1000,price:1000,is_available:true,description:'Test listing'}];
  return Promise.resolve({data:single?data[0]||null:data,error:null,count:data.length}).then(resolve,reject);}
 };return q;
}
const client={auth,from,rpc:async(name,args)=>{
 if(name==='rb_tenant_status')return {data:['tenant','multi'].includes(role)?'approved':'pending'};
 if(name==='rb_requests_api'&&args?.op==='counts')return {data:{sent:0,invited:0}};
 return {data:[]};
},storage:{from(){return {upload:async(path,blob)=>{if(blob.type!=='image/jpeg'||!blob.size)throw Error('Expected JPEG');window.testUpload=path;return {error:null}},list:async()=>({data:[]}),createSignedUrl:async()=>({data:null})}}},functions:{invoke:async()=>({error:{message:'Disabled test sandbox'}})}};
export async function db(){return client;}
export const $=id=>document.getElementById(id);
export const say=message=>{const e=$('notice');if(e)e.textContent=message;};
`;
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
 if(name!=='supabase/functions/red-trends/rules.js'&&!/^[a-zA-Z0-9._-]+$/.test(name)){res.writeHead(404);res.end();return;}
 try{
 const data=name==='config.js'?fixture:await readFile(path.join(root,name));
 res.writeHead(200,{'content-type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':name.endsWith('.html')?'text/html':'application/octet-stream'});res.end(data);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
const contexts=[];
let step='boot';
async function pageFor(role,width=1280){
 const ctx=await browser.newContext({viewport:{width,height:860}});contexts.push(ctx);
 await ctx.addInitScript(r=>{if(!sessionStorage.getItem('fixture-role'))sessionStorage.setItem('fixture-role',r)},role);
 await ctx.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await ctx.newPage();p.setDefaultTimeout(9000);
 p.on('pageerror',err=>console.log('Page error:',err.message.slice(0,180)));return p;
}
async function verify(p,role,name){
 const bar=p.locator('#rbPortalNav');
 await p.waitForFunction(()=>document.getElementById('rbPortalNav')&&!document.getElementById('rbPortalNav').hidden);
 assert.equal(await bar.locator('.rb-portal-role').textContent(),PORTAL_NAV[role]?.label||'Account not approved');
 assert.equal(await bar.locator('.rb-portal-name').textContent(),'Welcome, '+name);
 assert.equal(await bar.locator('.rb-portal-tab').count(),PORTAL_NAV[role]?.tabs.length||0);
 const links=await bar.locator('.rb-portal-tab').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
 assert.deepEqual([...links].sort(),(PORTAL_NAV[role]?.tabs.map(([id])=>PORTAL_NAV[role].page+'#'+id)||[]).sort());
 return bar;
}
async function click(el){
 await el.waitFor({state:'attached'});
 if(await el.isVisible())try{await el.click({timeout:1500});return}catch{}
 await el.evaluate(e=>e.click());
}
try {
 for(const [role,data] of Object.entries(PORTAL_NAV)){
  step=role+' initial';const p=await pageFor(role,role==='tenant'?390:role==='landlord'?1540:1280);
  await p.goto(origin+'/'+data.page+'#'+data.tabs[0][0]);
  const bar=await verify(p,role,role==='landlord'?'Fictional Owner':'Fictional Tester');
  assert.equal(await p.locator('#rbFallbackHeader').evaluate(e=>e.hidden),true);
  if(role==='landlord'){
   const top=await bar.locator('.rb-portal-actions').locator('a,button').allTextContents();
   const columns=await bar.evaluate(root=>{
    const positions=selector=>[...root.querySelectorAll(selector)].map(el=>[el.offsetLeft,el.offsetWidth]);
    return {upper:positions('.rb-portal-account .rb-portal-home,.rb-portal-actions a,.rb-portal-actions button'),
     lower:positions('.rb-portal-tabs a')};
   });
   assert.deepEqual(columns.upper,columns.lower,'Landlord rows share column edges');
   assert.deepEqual(top,['Tools','Home','Refresh','Sign out','Marketing','Manage & Delete Records','Tenants']);
   assert.deepEqual(await bar.locator('.rb-portal-tabs .rb-portal-tab').allTextContents(),['My Properties','Tenant Applications','Messages','Leases','Background Checks','Rent Payments','Report Unpaid Rent','Subscription']);
   const rows=await bar.evaluate(e=>{const top=[...e.querySelectorAll('.rb-portal-actions a,.rb-portal-actions button')].map(n=>n.getBoundingClientRect().top),tabs=[...e.querySelectorAll('.rb-portal-tabs a')].map(n=>n.getBoundingClientRect().top);return {top,tabs}});
   assert.ok(Math.max(...rows.top)-Math.min(...rows.top)<8,'utility buttons on one row');
   assert.ok(Math.max(...rows.tabs)-Math.min(...rows.tabs)<8,'workflow tabs on one row');
   assert.ok(Math.min(...rows.tabs)>Math.max(...rows.top),'workflow underneath utilities');
   await click(bar.locator('[data-portal-section=toolsSection]'));
   await p.locator('#toolsSection').waitFor({state:'visible'});
   await click(p.locator('#toolsSection a[href="#unpaidRentSection"]'));
   await p.locator('#unpaidRentSection').waitFor({state:'visible'});
   assert.equal(await bar.locator('[aria-current=page]').getAttribute('data-portal-section'),'unpaidRentSection');
   await click(bar.locator('[data-portal-section=propertySection]'));
  }
  for(const [id,label] of data.tabs){
   step=role+' '+label;await click(bar.locator('[data-portal-section="'+id+'"]'));
   await p.waitForFunction(id=>{const e=document.getElementById(id);return e&&!e.hidden&&!e.classList.contains('hidden');},id);
   assert.equal(await bar.locator('[aria-current=page]').getAttribute('data-portal-section'),id);
   assert.ok(new URL(p.url()).hash==='#'+id||id===data.tabs[0][0]);
   for(const [other] of data.tabs.filter(t=>t[0]!==id))assert.equal(await p.locator('#'+other).evaluate(e=>e.hidden||e.classList.contains('hidden')),true,other);
  }
  step=role+' reload direct section';
  const target=data.tabs.at(-1)[0];
  await p.goto(origin+'/'+data.page+'#'+target);
  await verify(p,role,role==='landlord'?'Fictional Owner':'Fictional Tester');
  assert.equal(await bar.locator('[aria-current=page]').getAttribute('data-portal-section'),target);
  assert.equal(await bar.evaluate(e=>getComputedStyle(e).position),'sticky');
  for(const width of [1600,1551,1391,1280,1111,1035,768,701,390,320]){
   await p.setViewportSize({width,height:860});
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   const layout=await bar.evaluate(root=>{
    const rows={},nav=root.querySelector('nav');
    for(const tab of nav.children){
     const y=tab.offsetTop;
     rows[y]=(rows[y]||0)+1;
    }
    const current=nav.querySelector('[aria-current]')?.getBoundingClientRect();
    const bounds=nav.getBoundingClientRect();
    const actions=root.querySelector('.rb-portal-actions');
    return {counts:Object.values(rows),overflow:root.scrollWidth-root.clientWidth,
     visible:!current||(current.left>=bounds.left-1&&current.right<=bounds.right+1),
     aligned:actions.querySelector('.rb-portal-home').offsetTop===actions.querySelector('.rb-portal-signout').offsetTop};
   });
   assert.ok(layout.overflow<=1&&layout.visible,JSON.stringify({role,width,layout}));
   if(width>700)assert.ok(Math.min(...layout.counts)>1,JSON.stringify({role,width,layout}));
   if(role==='tenant')assert.ok(layout.aligned,'Home and Sign out at '+width);
  }
  await p.setViewportSize({width:role==='tenant'?390:1540,height:860});
  if(role==='landlord')await p.screenshot({path:'/tmp/rb-nav-desktop.png'}).catch(()=>{});
  if(role==='tenant'){
   const overflow=await bar.locator('nav').evaluate(e=>({width:e.clientWidth,scrollWidth:e.scrollWidth,wrap:getComputedStyle(e).flexWrap,scrollLeft:e.scrollLeft}));
   assert.equal(overflow.wrap,'nowrap');assert.ok(overflow.scrollWidth>overflow.width,JSON.stringify(overflow));
   await p.screenshot({path:'/tmp/rb-nav-mobile.png'}).catch(()=>{});
  }
  console.log('PASS: '+role+' '+data.tabs.length+' buttons, correct active section, role/name, deep links, sticky header');
 }
 step='register and edit a property';
 const owner=await pageFor('landlord',1262);
 await owner.goto(origin+'/landlord.html#propertySection');
 await verify(owner,'landlord','Fictional Owner');
 assert.ok(await owner.locator('#propertyForm').isHidden());
 await owner.getByRole('button',{name:'Register New Property'}).click();
 await owner.waitForURL('**/landlord.html#registerProperty');
 await owner.locator('#propertyForm').waitFor();
 assert.ok(await owner.locator('#propertySection').isHidden());
 await owner.reload();
 await owner.locator('#propertyForm').waitFor();
 await owner.locator('#propertyName').fill('Test house');
 await owner.locator('#propertyAddress').fill('1 Sample Lane');
 await owner.locator('#propertyCity').fill('Miami');
 await owner.locator('#propertyState').selectOption('FL');
 await owner.locator('#propertyRent').fill('1800');
 const photo=await owner.locator('#propertyFormHeading').screenshot();
 await owner.locator('#propertyPhotos').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:photo});
 await owner.locator('#propertySave').click();
 await owner.locator('#properties h3').waitFor();
 assert.ok(await owner.evaluate(()=>window.testUpload));
 assert.ok(await owner.locator('#propertyForm').isHidden());
 await owner.locator('#properties').getByRole('button',{name:'Edit',exact:true}).click();
 await owner.locator('#propertyForm').waitFor();
 assert.equal(await owner.locator('#propertyName').inputValue(),'Test house');
 await owner.locator('#propertyName').fill('Updated house');
 await owner.locator('#propertySave').click();
 await owner.locator('#properties h3').filter({hasText:'Updated house'}).waitFor();
 assert.equal(await owner.locator('#properties h3').count(),1);
 await owner.setViewportSize({width:390,height:800});
 await owner.locator('#registerPropertyButton').click();
 await owner.locator('#propertyForm').waitFor();
 assert.equal(await owner.locator('#propertyName').inputValue(),'');
 await owner.locator('#propertyEditor a[href="#propertySection"]').click();
 await owner.locator('#propertySection').waitFor();
 console.log('PASS: separate property page, photo upload, save, edit and mobile return');
 step='mobile landlord header';
 const compact=await pageFor('landlord',390);
 await compact.goto(origin+'/landlord.html#toolsSection');
 const compactBar=await verify(compact,'landlord','Fictional Owner');
 assert.equal(await compactBar.locator('[aria-current=page]').getAttribute('data-portal-section'),'toolsSection');
 assert.equal(await compactBar.locator('.rb-portal-tabs').evaluate(e=>getComputedStyle(e).flexWrap),'nowrap');
 assert.ok(await compactBar.evaluate(e=>e.scrollWidth<=e.clientWidth+2),'no horizontal header overflow');
 await click(compactBar.locator('[data-portal-section=marketingSection]'));
 await compact.locator('#marketingSection').waitFor({state:'visible'});
 console.log('PASS: landlord Tools and utility buttons work on mobile');
 step='public navigation';const p=await pageFor('landlord');
 for(const page of ['index.html','property.html?id=22222222-2222-4222-8222-222222222222','login.html','register.html','screening-preview.html']){
  await p.goto(origin+'/'+page);await verify(p,'landlord','Fictional Owner');
 }
 for(const [role,width,active] of [['landlord',390,'screeningSection'],['tenant',1280,'screening']]){
  const screen=await pageFor(role,width);
  await screen.goto(origin+'/screening-preview.html');
  const menu=await verify(screen,role,role==='landlord'?'Fictional Owner':'Fictional Tester');
  assert.equal(await menu.locator('[aria-current=page]').getAttribute('data-portal-section'),active);
  assert.ok(await menu.locator('.rb-portal-refresh').isVisible());
  assert.ok(await menu.evaluate(e=>e.scrollWidth<=e.clientWidth+2));
  await screen.getByText('Request tenant consent',{exact:true}).waitFor();
  await click(menu.locator('[aria-current=page]'));
  await screen.waitForURL('**/'+PORTAL_NAV[role].page+'#'+active);
 }
 await p.goto(origin+'/property.html?id=22222222-2222-4222-8222-222222222222');
 const nav=await verify(p,'landlord','Fictional Owner');await click(nav.locator('[data-portal-section="tenantSection"]'));await p.waitForURL('**/landlord.html#tenantSection');await verify(p,'landlord','Fictional Owner');
 console.log('PASS: all five public pages show approved role navigation; cross-page link returns to correct dashboard section');
 step='multi-role';const multi=await pageFor('multi');await multi.goto(origin+'/index.html');let m=await verify(multi,'admin','Fictional Tester');await m.locator('select').selectOption('tenant').catch(()=>m.locator('select').evaluate(e=>{e.value='tenant';e.dispatchEvent(new Event('change',{bubbles:true}));}));await verify(multi,'tenant','Fictional Tester');await multi.goto(origin+'/login.html');await verify(multi,'tenant','Fictional Tester');
 console.log('PASS: switching between multiple verified roles retains selected role across public pages');
 step='unapproved';const pending=await pageFor('pending');await pending.goto(origin+'/index.html');await verify(pending,null,'Fictional Tester');await pending.goto(origin+'/landlord.html');await pending.waitForFunction(()=>document.getElementById('message').textContent.includes('approved'));assert.equal(await pending.locator('#rbPortalNav').evaluate(e=>e.hidden),true);
 step='guest';const guest=await pageFor('guest');await guest.goto(origin+'/index.html');await guest.waitForFunction(()=>document.getElementById('rbPortalNav'));assert.equal(await guest.locator('#rbPortalNav').evaluate(e=>e.hidden),true);
 step='sign out';await multi.goto(origin+'/index.html');m=await verify(multi,'tenant','Fictional Tester');await click(m.locator('.rb-portal-signout'));await multi.waitForFunction(()=>document.getElementById('rbPortalNav')?.hidden&&sessionStorage.getItem('fixture-role')==='guest');assert.equal(await multi.locator('.rb-portal-name').textContent(),'');
 console.log('PASS: unapproved/guest cannot see private tabs, sign-out removes account identity');
} catch(e){console.error('FAIL at '+step+': '+e.message);process.exitCode=1;}
finally{await browser.close();server.close();}
