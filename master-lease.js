// RentBoss1 revision 3 master. The submitted PDF is a filled export of ny-lease.pdf.
// Never commit the filled copy (contains personal data). Pin the blank template.
import {layout} from './combined-lease-v1.js';
export const MARKER='[RentBoss1 NY PDF v1] ';
export const MASTER_SHA='b7115a5b1ab4e46c68f003d5ada5d8eba1e0d53c938bacca6e548d0d77c890d7';
// Proposed superseding rider: counsel review still required before release.
export const NY_PROTECTIVE_RIDER = [
 'NEW YORK MANDATORY RIGHTS RIDER (staging draft, legal review required)',
 'This rider supersedes any inconsistent terms in the attached form and additional clauses. No provision waives a right or remedy that cannot lawfully be waived.',
 'Security deposits are subject to applicable statutory limits, handling and itemized return requirements. No unauthorized move-in or supplemental deposit fee is payable.',
 'No late charge is payable until five days after rent is due; any charge is limited to the lesser of $50 or five percent of monthly rent. Returned payment charges may be collected only as authorized by applicable law.',
 'Occupancy, guests and accommodations are subject to statutory family, roommate, disability and fair housing rights. No discriminatory restriction is permitted.',
 'The landlord retains all legal repair, habitability and safety duties. Entry requires lawful notice and a legitimate purpose except in a genuine emergency or as otherwise permitted by law.',
 'No lockout, removal of possessions, termination or recovery of possession may occur except through lawful procedures. Nothing releases a party from liability where such a release is prohibited by law or authorizes fees not allowed by law.',
 'Complete all required property-specific disclosures and attach the actual notices and riders before execution. This protective rider does not substitute for those disclosures.'
].join('\n');
const clean=v=>String(v??'').trim();
const amount=v=>v==null||v===''?'':clean(v);
const locked=[18,28,32,33,34,35,37,46,113];
const derived=[45,48,103,104,105,106,107,108,109,110,111,114,115,117,118];
const unsupported=[21,22,23,24,25,26,38,39,40,41,42,81,82,83,116];
export function isMasterState(p){return ['NY','NEW YORK'].includes(clean(p?.state).toUpperCase());}
export function prefillMaster(a,p,l,start,rent) {
  if(!a?.id||a.property_id!==p?.id||a.landlord_id!==p.landlord_id||!isMasterState(p))throw Error('A matching New York application and property are required.');
  const f={18:a.applicant_name,19:a.applicant_email,20:a.applicant_phone,27:a.current_address,
    28:l.full_name,29:l.email,30:l.phone,31:l.address,32:p.address,33:p.unit_number,34:p.city,35:'NY',
    36:p.zip_code??p.zip??p.postal_code,37:clean(start),39:'monthly-v1',46:amount(rent),56:amount(p.security_deposit),
    72:typeof a.occupants==='number'?'Application occupant count: '+a.occupants:'',101:l.phone,112:l.company_name,113:l.full_name};
  // Only infer an individual utility when the listing actually states all utilities are included.
  if(p.utilities_included===true)for(const k of [61,65,66,67,68])f[k]='Landlord';
  if(p.wifi===true&&p.utilities_included===true)f[62]='Landlord';
  if(p.pets_allowed===false)f[75]=true;
  return Object.fromEntries(Object.entries(f).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>[k,typeof v==='boolean'?v:clean(v)]));
}
export function readPacket(text,app){
  const parts=String(text??'').split(MARKER);
  if(parts.length===1)return null;
  if(parts.length!==2)throw Error('Only one PDF packet is allowed.');
  const row=JSON.parse(parts[1].split('\n')[0]);
  if(row.app!==app||!row.fields||!Number.isInteger(row.revision))throw Error('Wrong lease application. Reopen the lease.');
  return row;
}
export function withMaster(text,app,fields,revision=3){
  let body=String(text??'').split('\n').filter(line=>!line.startsWith(MARKER)).join('\n').trimEnd();
  if(!body.includes(NY_PROTECTIVE_RIDER))body+='\n\n'+NY_PROTECTIVE_RIDER;
  return body+'\n\n'+MARKER+JSON.stringify({app,fields,legacy:false,master:3,revision,template:MASTER_SHA});
}
export function syncMaster(text,a,p,l,start,rent){
  const old=readPacket(text,a.id);
  if(old&&!old.master)return text; // preserve prior attached template revisions
  const f=prefillMaster(a,p,l,start,rent);
  const fields=old?{...f,...old.fields}:f;
  for(const k of locked){if(f[k]!==undefined)fields[k]=f[k];else delete fields[k];}
  return withMaster(text,a.id,fields,old?.revision??3);
}
export function masterErrors(packet){
  if(!packet?.master)return [];
  if(packet.master!==3||packet.template!==MASTER_SHA||packet.legacy!==false)return ['Invalid master version'];
  const f=packet.fields, errors=[];
  for(const k of [18,28,31,32,34,35,37,46,56,113]){
    if(!clean(f[k]))errors.push(layout[k][0]);
  }
  const money=k=>/^\d+(\.\d{1,2})?$/.test(clean(f[k]))?Number(f[k]):NaN;
  if(!(money(46)>0))errors.push('Positive monthly rent');
  if(!Number.isFinite(money(56))||money(56)<0||money(56)>money(46))errors.push('Security deposit cannot exceed one month’s rent');
  if([57,58,59].some(k=>clean(f[k])&&!/^0(?:\.0{1,2})?$/.test(clean(f[k]))))errors.push('Remove extra deposits and move-in fees pending legal review');
  if(clean(f[119])&&(!Number.isFinite(money(119))||money(119)>20))errors.push('Returned payment fee requires legal review');
  if(f[75]&&f[76]||f[84]&&f[85]||f[91]&&f[92]||f[94]&&f[95])errors.push('Choose only one option in each conflicting checkbox pair');
  if([21,24,116,104,107,110,114,117].some(k=>clean(f[k])))errors.push('Only one authenticated signer per party is supported');
  if(f[89]&&(!/^\d+(\.\d{1,2})?$/.test(clean(f[89]))||Number(f[89])>Math.min(50,money(46)*.05)))errors.push('Late fee requires legal review (five-day grace period and statutory cap)');
  if(!f[91]&&!f[92])errors.push('Sprinkler disclosure');
  if(f[91]&&!clean(f[93]))errors.push('Sprinkler maintenance/inspection date');
  if(!f[94]&&!f[95])errors.push('Rent stabilization status');
  return [...new Set(errors)];
}
export function mountMasterFields(root,packet,onChange){
  root.replaceChildren();root.hidden=!packet?.master;
  if(root.hidden)return;
  const details=document.createElement('details'); root.append(details);
  const summary=document.createElement('summary');summary.textContent='Edit the 18-page master lease fields';details.append(summary);
  const note=document.createElement('p');note.textContent='Identity and property come from the linked application; edit rent and start date above. Verify every other field, including disclosures, before signing.';details.append(note);
  const fields={...packet.fields};
  for(const [k,[label,page,,,,,check]] of Object.entries(layout)){
    const n=Number(k);
    if(n<=16||locked.includes(n)||derived.includes(n)||unsupported.includes(n))continue;
    const wrap=document.createElement('label');wrap.textContent='Page '+(page+1)+' — '+label;
    const input=document.createElement(n===88||n===89?'textarea':'input');
    if(n>=61&&n<=71){
      const select=document.createElement('select');
      for(const value of ['','Landlord','Tenant','Not applicable']){const opt=document.createElement('option');opt.value=value;opt.textContent=value||'Choose responsibility';select.append(opt);}
      select.value=fields[k]??'';select.onchange=()=>{fields[k]=select.value;onChange({...fields});};wrap.append(select);
    }else{
      if(check){input.type='checkbox';input.checked=fields[k]===true;}
      else{input.value=fields[k]??'';input.maxLength=n===88?10000:500;}
      input.oninput=()=>{fields[k]=check?input.checked:input.value;onChange({...fields});};
      wrap.append(input);
    }
    details.append(wrap);
  }
}
