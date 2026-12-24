import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PORTAL_NAV,portalSection,verifyPortalRoles,accountName} from '../portal-nav.js';
test('every tab points to an existing section, including older deep links',()=>{
 for(const [role,nav] of Object.entries(PORTAL_NAV)){
  const html=readFileSync(new URL('../'+nav.page,import.meta.url),'utf8');
  assert.equal(nav.tabs.length,new Set(nav.tabs.map(t=>t[0])).size);
  for(const [id] of nav.tabs)assert.ok(html.includes('id="'+id+'"'),role+' '+id);
  assert.equal(portalSection(role,'#unknown'),nav.tabs[0][0]);
 }
 assert.equal(portalSection('tenant','#lease-00000000-0000-4000-8000-000000000052'),'leases');
 assert.equal(portalSection('landlord','#messagesSection'),'messageSection');
});
function fake({admin=null,landlord=null,tenant=null,errors=false}={}){
 return {from(table){return {select(){return this},eq(col,id){assert.equal(id,'fixture');return this},maybeSingle(){return Promise.resolve(errors?{error:true}:{data:table==='admin_users'?admin:landlord})}}},rpc(fn){assert.equal(fn,'rb_tenant_status');return Promise.resolve(errors?{error:true}:{data:tenant})}};
}
const user={id:'fixture',email:'test@example.test',user_metadata:{full_name:'Sample Name',requested_role:'admin',role:'admin'}};
test('role checks use only server data; pending, spoofed roles and failures grant no tabs',async()=>{
 assert.deepEqual((await verifyPortalRoles(fake(),user)).roles,[]);
 assert.deepEqual((await verifyPortalRoles(fake({landlord:{status:'pending'},tenant:'pending'}),user)).roles,[]);
 assert.deepEqual((await verifyPortalRoles(fake({errors:true}),user)).roles,[]);
 assert.deepEqual((await verifyPortalRoles(fake({admin:{user_id:'someone-else'}}),user)).roles,[]);
 assert.deepEqual((await verifyPortalRoles(fake({landlord:{status:'approved',full_name:'Sample Owner'}}),user)).roles,['landlord']);
 assert.deepEqual((await verifyPortalRoles(fake({tenant:'approved'}),user)).roles,['tenant']);
 assert.deepEqual((await verifyPortalRoles(fake({admin:{user_id:user.id},landlord:{status:'approved'},tenant:'approved'}),user)).roles,['admin','landlord','tenant']);
 assert.deepEqual((await verifyPortalRoles(fake(),null)).roles,[]);
 assert.equal(accountName(user,{full_name:'Owner Name'}),'Owner Name');
 assert.equal(accountName(user),'Sample Name');
});
test('shared navigation is mounted on every HTML page with verified dashboard gates',()=>{
 for(const page of ['index','property','login','register','screening-preview']){
  const html=readFileSync(new URL('../'+page+'.html',import.meta.url),'utf8');
  assert.match(html,/portal-nav\.css\?v=2/);
  assert.ok(html.includes('public-portal-nav.js?v='+(page==='screening-preview'?'3':'2')));
 }
 for(const [role,page] of [['landlord','landlord'],['tenant','tenant'],['admin','admin']]){
  const html=readFileSync(new URL('../'+page+'.html',import.meta.url),'utf8');
  assert.match(html,/createPortalNav\(/);assert.match(html,/portalNav\.show\(/);assert.match(html,/portalNav\.hide\(/);
  assert.match(html,/auth\.getUser\(/);assert.match(html,/watchPortal\(/);
 }
});

test('landlord Tools tab and workflow tabs are distinct and the tools link to existing sections',()=>{
 const tabs=PORTAL_NAV.landlord.tabs;
 assert.deepEqual(tabs.slice(0,8).map(([id])=>id),['propertySection','applicationSection','messageSection','leaseSection','screeningSection','paymentSection','unpaidRentSection','subscriptionSection']);
 assert.deepEqual(tabs.slice(8).map(([id])=>id),['toolsSection','marketingSection','cleanupSection','tenantSection']);
 assert.equal(portalSection('landlord','#toolsSection'),'toolsSection');
 assert.ok(!PORTAL_NAV.tenant.tabs.some(([id])=>id==='toolsSection'));
 assert.ok(!PORTAL_NAV.admin.tabs.some(([id])=>id==='toolsSection'));
 const html=readFileSync(new URL('../landlord.html',import.meta.url),'utf8');
 const tools=html.match(/<section[^>]*id="toolsSection"[^>]*>([\s\S]*?)<\/section>/)?.[1];
 assert.ok(tools);
 for(const section of ['marketingSection','tenantSection','leaseSection','screeningSection','paymentSection','unpaidRentSection','cleanupSection']){
  assert.ok(tools.includes('href="#'+section+'"'));
 }
});

test('screening preview allows session and role checks while excluding payment and screening requests',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const html=read('screening-preview.html');
 const origin=read('config.js').match(/https:\/\/[a-z]+\.supabase\.co/)[0];
 assert.match(html,/script-src 'self' https:\/\/esm\.sh;/);
 const paths=['/auth/v1/user','/auth/v1/token','/auth/v1/logout','/rest/v1/admin_users','/rest/v1/landlords','/rest/v1/rpc/rb_tenant_status'];
 assert.deepEqual(html.match(/connect-src ([^;]+)/)[1].split(' '),paths.map(path=>origin+path));
 assert.ok(html.includes("form-action 'none'"));
});
