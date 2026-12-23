const {chromium}=require('playwright');const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{const browser=await chromium.launch({...(process.env.RENTBOSS_CHROMIUM?{executablePath:process.env.RENTBOSS_CHROMIUM}:{}),headless:true,args:['--no-sandbox']});try{
for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:800},acceptDownloads:true});page.setDefaultTimeout(7500);
 page.on('dialog',d=>d.accept());
 page.on('pageerror',err=>console.error('PAGE ERROR',err.message));
 await page.route('https://fixture.test/**',async route=>{
  const name=new URL(route.request().url()).pathname.slice(1),p=path.join(__dirname,'..',name);
  await route.fulfill({status:200,contentType:name.endsWith('.js')?'text/javascript':'text/html',body:fs.readFileSync(p)});
 });
 await page.goto('https://fixture.test/tests/fixtures/revision-browser-fixture.html');await page.waitForFunction(()=>window.ready);
 const utility=page.getByLabel('Electric',{exact:true});await utility.selectOption('Tenant');
 const preview=page.getByRole('button',{name:'Save & review complete revision PDF'}),sign=page.getByRole('button',{name:'Sign & send revision to tenant'});
 await preview.click();await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Sign & send revision to tenant').disabled);
 await utility.selectOption('Landlord');assert.equal(await sign.isDisabled(),true);
 await preview.click();await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Sign & send revision to tenant').disabled);
 await page.getByLabel('Type your full legal name').evaluate(el=>{el.value='Landlord';el.dispatchEvent(new Event('input',{bubbles:true}));});await page.getByLabel('I reviewed the exact revision and consent to sign electronically.').check();
 await sign.click();try{await page.waitForFunction(()=>window.getState().row?.status==='sent');}catch(e){console.log('DUMP',await page.locator('#root').textContent(), await page.evaluate(()=>({state:window.getState(),inputs:Array.from(document.querySelectorAll('input')).slice(-2).map(x=>({value:x.value,checked:x.checked})),status:Array.from(document.querySelectorAll('[role=status]')).map(n=>n.textContent)})));throw e;}
 await page.evaluate(()=>window.openTenant());
 await page.getByRole('button',{name:'Review landlord-signed PDF'}).click();
 await page.getByLabel('Type your full legal name').evaluate(el=>{el.value='Tenant';el.dispatchEvent(new Event('input',{bubbles:true}));});await page.getByLabel('I reviewed the exact revision and consent to sign electronically.').check();
 await page.getByRole('button',{name:'Sign and complete revision'}).click();
 await page.waitForFunction(()=>window.getState().row?.status==='completed');
 await page.getByRole('button',{name:'Download completed revision PDF'}).waitFor();
 await page.getByRole('button',{name:'Download completed revision PDF'}).click();
 await page.getByText('Verified signed revision PDF ready.').waitFor({state:'attached'});
 await page.evaluate(()=>window.openLandlord());await page.getByRole('button',{name:'Download completed revision PDF'}).waitFor();
 assert.equal(await page.evaluate(()=>window.getState().row.snapshot.proposal.fields['61']),'Landlord');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS mock dashboard complete revision review and two signatures: viewport',width);await page.close();
}
}finally{await browser.close()}})().catch(error=>{console.error(error);process.exit(1)});
