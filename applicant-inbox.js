import { deleteRecords } from './record-cleanup.js?v=delete-all2';
import { renderFields } from './rentals.js?v=smoking-policy1';
import { propertyCode, propertyInfo } from './guest-inquiries.js';

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,fn,cls)=>{const n=el('button',text,cls);n.type='button';n.onclick=fn;return n;};
const option=(text,value)=>new Option(text,value);
const when=value=>value?new Date(value).toLocaleString():'';
const addr=p=>p?[p.address,p.unit_number?'Unit '+p.unit_number:'',p.city,p.state].filter(Boolean).join(', '):'';
async function rpc(db,name,args){const {data,error}=await db.rpc(name,args);if(error)throw Object.assign(new Error(error.message),{code:error.code});return data;}
const inbox=(db,op,args={})=>rpc(db,'rb_inbox_api',{op,...args});
const requests=(db,op,args={})=>rpc(db,'rb_requests_api',{op,...args});
const missing=e=>['PGRST202','42883'].includes(e.code);
function statusLine(root){const n=el('p');n.setAttribute('role','status');root.append(n);return n;}
function compose(root,label,rows=4){const wrap=el('label',label),area=el('textarea');area.rows=rows;area.maxLength=8000;wrap.append(area);root.append(wrap);return area;}
function threadDisplay(root,thread){
  root.append(el('h3','Messages'));
  if(!thread.messages.length)root.append(el('p','No messages yet.'));
  for(const m of thread.messages){
    const item=el('div',null,'item');item.append(el('small',m.sender+' · '+when(m.created_at)),el('p',m.body,'rb-pre'));root.append(item);
  }
}
function leaseDisplay(root,lease){
  root.append(el('h3','Lease agreement'),el('p',lease.property_label),el('p','Tenant: '+lease.tenant_name+' · State: '+lease.state),el('div',lease.terms,'rb-pre rb-lease'),el('p','Sent: '+when(lease.sent_at)));
  if(lease.tenant_signed_at)root.append(el('p','Tenant signature: '+lease.tenant_signature+' · '+when(lease.tenant_signed_at)));
  if(lease.landlord_signed_at)root.append(el('p','Landlord signature: '+lease.landlord_signature+' · '+when(lease.landlord_signed_at)));
}
function signControl(root,caption,run){
  const wrap=el('label','Full legal name'),name=el('input');name.maxLength=150;name.autocomplete='name';wrap.append(name);
  const consent=el('input');consent.type='checkbox';const agree=el('label',null,'rb-check');agree.append(consent,document.createTextNode(' I have reviewed the agreement, consent to electronic records and signatures, and intend to sign this agreement.'));
  const note=el('p');note.setAttribute('role','status');
  const b=btn(caption,async()=>{if(!consent.checked||name.value.trim().length<2){note.textContent='Enter your name and check the consent box.';return;}
    if(!confirm('Submit your electronic signature?'))return;b.disabled=true;try{await run(name.value.trim());}catch(e){note.textContent=e.message;}finally{b.disabled=false;}});
  root.append(wrap,agree,b,note);
}
function manualEmail(root,email,subject,body,label='Open individual email draft'){
  if(!email||!/^[^\s@,;?&]+@[^\s@,;?&]+$/.test(email))return;
  const a=el('a',label,'rb-link');a.href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);root.append(a);
}
function templateValue(v,phone){
  if(v==='call')return 'Please call me at '+(phone||'[enter your phone number]')+' to discuss your rental application.';
  if(v==='credit')return 'We are sorry, but your rental application was not approved because your credit score did not meet the rental criteria.';
  if(v==='reject')return 'Thank you for applying. We are sorry, but your rental application was not approved.';
  if(v==='approve')return 'Congratulations! Your rental application has been approved. I will contact you about the rental lease agreement.';
  if(v==='view')return 'Please contact me to schedule an apartment viewing.';
  if(v==='screen')return 'Please check your RentBoss1 portal for your background screening invitation.';
  return '';
}

