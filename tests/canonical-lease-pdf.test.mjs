import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canonicalLeasePDF} from '../canonical-lease-pdf.js';
test('download checks stored digest and generates only if not yet stored',async()=>{
 const bytes=Buffer.from('%PDF-test fixture'),data={pdf:bytes.toString('base64'),sha256:createHash('sha256').update(bytes).digest('hex')};
 let generated=0;let client={rpc:async()=>({data}),functions:{invoke:async()=>{generated++;return {data}}}};
 assert.deepEqual(Buffer.from(await (await canonicalLeasePDF(client,'test')).arrayBuffer()),bytes);assert.equal(generated,0);
 client.rpc=async()=>({data:null});await canonicalLeasePDF(client,'test');assert.equal(generated,1);
 client.rpc=async()=>({data:{...data,sha256:'a'.repeat(64)}});await assert.rejects(canonicalLeasePDF(client,'test'),/integrity/);
 client.rpc=async()=>({error:{message:'denied'}});await assert.rejects(canonicalLeasePDF(client,'test'),/unavailable/);
});
