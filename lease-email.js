export function leaseGmailDetails(lease,ny,application,propertyLabel=()=>'Rental property',portalBase=globalThis.location?.href??'https://rentboss1.com/'){
  // Never include the full agreement, signatures or access credentials in a URL.
  const validEmail=value=>/^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(value);
  const email=[lease.tenant_email,application?.property_id===lease.property_id&&application?.tenant_id===lease.tenant_id?application?.applicant_email:null]
    .map(value=>String(value||'').trim()).find(validEmail);
  if(!email)return null;
  const tenant=String(lease.tenant_name||'').trim()||'Tenant';
  const property=lease.property_address||propertyLabel(lease.property_id);
  const available=!ny&&['sent','signed','completed'].includes(lease.status);
  const login=new URL('login.html',portalBase);
  login.searchParams.set('role','tenant');
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(available&&uuid.test(lease.id))login.searchParams.set('lease',lease.id);
  else if(ny||available)login.searchParams.set('view','leases');
  const subject=(lease.status==='draft'?'Draft rental lease':'Rental lease')+' — '+property;
  const message=available
    ? (lease.status==='sent'?'Please sign in to review your lease and sign electronically when ready.':'Please sign in to review the latest status of your lease.')+'\n\n'+login.href
    : ny?'Please review the attached copy of your agreement. You can also sign in to see agreements available in your tenant account.\n\n'+login.href
    : lease.status==='draft'?'Please review the attached draft rental lease. This is for review only and is not an invitation to sign.':'Please review the attached copy of your rental lease. A signing invitation will be provided through RentBoss1 when the agreement is issued.';
  const body='Hello '+tenant+',\n\nProperty: '+property+'\n\n'+message+'\n\nThank you.';
  const url=new URL('https://mail.google.com/mail/');
  url.search=new URLSearchParams({view:'cm',fs:'1',to:email,su:subject,body}).toString();
  return {url:url.href,attach:!available,email};
}
