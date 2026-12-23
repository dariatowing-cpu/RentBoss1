import {layout, responsibility} from './lease-fields.js';

// User-entered preferences are not signatures or authorization to change a lease.
export const MARKER='[RentBoss1 lease preferences v1] ';
const groups = [
 ['Tenant information',[18,19,20,21,22,23,24,25,26,27]],
 ['Lease dates and type',[17,37,[39,40],38,[41,42],121,122,123,124]],
 ['Rent and deposits',[43,44,46,47,56,57,58,59,60,89,119]],
 ['Payment methods',[49,50,51,52,53,54,55,125,126]],
 ['Utilities and other services',[61,62,63,64,65,66,67,68,69,70,71]],
 ['Additional occupants',[72,73,74]],
 ['Pets, smoking and insurance',[[75,76],77,78,79,80,[81,82,83],[84,85]]],
 ['Communications',[96,97,98,99,100,101,102]],
 ['Keys and additional terms',[86,87,88]],
 ['Landlord and property details',[28,29,30,31,32,33,34,35,36,90,120,112,113,116,[91,92],93,[94,95]]]
];
const labels={19:'Tenant 1 email',20:'Tenant 1 phone',22:'Tenant 2 email',23:'Tenant 2 phone',25:'Tenant 3 email',26:'Tenant 3 phone',29:'Landlord email',30:'Landlord phone',43:'Rent due time',44:'Rent due day of month',59:'Nonrefundable fees, if permitted',75:'No pets',76:'Pets allowed as listed',81:'No smoking',82:'Smoking permitted',83:'Outdoors only',84:'Insurance required',85:'Insurance not required',89:'Late fee ($)',91:'Sprinkler system present',92:'No sprinkler system',94:'Rent stabilized',95:'Not rent stabilized',96:'RentBoss1 maintenance requests',98:'Email communication',100:'Other communication',101:'Contact telephone',102:'Other communication method',124:'Other booking platform'};
const choiceLabels={39:'Lease term',41:'At end of fixed term',75:'Pets',81:'Smoking policy',84:'Renters insurance',91:'Sprinkler disclosure',94:'Rent stabilization'};
const applicantOnlyExclusions=new Set([18,19,20,17,37,28,29,30,31,32,33,34,35,36,90,112,113,116,120,91,92,93,94,95,86,87]);
export const proposalKeys=groups.flatMap(([,items])=>items.flat()).filter(k=>!applicantOnlyExclusions.has(k));
const proposalSet=new Set(proposalKeys);
export function cleanPreferences(input){
 const f={};
 if(!input||typeof input!=='object'||Array.isArray(input))return f;
 for(const k of proposalKeys){
   const v=input[k]; if(v===undefined||v===null||v==='')continue;
   if(k>=61&&k<=71){if(responsibility.includes(v))f[k]=v;continue;}
   if(layout[k][6]){if(typeof v==='boolean')f[k]=v;else if(k===39&&v==='monthly-v1')f[k]=v;continue;}
   if(typeof v==='string'&&v.trim()&&v.length<=(k===88?1000:150))f[k]=v.trim();
 }
 for(const [,items] of groups)for(const item of items)if(Array.isArray(item)&&item.filter(k=>f[k]===true||f[k]==='monthly-v1').length>1)for(const k of item)delete f[k];
 return f;
}
export function packPreferences(notes,fields){
 const base=String(notes??'').trim();
 if(base.includes(MARKER.trim()))throw Error('Remove the reserved lease preferences marker from notes.');
 const f=cleanPreferences(fields);
 if(!Object.keys(f).length)return base;
 const combined=(base?base+'\n\n':'')+MARKER+JSON.stringify(f);
 if(combined.length>3000)throw Error('Application notes and lease preferences exceed 3,000 characters. Shorten the free-text fields.');
 return combined;
}
export function readPreferences(notes){
 const lines=String(notes??'').split('\n');
 const matches=lines.filter(l=>l.startsWith(MARKER));
 if(matches.length!==1)return {};
 try{return cleanPreferences(JSON.parse(matches[0].slice(MARKER.length)));}catch{return {};}
}
export function preferenceNotes(notes){return String(notes??'').split('\n').filter(l=>!l.startsWith(MARKER)).join('\n').trim();}
export function preferenceSummary(notes){
 return Object.entries(readPreferences(notes)).filter(([,v])=>v!==false).map(([k,v])=>(labels[k]||layout[k][0])+': '+(v===true||v==='monthly-v1'?'Selected':v)).join('\n');
}
const element=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
let formSeq=0;
export function mountLeaseOptions(root,initial={},onChange=()=>{}, {mode='applicant',locked=[]}={}){
 root.replaceChildren();
 const f={...initial},blocked=new Set(locked),id=++formSeq;
 const emit=()=>onChange({...f});
 const note=element('p',mode==='applicant'?'Optional proposed lease terms. Your landlord must review and approve before they become part of any lease. Property details and required disclosures are confirmed by the landlord.':'Review and edit lease terms. Linked account and property identities must be corrected in their verified records. Signatures and signed dates are never editable.');root.append(note);
 for(const [name,items] of groups){
   const section=element('fieldset');section.style.cssText='min-width:0;margin:12px 0;padding:12px;border:1px solid #b8c9c6;border-radius:8px';section.append(element('legend',name));
   let count=0;
   for(const item of items){
     const keys=Array.isArray(item)?item:[item];
     if(mode==='applicant'&&keys.every(k=>!proposalSet.has(k)))continue;
     count++;
     if(Array.isArray(item)){
       const wrap=element('label',choiceLabels[item[0]]);
       const select=element('select');select.style.cssText='display:block;width:100%;max-width:100%;padding:10px;margin:5px 0;border:1px solid #aebcc8;border-radius:7px;font:inherit';select.append(new Option('Not specified',''));
       for(const k of item)select.append(new Option(labels[k]||layout[k][0],String(k)));
       select.setAttribute('aria-label',choiceLabels[item[0]]);
       select.value=String(item.find(k=>f[k]===true||f[k]==='monthly-v1')??'');
       select.disabled=item.some(k=>blocked.has(k));
       select.onchange=()=>{for(const k of item){if(select.value)f[k]=select.value===String(k)?(k===39?'monthly-v1':true):false;else delete f[k];}emit();};
       wrap.append(select);section.append(wrap);continue;
     }
     const k=item,label=labels[k]||layout[k][0];
     if(k>=61&&k<=71){
       const line=element('label',label);
       const select=element('select');select.style.cssText='display:block;width:100%;max-width:100%;padding:10px;margin:5px 0;border:1px solid #aebcc8;border-radius:7px;font:inherit';select.id='rb-utility-'+id+'-'+k;
       select.append(new Option('Not specified',''));for(const v of responsibility)select.append(new Option(v,v));
       select.setAttribute('aria-label',label);select.value=f[k]??'';select.disabled=blocked.has(k);select.onchange=()=>{f[k]=select.value;emit();};
       line.append(select);section.append(line);continue;
     }
     const wrap=element('label',label);
     const check=layout[k][6];const input=element(k===88?'textarea':'input');
     if(check){input.type='checkbox';input.style.cssText='display:inline;width:auto;margin:0 8px 0 0';input.checked=f[k]===true;wrap.prepend(input);}
     else{
       if([17,37,38,93].includes(k))input.type='date';
       else if([19,22,25,29].includes(k))input.type='email';
       else if([20,23,26,30,101].includes(k))input.type='tel';
       else if([46,47,56,57,58,59,60,89,119].includes(k)){input.inputMode='decimal';}
       input.maxLength=k===88?(mode==='applicant'?1000:10000):(mode==='applicant'?150:500);
       input.value=f[k]??'';wrap.append(input);
     }
     input.setAttribute('aria-label',label);input.disabled=blocked.has(k);input.oninput=()=>{f[k]=check?input.checked:input.value;emit();};
     section.append(wrap);
   }
   if(count)root.append(section);
 }
 return {getFields:()=>({...f})};
}
