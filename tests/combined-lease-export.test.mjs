import assert from 'node:assert/strict';
import {mountLeaseSelection,buildLeasePDF} from '../combined-lease-v1.js';
class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.style={};this.checked=false;this.disabled=false;this.isConnected=true;}
  setAttribute(){}
  append(...children){this.children.push(...children);}
  prepend(child){this.children.unshift(child);}
}
globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>text};
let authorized=true;
const root=new Element('div'),card=new Element('article'),draft=new Element('article'),target=new Element('div');
const selection=mountLeaseSelection(root,()=>authorized);
selection.attach(draft,{id:'draft',status:'draft'},target);
assert.equal(draft.children.length,0);
selection.attach(card,{id:'signed',status:'completed'},target);
const [header,button,status]=root.children[0].children;
const check=card.children[0].children[0];
assert.equal(check.disabled,false);
assert.equal(button.disabled,true);
check.checked=true;check.onchange();
assert.equal(button.disabled,false);
assert.equal(status.textContent,'1 selected for download');
authorized=false;check.onchange();
assert.equal(button.disabled,true);
assert.equal(check.disabled,true);
await assert.rejects(buildLeasePDF({status:'completed'},''),/Missing signature/);
await assert.rejects(buildLeasePDF({status:'completed',landlord_signature:'A',tenant_signature:'B',landlord_signed_at:'date',tenant_signed_at:'date'},''),/saved agreement/);
console.log('PASS: completed leases have independent export selection; drafts are excluded; session and signature checks enforced');
