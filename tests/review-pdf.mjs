import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {reviewRecord} from '../tenant-review.js';
import {MASTER_SHA} from '../master-lease.js';
import {buildLeasePDF} from '../combined-lease-v1.js';
import * as pdfLib from 'pdf-lib';
const names=['Landlord Test','First Test','Second Test','Third Test'];
const row=reviewRecord({id:'sample',body:'Test terms\n',terms:'Extra test terms',phase:'completed',
 packet:{master:3,app:'example',revision:4,template:MASTER_SHA,legacy:false,
 fields:{18:names[1],21:names[2],24:names[3],113:names[0],46:'1000',56:'500',121:true,125:true,98:true}},
 signatures:names.map(name=>({name,at:'2026-12-22T13:00:00Z'}))});
const runtime={pdfLib,fetch:async()=>new Response(await readFile('ny-lease.pdf'))};
const blob=await buildLeasePDF(row,'',runtime);
const bytes=await blob.arrayBuffer();
assert.ok((await pdfLib.PDFDocument.load(bytes)).getPageCount()>=18);
await writeFile('/tmp/review.pdf',new Uint8Array(bytes));
row.review_signers[0].name='Wrong';
await assert.rejects(buildLeasePDF(row,'',runtime),/Invalid additional signer/);
