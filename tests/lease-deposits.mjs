import assert from 'node:assert/strict';
import {complete as preview} from '../lease-pdf.js';
import {complete as combined} from '../combined-lease-v1.js';
import {suggestDeposit} from '../shared-leases.js';
const row={revision:1,fields:{46:'1550.00'}};
assert.equal(suggestDeposit(row),'1550.00');
for(const override of [{legacy:true},{revision:2},{fields:{46:'1550',56:'0'}},{fields:{46:'1550',57:'50'}}])assert.equal(suggestDeposit({...row,...override}),'');
for(const complete of [preview,combined]){
 const summary=complete({...row.fields,56:suggestDeposit(row)});
 assert.deepEqual([summary[7],summary[8],summary[11],summary[46]],['1550.00','','1550.00','1550.00']);
 assert.equal(complete({46:'1550',56:'900.55',57:'12.45',58:'10'})[11],'923.00');
 assert.equal(complete({46:'1550',56:'0'})[11],'0.00');
 assert.equal(complete({46:'1550'})[11],'');
 assert.equal(complete({46:'1550',47:'40',56:'900'})[8],'1550');
 assert.equal(complete({46:'1550',47:'40',56:'900'})[7],'1590.00');
}
assert.equal(combined(row.fields,true)[8],'1550.00');
console.log('Lease deposit checks passed');