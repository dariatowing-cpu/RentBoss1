// End Lease uses signed agreements and a separate immutable ending record.
const element=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const todayNY=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function endableLeases(model) {
  return model.groups.flatMap(g=>g.leases).filter(l=>l.eligibleToEnd && !l.endedOn && l.propertyId);
}
export function renderEndLease(root,model,{client,propertyLabel,canAct,refresh,openLease}) {
  root.replaceChildren();
  const options=endableLeases(model);
  if(!options.length){root.append(element('p','No signed leases are currently available to end. Completed lease history remains under Tenants.'));return;}
  const form=element('form'), label=element('label','Select tenant and property'), select=element('select');
  select.required=true;select.append(new Option('Choose a tenant and signed lease',''));
  for(const l of options)select.append(new Option(l.name+' · '+propertyLabel(l.propertyId)+' · '+(l.start||'Start date not recorded')+' · '+l.leaseId.slice(0,8),l.source+':'+l.leaseId));
  label.append(select);form.append(label);
  const details=element('p');form.append(details);
  const view=element('button','View signed lease');view.type='button';view.disabled=true;form.append(view);
  const dateLabel=element('label','Actual lease end date'), date=element('input');
  date.type='date';date.required=true;date.max=todayNY();date.value=date.max;dateLabel.append(date);form.append(dateLabel);
  const confirmation=element('label'), check=element('input');check.type='checkbox';check.required=true;
  confirmation.append(check,document.createTextNode(' I confirm the entire selected lease has lawfully ended and possession of this rental unit has been returned.'));form.append(confirmation);
  form.append(element('p','The signed agreement and payment history will remain on file. RentBoss1 will make the property available only if no other active or issued tenancy remains. Recurring payment arrangements must be reviewed separately.'));
  const button=element('button','Confirm End Lease');button.type='submit';button.className='danger';button.disabled=true;
  const status=element('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');form.append(button,status);root.append(form);
  let busy=false;
  const chosen=()=>options.find(l=>l.source+':'+l.leaseId===select.value);
  function sync(){const l=chosen();button.disabled=busy||!canAct()||!l||!check.checked||!date.value||!date.validity.valid;view.disabled=busy||!l;}
  select.onchange=()=>{const l=chosen();details.textContent=l?l.name+' — '+propertyLabel(l.propertyId)+' — Lease ID '+l.leaseId:'';date.min=l?.start||'';check.checked=false;sync();};
  date.onchange=()=>{check.checked=false;sync();};check.onchange=sync;
  view.onclick=()=>{const l=chosen();if(l&&canAct())openLease(l);};
  form.onsubmit=async event=>{
    event.preventDefault();const l=chosen();
    if(busy||!canAct()||!l||!check.checked||!date.validity.valid)return;
    if(!confirm('Record the end of '+l.name+'’s lease for '+propertyLabel(l.propertyId)+' on '+date.value+'? The signed contract will be retained.'))return;
    busy=true;sync();select.disabled=date.disabled=check.disabled=true;status.textContent='Recording lease end…';
    try{
      const {data,error}=await client.rpc('rb_end_lease',{p_source:l.source,p_lease_id:l.leaseId,p_effective_on:date.value,p_confirmed:true});
      if(error)throw Error(error.message||'Lease end could not be recorded.');
      if(data?.lease_id!==l.leaseId||data?.property_id!==l.propertyId||typeof data.property_available!=='boolean')throw Error('Unexpected response. Refresh before trying again.');
      if(!canAct())return;
      const message=data.property_available?'Lease ended. Property is now available for a new tenant.':'Lease ended. Property was not relisted; review other tenancies or listing restrictions.';
      root.replaceChildren(element('p',message));
      try{await refresh(message);}catch{root.append(element('p','Lease end recorded. Refresh the dashboard to update your lists.'));}
    }catch(e){if(canAct())status.textContent=e.message||'Could not record lease end.';}
    finally{busy=false;select.disabled=date.disabled=check.disabled=false;sync();}
  };
}
