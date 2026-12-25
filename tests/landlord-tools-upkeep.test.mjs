import assert from 'node:assert/strict';
import test from 'node:test';
import {groupUpkeep,mountUpkeepTools,upkeepFileType,UPKEEP_FILE_LIMIT} from '../landlord-tools-upkeep.mjs';
test('calendar shows open repairs, dated lease ends and events; historical repairs remain',()=>{
 const entries=[{id:'done',kind:'repair',status:'done',due_date:'2027-02-11'},{id:'open',kind:'repair',status:'open',due_date:'2027-02-10'},{id:'event',kind:'event',status:'open',due_date:'2027-02-12'}];
 const lease=[{id:'lease',lease_end:'2027-02-08T00:00:00Z'},{id:'skip',lease_end:null}];
 const result=groupUpkeep(entries,lease);
 assert.deepEqual(result.calendar.map(r=>r.id),['lease','open','event']);
 assert.deepEqual(result.repairs.map(r=>r.id),['open','done']);
 assert.equal(result.calendar[0].due_date,'2027-02-08');
});
test('unauthorized mount and refresh make no query and do not alter display',async()=>{
 const root={isConnected:true,replaceChildren(){throw Error('mutated');}};
 const client={from(){throw Error('queried');}};
 const mounted=mountUpkeepTools(root,client,'fake',()=>false);
 await mounted.refresh();mounted.close();
});

test('accepts supported signatures and rejects mismatched MIME, active files and oversize files',async()=>{
 assert.equal(await upkeepFileType(new File(['%PDF-1.7'],'receipt.pdf',{type:'application/pdf'})),'pdf');
 assert.equal(await upkeepFileType(new File([Uint8Array.from([255,216,255,1])],'photo.jpeg',{type:'image/jpeg'})),'jpg');
 assert.equal(await upkeepFileType(new File([Uint8Array.from([137,80,78,71,13,10,26,10])],'photo.png',{type:'image/png'})),'png');
 assert.equal(await upkeepFileType(new File(['RIFF0000WEBP'],'photo.webp',{type:'image/webp'})),'webp');
 assert.equal(await upkeepFileType(new File(['<html>'],'fake.pdf',{type:'application/pdf'})),null);
 assert.equal(await upkeepFileType(new File(['<svg>'],'logo.svg',{type:'image/svg+xml'})),null);
 assert.equal(await upkeepFileType({size:UPKEEP_FILE_LIMIT+1,type:'application/pdf'}),null);
});
