import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {accessibilityOptions, accessibilityGroups, listedAccessibility, updateAccessibilityAmenities} from '../accessibility-features.js';
import {saveDraft} from '../rentals.js';

test('nine unique accessibility features appear in the requested three groups', () => {
  assert.deepEqual(accessibilityGroups.map(([name, items]) => [name, items.length]), [
    ['Bedroom',2],['Bathroom',6],['Adaptive equipment',1]
  ]);
  assert.equal(new Set(accessibilityOptions.map(([key])=>key)).size,9);
});

test('property options preserve unrelated amenities; only verified true features are advertised', () => {
  const [first,second,third]=accessibilityOptions.map(([key])=>key);
  const initial={wifi:true,other_text:'Existing amenity',[first]:true,[second]:'true',[third]:false};
  assert.deepEqual(listedAccessibility(initial),[accessibilityOptions[0]]);
  const saved=updateAccessibilityAmenities(initial,[second,'unrecognized']);
  assert.deepEqual(saved,{wifi:true,other_text:'Existing amenity',[second]:true});
  assert.equal(initial[first],true);
  assert.deepEqual(listedAccessibility(saved),[accessibilityOptions[1]]);
});

test('portal draft sends accessibility preferences only in personal, not in shared answers', async () => {
  const [key]=accessibilityOptions[0];
  let call;
  const db={rpc:async(name,args)=>{call={name,args};return {data:true};}};
  const root={querySelectorAll:()=>[
    {type:'checkbox',checked:true,dataset:{answer:key,private:'yes'}},
    {type:'text',value:'Example',dataset:{answer:'employer'}}
  ]};
  await saveDraft(db,root,{email:'fictional@example.invalid',phone:'555-0100'},'code');
  assert.equal(call.name,'rb_requests_api');
  assert.equal(call.args.answers_in[key],undefined);
  assert.equal(call.args.personal_in[key],true);
  assert.equal(call.args.answers_in.employer,'Example');
});

test('both applications and property editor are connected without altering shared submissions', () => {
  const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const property=read('property.html'),portal=read('rentals.js'),landlord=read('landlord.html');
  assert.match(property,/mountAccessibility\(\$\('applicationAccessibility'\),\{offered:p.accessibility_features\|\|\{\}\}\)/);
  assert.doesNotMatch(property,/p_notes:[^\n]*accessibility/i);
  assert.match(portal,/initial:draft\?\.personal,privateDraft:true/);
  assert.match(landlord,/updateAccessibilityAmenities\(extras,propertyAccessibility.getSelected\(\)\)/);
  assert.match(landlord,/propertyAccessibility\.setSelected\(extra\)/);
  assert.match(landlord,/propertyAccessibility\.clear\(\)/);
  const sql=read('supabase/migrations/202612170004_rentals.sql');
  assert.match(sql,/insert into public\.rb_requests\(applicant,owner_id,property_code,property_name,answers\)/);
  assert.match(sql,/to_jsonb\(r\)-'personal'-'applicant'/);
});

test('mounted controls are optional, grouped, independently selectable, and private only in the portal',async()=>{
  const {mountAccessibility}=await import('../accessibility-features.js');
  class Element {
    constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.checked=false;}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    walk(tag){return this.children.flatMap(c=>[...(c.tagName===tag?[c]:[]),...c.walk(tag)]);}
  }
  const old=globalThis.document;
  globalThis.document={createElement:tag=>new Element(tag)};
  try{
    const [key,second]=accessibilityOptions.map(([k])=>k);
    const publicRoot=new Element('div');
    const publicForm=mountAccessibility(publicRoot,{offered:{[key]:true}});
    const inputs=publicRoot.walk('input');
    assert.equal(inputs.length,9);
    assert.ok(inputs.every(i=>i.type==='checkbox'&&!i.name&&!i.required&&!i.dataset.answer));
    assert.equal(publicRoot.walk('small')[0].textContent,'Listed by landlord');
    assert.match(publicRoot.walk('small')[1].textContent,/Not specified/);
    inputs[0].checked=true;inputs[8].checked=true;
    assert.deepEqual(publicForm.getSelected(),[key,accessibilityOptions[8][0]]);
    const portalRoot=new Element('div');
    const portalForm=mountAccessibility(portalRoot,{initial:{[second]:true},privateDraft:true});
    assert.deepEqual(portalForm.getSelected(),[second]);
    assert.ok(portalRoot.walk('input').every(i=>i.dataset.private==='yes'));
    portalForm.setOffered({[second]:true});
    assert.equal(portalRoot.walk('small')[1].textContent,'Listed by landlord');
    portalForm.setOffered(null);
    assert.equal(portalRoot.walk('small')[1].textContent,'');
    const ownerRoot=new Element('div');
    const ownerForm=mountAccessibility(ownerRoot,{mode:'property',initial:{[key]:true}});
    assert.equal(ownerRoot.walk('small').length,0);
    assert.deepEqual(ownerForm.getSelected(),[key]);
    ownerForm.setSelected({[second]:true});
    assert.deepEqual(ownerForm.getSelected(),[second]);
    ownerForm.clear();
    assert.deepEqual(ownerForm.getSelected(),[]);
  } finally {globalThis.document=old;}
});
