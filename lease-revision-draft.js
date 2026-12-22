import {mountLeaseOptions} from './lease-options.js';
import {MARKER,readPacket} from './master-lease.js';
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
export async function mountRevisionDraft(root,lease,client,canAct){
 if(!canAct())throw Error('Sign in as the landlord who owns this lease.');
 const current=await rpc(client,'rb_get_lease_revision_draft',{p_lease_id:lease.id});
 if(!canAct())throw Error('Session changed.');
 const draft=current?.proposal??revisionSeed(lease);
 const box=el('div');root.append(box);
 box.append(el('p','This is a private proposed revision. Your original signed lease and signatures stay unchanged. Saving does not send, sign or replace the existing agreement. A new signing workflow is required before it can take effect.'));
 const fieldRoot=el('div');box.append(fieldRoot);
 const options=mountLeaseOptions(fieldRoot,draft.fields,()=>{},{mode:'landlord'});
 const contentLabel=el('label','Proposed agreement wording'),content=el('textarea');content.rows=8;content.value=draft.content??'';contentLabel.append(content);
 const termsLabel=el('label','Additional terms'),terms=el('textarea');terms.rows=4;terms.value=draft.terms??'';termsLabel.append(terms);
 const save=el('button','Save revision draft');save.type='button';const status=el('p');status.setAttribute('role','status');
 if(current?.updated_at)status.textContent='Saved revision draft available.';
 save.onclick=async()=>{
   save.disabled=true;
   try{
     if(!canAct())throw Error('Session changed.');
     await rpc(client,'rb_save_lease_revision_draft',{p_lease_id:lease.id,p_proposal:{fields:options.getFields(),content:content.value,terms:terms.value}});
     if(canAct())status.textContent='Revision draft saved. The signed agreement remains unchanged.';
   }catch(err){status.textContent=err.message||'Revision draft not saved.';}
   finally{save.disabled=false;}
 };
 box.append(contentLabel,termsLabel,save,status);
}
