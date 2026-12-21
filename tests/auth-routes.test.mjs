import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const page = name => readFileSync(new URL('../'+name+'.html', import.meta.url),'utf8');
for(const role of ['tenant','admin']){
  test(role+' redirects missing sessions before querying private data',async()=>{
    let redirect;
    const location={hash:'',replace:url=>redirect=url};
    const auth={getUser:async()=>({error:{name:'AuthSessionMissingError'}})};
    const source=page(role);
    const tenant=role==='tenant';
    const start=source.indexOf(tenant?'let version = 0, loaded':'let adminEpoch');
    const end=source.indexOf(tenant?'client.auth.onAuthStateChange':'async function ',tenant?start:source.indexOf('return true;',start));
    const guard=source.slice(start,tenant?end:source.indexOf('return true;\n}',start)+14);
    await vm.runInNewContext(guard+(tenant?'\nverify()':'\ncheckAdmin()'),
      {location,document:{body:{}},lock(){},client:{auth},supabase:{auth}});
    assert.equal(redirect,'login.html?role='+role);
  });
}
test('unapproved tenant stays locked',async()=>{
  const source=page('tenant');
  let locked=false;
  const client={auth:{getUser:async()=>({data:{user:{id:'a'}}})},rpc:async()=>({data:'pending'})};
  await vm.runInNewContext(source.slice(source.indexOf('let version = 0, loaded'),source.indexOf('client.auth.onAuthStateChange'))+'\nverify()', {client,lock(){locked=true}});
  assert.ok(locked);
});
