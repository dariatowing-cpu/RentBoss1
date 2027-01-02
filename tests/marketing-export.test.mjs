import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listingMissingFields,listingReady,csvCell,selectedAdRows,listingCSV} from '../marketing.js';
const base={id:'1',property_name:'Sunny "Studio"',address:'10 Example St',city:'Test City',state:'NY',description:'Bright,\nquiet room',monthly_rent:1200,photo_1:'public-photo',status:'available',tenant_phone:'PRIVATE',tenant_email:'PRIVATE'};
const url=p=>'https://rentboss1.com/property.html?id='+p.id;
const address=p=>[p.address,p.city,p.state].join(', ');
const money=v=>'$'+v;
test('listing readiness reports specific missing fields and invalid rents',()=>{
 assert.equal(listingReady(base),true);
 assert.deepEqual(listingMissingFields({...base,city:'',monthly_rent:Infinity,photo_1:''}),['city','valid monthly rent','at least one photo']);
});
test('only selected, published, complete properties with valid public links export',()=>{
 const props=[base,{...base,id:'2',status:'archived'},{...base,id:'3',description:''},{...base,id:'4'},{...base,id:'5'}];
 const selected=new Set(['1','2','3','5']);
 assert.deepEqual(selectedAdRows(props,selected,p=>p.id==='5'?'https://unrelated.example/property.html?id=5':url(p)).map(p=>p.id),['1']);
 assert.equal(selectedAdRows([base],selected,()=> 'https://rentboss1.com/property.html').length,0);
});
test('CSV escapes quotes, preserves line breaks and neutralizes formulas',()=>{
 assert.equal(csvCell('a"b,c'),'"a""b,c"');
 assert.equal(csvCell('a\nb'),'"a\nb"');
 for(const value of ['=1+2',' +1','-2','@SUM(A1)','\t=1','\ntext','\uFEFF=1'])assert.equal(csvCell(value),'"'+ "'"+value+'"');
});
test('CSV contains ad drafts, complete public details, and no tenant fields',()=>{
 const output=listingCSV([base,{...base,id:'2',status:'rented'}],new Set(['1','2']),url,address,money);
 assert.ok(output.includes('"Sunny ""Studio"""'));
 assert.ok(output.includes('"10 Example St, Test City, NY"'));
 assert.ok(output.includes('https://rentboss1.com/property.html?id=1'));
 assert.ok(output.includes('Draft - not published'));
 assert.ok(output.includes('Bright,\nquiet room'));
 assert.ok(!output.includes('PRIVATE'));
 assert.ok(!output.includes('id=2'));
});
