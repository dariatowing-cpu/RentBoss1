// RentBoss1: visible landlord signature controls for unsigned lease cards.
// The caller must enforce ownership, application linkage and agreement validation.
export function mountDraftSignature(host, {
  landlordName, ready, reason, openEditor, sign, afterSign
}) {
  const panel=document.createElement('section');
  panel.className='item';
  panel.style.border='2px solid #08796b';
  const add=(tag,text,parent=panel)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    parent.append(el);
    return el;
  };
  add('h4','Landlord signature');
  const label=add('label','Your legal name');
  const name=add('input','',label);
  name.readOnly=true;
  name.value=landlordName==='Landlord'?'':String(landlordName||'');
  name.placeholder='Legal name missing from profile';
  const edit=add('button','Review & Sign Lease');
  edit.type='button';
  edit.onclick=async()=>{
    edit.disabled=true;
    try{await openEditor();}
    catch(e){status.textContent=e.message||'Could not open the lease.';}
    finally{edit.disabled=false;}
  };
  const status=add('p',ready?'Read the complete agreement above before signing.':reason);
  status.setAttribute('role','status');
  if(ready){
    const form=add('form','');
    const consentLabel=add('label','',form);
    consentLabel.className='rb-check';
    const consent=add('input','',consentLabel);
    consent.type='checkbox';
    consent.required=true;
    consentLabel.append('I reviewed this exact agreement and consent to sign electronically.');
    const submit=add('button','Sign & Send to Tenant',form);
    submit.type='submit';
    submit.disabled=true;
    consent.onchange=()=>{submit.disabled=!consent.checked;};
    let busy=false;
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy||!consent.checked)return;
      if(!confirm('Sign this exact rental agreement electronically and send it to the tenant account? Signing locks the agreement.'))return;
      busy=true;submit.disabled=true;consent.disabled=true;edit.disabled=true;
      let message;
      try{
        message=await sign(name.value,consent.checked);
      }catch(error){
        status.textContent=error.message||'Signing could not be confirmed. Refresh before retrying.';
        consent.checked=false;consent.disabled=false;edit.disabled=false;busy=false;
        return;
      }
      status.textContent=message;
      try{await afterSign(message);}
      catch{status.textContent=message+' Refresh the lease list.';}
    };
  }
  host.append(panel);
}
