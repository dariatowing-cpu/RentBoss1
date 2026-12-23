// Server-side foundation for an authorized RentalSource pull-feed integration.
// Contract: https://www.rentalsource.com/api/ (December 21, 2026).
// Never host this endpoint or pass live records until the provider approves
// the integration, fees, recipient access, and the landlord has opted in.
// The connection, ownership, permissions and complete snapshot must come
// from trusted server-side state, never from client-submitted flags.

const propertyTypes = Object.freeze({house:'House',apartment:'Apartment',studio:'Apartment',townhouse:'Townhouse',condo:'Condo'});
const clean = v => String(v ?? '').trim();
const present = v => v !== null && v !== undefined && clean(v) !== '';
function fail(message){throw new Error(message);}
function xml(v){
 const s=String(v);
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s)) fail('Invalid XML character');
 return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
function tag(k,v){return '<'+k+'>'+xml(v)+'</'+k+'>';}
function optional(k,v){return present(v)?tag(k,v):'';}
function number(v,label,min,max,integer=false){
 if(!present(v)||typeof v==='boolean')fail(label+' missing');
 const n=Number(v);
 if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))fail(label+' invalid');
 return n;
}
function bounded(v,label,min,max){
 const s=clean(v);
 if(s.length<min||s.length>max)fail(label+' missing or invalid');
 return s;
}
function publicPhoto(v){
 let u;
 try{u=new URL(v);}catch{fail('Invalid public photo URL');}
 if(u.protocol!=='https:'||u.username||u.password||u.hash||[...u.searchParams.keys()].some(k=>/token|signature|credential|authorization|api.?key|secret|x-amz|x-goog/i.test(k)))fail('Photo must have an approved public HTTPS URL');
 return u.href;
}
function publicListingURL(p){
 const u=new URL('https://rentboss1.com/property.html');
 if(clean(p.public_slug))u.searchParams.set('slug',clean(p.public_slug));else u.searchParams.set('id',clean(p.id));
 return u.href;
}
function parseRow(row){
 const p=row.property, m=row.verifiedMetadata;
 if(!p||!m)fail('Property or verified metadata missing');
 const id=bounded(p.id,'Stable listing ID',1,50);
 if(!/^[a-zA-Z0-9_-]+$/.test(id))fail('Invalid listing ID');
 const typeKey=clean(p.property_type).toLowerCase();
 const type=Object.hasOwn(propertyTypes,typeKey)?propertyTypes[typeKey]:null;
 if(!type||m.longTermResidential!==true||m.legalAuthorityConfirmed!==true)fail('Unsupported or unverified rental type');
 const street=bounded(p.address,'Street address',1,45),unit=clean(p.unit_number);
 if(!/^\d/.test(street)||unit.length>20||street.length+(unit?1+unit.length:0)>45)fail('Street or unit invalid');
 const zip=clean(m.zip);
 if(!/^\d{5}(-\d{4})?$/.test(zip))fail('Verified US ZIP code required');
 const lat=number(m.latitude,'Verified property latitude',-90,90),lon=number(m.longitude,'Verified property longitude',-180,180);
 if(lat===0&&lon===0)fail('Verified property coordinates required');
 const name=bounded(m.contactName,'Public contact name',1,50),phone=bounded(m.contactPhone,'Public contact phone',1,40);
 if(!/^(?:1)?\d{10}$/.test(phone.replace(/\D/g,'')))fail('US contact phone invalid');
 if(m.publicContactAuthorized!==true)fail('Public contact authorization missing');
 const description=bounded(p.description,'Rental description',30,5000);
 if(/(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(description))fail('Description contains contact link or email');
 const beds=number(clean(p.property_type).toLowerCase()==='studio'&&!present(p.bedrooms)?0:p.bedrooms,'Bedrooms',0,6,true);
 const baths=present(p.bathrooms)?number(p.bathrooms,'Bathrooms',0,6):null;
 if(baths!==null&&!Number.isInteger(baths*2))fail('Bathrooms must be whole or half baths');
 const sqft=present(p.square_feet)?number(p.square_feet,'Square feet',1,100000,true):null;
 const rent=number(p.monthly_rent,'Monthly rent (whole dollars)',1,1000000,true);
 const website=publicListingURL(p);
 if(website.length>250)fail('Listing URL too long');
 if(m.photosVerified!==true||!Array.isArray(m.publicPhotoUrls)||!m.publicPhotoUrls.length)fail('Verified publicly accessible listing photo required');
 const photos=m.publicPhotoUrls.map(publicPhoto);
 const amen=[];
 const a=p.rb_amenities||{};
 for(const [key,providerKey] of [['air_conditioning','air_conditioning'],['dishwasher','dishwasher'],['microwave','microwave'],['refrigerator','refrigerator'],['furnished','furnished'],['pets_allowed','pet_friendly']]){
  if(p[key]===true||a[key]===true)amen.push(providerKey);
 }
 // No inference that every utility is included or that common laundry is in-unit.
 const features=[];
 if(p.parking===true)features.push('parking');
 const fields=[tag('id',id),tag('type',type),tag('street',street),optional('unit',unit),tag('zip',zip),tag('latitude',lat),tag('longitude',lon),tag('contact_name',name),tag('contact_phone',phone),tag('website',website),tag('description',description)];
 const units='<units><unit>'+tag('beds',beds)+optional('baths',baths)+optional('sqft',sqft)+tag('rent_min',rent)+tag('term','Month')+'</unit></units>';
 return {id,xml:'<property>'+fields.join('')+units+(amen.length?'<amenities>'+amen.map(v=>tag('amenity',v)).join('')+'</amenities>':'')+(features.length?'<features>'+features.map(v=>tag('feature',v)).join('')+'</features>':'')+'<photos>'+photos.map(v=>tag('photo',v)).join('')+'</photos></property>'};
}

export function buildRentalSourceFeed({connection,records,snapshotComplete=false,nowDate}={}){
 if(connection?.provider!=='rentalsource'||connection.approved!==true||connection.enabled!==true||connection.termsAccepted!==true)fail('Provider connection not approved');
 if(!snapshotComplete||!Array.isArray(records))fail('Incomplete snapshot; do not return a partial feed');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(clean(nowDate)))fail('Trusted current date required');
 const included=[],ids=new Set();
 for(const row of records){
  const p=row?.property, opt=row?.optIn;
  if(!opt||opt.provider!=='rentalsource'||opt.enabled!==true)continue;
  if(!p||!clean(p.landlord_id)||p.landlord_id!==opt.landlordId||p.id!==opt.propertyId)fail('Invalid property ownership or opt-in');
  if(p.status!=='available')continue;
  if(p.available_from&&p.available_from>nowDate)continue;
  // Missing confirmation is a blocking validation error, not a silent removal.
  if(opt.confirmedAvailable!==true||opt.authorized!==true)fail('Landlord authorization and vacancy confirmation required');
  const item=parseRow(row);
  if(ids.has(item.id))fail('Duplicate stable listing ID');
  ids.add(item.id);included.push(item);
 }
 included.sort((a,b)=>a.id.localeCompare(b.id));
 return {xml:'<?xml version="1.0" encoding="UTF-8"?>\n<properties>'+included.map(i=>'\n'+i.xml).join('')+'\n</properties>\n',includedIds:included.map(i=>i.id)};
}
