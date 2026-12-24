import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const page=readFileSync(new URL('../tenant.html',import.meta.url),'utf8');
class Element {
  children=[];
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  addEventListener(type,fn){this[type]=fn}
}
test('separate applications, retry, sent and received messages, empty history',async()=>{
  const historyRoot=new Element();
  const load=runInNewContext(page.slice(page.indexOf('function historyNode('),page.indexOf('const linkedChecks ='))+'\nloadMessageHistory',{
    document:{createElement:()=>new Element()},historyAllowed:true,historyVersion:0,historyRoot,historyRefresh:{},historyStatus:{}
  });
  let fails=true;
  await load({async rpc(name,args){
    if(name==='rb_requests_api')return {data:[1,2].map(id=>({id,property_name:'Studio',is_draft:false,created_at:'2026-12-0'+id}))};
    assert.equal(name,'rb_tenant_history_v1');
    if(args.p_request_id===2)return {data:{messages:[]}};
    if(fails)return {error:{code:'500'}};
    return {data:{messages:[{sender:'landlord',body:'Hello'},{sender:'tenant',body:'Hi'}]}};
  }});
  const [one,two]=historyRoot.children;
  assert.notEqual(one.children[0].textContent,two.children[0].textContent);
  one.open=two.open=true;
  await one.toggle();
  const body=one.children[1];
  assert.equal(body.children[1].textContent,'Retry');
  fails=false;
  body.children[1].onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(body.children.map(item=>item.children.map(el=>el.textContent)),[['Landlord','Hello'],['You','Hi']]);
  await two.toggle();
  assert.match(two.children[1].children[0].textContent,/No portal messages/);
});
