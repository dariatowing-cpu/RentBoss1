import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fillLeasePlaceholders, leaseNoticeContact, missingLeaseFields, mountLeaseChecklist} from '../lease-signing.js';

const contact=leaseNoticeContact({email:'owner@example.test',phone:'5550100',address:'10 Example St'});
assert.equal(contact,'Email: owner@example.test; Phone: 5550100; Mailing address: 10 Example St');
const incomplete=leaseNoticeContact({email:'owner@example.test'});
assert.match(incomplete,/owner@example.test/);
assert.deepEqual(missingLeaseFields(incomplete),['landlord mailing address']);
const source='Landlord: [Complete: landlord legal name]\nNotices: [Complete: contacts and addresses]\nDisclosures: [Complete: list what applies and provide copies before signing]\nCustom provision stays.';
const hydrated=fillLeasePlaceholders(source,{'landlord legal name':'Test Owner','contacts and addresses':contact});
assert.match(hydrated,/Landlord: Test Owner/);
assert.match(hydrated,/Custom provision stays\.$/);
assert.deepEqual(missingLeaseFields(hydrated),['list what applies and provide copies before signing']);
assert.equal(fillLeasePlaceholders(hydrated,{'landlord legal name':'Different Owner'}),hydrated);
assert.equal(fillLeasePlaceholders('[Complete: missing]',{missing:''}),'[Complete: missing]');
assert.deepEqual(missingLeaseFields('[Complete: ]'),['unspecified required field']);
assert.equal(fillLeasePlaceholders('[Complete: constructor]',{}),'[Complete: constructor]');

class Element extends EventTarget {
  constructor(){super();this.children=[];this.attributes={};this.style={};this.value='';}
  before(child){this.beforeElement=child;}
  append(...elements){this.children.push(...elements);}
  replaceChildren(...elements){this.children=elements;}
  setAttribute(key,value){this.attributes[key]=value;}
  removeAttribute(key){delete this.attributes[key];}
  setCustomValidity(message){this.validityMessage=message;}
  reportValidity(){}
  focus(){this.focused=true;}
}
globalThis.document={createElement:()=>new Element()};
const host=new Element(), terms=new Element(), rent=new Element();
terms.value=hydrated;
let consent=true;
terms.addEventListener('input',()=>consent=false);
const refresh=mountLeaseChecklist(host,{texts:[terms],required:[{field:rent,label:'monthly rent'}]});
const [heading, rows]=host.beforeElement.children;
assert.match(heading.textContent,/\(2\)/);
assert.equal(terms.attributes['aria-invalid'],'true');
assert.equal(rent.attributes['aria-invalid'],'true');
rows.children[0].onclick();
assert(rent.focused);
// The disclosure section includes additional explanatory elements before the input/button.
const [answer,apply]=rows.children[1].children.slice(-2);
assert.equal(apply.textContent,'Apply to lease');
apply.onclick();
assert.equal(terms.value,hydrated);
answer.value='Disclosures reviewed and provided separately.';
apply.onclick();
assert.equal(consent,false);
assert.deepEqual(missingLeaseFields(terms.value),[]);
assert.equal(terms.attributes['aria-invalid'],undefined);
rent.value='1200';refresh();
assert.match(heading.textContent,/No marked fields/);

const html=await readFile(new URL('../landlord.html',import.meta.url),'utf8');
assert.match(html,/landlordNoticeContact=leaseNoticeContact/);
assert.match(html,/if\(l.status!=='draft'\|\|l.landlord_signed_at\|\|l.tenant_signed_at\)throw Error/);
assert.match(html,/if\(!consent\)throw Error/);
assert.match(html,/const missing=missingLeaseFields\(content,terms\)/);
assert.match(html,/await verifyLinkedApplication\(a.id,a.property_id,a.tenant_id\)/);
assert.match(html,/await rpc\('rb_landlord_sign_first',\{p_lease_id:id,p_signature:signature,p_consent:true\}\)/);
assert.match(html,/await rpc\('send_rental_lease'/);
console.log('PASS: contact prefilling, missing-field checklist, explicit entry, consent reset, and unsigned-only signing integration.');
