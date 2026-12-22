const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('landlord.html','utf8'),moduleCode=fs.readFileSync('tenants-directory.js','utf8');
const stubs={
 'config.js':`export async function db(){return {auth:{getSession:async()=>({data:{session:{user:{id:'owner'}}}}),getUser:async()=>({data:{user:{id:'owner',email:'owner@example.test',user_metadata:{}}}}),signOut:async()=>({data:null})},from(table){let rows=window.__rows[table]||[]; const result={select(){return this},eq(k,v){rows=rows.filter(r=>r[k]===v);return this},order(){return this},range(a,b){rows=rows.slice(a,b+1);return this},limit(n){rows=rows.slice(0,n);return this},maybeSingle(){return Promise.resolve({data:rows[0]||null})},single(){return Promise.resolve({data:rows[0]||null})},then(resolve){resolve({data:rows,error:null})}};return result},rpc:async()=>({data:[],error:null})}}`,
 'portal-session.js':'export const watchPortal=()=>()=>true',
 'combined-lease-v1.js':"export const mountLeaseSelection=()=>({attach(){}});export async function exportLease(l,text,target){target.textContent='Mock PDF download requested: '+l.id}",
 'lease-draft-actions.js':'export const mountDraftSignature=()=>{}',
 'lease-prefill.js':'export const prefillUnsignedLease=(s)=>s',
 'lease-signing.js':"export const fillLeasePlaceholders=(s)=>s,leaseNoticeContact=()=>'',missingLeaseFields=()=>[],mountLeaseChecklist=()=>()=>{}",
 'guest-inquiries.js':'export const landlordGuestInbox=async()=>{}',
 'record-cleanup.js':'export const inlineDeletion=()=>({attach(){},loadEligibility:async()=>{}}),mountSentMessageDeletion=async()=>{},protectedDeleteMark=()=>{},mountRecordCleanup=()=>{}',
 'payment-portals-v2.js':'export const setup=()=>{},display=()=>false,record=()=>({})',
 'applicant-inbox.js':'export const landlordInbox=async()=>{}',
 'shared-leases.js':'export const loadShared=async()=>{}',
 'screening.js':'export const mountScreening=()=>()=>{}'
};
const base={landlord_id:'owner',property_id:'p1',tenant_id:'tenant-01',tenant_name:'Test Tenant',status:'completed',lease_start:'2020-01-01',lease_end:'2099-01-01',tenant_signature:'Test Tenant',landlord_signature:'Test Landlord',tenant_signed_at:'2025-01-02',landlord_signed_at:'2025-01-01',lease_content:'Test lease text',monthly_rent:1250};
const p=(id,name)=>({id,landlord_id:'owner',property_name:name,address:'1 Test Street',state:'NY',city:'Test City',monthly_rent:1250,status:'available'});
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
 const page=await browser.newPage({viewport});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(data=>window.__rows=data,{
 landlords:[{id:'owner',full_name:'Test Landlord',status:'approved'}],
 properties:[p('p1','Unit A'),p('p2','Unit B')],
 applications:[],lease_drafts:[{...base,id:'lease-01'},{...base,id:'lease-02',tenant_id:'tenant-02',tenant_name:'Pending Tenant',property_id:'p2',status:'sent',tenant_signature:null,tenant_signed_at:null}],
 lease_agreements:[{...base,id:'legacy-01',tenant_id:null,tenant_user_id:'tenant-01',lease_start:'2010-01-01',lease_end:'2015-01-01',lease_text:'Historical agreement'}]
 });
 await page.route('**/*',route=>{
 const url=new URL(route.request().url());const path=url.pathname.split('/').pop();
 if(path==='landlord.html')return route.fulfill({contentType:'text/html',body:html});
 if(path==='tenants-directory.js')return route.fulfill({contentType:'text/javascript',body:moduleCode});
 if(path.endsWith('.css'))return route.fulfill({contentType:'text/css',body:fs.existsSync(path)?fs.readFileSync(path,'utf8'):''});
 if(path==='smoking-policy.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path,'utf8')});
 if(stubs[path])return route.fulfill({contentType:'text/javascript',body:stubs[path]});
 if(path==='index.html')return route.fulfill({contentType:'text/html',body:'Signed out'});
 return route.abort();
 });
 await page.goto('http://rentboss.test/landlord.html');
 await page.locator('#properties [data-tenant-property="p1"] a').waitFor({timeout:10000});
 assert.match(await page.locator('#properties [data-tenant-property="p1"]').innerText(),/Test Tenant.*Tenant ID: tenant-01/);
 assert.match(await page.locator('#properties [data-tenant-property="p2"]').innerText(),/Lease pending/);
 assert.equal(await page.locator('#tab-subscriptionSection + #tab-tenantSection').count(),1);
 await page.locator('#properties [data-tenant-property="p1"] a').click();
 await page.locator('#tenantSection').waitFor({state:'visible'});
 assert.equal(await page.locator('#tenantDirectory article').count(),1);
 assert.match(await page.locator('#tenantDirectory').innerText(),/Lease ended/);
 assert.equal(await page.locator('#tenantDirectory button').count(),2);
 await page.locator('#tenantDirectory button').first().click();
 await page.locator('#leaseSection').waitFor({state:'visible'});
 const lease=page.locator('#linked-lease-lease-01');assert.equal(await lease.locator('details').getAttribute('open'),'');
 await lease.getByRole('button',{name:'Download signed PDF'}).click();
 await lease.getByText('Mock PDF download requested: lease-01').waitFor();
 await page.locator('#tab-tenantSection').click();
 await page.evaluate(()=>{const r=window.__rows.lease_drafts[1];Object.assign(r,{status:'completed',tenant_signature:'Pending Tenant',tenant_signed_at:'2025-01-03'})});
 await page.locator('#refreshTenantDirectory').click();
 await page.getByRole('heading',{name:'Pending Tenant'}).waitFor();
 await page.locator('#tab-propertySection').click();
 await page.locator('#properties [data-tenant-property="p2"] a').waitFor();
 assert.match(await page.locator('#properties [data-tenant-property="p2"]').innerText(),/Pending Tenant/);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'horizontal overflow');
 assert.deepEqual(errors,[]);
 await page.locator('#logout').click();await page.waitForURL('**/index.html');
 console.log('PASS dashboard signed lease link, history, mock PDF, refresh, signout, layout '+viewport.width+'x'+viewport.height);
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
