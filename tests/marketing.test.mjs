// Run: node --experimental-default-type=module --test tests/marketing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {marketingPartners,optionalMarketingSites,marketingTransition,listingReady,listingText,nextdoorShareURL} from '../marketing.js';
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

test('Facebook and Nextdoor are independent marketing channels',()=>{
 assert.ok(optionalMarketingSites.some(p=>p[0]==='Facebook Marketplace'));
 assert.ok(optionalMarketingSites.some(p=>p[0]==='Nextdoor'));
 assert.ok(!marketingPartners.some(p=>p[0]==='Nextdoor'));
});
test('Nextdoor uses documented ShareKit URL and preserves listing link',()=>{
 const rentalLive={...rental,status:'available',description:'🏠 rental '.repeat(2000)};
 const publicLink='https://rentboss1.com/property.html?id=fictional';
 const url=new URL(nextdoorShareURL(rentalLive,()=>publicLink,p=>p.address,n=>'$'+n));
 assert.equal(url.origin,'https://nextdoor.com');
 assert.equal(url.pathname,'/sharekit/');
 assert.equal(url.searchParams.get('source'),'rentboss1');
 assert.ok(url.searchParams.get('body').endsWith(publicLink));
 assert.ok(new URLSearchParams({body:url.searchParams.get('body')}).toString().slice(5).length<=3500);
 assert.throws(()=>nextdoorShareURL(rental,()=>publicLink,p=>p.address,n=>'$'+n));
 assert.throws(()=>nextdoorShareURL(rentalLive,()=> 'https://untrusted.example/property.html',p=>p.address,n=>'$'+n));
});

import {postingSites} from '../marketing-assistant.js';
test('posting checklist covers all 33 directory sites once with secure routes',()=>{
 const canonical=name=>name.toLowerCase().replace(/\.(com|org)$/,'');
 const names=rows=>rows.map(row=>canonical(row)).sort();
 assert.equal(postingSites.length,33);
 assert.equal(new Set(postingSites.map(([id])=>id)).size,33);
 assert.deepEqual(names(postingSites.map(row=>row[1])),names([...marketingPartners,...optionalMarketingSites].map(row=>row[0])));
 for(const [,,url,help,category] of postingSites){
  assert.equal(new URL(url).protocol,'https:');
  assert.ok(help&&category);
 }
});
