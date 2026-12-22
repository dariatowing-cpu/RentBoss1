import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leaseGmailDetails} from '../lease-email.js';
test('Gmail compose only contains approved recipient and authenticated portal route',()=>{
 const lease={id:'66666666-6666-4666-8666-666666666666',status:'completed',tenant_name:'Example Tenant',tenant_email:'tenant@example.test',property_address:'Example Ave',lease_content:'do not leak this agreement',landlord_signature:'do not leak signature'};
 const result=leaseGmailDetails(lease,false,null);
 const url=new URL(result.url);assert.equal(url.hostname,'mail.google.com');assert.equal(url.searchParams.get('to'),'tenant@example.test');assert.match(url.searchParams.get('body'),/https:\/\/rentboss1\.com\/login\.html\?role=tenant&lease=/);
 assert(!url.href.includes('do+not+leak'));assert.equal(result.attach,false);
 const staged=new URL(leaseGmailDetails(lease,false,null,undefined,'http://localhost:8080/staging/landlord.html').url);
 assert.match(staged.searchParams.get('body'),/http:\/\/localhost:8080\/staging\/login.html/);
 assert(!staged.href.includes('rentboss1.com'));
 assert.equal(leaseGmailDetails({...lease,tenant_email:'bad email'},false,null),null);
});
