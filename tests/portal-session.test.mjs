import test from 'node:test';
import assert from 'node:assert/strict';
import {watchPortal} from '../portal-session.js';

function setup(approved = async () => true, id = 'a') {
  const events = {};
  const browser = {
    addEventListener(name, fn) { events[name] = fn; },
    document:{documentElement:{hidden:false}},
    location:{reload(){events.reload = true;}}
  };
  const auth = {
    onAuthStateChange(fn){events.auth = fn;},
    async getUser(){return {data:{user:{id}}};}
  };
  events.bind = watchPortal({auth}, approved, browser);
  events.hidden = () => browser.document.documentElement.hidden;
  return events;
}

test('approved account retains access on focus',async () => {
  const e = setup();
  assert.ok(e.bind('a'));
  await e.focus();
  assert.equal(e.hidden(),false);
});
for (const [name,check,id] of [
  ['revoked approval',async()=>false,'a'],
  ['verification failure',async()=>{throw Error()},'a'],
  ['different authenticated user',async()=>true,'b']
]) test(name, async () => {
  const e = setup(check,id);
  e.bind('a');
  await e.focus();
  assert.ok(e.hidden() && e.reload);
});
test('sign-out and account switches immediately hide private content',()=>{
  for(const event of ['SIGNED_OUT','SIGNED_IN']){
    const e = setup();
    e.bind('a');
    e.auth(event,event==='SIGNED_OUT'?null:{user:{id:'b'}});
    assert.ok(e.hidden() && e.reload);
    assert.equal(e.bind('a'),false);
  }
});
test('sign-out during initial verification prevents stale access',()=>{
  const e = setup();
  e.auth('SIGNED_OUT',null);
  assert.equal(e.bind('a'),false);
});
test('history restoration requires a fresh document',()=>{
  const e = setup();
  e.bind('a');
  e.pagehide();
  assert.ok(e.hidden());
  e.pageshow({persisted:true});
  assert.ok(e.reload);
});
