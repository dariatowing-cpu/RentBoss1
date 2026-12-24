import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const css=await readFile(new URL('../button-feedback.css',import.meta.url),'utf8');
const js=await readFile(new URL('../button-feedback.js',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
try{
 const p=await browser.newPage({viewport:{width:500,height:400}});
 await p.setContent('<style>button {background:#08796b;color:white;border:0;padding:12px;margin:8px;border-radius:8px}</style><main><button id="toggle" aria-pressed="false">Choose</button><button id="disabled" disabled>Disabled</button><div id="dynamic"></div><a href="#example" class="button" id="link">Link</a></main>');
 await p.addStyleTag({content:css});
 await p.addScriptTag({content:js});
 await p.evaluate(()=>{
  const target=document.createElement('button');target.id='new';target.textContent='Created dynamically';
  window.clicks=0;target.onclick=()=>window.clicks++;document.getElementById('dynamic').append(target);
  const t=document.getElementById('toggle');t.onclick=()=>t.setAttribute('aria-pressed',String(t.getAttribute('aria-pressed')!=='true'));
 });
 const b=p.locator('#new'),r=await b.boundingBox();
 await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
 await p.waitForFunction(()=>getComputedStyle(document.getElementById('new')).translate!=='none'&&getComputedStyle(document.getElementById('new')).filter.includes('0.89'));
 await p.mouse.up();
 assert.equal(await p.evaluate(()=>window.clicks),1);
 await p.waitForFunction(()=>document.getElementById('new').hasAttribute('data-rb-press'),{},{timeout:1000});
 await p.waitForFunction(()=>!document.getElementById('new').hasAttribute('data-rb-press'));
 assert.equal(await b.getAttribute('aria-pressed'),null);
 const t=p.locator('#toggle');await t.click();assert.equal(await t.getAttribute('aria-pressed'),'true');
 await p.waitForFunction(()=>!document.getElementById('toggle').hasAttribute('data-rb-press'));
 assert.equal(await t.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(7, 93, 85)');
 await t.click();assert.equal(await t.getAttribute('aria-pressed'),'false');
 await p.locator('#disabled').evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 assert.equal(await p.locator('#disabled').getAttribute('data-rb-press'),null);
 await b.focus();await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>window.clicks),2);
 await p.waitForFunction(()=>document.getElementById('new').matches(':focus-visible'));
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
 assert.equal(await b.evaluate(e=>getComputedStyle(e).translate),'none');
 await p.mouse.up();
 console.log('PASS: real pressed animation, delegated clicks, persistent selected states, disabled controls, keyboard and reduced motion');
}finally{await browser.close();}
