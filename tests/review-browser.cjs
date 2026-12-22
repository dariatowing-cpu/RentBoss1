const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844}});
  page.setDefaultTimeout(3000);
  await page.route('http://localhost/**',route=>{
   const path=new URL(route.request().url()).pathname.slice(1);
   if(!path)return route.fulfill({contentType:'text/html',body:'<!doctype html><style>body {font:16px sans-serif} summary,label {display:block;min-height:26px}</style><main></main>'});
   if(!['tenant-review.js','combined-lease-v1.js','master-lease.js'].includes(path))return route.abort();
   return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path)});
  });
  await page.goto('http://localhost/');
  await page.evaluate(async()=>{
   const {reviews}=await import('./tenant-review.js');
   const r={id:'sample',slot:2,required:3,phase:'review',version:1,packet:{fields:{18:'One',21:'Two',24:'Three',113:'Owner',46:'1000',56:'500'},revision:3},proposals:{},signatures:{}};
   window.mount=async owner=>{
    const root=document.querySelector('main');root.replaceChildren();
    if(owner){r.slot=0;r.proposals[2]=window.last.arg;}
    await reviews(root,{rpc:async(_,p)=>p.op==='list'?{data:[r]}:(window.last=p,{data:true})},owner,()=>{},()=>true);
   };
   await window.mount(false);
  });
  await page.getByText('Request changes').click();
  assert.equal(await page.getByRole('textbox').count(),2);
  const name=page.getByLabel('Your printed legal name');
  assert.equal(await name.inputValue(),'Two');
  await name.fill('Second');
  assert.equal(await name.inputValue(),'Second');
  await page.locator('select').selectOption('122');
  await page.getByLabel('Venmo').check();
  await page.getByLabel('Email',{exact:true}).check();
  await page.getByText('Submit changes for approval').click();
  assert.deepEqual(await page.evaluate(()=>last.arg),{name:'Second',platform:'122',payments:['125'],contact:['98'],other:''});
  await page.evaluate(()=>mount(true));
  assert.equal(await page.getByText('Approve revision and sign first').count(),0);
  await page.getByText('Approve changes').click();
  assert.deepEqual(await page.evaluate(()=>last.arg),{slot:2});
  console.log('Passed',width);
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
