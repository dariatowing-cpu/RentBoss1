// Run: node --experimental-default-type=module --test tests/marketing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {marketingPartners,optionalMarketingSites,marketingTransition,listingReady,listingText} from '../marketing.js';
const rental={id:'fictional',status:'archived',property_name:'Example rental',address:'Example street',city:'Example city',state:'NY',description:'Example description',monthly_rent:1200,photo_1:'example'};
test('official partner directory and independent options are distinct',()=>{
 assert.equal(marketingPartners.length,27);
 assert.equal(new Set(marketingPartners.map(p=>p[0])).size,27);
 assert.ok(marketingPartners.some(p=>p[0]==='SpareRoom.com'));
 assert.ok(!marketingPartners.some(p=>p[0]==='Zillow'));
 assert.ok(optionalMarketingSites.some(p=>p[0]==='Zillow'));
});
test('marketing only changes available and archived listing states',()=>{
 assert.equal(marketingTransition(rental,'available'),true);
 assert.equal(marketingTransition({...rental,status:'available'},'archived'),true);
 assert.equal(marketingTransition({...rental,status:'occupied'},'available'),false);
 assert.equal(marketingTransition(rental,'archived'),false);
});
test('publishing requires complete listing and photo',()=>{
 assert.equal(listingReady(rental),true);
 assert.equal(listingReady({...rental,monthly_rent:0}),false);
 assert.equal(listingReady({...rental,photo_1:null}),false);
 assert.equal(listingReady({...rental,description:''}),false);
});
test('copied advertising text includes only public rental fields and link',()=>{
 const text=listingText({...rental,landlord_id:'private-owner'},()=> 'https://rentboss1.com/property.html?id=fictional',p=>p.address,n=>'$'+n);
 assert.match(text,/https:\/\/rentboss1\.com\/property\.html\?id=fictional/);
 assert.doesNotMatch(text,/private-owner/);
});
