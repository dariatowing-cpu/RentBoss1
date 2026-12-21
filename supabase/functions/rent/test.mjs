import {action,schedule} from './logic.mjs'
import assert from 'node:assert/strict'
const p={active:true,first_debit:'2027-01-01',method:'pm'},m={state:'open',due:'2027-01-01',received:0,cents:120000}
assert.deepEqual(schedule('2026-12-23','2027-02-28',m.due),[m.due,'2027-02-01'])
for(const [day,want] of [['2026-12-29','notify'],['2026-12-31',''],[m.due,'debit'],['2027-01-04','notify'],['2027-01-07','notify']])assert.equal(action(p,m,day),want)
for(const state of ['paid','submitting','processing','review'])assert.equal(action(p,{...m,state},m.due),'')
assert.equal(action({...p,method:null},m,m.due),'notify')
assert.equal(action(p,{...m,received:1},m.due),'notify')
assert.equal(action(p,{...m,received:m.cents},m.due),'')
assert.equal(action({...p,active:false},m,m.due),'')
console.log('Passed')