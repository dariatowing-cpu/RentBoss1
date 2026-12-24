// Run from the repository root with Playwright installed.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
 const browser = await chromium.launch(process.env.CHROME ? {executablePath:process.env.CHROME} : {});
 try {
  const page = await browser.newPage({viewport:{width:375,height:820}});
  page.setDefaultTimeout(4500);
  page.on('pageerror', e=>console.error(e));
  await page.route('**/*', async route=>{
    const url = new URL(route.request().url());
    if(url.origin!=='https://example.invalid') return route.abort();
    const path = url.pathname.slice(1);
    if (path==='config.js') return route.fulfill({contentType:'text/javascript',body:`
      export const $=id=>document.getElementById(id);
      export const say=msg=>$('notice').textContent=msg;
      export const db=async()=>({auth:{signUp:async ({options})=>{
        window.signup=options.data;
        return {data:{session:null}};
      }}});
    `});
    if(!/^[a-z0-9.-]+\.(js|css|html)$/.test(path) || !fs.existsSync(path)) return route.abort();
    return route.fulfill({path});
  });
  for(const optIn of [false,true]){
    await page.goto('https://example.invalid/register.html?role=tenant');
    const choice=page.locator('#smsConsent');
    await choice.waitFor();
    assert.equal(await choice.isChecked(),false);
    assert.equal(await page.locator('#smsChoice a').count(),2);
    await choice.check();
    await page.selectOption('#role','landlord');
    assert.equal(await choice.isVisible(),false);
    await page.selectOption('#role','tenant');
    assert.equal(await choice.isChecked(),false);
    await page.fill('#email','test@example.invalid');
    for(const id of ['#password','#confirmPassword']) await page.fill(id,'exampleonly123');
    await page.fill('#phone','123');
    if(optIn){
      await choice.check();
      await page.click('#registerButton');
      assert.equal(await page.evaluate(()=>window.signup),undefined);
      assert.match(await page.textContent('#notice'),/mobile number/);
    }
    await page.fill('#phone','(516) 555-0100');
    await page.click('#registerButton');
    await page.waitForFunction(()=>window.signup);
    const data=await page.evaluate(()=>window.signup);
    assert.equal(data.sms_opt_in,optIn);
    assert.equal(data.sms_form,'tenant-v1');
  }
  for(const path of ['terms','privacy']){
    await page.goto('https://example.invalid/'+path+'.html');
    assert.match(await page.textContent('main'),/STOP/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  console.log('SMS signup checks passed');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
