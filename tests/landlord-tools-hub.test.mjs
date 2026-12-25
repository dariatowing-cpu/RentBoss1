import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindLandlordToolPanels} from '../landlord-tools-hub.mjs';
const html=readFileSync(new URL('../landlord.html',import.meta.url),'utf8');
test('the hub uses official legal resources, retains FrontLobby and includes a practical worksheet',()=>{
 for(const fragment of ['id="rbToolsLedger"','id="rbToolsNY"','id="rbToolsUpkeep"','id="frontLobbyDebtReporting"','https://www.nycourts.gov/','https://ag.ny.gov/','https://hcr.ny.gov/'])assert.ok(html.includes(fragment));
 const worksheet=readFileSync(new URL('../resources/rentboss1-move-checklists.txt',import.meta.url),'utf8');
 assert.match(worksheet,/MOVE-IN[\s\S]*MOVE-OUT/);assert.match(worksheet,/not a legal notice/i);
});
test('the hub loads lazily and closes its authenticated tools',async()=>{
 const p=()=>{const r={textContent:'',isConnected:true,replaceChildren(){this.textContent='';}};return {root:r,isConnected:true,open:false,querySelector:()=>r,addEventListener(_,f){this.cb=f},removeEventListener(){this.cb=null}}};
 const ledger=p(),upkeep=p();let allowed=true,calls=0,cleanup=0;
 const close=bindLandlordToolPanels({ledger,upkeep,ownerId:'fixture',allowed:()=>allowed,loaders:{ledger:async()=>({mountLedgerTools(_r,_c,owner,guard){assert.equal(owner,'fixture');assert.ok(guard());calls++;return ()=>cleanup++;}}),upkeep:async()=>({mountUpkeepTools(){calls++;}})}});
 assert.equal(calls,0);ledger.open=true;await ledger.cb();assert.equal(calls,1);
 allowed=false;upkeep.open=true;await upkeep.cb();assert.equal(calls,1);close();assert.equal(cleanup,1);assert.equal(ledger.cb,null);
});