export async function landlordInbox(db,root,{phone='',properties=[],drafts=[],refreshDrafts=async()=>drafts,initialMode='applications',openSharedDraft=null,openScreening=null,openPortalLease=null}={}){
  // Don't replace the old inbox until the new API is available.
  let meta=await inbox(db,'list'),rows=await requests(db,'inbox'),folder='inbox',mode=initialMode==='messages'?'messages':'applications',selected=new Set(),busy=false;
  root.replaceChildren();
  const nav=el('div',null,'rb-actions'),list=el('div'),toolbar=el('div',null,'rb-toolbar'),count=el('span'),composer=el('div',null,'rb-compose');
  const apps=btn('Applications',()=>{mode='applications';render();},'secondary');
  const messages=btn('Messages',()=>{mode='messages';render();},'secondary');
  const refresh=btn('Refresh',async()=>run(load));
  nav.append(apps,messages,refresh);root.append(nav);
  const note=statusLine(root);
  const folderSelect=el('select');folderSelect.setAttribute('aria-label','Application folder');
  [['Inbox','inbox'],['Archive','archive'],['Trash','trash']].forEach(x=>folderSelect.add(option(...x)));
  folderSelect.onchange=()=>{folder=folderSelect.value;selected.clear();render();};
  const all=el('input');all.type='checkbox';const selectAll=el('label',null,'rb-check');selectAll.append(all,document.createTextNode(' Check All visible applicants'));
  all.onchange=()=>{selected=new Set(all.checked?visible().map(r=>r.id):[]);render();};
  const clear=btn('Uncheck All',()=>{selected.clear();render();},'secondary');
  const permanent=btn('Delete Selected Forever',()=>permanentlyDelete(),'danger');
  toolbar.append(folderSelect,selectAll,clear,permanent,count);root.append(toolbar,list);
  const bulkPanel=el('details');bulkPanel.append(el('summary','Bulk decisions and messages'),composer);root.append(bulkPanel);
  const quick=el('select');quick.setAttribute('aria-label','Quick messages');
  [['Quick messages',''],['Please call me','call'],['Application declined','reject'],['Credit-related denial (individual notice)','credit'],['Application approved','approve'],['Schedule viewing','view'],['Background check invitation','screen'],['Custom message','custom']].forEach(x=>quick.add(option(...x)));
  composer.append(quick);
  const body=compose(composer,'Message to selected applicants');
  quick.onchange=()=>{body.value=templateValue(quick.value,phone);if(['reject','credit'].includes(quick.value))note.textContent='If a consumer report influenced a rejection, provide the required individualized adverse-action notice separately.';};
  const send=btn('Send private message',()=>bulk('message'));
  const approve=btn('Approve',()=>bulk('decision','approved'));
  const reject=btn('Deny',()=>bulk('decision','rejected'),'danger');
  const pending=btn('Set pending',()=>bulk('decision','pending'),'secondary');
  const archive=btn('Archive',()=>bulk('folder','archive'),'secondary');
  const trash=btn('Delete to Trash',()=>bulk('folder','trash'),'danger');
  const restore=btn('Restore to Inbox',()=>bulk('folder','inbox'),'secondary');
  const controls=[send,approve,reject,pending,archive,trash,restore];
  composer.append(...controls,el('small','Each selected applicant receives a separate private portal message. Automatic email delivery is not connected. Lease sending is available on each approved application.'));
  function visible(){
    const index=new Map(meta.map(m=>[m.id,m]));
    return rows.map(r=>({...r,meta:index.get(r.id)||{folder:'inbox'}})).filter(r=>(r.meta.folder||'inbox')===folder);
  }
  function badges(){
    const unread=meta.filter(r=>r.unread&&r.folder==='inbox').length;
    apps.textContent='Applications'+(unread?' ('+unread+' new)':'');
    messages.textContent='Messages'+(unread?' ('+unread+' unread)':'');
    count.textContent=selected.size+' selected';
    const visibleRows=visible();all.checked=visibleRows.length>0&&visibleRows.every(r=>selected.has(r.id));
    all.indeterminate=selected.size>0&&!all.checked;
    for(const b of controls)b.disabled=busy||selected.size===0||(folder==='trash'&&b!==restore);
    permanent.hidden=mode!=='applications';permanent.disabled=busy||selected.size===0;
    clear.disabled=busy||selected.size===0;all.disabled=busy||!visibleRows.length;
  }
  async function load(){meta=await inbox(db,'list');rows=await requests(db,'inbox');const ids=new Set(visible().map(r=>r.id));selected=new Set([...selected].filter(id=>ids.has(id)));render();}
  async function run(fn){if(busy)return;busy=true;badges();note.textContent='';try{await fn();}catch(e){note.textContent=e.message;}finally{busy=false;badges();}}
  async function permanentlyDelete(){
    if(busy||mode!=='applications')return;
    const ids=visible().filter(r=>selected.has(r.id)).map(r=>String(r.id));if(!ids.length)return;
    if(!confirm('Permanently delete '+ids.length+' selected portal application(s)? This affects both parties and cannot be undone. Linked or protected applications will not be deleted.'))return;
    await run(async()=>{const n=await deleteRecords(db,'landlord','portal_requests',ids);selected.clear();rows=rows.filter(r=>!ids.includes(String(r.id)));render();try{await load();}catch(e){note.textContent='Permanently deleted '+n+' application(s). Refresh to update the list.';return;}note.textContent='Permanently deleted '+n+' application(s).';});
  }
  async function bulk(op,value){
    const chosen=visible().filter(r=>selected.has(r.id));if(!chosen.length)return;
    if(op==='message'&&(!body.value.trim()||body.value.includes('[enter your phone number]'))){note.textContent='Complete the message before sending.';return;}
    if(op==='message'&&quick.value==='credit'&&(chosen.length!==1||!confirm('Confirm this individualized decision and that you will provide the required adverse-action notice if a consumer report was used.'))){note.textContent='Credit-related notices must be reviewed individually.';return;}
    if(op==='decision'&&value==='rejected'&&!confirm('Reject the selected applications? If a consumer report influenced a decision, provide the applicable adverse-action notice.'))return;
    if(!confirm((op==='message'?'Send separately to ':op==='folder'?'Move ':'Update ')+chosen.length+' selected applicant(s)?'))return;
    await run(async()=>{
      const failures=[];let done=0;
      for(const r of chosen){try{
        if(op==='decision')await requests(db,'decide',{request_id:r.id,choice:value});
        else await inbox(db,op,{request_id:r.id,input:op==='message'?body.value.trim():value});
        selected.delete(r.id);done++;
      }catch(e){failures.push((r.answers.full_name||r.answers.email||'Applicant')+': '+e.message);}}
      if(op==='message'&&!failures.length){body.value='';quick.value='';}
      try{await load();}catch(e){failures.push('Refresh: '+e.message);}
      note.textContent=done+' completed.'+(failures.length?' Failed: '+failures.join(' · '):'');
    });
  }
  function render(){
    apps.setAttribute('aria-pressed',String(mode==='applications'));messages.setAttribute('aria-pressed',String(mode==='messages'));
    list.replaceChildren();
    for(const r of visible()){
      const item=el('div',null,'item rb-applicant'),head=el('label',null,'rb-check'),check=el('input');check.type='checkbox';check.checked=selected.has(r.id);
      const name=r.answers.full_name||r.answers.email||'Applicant';
      check.setAttribute('aria-label','Select '+name);check.onchange=()=>{check.checked?selected.add(r.id):selected.delete(r.id);badges();};
      head.append(check,el('strong',name+(r.meta.unread?' · New/unread':'')));item.append(head);
      const p=properties.find(p=>p.id===r.property_code);
      item.append(el('p',[r.answers.phone,r.answers.email].filter(Boolean).join(' · ')||'No contact details'),el('p',[p?.property_name||r.property_name||'Property',addr(p),r.property_code?'Property #'+propertyCode(r.property_code):''].filter(Boolean).join(' · ')),el('p','Status: '+r.decision+(r.meta.lease_status?' · Lease '+r.meta.lease_status:''),'application-status'));
      if(mode==='applications'&&folder!=='trash'){
        const decisions=el('div',null,'application-decisions'),feedback=el('p');
        feedback.setAttribute('role','status');
        const decision=(label,choice,cls)=>btn(label,async()=>{
          if(!confirm(choice==='approved'?'Approve this rental application? This does not sign or send a lease.':label+' this rental application?'))return;
          if(busy)return;
          feedback.textContent='';
          await run(async()=>{
            try{await requests(db,'decide',{request_id:r.id,choice});await load();note.textContent='Application '+choice+'.';}
            catch(error){feedback.textContent=error.message;throw error;}
          });
        },cls);
        const approved=r.decision==='approved';
        const approve=decision(approved?'Approved ✓':'Approve Tenant','approved');approve.disabled=approved;decisions.append(approve);
        if(r.decision!=='rejected')decisions.append(decision('Deny','rejected','danger'));
        const sign=btn(r.meta.lease_status?'Review Lease':'Sign Lease',async()=>{
          if(r.meta.lease_status){detail.open=true;detail.scrollIntoView({behavior:'smooth',block:'start'});return;}
          if(busy||!approved||!openPortalLease)return;
          sign.disabled=true;feedback.textContent='';
          try{await openPortalLease(r.id);}catch(e){feedback.textContent=e.message;}
          finally{sign.disabled=false;}
        },'lease-action');
        sign.disabled=!r.meta.lease_status&&(!approved||!openPortalLease);
        if(sign.disabled)sign.title=approved?'Open Tenant Applications to sign the lease.':'Approve the tenant before signing the lease.';
        decisions.append(sign);
        if(openScreening&&!r.declined&&!r.invited_at&&['approved','pending'].includes(r.decision))
          decisions.append(btn('Red Trends screening',()=>openScreening(r.id),'secondary'));
        if(r.decision!=='pending')decisions.append(decision('Set Pending','pending','secondary'));
        item.append(decisions,feedback);
      }
      if(folder!=='trash'&&r.decision==='approved'&&p&&/^(NY|NEW YORK)$/i.test(String(p.state||'').trim())&&openSharedDraft){
        const openLease=btn('Open prefilled NY lease draft',async()=>{
          openLease.disabled=true;
          try{await openSharedDraft('rb_requests:'+r.id);}
          catch(e){note.textContent=e.message||'Could not open linked lease draft.';}
          finally{openLease.disabled=false;}
        });
        item.append(openLease);
      }
      const detail=el('details'),summary=el('summary',mode==='messages'?'Open conversation':'Read application and messages');detail.append(summary);
      if(mode==='applications'){
        if(p?.description)detail.append(el('p',p.description,'rb-pre'));
        const fields=el('fieldset');fields.disabled=true;renderFields(fields,r.answers,{property:p,review:true});
        for(const d of fields.querySelectorAll('details')){
          if(d.dataset.smokingSection)continue;
          if(d.dataset.leasePreferences){if(!r.answers.lease_preferences)d.remove();continue;}
          if(d.querySelector('[data-private]')){d.remove();continue;}
          for(const i of d.querySelectorAll('[data-answer]'))if(!(i.dataset.answer in r.answers))i.parentElement.remove();
          if(!d.querySelector('[data-answer]'))d.remove();
        }
        fields.querySelector('button')?.remove();detail.append(fields);
      }
      const actions=el('div'),thread=el('div');detail.append(actions,thread);
      let opened=false;
      detail.ontoggle=async()=>{if(!detail.open||opened)return;opened=true;try{await showThread();await inbox(db,'seen',{request_id:r.id});r.meta.unread=false;const m=meta.find(x=>x.id===r.id);if(m)m.unread=false;head.lastChild.textContent=name;badges();}catch(e){thread.textContent=e.message;opened=false;}};
      async function rowAction(fn,feedback){await run(async()=>{await fn();await load();note.textContent=feedback;});}
      async function showThread(){
        const t=await inbox(db,'thread',{request_id:r.id});
        thread.replaceChildren();actions.replaceChildren();
        if(folder!=='trash'){
          if(r.declined)actions.append(el('p','Screening invitation declined.'));
          else if(r.decision==='pending'){
            const url=el('input');url.type='url';url.placeholder='https://…';url.setAttribute('aria-label','Screening provider invitation URL');
            actions.append(el('p','For a different provider only, paste an external invitation. Do not send a second screening.'),url,btn(r.invited_at?'Replace screening invitation':'Send background check invitation',()=>rowAction(()=>requests(db,'invite',{request_id:r.id,choice:url.value.trim()}),'Screening invitation posted to the tenant portal.')));
          }
          if(r.decision==='approved'&&!t.lease){
            const available=(await refreshDrafts()).filter(d=>d.property_id===r.property_code&&d.status==='draft');
            const choice=el('select');choice.setAttribute('aria-label','Lease draft');choice.add(option('Select a lease draft',''));
            for(const d of available)choice.add(option(d.tenant_name+' · '+d.state,d.id));
            const preview=el('div',null,'rb-pre');choice.onchange=()=>{preview.textContent=available.find(d=>d.id===choice.value)?.custom_terms||'';};
            actions.append(el('p','Choose an existing draft for this applicant. Review the complete agreement before sending.'),choice,preview,btn('Send lease for signature',()=>{if(!choice.value){note.textContent='Choose a lease draft first.';return;}if(confirm('Send this exact lease to '+name+'?'))return rowAction(()=>inbox(db,'send_lease',{request_id:r.id,input:choice.value,consent:true}),'Lease and private approval message posted to tenant portal.');}));
          }
        }
        if(t.lease){
          leaseDisplay(thread,t.lease);
          manualEmail(thread,r.answers.email,'Your rental lease agreement','Congratulations! Your lease is ready. Please sign in to RentBoss1 and review and sign your lease in My Lease. https://rentboss1.com/tenant.html','Open individual lease email draft');
          if(t.lease.tenant_signed_at&&!t.lease.landlord_signed_at)signControl(thread,'Countersign lease',async sig=>{await inbox(db,'countersign',{request_id:r.id,input:sig,consent:true});await showThread();});
        }
        threadDisplay(thread,t);
        if(folder!=='trash'){
          const reply=compose(thread,'Reply privately',3);const b=btn('Send reply',async()=>{if(!reply.value.trim())return;b.disabled=true;try{await inbox(db,'message',{request_id:r.id,input:reply.value.trim()});await showThread();}catch(e){note.textContent=e.message;}finally{b.disabled=false;}});
          thread.append(b);manualEmail(thread,r.answers.email,'RentBoss1 rental application','Please sign in to RentBoss1 to view your messages. https://rentboss1.com/tenant.html');
        }
      }
      item.append(detail);list.append(item);
    }
    if(!list.children.length)list.append(el('p',folder==='inbox'?'No tenant portal applications yet.':'No applications in this folder.'));
    badges();
  }
  render();
  let active=true;window.addEventListener('pagehide',()=>{active=false;},{once:true});
  const tick=setInterval(async()=>{
    if(!active||!root.contains(list)){clearInterval(tick);return;}
    if(busy||document.hidden||selected.size||list.querySelector('details[open]'))return;
    try{
      const nextMeta=await inbox(db,'list'),nextRows=await requests(db,'inbox');
      if(!active||!root.contains(list)||busy||selected.size||list.querySelector('details[open]'))return;
      const changed=JSON.stringify(nextRows)!==JSON.stringify(rows)||JSON.stringify(nextMeta)!==JSON.stringify(meta);
      meta=nextMeta;rows=nextRows;
      if(changed)render();else badges();
    }catch{}
  },30000);
}

