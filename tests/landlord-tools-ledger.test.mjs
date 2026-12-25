import test from 'node:test';
import assert from 'node:assert/strict';
import {csvCell,ledgerRecord,ledgerCSV,reminderPreview} from '../landlord-tools-ledger.mjs';
const row={due_date:'2026-12-01',rent_due:'1250.50',received:'1000.00',balance:'250.50'};
const entry={name:'Fictional Tenant',property:'Fictional unit'};
test('only a consistent positive balance after a real due date is overdue',()=>{
 const check=(r,today='2026-12-02')=>ledgerRecord(r,entry,today);
 assert.equal(check(row).overdue,true);assert.equal(check(row,'2026-12-01').overdue,false);
 for(const patch of [{balance:'250.49'},{balance:null},{due_date:'2026-11-31'},{rent_due:'1e4'}])assert.equal(check({...row,...patch}).overdue,false);
});
test('CSV formula-safe quoting and no amounts for unverified rows',()=>{
 for(const input of ['=1+2','  +1','@SUM(A1)','-3','\ttext','\rword'])assert.ok(csvCell(input).startsWith('"\''));
 assert.equal(csvCell('a,"b"'),'"a,""b"""');
 const r=ledgerRecord({...row,balance:null},{name:'=1+2',property:'b'},'2026-12-25');
 assert.match(ledgerCSV([r]),/Unverified/);assert.ok(!ledgerCSV([r]).includes('1250.50'));
});
test('reminders are text-only and require an identified overdue balance',()=>{
 const record=ledgerRecord(row,entry,'2026-12-25');assert.match(reminderPreview(record),/250.50/);
 assert.equal(reminderPreview(ledgerRecord(row,null,'2026-12-25')),null);
 assert.equal(reminderPreview(ledgerRecord(row,entry,'2026-12-01')),null);
});
