import assert from 'node:assert/strict';
import test from 'node:test';
import {groupUpkeep,mountUpkeepTools} from '../landlord-tools-upkeep.mjs';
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
