import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const app='22222222-2222-4222-8222-222222222222';
const landlord='33333333-3333-4333-8333-333333333333';
const tenant='44444444-4444-4444-8444-444444444444';
let row={application_id:app,phase:'new',version:0,payer:null,consented_at:null};
const apps=[{id:app,landlord_id:landlord,tenant_id:tenant}];
let handler;
globalThis.Deno={env:{get:k=>k},serve:fn=>handler=fn};
function query(table,uid){
 let f=[],patch,one=false;
 const q={select(){return q},eq(k,v){f.push(r=>r[k]===v);return q},not(k,op,v){f.push(r=>r[k]!==v);return q},in(k,v){f.push(r=>v.includes(r[k]));return q},limit(){return q},update(p){patch=p;return q},maybeSingle(){one=true;return q},
 then(resolve){let records=table==='applications'?apps:table==='landlords'?[{id:landlord,status:'approved'}]:[row];let match=records.filter(r=>f.every(fn=>fn(r)));if(patch&&match.length)Object.assign(row,patch);return Promise.resolve({data:one?match[0]??null:match,error:null}).then(resolve)}};
 return q;
}
globalThis.mockCreateClient=(_url,key,opts)=>{
 const uid=opts?.global?.headers?.Authorization?.slice(7);
 return {auth:{getUser:async()=>({data:{user:uid?{id:uid}:null},error:null})},from:table=>query(table,uid),rpc:async()=>({data:uid===tenant?'approved':'pending',error:null})};
};
globalThis.fetch=()=>{throw Error('No outbound fetch permitted in test')};
const source=stripTypeScriptTypes(readFileSync(new URL('./trial-edge.ts',import.meta.url),'utf8')).replace(/import\s*\{\s*createClient\s*\}\s*from\s*"[^"]+";/,'const createClient=globalThis.mockCreateClient;');
await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const call=async(uid,role,action,extra={})=>{
 const res=await handler(new Request('https://example.invalid',{method:'POST',headers:{authorization:'Bearer '+uid,origin:'https://rentboss1.com'},body:JSON.stringify({role,action,...extra})}));
 return {status:res.status,data:await res.json()};
};
assert.equal((await call(tenant,'tenant','list')).data.entries.length,0);
assert.equal((await call(tenant,'tenant','simulate',{ref:app,version:0})).status,409);
assert.equal((await call(landlord,'landlord','invite',{ref:app,version:0,payer:'tenant',confirmed:true})).status,200);
assert.equal((await call(landlord,'landlord','consent',{ref:app,version:1,confirmed:true})).status,409);
assert.equal((await call(tenant,'tenant','consent',{ref:app,version:1,confirmed:true})).status,200);
assert.equal((await call(tenant,'tenant','simulate',{ref:app,version:1})).status,409);
assert.equal((await call(tenant,'tenant','simulate',{ref:app,version:2})).status,200);
assert.equal(row.phase,'simulated');
assert.equal((await call(tenant,'tenant','checkout',{ref:app,version:3})).status,409);
assert.equal((await call(tenant,'tenant','submit',{ref:app,version:3})).status,409);
console.log('PASS: invited, consented, simulated, role gate, stale version rejection, checkout/order disabled; no outbound fetch.');
