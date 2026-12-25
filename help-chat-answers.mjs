const cards={
 application:{label:'How do I apply?',answer:'Open the rental listing you want and choose Apply. Starting from the listing keeps your application tied to that property. To see an application you already submitted, sign in to the Tenant Portal and open Rental Application.',links:[['Rental Application','tenant.html#application']]},
 signIn:{label:'How do I sign in?',answer:'Open Sign In and choose the account type you registered with. If you just registered and see “pending,” your account may still need approval. This chat cannot verify or change your account.',links:[['Sign In','login.html'],['Register','register.html']]},
 approval:{label:'My account is pending',answer:'A pending account is not approved for portal access yet. Sign in with the same account type and email you used at registration to check again. A pending rental application is separate: the landlord reviews it in RentBoss1.',links:[['Sign In','login.html']]},
 lease:{label:'Where is my lease?',answer:'Tenants: sign in and open My Lease. If an agreement is ready, review the lease and follow the signing instructions. Landlords: open Leases to see drafts and signature status. Never send a signature or private lease details in this chat.',links:[['Tenant: My Lease','tenant.html#leases'],['Landlord: Leases','landlord.html#leaseSection']]},
 payments:{label:'How do I pay rent?',answer:'Sign in to the Tenant Portal and open Pay Rent to review the payment instructions your landlord provided. Confirm the recipient and amount there before paying. This chat cannot take a payment, see a balance, or verify that rent was paid.',links:[['Pay Rent','tenant.html#payments']]},
 screening:{label:'Where is my background check?',answer:'Sign in to the Tenant Portal and open Background Checks for any invitation tied to your account. Follow the instructions shown there. This chat cannot start a screening or view a report.',links:[['Background Checks','tenant.html#screening']]},
 message:{label:'How do I message the landlord?',answer:'From a public listing, use Message the landlord to ask about that property. If you have a tenant account, use Messages or Message History in the Tenant Portal to review your conversations.',links:[['Tenant Messages','tenant.html#messages']]},
 maintenance:{label:'Where do I request a repair?',answer:'Sign in to the Tenant Portal and open Maintenance. For an urgent issue, use the emergency contact instructions from your landlord. If anyone is in immediate danger, contact local emergency services.',links:[['Maintenance','tenant.html#maintenance']]},
 listing:{label:'How do I add a property?',answer:'Sign in as a landlord, open My Properties, and choose Register New Property. Add the address, rent, description and photos. Review the listing before sharing it.',links:[['My Properties','landlord.html#propertySection']]},
 forgot:{label:'I can’t sign in',answer:'Check that you are on RentBoss1.com and selected the same account type and email you registered with. If the account still won’t open, contact the person who set up your access. Don’t share a password or verification code here.',links:[['Sign In','login.html']]},
};
export const helpTopics=Object.freeze(Object.keys(cards));
export function helpTopic(id){return helpTopics.includes(id)?cards[id]:null;}
export const suggestedHelp=page=>page==='landlord.html'?['listing','lease','message','payments']:page==='tenant.html'?['lease','payments','application','maintenance']:['application','signIn','lease','payments'];
const rules=[
 ['forgot',/\b(forgot|reset)\b.*\bpassword\b|\b(can.t|cannot|unable to)\s+(log|sign)\s*in\b/],
 ['maintenance',/\b(maintenance|repair|broken|leak|heat not working)\b/],
 ['screening',/\b(background|screening|credit check|credit report)\b/],
 ['listing',/\b(add|post|create|register|list)\b.*\b(property|properties|listing|unit|apartment)\b/],
 ['payments',/\b(pay|payment|payments|balance|autopay|receipt|paid|charge)\b/],
 ['lease',/\b(lease|agreement|signature|countersign|signing|sign my)\b/],
 ['message',/\b(message|messages|inbox|contact landlord|reply|talk to the landlord)\b/],
 ['application',/\b(apply|application|applying|applicant)\b/],
 ['approval',/\b(pending|waiting for approval|approval|approve|approved)\b/],
 ['signIn',/\b(sign\s*in|log\s*in|register|sign\s*up|account)\b/],
];
export function resolveHelpQuestion(raw){
 const q=String(raw??'').slice(0,250).trim();
 if(!q)return null;
 // Do not echo common personal data or explicit credentials. No input is transmitted or saved.
 if(/\b\d{3}-\d{2}-\d{4}\b|(?:\d[ -]?){9,}|\b[^\s@]+@[^\s@]+\.[^\s@]+\b|\b(?:password|pin|verification code|cvv)\s*[:=]/i.test(q))return {kind:'private'};
 const normalized=q.toLowerCase().replace(/[‘’]/g,"'");
 const match=rules.find(([,re])=>re.test(normalized));
 return match?{kind:'answer',topic:match[0]}:{kind:'unknown'};
}
