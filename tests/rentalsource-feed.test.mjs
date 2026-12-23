import assert from 'node:assert/strict';
import {buildRentalSourceFeed} from '../syndication/rentalsource-feed.mjs';
const connection={provider:'rentalsource',approved:true,enabled:true,termsAccepted:true};
const row={
 property:{id:'fictional-unit-1',landlord_id:'fictional-owner',property_type:'Studio',address:'123 Example Avenue',unit_number:'2B',status:'available',monthly_rent:1500,description:'A fictional apartment with a bright & comfortable living room.',air_conditioning:true,public_slug:'test-listing',private_entrance:true,utilities_included:true},
 optIn:{provider:'rentalsource',landlordId:'fictional-owner',propertyId:'fictional-unit-1',enabled:true,authorized:true,confirmedAvailable:true},
 verifiedMetadata:{zip:'10001',latitude:40.75,longitude:-73.99,contactName:'Example Leasing',contactPhone:'2125550100',longTermResidential:true,legalAuthorityConfirmed:true,publicContactAuthorized:true,photosVerified:true,publicPhotoUrls:['https://example.com/test.jpg']}
};
const args={connection,records:[row],snapshotComplete:true,nowDate:'2026-12-23'};
const change=(obj,section,changes)=>({...obj,[section]:{...obj[section],...changes}});
const output=buildRentalSourceFeed(args);
assert.deepEqual(output.includedIds,['fictional-unit-1']);
assert(output.xml.includes('<type>Apartment</type>'));
assert(output.xml.includes('<beds>0</beds>'));
assert(output.xml.includes('<rent_min>1500</rent_min>'));
assert(output.xml.includes('bright &amp; comfortable'));
assert(output.xml.includes('https://rentboss1.com/property.html?slug=test-listing'));
assert(output.xml.includes('<amenity>air_conditioning</amenity>'));
assert(!output.xml.includes('all_utilities_included'));
assert(!output.xml.includes('fictional-owner'));
assert(!output.xml.includes('private_entrance'));
assert.throws(()=>buildRentalSourceFeed({...args,connection:{...connection,approved:false}}),/not approved/);
assert.throws(()=>buildRentalSourceFeed({...args,connection:{...connection,termsAccepted:false}}),/not approved/);
assert.throws(()=>buildRentalSourceFeed({...args,snapshotComplete:false}),/Incomplete snapshot/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'optIn',{landlordId:'different-owner'})]}),/ownership/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'optIn',{confirmedAvailable:false})]}),/confirmation/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'verifiedMetadata',{zip:''})]}),/ZIP/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'verifiedMetadata',{latitude:null})]}),/latitude/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'verifiedMetadata',{publicContactAuthorized:false})]}),/authorization/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'verifiedMetadata',{publicPhotoUrls:['https://example.com/x.jpg?token=secret']})]}),/public HTTPS/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'property',{property_type:'Room'})]}),/Unsupported/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'property',{property_type:'constructor'})]}),/Unsupported/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[change(row,'property',{description:'A long description with email example@example.com.'})]}),/contact link/);
assert.throws(()=>buildRentalSourceFeed({...args,records:[row,row]}),/Duplicate/);
for(const r of [change(row,'property',{status:'archived'}),change(row,'property',{status:'occupied'}),change(row,'property',{available_from:'2027-01-01'}),change(row,'optIn',{enabled:false}),change(row,'optIn',{provider:'dwellsy'})]){
 const empty=buildRentalSourceFeed({...args,records:[r]});
 assert.deepEqual(empty.includedIds,[]);
 assert(!empty.xml.includes('<property>'));
}
const updated=buildRentalSourceFeed({...args,records:[change(row,'property',{monthly_rent:1600})]});
assert.deepEqual(updated.includedIds,output.includedIds);
assert(updated.xml.includes('<rent_min>1600</rent_min>'));
console.log('RentalSource automatic feed generator: all validation, privacy and availability tests passed using fictional records.');
