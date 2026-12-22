import {layout,buildLeasePDF} from './combined-lease-v1.js';
import {MARKER,masterErrors,readPacket} from './master-lease.js';
const platforms=[121,122,123,124],payments=[49,50,51,52,53,54,55,125,126],contacts=[96,97,98,99,100];
function add(root,tag,text){
 const n=document.createElement(tag);if(text!=null)n.textContent=text;root.append(n);return n;
}
function input(root,label,type='text',value=''){
 const wrap=add(root,'label',label),n=add(wrap,'input');n.type=type;
 if(type==='checkbox'){n.checked=value===true;n.style.width='auto';}else{n.value=value;n.maxLength=120;}
 return n;
}
function button(root,title,fn){
 const b=add(root,'button',title);b.type='button';const note=add(root,'p');note.setAttribute('role','status');
 b.onclick=async()=>{b.disabled=true;note.textContent='';try{await fn();}catch(e){note.textContent=e.message;}finally{b.disabled=false;}};
}
async function request(db,op,r,arg){
 const {data,error}=await db.rpc('rb_lease_review',{op,lid:r?.id??null,v:r?.version??null,arg:arg??{}});
 if(error)throw Error(error.message);return data;
}
export function invite(root,db,lease,refresh){
 if(lease.status!=='draft'||!lease.lease_content?.includes(MARKER))return;
 const panel=add(root,'details');add(panel,'summary','Invite tenants to review this draft');
 add(panel,'p','The primary tenant receives a portal invitation. Add up to two approved tenant accounts. The draft locks during review.');
 const extra=[2,3].map(i=>[input(panel,'Tenant '+i+' name'),input(panel,'Verified email for tenant '+i,'email')]);
 button(panel,'Send portal invitations',async()=>{
  const packet=readPacket(lease.lease_content,lease.application_id);
  if(packet?.master!==3)throw Error('Save a master lease first.');
  const errors=masterErrors(packet);if(errors.length)throw Error(errors.join(' · '));
  const people=extra.map(([n,e])=>({name:n.value.trim(),email:e.value.trim()})).filter(p=>p.name||p.email);
  if(people.some(p=>!p.name||!p.email))throw Error('Enter both name and email for each additional tenant.');
  if(!confirm('Share this lease with the primary tenant and '+people.length+' additional tenant(s) in their portals?'))return;
  await request(db,'invite',lease,people);await refresh();
 });
}
function choices(root,title,keys,selected){
 const box=add(root,'fieldset');add(box,'legend',title);
 const pairs=keys.map(k=>[String(k),input(box,layout[k][0],'checkbox',selected.includes(String(k)))]);
 return ()=>pairs.filter(([,n])=>n.checked).map(([k])=>k);
}
export function reviewRecord(r){
 const f=r.packet.fields,s=r.signatures;
 const content=r.body+MARKER+JSON.stringify(r.packet);
 return {id:r.id,application_id:r.packet.app,lease_content:content,custom_terms:r.terms,tenant_name:f[18],
 status:r.phase,landlord_signature:s[0]?.name,landlord_signed_at:s[0]?.at,tenant_signature:s[1]?.name,tenant_signed_at:s[1]?.at,
 review_signers:[2,3].filter(i=>s[i]).map(i=>({slot:i,...s[i]}))};
}
export async function reviews(root,db,owner,refresh,current){
 const ids=new Set();let rows;
 try{rows=await request(db,'list');}catch(e){if(current())add(root,'p','Tenant review unavailable. '+e.message);return ids;}
 if(!current())return ids;
 for(const r of rows){
  if((r.slot===0)!==owner)continue;
  ids.add(r.id);
  const box=add(root,'article');box.className='item rb-history-card';
  const f=r.packet.fields,slot=r.slot,own=r.proposals[slot],sig=r.signatures;
  const act=async(op,arg)=>{if(!current())return;await request(db,op,r,arg);if(current())await refresh();};
  add(box,'h3',[f[32],f[33]].filter(Boolean).join(' · ')+' — Revision '+r.packet.revision);
  add(box,'p',({review:'Tenant review',signing:'Waiting for individual signatures',completed:'Signed by all parties'})[r.phase]);
  for(let i=0;i<=r.required;i++)add(box,'p',(i?'Tenant '+i:'Landlord')+' · '+f[i?15+3*i:113]+(sig[i]?' · Signed '+sig[i].at:' · Awaiting signature'));
  let reviewed=false;
  button(box,r.phase==='completed'?'Download signed PDF':'Review lease PDF',async()=>{
   const row=reviewRecord(r),blob=await buildLeasePDF(row,[row.lease_content,row.custom_terms].filter(Boolean).join('\n\n'));
   if(!current()||!box.isConnected)return;
   const a=add(box,'a','Open lease PDF');a.href=URL.createObjectURL(blob);a.target='_blank';a.rel='noopener';
   a.onclick=()=>{reviewed=true;};a.click();setTimeout(()=>URL.revokeObjectURL(a.href),120000);
  });
  if(r.phase==='review'&&!owner){
   const panel=add(box,'details');add(panel,'summary',own?'Update pending request':'Request changes');
   add(panel,'p','Your name is personal. Booking, payment and communication choices apply to everyone on this lease. The landlord reviews each request.');
   const name=input(panel,'Your printed legal name','text',own?.name??f[15+3*slot]);
   const platform=add(add(panel,'label','Booking platform'),'select');add(platform,'option','None').value='';
   for(const k of platforms)add(platform,'option',layout[k][0]).value=String(k);
   platform.value=own?.platform??String(platforms.find(k=>f[k]===true)??'');
   const pay=choices(panel,'Rent payment methods',payments,own?.payments??payments.filter(k=>f[k]===true).map(String));
   const contact=choices(panel,'Maintenance communication',contacts,own?.contact??contacts.filter(k=>f[k]===true).map(String));
   const other=input(panel,'Other communication method','text',own?.other??f[102]??'');
   button(panel,'Submit changes for approval',()=>act('propose',{name:name.value.trim(),platform:platform.value,payments:pay(),contact:contact(),other:other.value.trim()}));
  }
  if(owner&&r.phase==='review'){
   for(const [id,p] of Object.entries(r.proposals)){
    add(box,'h4','Tenant '+id+' requests');
    add(box,'p','Printed name · '+p.name);
    for(const [title,keys] of [['Booking',[p.platform].filter(Boolean)],['Payment',p.payments],['Communication',p.contact]])
      add(box,'p',title+' · '+(keys.map(k=>layout[k][0]).join(', ')||'None'));
    if(p.contact.includes('100'))add(box,'p',p.other);
    add(box,'p','Approval replaces shared choices for the whole lease.');
    for(const op of ['approve','reject'])button(box,op==='approve'?'Approve changes':'Reject changes',()=>act(op,{slot:Number(id)}));
   }
   button(box,'Cancel review and return to original draft',()=>{if(confirm('Discard review changes and withdraw invitations?'))return act('cancel');});
  }
  if((owner&&r.phase==='review'&&!Object.keys(r.proposals).length)||(!owner&&r.phase==='signing'&&!sig[slot])){
   const n=input(box,'Type your own legal name'),consent=input(box,'I reviewed this revision and agree to sign electronically','checkbox');
   button(box,owner?'Approve revision and sign first':'Sign this revision',()=>{
    if(!reviewed||!consent.checked)throw Error('Open the PDF and confirm electronic consent first.');
    if(confirm('Sign this exact revision?'))return act('sign',{signature:n.value.trim(),consent:true});
   });
  }
 }
 return ids;
}
