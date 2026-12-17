// Public listing links use the restricted public listings view, not the properties table.
export function listingAddress(p) {
  return [p.address,p.unit_number?'Unit '+p.unit_number:null,p.city,p.state].filter(Boolean).join(', ');
}
export function tenantLink(page,property) {
  const url=new URL(page,location.href);
  url.searchParams.set('role','tenant');
  if(property)url.searchParams.set('property',property);
  return url.href;
}
export async function getPublicListing(client,value) {
  if(!value||value.length>400)return null;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  const {data,error}=await client.from('rentboss_public_listings').select('*').eq(uuid?'id':'public_slug',value).maybeSingle();
  if(error)throw Error('Unable to load the rental listing. Please try again.');
  return data;
}
