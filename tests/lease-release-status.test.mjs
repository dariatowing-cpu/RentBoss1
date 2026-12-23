import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from "node:fs";
import {leaseReleaseStatus,disabledLeaseRelease} from '../lease-release-status.js';
const client=(data,error=null)=>({rpc:async name=>{assert.equal(name,'rb_lease_release_status');return {data,error};}});
test('missing SQL and non-boolean flags fail closed without disabling the original workflow',async()=>{
 assert.deepEqual(await leaseReleaseStatus(client(null,{code:'PGRST202'})),disabledLeaseRelease());
 assert.deepEqual(await leaseReleaseStatus(client({master_enabled:'true',revision_enabled:true,revision_available:'true'})),disabledLeaseRelease());
 assert.deepEqual(await leaseReleaseStatus(client({master_enabled:false,revision_available:true,revision_enabled:true})),{masterEnabled:false,revisionAvailable:true,revisionEnabled:false});
 assert.deepEqual(await leaseReleaseStatus(client({master_enabled:true,revision_available:true,revision_enabled:true})),{masterEnabled:true,revisionAvailable:true,revisionEnabled:true});
 assert.deepEqual(await leaseReleaseStatus({rpc:()=>{throw Error('offline');}}),disabledLeaseRelease());
});

test('portal approval bridge retains reconsideration of previously rejected applications',()=>{
 const sql=readFileSync(new URL('../supabase/install-portal-approval-lease.sql',import.meta.url),'utf8');
 assert.equal((sql.match(/not in \('pending','approved','rejected'\)/g)||[]).length,2);
});
