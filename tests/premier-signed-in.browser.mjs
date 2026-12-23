// Live sandbox integration test. Requires a fresh admin-provisioned fictional run,
// a local RSA private key and encrypted credential JSON. Never logs either.
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {privateDecrypt,constants} from 'node:crypto';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const fixture=JSON.parse(await readFile(process.env.RB_FIXTURE_FILE,'utf8'));
const key=await readFile(process.env.RB_FIXTURE_KEY);
const origin='https://rentboss1.com';
const allowed=new Set(['login.html','config.js','referral.js','styles.css','screening.css','screening-sandbox.html','screening-sandbox.js','screening-connected.js']);
const assets=new Map(await Promise.all([...allowed].map(async name=>[name,await readFile(new URL('../'+name,import.meta.url))])));
// Optional local-dev transport for environments where Chromium cannot load the
// system trust store: curl uses the system CA and normal configured HTTPS proxy.
// This forwards only fictional authentication and sandbox function requests.
async function forward(route){
 const request=route.request(),url=new URL(request.url());
 if(!/^\/(auth\/v1\/(token|user|logout)|functions\/v1\/red-trends-premier-workflow)$/.test(url.pathname)){await route.abort();return;}
 const config=['url = '+JSON.stringify(url.href),'request = '+JSON.stringify(request.method())];
 for(const [name,value] of Object.entries(await request.allHeaders()))if(['apikey','authorization','content-type','origin','x-client-info','x-supabase-api-version','access-control-request-method','access-control-request-headers'].includes(name))config.push('header = '+JSON.stringify(name+': '+value));
 const data=request.postData();if(data)config.push('data-binary = '+JSON.stringify(data));
 const child=spawn('curl',['--silent','--show-error','--include','--max-time','30','--config','-'],{stdio:['pipe','pipe','pipe']});
 const chunks=[];child.stdout.on('data',c=>chunks.push(c));child.stderr.resume();
 const exit=new Promise((resolve,reject)=>{child.on('close',resolve);child.on('error',reject);});
 child.stdin.end(config.join('\n')+'\n');
 if(await exit!==0){await route.abort();return;}
 let response=Buffer.concat(chunks),status=0,headers={};
 while(response.toString('ascii',0,5)==='HTTP/'){
   const idx=response.indexOf('\r\n\r\n');if(idx<0)break;
   const [line,...lines]=response.subarray(0,idx).toString().split('\r\n');
   status=Number(line.split(' ')[1]);headers={};
   for(const line of lines){const at=line.indexOf(':');if(at>0){const k=line.slice(0,at).toLowerCase();if(!['content-encoding','transfer-encoding','content-length','connection'].includes(k))headers[k]=line.slice(at+1).trim();}}
   response=response.subarray(idx+4);
 }
 if(!status){await route.abort();return;}
 await route.fulfill({status,headers,body:response});
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
const pages=[];let step='init',postCount=0;
const attached=loc=>loc.waitFor({state:'attached',timeout:30000});
const click=async loc=>{await attached(loc);if(await loc.isVisible())await loc.click({timeout:3000}).catch(()=>loc.evaluate(e=>e.click()));else await loc.evaluate(e=>e.click());};
const waitText=(page,text)=>attached(page.getByText(text,{exact:typeof text==='string'}).first());
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const noSubmit=async p=>assert.equal(await btn(p,'Submit free Premier #52 test').count(),0);
async function newPortal(role){
 const context=await browser.newContext({viewport:role==='landlord'?{width:1280,height:900}:{width:390,height:844}});
 await context.route(origin+'/**',async route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  if(!assets.has(name)){await route.fulfill({status:404,body:'Local staging test only'});return;}
  await route.fulfill({status:200,body:assets.get(name),contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'});
 });
 if(process.env.RB_LOCAL_SDK_FILE){
   const sdk=await readFile(process.env.RB_LOCAL_SDK_FILE);
   await context.route('https://esm.sh/@supabase/supabase-js@2.120.0',r=>r.fulfill({body:sdk,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
   await context.route('https://vuhavhknmgyiyqfakfyj.supabase.co/**',forward);
 }
 const page=await context.newPage();pages.push(page);page.setDefaultTimeout(30000);
 page.on('dialog',async dialog=>{if(dialog.message().includes('fictional RedTrends sandbox order for $0'))await dialog.accept();else await dialog.dismiss()});
 page.on('request',req=>{if(req.url().includes('/functions/v1/red-trends-premier-workflow')&&req.method()==='POST'){try{if(req.postDataJSON()?.action==='submit')postCount++;}catch{}}});
 page.on('requestfailed',req=>{console.log('Network failure:',new URL(req.url()).hostname,req.failure()?.errorText);});
 const password=privateDecrypt({key,oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(fixture[role+'_ciphertext'],'base64')).toString();
 await page.goto(origin+'/login.html?role='+role+'&view=screening',{waitUntil:'domcontentloaded'});
 await attached(page.locator('#loginForm'));
 // On headless Chromium without GPU, fill by DOM event if layout is not visible.
 for(const [id,value] of [['email','rt52-'+role+'-'+fixture.run_id+'@example.com'],['password',password]]){
  const field=page.locator('#'+id);
  if(await field.isVisible())await field.fill(value);else await field.evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},value);
 }
 await page.locator('#loginForm').evaluate(form=>form.requestSubmit());
 await page.waitForURL('**/screening-sandbox.html?role='+role,{timeout:40000});
 await waitText(page,'Verified fictional '+role+' account.');
 console.log('PASS: actual '+role+' sign-in and verified staging portal');
 return page;
}
try{
 step='landlord login';const l=await newPortal('landlord');
 step='tenant login';const t=await newPortal('tenant');
 step='initial controls';await attached(btn(l,'Request fictional tenant consent'));await waitText(t,'No fictional invitation has been sent.');await noSubmit(l);console.log('PASS: no order before consent, tenant cannot see new invitation');
 step='wrong role isolation';await t.goto(origin+'/screening-sandbox.html?role=landlord');await waitText(t,'Sign in with the assigned fictional account role.');assert.equal(await btn(t,'Request fictional tenant consent').count(),0);await t.goto(origin+'/screening-sandbox.html?role=tenant');await waitText(t,'No fictional invitation has been sent.');console.log('PASS: wrong-role portal denied');
 step='invite';await click(btn(l,'Request fictional tenant consent'));await waitText(l,'Awaiting tenant consent');
 step='consent';await click(btn(t,'Refresh fictional screening list'));const agree=btn(t,'Give test consent');await attached(agree);assert.equal(await agree.isEnabled(),false);await click(t.getByRole('checkbox'));assert.equal(await agree.isEnabled(),true);await click(agree);await waitText(t,'Waiting for landlord to start the free sandbox order.');console.log('PASS: invitation + explicit tenant consent');
 step='submit';await click(btn(l,'Refresh fictional screening list'));await click(btn(l,'Submit free Premier #52 test'));await waitText(l,/\d+ of \d+ fictional reports completed\./);await noSubmit(l);assert.equal(postCount,1);console.log('PASS: one live fictional order, report status displayed, repeat button removed');
 step='tenant status';await click(btn(t,'Refresh fictional screening list'));await waitText(t,/\d+ of \d+ fictional reports completed\./);await noSubmit(t);
 console.log('PASS: both signed-in accounts see real sandbox report status');console.log('Provider count: '+await l.getByText(/\d+ of \d+ fictional reports completed\./).first().textContent());
 step='provider refresh';if(await btn(l,'Refresh RedTrends status').count()){await click(btn(l,'Refresh RedTrends status'));await waitText(l,'Existing fictional order refreshed. No new order.');}
 assert.equal(postCount,1);console.log('PASS: live status refresh creates no duplicate');
 step='signout';for(const p of [l,t]){await click(btn(p,'Sign out'));await p.waitForURL('**/login.html?*');}
 console.log('PASS: both fictional sessions signed out');
}catch(e){console.log('STOP at '+step+' (no automatic retry). Error type: '+e.name);for(const p of pages){const status=await p.locator('#notice').textContent({timeout:1000}).catch(()=>null);if(status)console.log('Visible status:',status.replace(/[^a-zA-Z0-9 .;:’'!—-]/g,''));}process.exitCode=1;}
finally{await browser.close();}
