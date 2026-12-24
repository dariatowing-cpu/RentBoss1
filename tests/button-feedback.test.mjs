import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
test('every HTML page loads the same interaction stylesheet and deferred script',()=>{
 const pages=readdirSync(root).filter(x=>x.endsWith('.html'));
 assert.ok(pages.length>=10);
 for(const page of pages){
  const html=readFileSync(new URL(page,root),'utf8');
  assert.equal(html.match(/href="button-feedback\.css\?v=1"/g)?.length,1,page);
  assert.equal(html.match(/<script defer src="button-feedback\.js\?v=1"><\/script>/g)?.length,1,page);
 }
 const css=readFileSync(new URL('button-feedback.css',root),'utf8');
 for(const control of ['button','aria-pressed=true','aria-selected=true',':active','data-rb-press',':focus-visible','prefers-reduced-motion:reduce',':disabled','aria-disabled=true'])assert.ok(css.includes(control),control);
 const js=readFileSync(new URL('button-feedback.js',root),'utf8');
 assert.doesNotMatch(js,/preventDefault|stopPropagation|\.click\(/);
});
