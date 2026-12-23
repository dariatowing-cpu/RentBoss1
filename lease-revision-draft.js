import {mountLeaseOptions} from './lease-options.js';
import {MARKER,readPacket} from './master-lease.js';
import {revisionText,verifiedRevisionBlob} from './revision-document.js';
const signatureFields=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,45,48,103,104,105,106,107,108,109,110,111,114,115,117,118];
const el=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n;};
export function revisionSeed(lease){
 const content=String(lease.lease_content??'');
 const packet=lease.application_id?readPacket(content,lease.application_id):null;
 const fields={18:lease.tenant_name??'',19:lease.tenant_email??'',37:lease.lease_start??'',46:lease.monthly_rent==null?'':String(lease.monthly_rent),...packet?.fields};
 for(const n of signatureFields)delete fields[n];
 return {fields,content:content.split('\n').filter(line=>!line.startsWith(MARKER)).join('\n').trim(),terms:String(lease.custom_terms??'')};
}
async function rpc(client,name,args){
 const {data,error}=await client.rpc(name,args);
 if(error)throw Error(error.code==='PGRST202'?'Revision draft database setup is not installed in this staging environment.':error.message);
 return data;
}

async function renderer(client,body,canAct){
 const {data,error}=await client.functions.invoke('lease-revision-pdf',{body});
 if(error||!data)throw Error(data?.error||'Revision PDF renderer is unavailable. Retry or contact support.');
 const blob=await verifiedRevisionBlob(data);
 if(!canAct())throw Error('Session changed.');
 return {data,blob};
}
function pdfLink(root,blob,filename,canAct,auto=false){
 if(!canAct()||!root.isConnected)return;
 const old=root.querySelector('a[data-revision-download]');
 if(old){URL.revokeObjectURL(old.href);old.remove();}
 const url=URL.createObjectURL(blob),a=el('a','Open / save PDF copy');a.href=url;a.download=filename;a.dataset.revisionDownload='1';a.target='_blank';a.rel='noopener';
 root.append(a);
 a.onclick=e=>{if(!canAct())e.preventDefault();};
 // Keep a working download link even if the browser blocks programmatic downloads.
 if(auto)a.click();setTimeout(()=>URL.revokeObjectURL(url),300000);
}
function button(label,handler){
 const b=el('button',label);b.type='button';
 b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await handler();}finally{if(b.isConnected)b.disabled=false;}};
 return b;
}
function field(label,tag='input'){
 const wrap=el('label',label),input=el(tag);wrap.append(input);return {wrap,input};
}
function consentForm(root,expected,label){
 const signature=field('Type your full legal name');signature.input.type='text';signature.input.autocomplete='name';signature.input.maxLength=200;
 const consent=field(' I reviewed the exact revision and consent to sign electronically.');consent.input.type='checkbox';consent.wrap.prepend(consent.input);
 root.append(el('p','Expected signer: '+expected),signature.wrap,consent.wrap);
 return {signature:signature.input,consent:consent.input,label};
}
function renderSnapshot(root,record){
 const details=el('details');details.append(el('summary','Read complete revision and signature record'));
 const pre=el('pre',revisionText(record));pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:inherit';details.append(pre);root.append(details);return details;
}
function finalDownload(root,client,row,canAct,status){
 const target=el('div');root.append(button('Download completed revision PDF',async()=>{
  try{
   if(!canAct())return;
   const {blob}=await renderer(client,{mode:'final',revisionId:row.id},canAct);
   pdfLink(target,blob,'RentBoss1-revision-'+row.revision_no+'-'+row.id+'.pdf',canAct,true);
   status.textContent='Verified signed revision PDF ready.';
  }catch(err){status.textContent=err.message;}
 }),target);
}
function gmailDraft(root,row,lease,canAct){
 const to=String(lease.tenant_email||'').trim();
 if(!to||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)))return;
 const link=el('a','Open Gmail draft to tenant');
 const portal=new URL('tenant.html',location.href);portal.hash='lease-'+lease.id;
 link.href='https://mail.google.com/mail/?'+new URLSearchParams({view:'cm',fs:'1',to,su:'RentBoss1 revised lease #'+row.revision_no,body:'Your lease revision is available in your RentBoss1 account. Review or download it after signing: '+portal.href});
 link.target='_blank';link.rel='noopener noreferrer';link.onclick=e=>{if(!canAct())e.preventDefault();};root.append(link,el('p','Gmail opens a draft. Send it yourself; no email is sent automatically.'));
}
async function showRevisionHistory(root,lease,client,canAct,role,onRefresh,canSign=()=>true){
 const rows=await rpc(client,'rb_list_lease_revisions',{p_lease_id:lease.id});
 if(!canAct())return [];
 if(!Array.isArray(rows))throw Error('Revision history unavailable.');
 if(!rows.length)return rows;
 root.append(el('h4','Signed lease revisions'));
 for(const row of rows){
  const box=el('div');box.style.cssText='border:1px solid #b8c9c6;border-radius:8px;padding:12px;margin:10px 0';
  box.id='revision-'+row.id;
  box.append(el('h4','Revision '+row.revision_no+' — '+(row.status==='completed'?'Signed by both parties':'Waiting for tenant signature')));
  const details=renderSnapshot(box,row);
  const status=el('p');status.setAttribute('role','status');
  if(row.status==='completed')finalDownload(box,client,row,canAct,status);
  else if(role==='tenant'&&row.status==='sent'&&!canSign())box.append(el('p','Revision signing is temporarily unavailable. Existing signed documents remain available.'));
  else if(role==='tenant'&&row.status==='sent'){
   details.open=true;let reviewed=false,busy=false;
   const target=el('div'),signatureRoot=el('div');
   const {signature,consent}=consentForm(signatureRoot,row.snapshot.tenant_name,'Tenant');
   const sign=button('Sign and complete revision',async()=>{
    if(!reviewed||busy||!canAct()||!canSign()||!consent.checked){status.textContent='Review the PDF and confirm consent first.';return;}
    if(signature.value.trim().toLowerCase()!==String(row.snapshot.tenant_name).trim().toLowerCase()){status.textContent='Type your legal name as shown.';return;}
    if(!confirm('Sign this exact amendment? The original signed lease remains preserved.'))return;
    busy=true;
    try{
     await rpc(client,'rb_tenant_sign_revision',{p_revision_id:row.id,p_review_sha256:row.agreement_sha256,p_signature:signature.value.trim(),p_consent:true});
     if(!canAct())return;
     status.textContent='Both signatures recorded. Preparing the completed PDF…';
     try{await renderer(client,{mode:'final',revisionId:row.id},canAct);}catch{status.textContent='Signed. PDF preparation can be retried from the completed revision.';}
     if(canAct())await onRefresh();
    }catch(err){status.textContent=err.message;}
    finally{busy=false;}
   });sign.disabled=true;
   const review=button('Review landlord-signed PDF',async()=>{
    try{
     if(!canAct())return;
     const {data,blob}=await renderer(client,{mode:'review',revisionId:row.id},canAct);
     if(data.record?.agreement_sha256!==row.agreement_sha256)throw Error('Revision changed; refresh.');
     pdfLink(target,blob,'RentBoss1-revision-review-'+row.id+'.pdf',canAct);
     reviewed=true;consent.checked=false;sign.disabled=!canSign();status.textContent='Review the PDF before consenting and signing.';
    }catch(err){reviewed=false;sign.disabled=true;status.textContent=err.message;}
   });
   box.append(review,target,signatureRoot,sign);
  }
  if(role==='landlord')gmailDraft(box,row,lease,canAct);
  box.append(status);root.append(box);
 }
 return rows;
}
export async function mountTenantRevisions(root,lease,client,canAct,canSign=()=>true){
 if(lease.status!=='completed'||!canAct())return;
 const section=el('details');section.append(el('summary','Lease revisions / amendments'));
 const body=el('div');section.append(body);root.append(section);
 const refresh=async()=>{
  if(!canAct())return;
  body.replaceChildren();
  try{
   const recent=await showRevisionHistory(body,lease,client,canAct,'tenant',refresh,canSign);
   if(canAct()&&!recent.length)body.append(el('p','No lease revisions yet.'));
  }catch(err){if(canAct())body.append(el('p',err.message));}
 };
 section.open=true;await refresh();
}
export async function mountRevisionDraft(root,lease,client,canAct,canSign=()=>true){
 if(!canAct())throw Error('Sign in as the landlord who owns this lease.');
 const box=el('div');root.append(box);
 const refresh=async()=>{
  if(!canAct())return;
  box.replaceChildren();
  let rows=[];
  if(lease.status==='completed')rows=await showRevisionHistory(box,lease,client,canAct,'landlord',refresh,canSign);
  if(!canAct())return;
  if(rows.some(row=>row.status==='sent')){box.append(el('p','The tenant must sign the pending revision before you can issue another.'));return;}
  const current=await rpc(client,'rb_get_lease_revision_draft',{p_lease_id:lease.id});
  if(!canAct())return;
  const draft=current?.proposal??rows.find(row=>row.status==='completed')?.snapshot.proposal??revisionSeed(lease);
  box.append(el('p','Prepare a new lease amendment. The original signed agreement stays unchanged. After both parties sign, the revision is available as its own PDF.'));
  if(!canSign())box.append(el('p','New revision signing is not yet enabled. You can save a private draft; existing signed leases are unchanged.'));
  if(lease.status!=='completed')box.append(el('p','You can save a draft now, but both original parties must finish signing the original before an amendment can be issued.'));
  const form=el('div');box.append(form);let reviewed=null,editVersion=0,busy=false;
  const status=el('p');status.setAttribute('role','status');
  const reviewArea=el('div'),signatureRoot=el('div');
  const signer=consentForm(signatureRoot,lease.landlord_signature||'Original landlord','Landlord');
  let signButton;
  const invalidate=()=>{editVersion++;reviewed=null;signer.consent.checked=false;if(signButton)signButton.disabled=true;reviewArea.replaceChildren();};
  const fieldRoot=el('div');form.append(fieldRoot);
  const options=mountLeaseOptions(fieldRoot,draft.fields,invalidate,{mode:'landlord',locked:[18,28,32,33,34,35,36,113]});
  const content=field('Proposed agreement wording','textarea'),terms=field('Additional terms','textarea');
  content.input.rows=8;content.input.value=draft.content??'';content.input.oninput=invalidate;
  terms.input.rows=4;terms.input.value=draft.terms??'';terms.input.oninput=invalidate;
  form.append(content.wrap,terms.wrap);
  const proposal=()=>({fields:options.getFields(),content:content.input.value,terms:terms.input.value});
  const save=button('Save revision draft',async()=>{
   if(!canAct()||busy)return;busy=true;
   try{
    await rpc(client,'rb_save_lease_revision_draft',{p_lease_id:lease.id,p_proposal:proposal()});
    if(canAct())status.textContent='Revision draft saved. Original signed agreement unchanged.';
   }catch(err){status.textContent=err.message;}finally{busy=false;}
  });
  const review=button('Save & review complete revision PDF',async()=>{
   if(!canAct()||busy)return;busy=true;invalidate();const version=editVersion;
   try{
    await rpc(client,'rb_save_lease_revision_draft',{p_lease_id:lease.id,p_proposal:proposal()});
    const {data,blob}=await renderer(client,{mode:'preview',leaseId:lease.id},canAct);
    if(version!==editVersion)throw Error('Draft changed during review. Preview again.');
    reviewed=data.record;renderSnapshot(reviewArea,reviewed).open=true;
    pdfLink(reviewArea,blob,'RentBoss1-revision-review-'+lease.id+'.pdf',canAct);
    signButton.disabled=!canSign();status.textContent='Review the complete amendment before signing and sending to the tenant.';
   }catch(err){status.textContent=err.message;}finally{busy=false;}
  });
  signButton=button('Sign & send revision to tenant',async()=>{
   if(!canAct()||!canSign()||busy||!reviewed||!signer.consent.checked){status.textContent='Review the PDF and check electronic consent first.';return;}
   if(signer.signature.value.trim().toLowerCase()!==String(reviewed.snapshot.landlord_name).trim().toLowerCase()){status.textContent='Type your original landlord signing name.';return;}
   if(!confirm('Sign this exact revision and deliver it to the original tenant’s RentBoss1 account?'))return;
   busy=true;
   try{
    await rpc(client,'rb_landlord_sign_revision',{p_lease_id:lease.id,p_review_sha256:reviewed.agreement_sha256,p_signature:signer.signature.value.trim(),p_consent:true});
    if(canAct())await refresh();
   }catch(err){status.textContent=err.message;}finally{busy=false;}
  });
  signButton.disabled=true;form.append(save);
  if(lease.status==='completed'&&canSign())form.append(review,reviewArea,signatureRoot,signButton);
  form.append(status);
  if(current?.updated_at)status.textContent='Saved revision draft available.';
 };
 await refresh();
}
