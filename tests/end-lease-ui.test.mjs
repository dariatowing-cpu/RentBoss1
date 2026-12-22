import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
const server=createServer(async (req,res)=>{
  if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="root"></main><script type="module">import {renderEndLease} from "/end-lease.js";import {buildDirectory} from "/tenants-directory.js";const base={landlord_id:"owner",property_id:"p",tenant_id:"t",tenant_name:"Manny Test",status:"completed",tenant_signed_at:"2026-01-02",landlord_signed_at:"2026-01-01",tenant_signature:"Tenant",landlord_signature:"Landlord",lease_start:"2026-01-01"};let model=buildDirectory({owner:"owner",drafts:[{...base,id:"aaaaaaaa-0000-4000-8000-000000000001"},{...base,id:"bbbbbbbb-0000-4000-8000-000000000002",tenant_name:"Former Tenant"}],endings:[{landlord_id:"owner",lease_source:"draft",lease_id:"bbbbbbbb-0000-4000-8000-000000000002",effective_on:"2026-01-15"}]});window.calls=[];renderEndLease(document.querySelector("#root"),model,{client:{rpc:async(name,args)=>{window.calls.push({name,args});return {data:{lease_id:args.p_lease_id,property_id:"p",property_available:true}}}},propertyLabel:()=>"Unit A",canAct:()=>true,refresh:async(msg)=>{document.querySelector("#root").append(msg)},openLease:()=>{}});</script>');return;}
  if(!['/end-lease.js','/tenants-directory.js'].includes(req.url)){res.writeHead(404);res.end();return;}
  res.setHeader('content-type','text/javascript');res.end(await readFile(new URL('..'+req.url,import.meta.url),'utf8'));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.on('dialog',d=>d.accept());
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('select').waitFor({state:'attached'});
  const select=page.locator('select'),action=page.getByRole('button',{name:'Confirm End Lease'});
  assert.equal(await select.locator('option').count(),2);
  assert.equal(await action.isDisabled(),true);
  await select.evaluate(e=>{e.selectedIndex=1;e.dispatchEvent(new Event('change'));});
  assert.equal(await action.isDisabled(),true);
  await page.locator('input[type=checkbox]').evaluate(e=>e.click());
  assert.equal(await action.isDisabled(),false);
  await action.evaluate(e=>e.click());
  await page.waitForFunction(()=>document.querySelector('#root').textContent.includes('Lease ended. Property is now available for a new tenant.'));
  assert.equal((await page.evaluate(()=>window.calls)).length,1);
  assert.equal((await page.evaluate(()=>window.calls))[0].args.p_source,'draft');
  console.log('PASS: mobile end-lease list, excludes ended tenants, consent gating, RPC payload, success message.');
}finally{await browser?.close();server.close();}
