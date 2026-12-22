// Red Trends API v4 staging-only adapter. Server-side only; no POST is implemented.
// Integrate with authenticated, ownership-checked application records before deployment.
const BASE = 'https://api.staging.redtrends.com';
const id = v => {
  if (typeof v !== 'string' || !/^[0-9]{1,30}$/.test(v)) throw Error('Invalid provider ID');
  return v;
};
const ref = v => {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9_-]{16,100}$/.test(v)) throw Error('Invalid internal reference');
  return v;
};
const packageId = v => {
  if (!Number.isSafeInteger(v) || v <= 0) throw Error('Invalid configured package ID');
  return v;
};
const clean = (v, pattern, label) => {
  if (typeof v !== 'string' || !pattern.test(v)) throw Error('Invalid '+label);
  return v;
};
export function buildStagingOrder({ packageID, applicant, property, payer, allowApplicantPayment = false, consentConfirmed = false, reference, callbackURL }) {
  if (consentConfirmed !== true) throw Error('Consent required');
  if (!['landlord','tenant'].includes(payer)) throw Error('Invalid payer');
  const state = clean(property.state,/^[A-Z]{2}$/,'property state');
  if (payer === 'tenant' && (!allowApplicantPayment || state === 'NY')) throw Error('Applicant payment unavailable');
  const url = new URL(callbackURL);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw Error('Invalid callback URL');
  const names = /^[\p{L}\p{M} '\u2019-]{1,80}$/u;
  const person = {
    firstname: clean(applicant.firstname,names,'first name'),
    lastname: clean(applicant.lastname,names,'last name'),
    email: clean(applicant.email,/^[^\s@]+@[^\s@]+\.[^\s@]+$/,'email')
  };
  if (applicant.dob) person.dob = clean(applicant.dob,/^\d{4}-\d{2}-\d{2}$/,'date of birth');
  // SSN and government identifiers must be collected by the provider, never here.
  return {
    package: {id: packageId(packageID)},
    applicants: [person],
    location: {
      address: clean(property.address,/^.{1,250}$/,'property address'),
      city: clean(property.city,/^.{1,100}$/,'property city'),
      state,
      zip: clean(property.zip,/^\d{5}$/,'property ZIP'),
      phone: clean(property.phone,/^\d{10}$/,'property phone')
    },
    extendedFields: {
      ...(payer === 'tenant' ? {options:{charge_applicant:1}} : {}),
      webhook_data:{ url:url.href, yourReference:ref(reference) }
    }
  };
}
export function stagingClient(token, fetcher = fetch) {
  if (typeof token !== 'string' || !token.trim()) throw Error('Staging token missing');
  async function get(path) {
    const response = await fetcher(BASE+path,{
      method:'GET', headers:{Authorization:'Bearer '+token,Accept:'application/json'},
      redirect:'error', signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) throw Error('Red Trends staging read failed: '+response.status);
    return response.json();
  }
  return Object.freeze({
    async application(applicationId) {
      const result = await get('/v4/applications/'+id(applicationId));
      if (result.id !== applicationId) throw Error('Provider application mismatch');
      return result;
    }
  });
}
// Webhooks are unsigned. Caller must look up the server-owned record first,
// enforce request size/rate limits, and only pass a verified stored callback token.
// Ignore all status, payment and action-link fields in the notification.
export async function verifyStagingWebhook({receivedToken,storedToken,body,record,client}) {
  if (typeof receivedToken !== 'string' || typeof storedToken !== 'string' || !/^[a-f0-9]{64}$/.test(storedToken) || receivedToken.length !== storedToken.length) throw Error('Invalid callback');
  let diff=0;
  for(let i=0;i<storedToken.length;i++) diff |= receivedToken.charCodeAt(i)^storedToken.charCodeAt(i);
  if(diff) throw Error('Invalid callback');
  if (!record || record.environment !== 'staging') throw Error('Invalid record');
  const eventId=body?.eventName==='reorder' ? body.applicationId : body?.id;
  const eventRef=body?.eventName==='reorder' ? body.yourReference : body?.extendedFields?.webhook_data?.yourReference;
  if (eventId !== record.providerId || eventRef !== record.reference) throw Error('Callback mismatch');
  const actual=await client.application(id(record.providerId));
  if (actual.id !== record.providerId || actual.extendedFields?.webhook_data?.yourReference !== record.reference) throw Error('Provider reference mismatch');
  return {providerId:actual.id,status:['Pending','Processing','Completed','Merged'].includes(actual.status)?actual.status:'Unknown',paid:actual.isPaid===true};
}
