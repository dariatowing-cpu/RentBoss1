import {mountLeaseOptions,packPreferences,readPreferences} from './lease-options.js';
import {mountAccessibility} from './accessibility-features.js';
import { propertyCode, propertyInfo } from './guest-inquiries.js';
const byId = id => document.getElementById(id);
function node(tag,text) {
  const n=document.createElement(tag);
  if(text!=null) n.textContent=text;
  return n;
}
async function api(db,op,args={}) {
  const {data,error}=await db.rpc('rb_requests_api',{op,...args});
  if(error) throw new Error(error.code==='P0001' ? error.message :
    error.code==='PGRST202' ? 'The administrator needs to install the rental application SQL.' :
    'Request failed. Check your approval, property and invitation details.');
  return data;
}
const groups = {
  'Property & move-in': {
    interest:'Which property interests you?',source:'How did you hear about this landlord?',
    move:'Desired move-in date|date', others:'Will others live with you?|Yes,No',
    occupants:'Other occupants (include adults and minors, no birth dates)',
    cosign:'Will you have a co-signer?|Yes,No',cosigner:'Co-signer name',pets:'Pets',notes:'Additional information'
  },
  'Employment & credit': {
    employer:'Employer',job:'Job title',tenure:'Time at this job',income:'Monthly gross income ($)|number',
    credit:'Self-reported credit score|number'
  },
  'House rules': {smoke:'I will smoke only outside where permitted|checkbox'},
  'Private applicant details': {
    age:'Age|number',sex:'Sex|Male,Female,Prefer not to say',birth:'Date of birth|date',
    drugs:'I do not use illegal drugs|checkbox',alcohol:'I do not drink alcohol|checkbox'
  }
};
const address={
  type:'Residence type|Rent,Own,Other',start:'Moved in (month and year)|month',street:'Street address',
  unit:'Unit',city:'City',state:'State',zip:'ZIP code',rent:'Monthly rent ($)|number',
  reason:'Reason for moving',contact:'Landlord full name',mail:'Landlord email|email',tel:'Landlord phone|tel'
};
function section(root,title,fields,values,prefix='',privateFields=false) {
  const box=node('details');
  box.className='rb-section';
  box.append(node('summary',title));
  if(privateFields) box.append(node('p','Optional. Only visible in your draft. Never sent to the landlord. Leave blank if you prefer.'));
  for(const [key,spec] of Object.entries(fields)) {
    const [label,type='text']=spec.split('|');
    const wrap=node('label',label);
    const input=node(type.includes(',')?'select':'input');
    input.dataset.answer=prefix+key;
    if(privateFields) input.dataset.private='yes';
    if(input.tagName==='SELECT') {
      input.add(new Option('Choose if applicable',''));
      for(const item of type.split(',')) input.add(new Option(item,item));
    } else {
      input.type=type;
      input.maxLength=500;
      if(type==='number'){ input.min=0; input.step=['age','credit'].includes(key)?1:0.01; }
      if(key==='birth') input.max=new Date().toISOString().slice(0,10);
    }
    const value=values[prefix+key];
    if(type==='checkbox') input.checked=value===true;
    else input.value=value??'';
    wrap.append(input);
    box.append(wrap);
  }
  root.append(box);
}
export function renderFields(root,values={}) {
  root.replaceChildren();
  for(const [title,fields] of Object.entries(groups)) section(root,title,fields,values,'',fields===groups['Private applicant details']);
  section(root,'Current residence',address,values,'home_');
  let count=0;
  function previous(){
    count++;
    section(root,'Previous residence '+count,{...address,end:'Moved out|month'},values,'past'+count+'_');
  }
  while(count<20 && Object.keys(values).some(k=>k.startsWith('past'+(count+1)+'_'))) previous();
  const add=node('button','+ Add previous residence');
  add.type='button';
  add.className='secondary';
  add.onclick=()=>{previous(); root.lastChild.open=true;root.insertBefore(root.lastChild,add);add.disabled=count>=20;};
  root.append(add);
  const terms=node('details');terms.dataset.leasePreferences='true';terms.append(node('summary','Proposed lease terms and options'));const container=node('div');terms.append(container);root.append(terms);
  const form=mountLeaseOptions(container,readPreferences(values.lease_preferences),()=>{});
  root.leaseOptions=form;
}
export function saveDraft(db,root,contact,code) {
  const answers_in={...contact},personal_in={};
  for(const input of root.querySelectorAll('[data-answer]')){
    const value=input.type==='checkbox'?input.checked:input.value.trim();
    if(value) (input.dataset.private?personal_in:answers_in)[input.dataset.answer]=value;
  }
  if(root.leaseOptions)answers_in.lease_preferences=packPreferences('',root.leaseOptions.getFields());
  return api(db,'draft',{answers_in,personal_in,code:code.trim()||null});
}
function action(root,label,task) {
  const button=node('button',label),note=node('p');
  button.type='button';
  note.setAttribute('role','status');
  button.onclick=async()=>{
    button.disabled=true;
    note.textContent='';
    try { await task(); } catch(e){ note.textContent=e.message; }
    finally {button.disabled=false;}
  };
  root.append(button,note);
  return button;
}
export async function tenantRequests(db) {
  const list=byId('requests'),checks=byId('checks'),form=byId('applicationForm');
  const rows=await api(db,'mine');
  const draft=rows.find(r=>r.is_draft);
  const {data:{user}}=await db.auth.getUser();
  const values=draft?.answers||{};
  for(const key of ['email','phone','full_name']) form.elements[key].value=values[key]??(key==='email'?user.email:user.user_metadata?.[key])??'';
  form.elements.code.value=new URLSearchParams(location.search).get('property')||draft?.property_code||'';
  renderFields(byId('answers'),{...values,...draft?.personal});
  const accessibilityRoot=node('div');
  byId('answers').append(accessibilityRoot);
  const checklist=mountAccessibility(accessibilityRoot,{initial:draft?.personal,privateDraft:true});
  const lookupButton=node('button','Check listed accessibility features');
  lookupButton.type='button';lookupButton.className='secondary';
  const lookupStatus=node('p');lookupStatus.setAttribute('role','status');
  accessibilityRoot.append(lookupButton,lookupStatus);
  form.elements.code.oninput=()=>{checklist.setOffered(null);lookupStatus.textContent='';};
  lookupButton.onclick=async()=>{
    const code=form.elements.code.value.trim();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)){
      lookupStatus.textContent='Enter the full property code to check the public listing.';return;
    }
    lookupButton.disabled=true;lookupStatus.textContent='Checking listing…';
    try{
      const {data,error}=await db.from('rentboss_public_listings').select('rb_amenities').eq('id',code).maybeSingle();
      if(form.elements.code.value.trim()!==code)return;
      if(error||!data)throw Error('Accessibility features are not available from this listing. Confirm details with the landlord.');
      checklist.setOffered(data.rb_amenities||{});lookupStatus.textContent='Listing details shown below each feature.';
    }catch(e){
      if(form.elements.code.value.trim()===code){checklist.setOffered(null);lookupStatus.textContent=e.message;}
    }finally{lookupButton.disabled=false;}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=e.submitter, note=byId('formStatus');
    const code=form.elements.code.value.trim();
    const sending=submit?.value==='send';
    submit.disabled=true;
    try{
      const contact={};
      for(const key of ['email','phone','full_name']) contact[key]=form.elements[key].value.trim();
      if(sending&&!contact.full_name){note.textContent='Enter your full legal name before sending your application.';return;}
      await saveDraft(db,byId('answers'),contact,code);
      note.textContent='Private draft saved.';
      if(!sending) return;
      if(!code){note.textContent+=' Ask your landlord for a property code to send it.';return;}
      const {label,owner}=await api(db,'lookup',{code});
      if(!confirm('Send your contact information and shared application answers to the landlord for '+label+'?')) return;
      await api(db,'send',{code,choice:owner});
      note.textContent='Application submitted. Your landlord can now review it in Tenant Applications.';
      await tenantRequests(db);
    }catch(e){note.textContent=e.message;}
    finally {submit.disabled=false;}
  };
  form.querySelector('fieldset').disabled=false;
  list.replaceChildren(); checks.replaceChildren();
  for(const r of rows.filter(r=>r!==draft)){
    list.append(node('p',r.property_name+' · '+r.decision));
    if(!r.invited_at) continue;
    checks.append(node('h3',r.property_name));
    if(r.declined){checks.append(node('p','Invitation declined.')); continue;}
    const url=new URL(r.screening_url);
    if(url.protocol!=='https:' || !/^(www\.)?(mysmartmove\.com|turbotenant\.com|avail\.co|apartments\.com)$/.test(url.hostname)) continue;
    const link=node('a','Review invitation on '+url.hostname);
    link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
    checks.append(link);
    action(checks,'Decline invitation',async()=>{
      if(!confirm('Decline this invitation?'))return;
      await api(db,'decline',{request_id:r.id});
      await tenantRequests(db);
    });
  }
  if(!list.children.length) list.textContent='No submitted requests.';
  if(!checks.children.length) checks.textContent='No screening invitations.';
}
export async function landlordRequests(db,root,properties=[],openPortalLease=null,openScreening=null){
  root.replaceChildren();
  try {
    const rows=await api(db,'inbox');
    if(!rows.length) root.textContent='No tenant portal applications yet.';
    for(const r of rows){
      const box=node('div');
      box.className='item rb-applicant';
      const p=properties.find(x=>x.id===r.property_code);
      const address=p?[p.address,p.unit_number?'Unit '+p.unit_number:'',p.city,p.state].filter(Boolean).join(', '):r.property_name;
      box.append(node('h3',r.answers.full_name||r.answers.email||'Applicant'),node('p',[p?.property_name||r.property_name||'Property',p?address:'',r.property_code?'Property #'+propertyCode(r.property_code):''].filter(Boolean).join(' · ')));
      const status=node('p','Status: '+r.decision);status.className='application-status';box.append(status);
      for(const k of ['email','phone']) if(r.answers[k])box.append(node('p',r.answers[k]));
      const detail=node('details');detail.append(node('summary','View full application'));
      if(p?.description)detail.append(node('p',p.description));
      const shared=node('fieldset');
      shared.disabled=true;
      renderFields(shared,r.answers);
      for(const item of shared.querySelectorAll('details')){
        if(item.dataset.leasePreferences){if(!r.answers.lease_preferences)item.remove();continue;}
        if(item.querySelector('[data-private]') || ![...item.querySelectorAll('[data-answer]')].some(i=>r.answers[i.dataset.answer])) item.remove();
        else for(const i of item.querySelectorAll('[data-answer]')) if(!r.answers[i.dataset.answer]) i.parentElement.remove();
      }
      shared.querySelector('button').remove();
      detail.append(shared);
      const change=async(op,choice)=>{
        await api(db,op,{request_id:r.id,choice});
        await landlordRequests(db,root,properties,openPortalLease);
      };
      const decisions=node('div');decisions.className='application-decisions';
      const approved=r.decision==='approved';
      const approve=action(decisions,approved?'Approved ✓':'Approve Tenant',async()=>{if(confirm('Approve this rental application? This does not sign or send a lease.'))await change('decide','approved');});
      approve.disabled=approved;
      if(r.decision!=='rejected')action(decisions,'Deny',async()=>{if(confirm('Deny this application?'))await change('decide','rejected');}).className='danger';
      const sign=action(decisions,'Sign Lease',async()=>{if(approved&&openPortalLease)await openPortalLease(r.id);});
      sign.className='lease-action';sign.disabled=!approved||!openPortalLease;
      if(sign.disabled)sign.title=approved?'Open Tenant Applications to sign the lease.':'Approve the tenant before signing the lease.';
      if(openScreening&&!r.declined&&!r.invited_at&&['approved','pending'].includes(r.decision))
        action(decisions,'Red Trends screening',()=>openScreening(r.id));
      box.append(decisions,detail);
      if(r.declined) detail.append(node('p','Screening invitation declined.'));
      else if(r.decision==='pending'){
        detail.append(node('p',r.invited_at?'Invitation posted to tenant portal.':'To invite an applicant through RentBoss1, create an invitation with a screening provider such as SmartMove, Avail or Apartments.com. Paste the invitation URL below. Obtain authorization through the provider.'));
        const url=node('input'); url.type='url';url.placeholder='https://…';url.setAttribute('aria-label','Provider invitation URL');
        detail.append(url);
        action(detail,r.invited_at?'Replace invitation':'Send background check invitation',async()=>{
          if(!url.value.trim()) throw Error('Enter the provider invitation URL.');
          await change('invite',url.value.trim());
        });
      }
      if(r.decision!=='pending')action(detail,'Set Pending',async()=>{if(confirm('Return this application to pending?'))await change('decide','pending');});
      root.append(box);
    }
  } catch(e){root.textContent=e.message;}
}