export async function tenantInbox(db,root,leaseRoot){
  let rows=await inbox(db,'list');
  root.replaceChildren();leaseRoot.replaceChildren();
  const note=statusLine(root),list=el('div');
  const refresh=btn('Refresh messages',async()=>{try{rows=await inbox(db,'list');await render();}catch(e){note.textContent=e.message;}});
  root.append(refresh,list);
  const leaseRefresh=btn('Refresh leases',async()=>{try{rows=await inbox(db,'list');await render();}catch(e){note.textContent=e.message;}});
  async function render(){
    list.replaceChildren();leaseRoot.replaceChildren();leaseRoot.append(leaseRefresh);
    for(const r of rows){
      const box=el('details',null,'item');box.append(el('summary',r.property_name+(r.unread?' · Unread':'')));
      const contents=el('div');box.append(contents);list.append(box);
      let opened=false;
      box.ontoggle=async()=>{if(!box.open||opened)return;opened=true;try{await show();await inbox(db,'seen',{request_id:r.id});box.firstChild.textContent=r.property_name;}catch(e){contents.textContent=e.message;opened=false;}};
      async function show(){
        const t=await inbox(db,'thread',{request_id:r.id});contents.replaceChildren();threadDisplay(contents,t);
        const reply=compose(contents,'Message your landlord',3),b=btn('Send message',async()=>{if(!reply.value.trim())return;b.disabled=true;try{await inbox(db,'message',{request_id:r.id,input:reply.value.trim()});await show();}catch(e){note.textContent=e.message;}finally{b.disabled=false;}});contents.append(b);
      }
      if(r.lease_status){
        const leaseBox=el('div',null,'item');leaseRoot.append(leaseBox);
        try{
          const t=await inbox(db,'thread',{request_id:r.id});if(!t.lease)continue;
          leaseDisplay(leaseBox,t.lease);
          if(!t.lease.tenant_signed_at)signControl(leaseBox,'Sign and submit lease',async sig=>{await inbox(db,'sign',{request_id:r.id,input:sig,consent:true});rows=await inbox(db,'list');await render();});
        }catch(e){leaseBox.textContent=e.message;}
      }
    }
    if(!list.children.length)list.textContent='No application conversations yet.';
    if(leaseRoot.children.length===1)leaseRoot.append(el('p','No lease agreements sent yet.'));
  }
  await render();

}
export { missing };
