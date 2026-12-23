// Sandbox-only UI. No Stripe, order, report retrieval, or applicant-PII actions.
const trialFunction='red-trends-premier-trial';
export const PACKAGE_ID=52;
const label={new:'Not invited',invited:'Awaiting consent',consented:'Consent recorded',declined:'Declined',simulated:'Sample screening complete'};
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const button=(title,fn)=>{const b=node('button',title);b.type='button';b.onclick=fn;return b;};
export const sandboxActions=new Set(['list','invite','consent','decline','simulate','check_connection']);
export async function sandboxRequest(client,role,action,args={}) {
  if(!['landlord','tenant'].includes(role)||!sandboxActions.has(action))throw Error('Action unavailable in sandbox.');
  const body={role,action};
  if(action!=='list'){
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.ref||'')||!Number.isInteger(args.version))throw Error('Invalid test application.');
    body.ref=args.ref;body.version=args.version;
    if(action==='invite'){if(!['landlord','tenant'].includes(args.payer)||args.confirmed!==true)throw Error('Confirm the simulated invitation.');body.payer=args.payer;body.confirmed=true;}
    if(action==='consent'){if(args.confirmed!==true)throw Error('Confirm test consent.');body.confirmed=true;}
  }
  const {data,error}=await client.functions.invoke(trialFunction,{body});
  if(error||data?.error||data?.mode!=='simulation'||data?.paid_orders_enabled!==false||data?.package_id!==PACKAGE_ID)throw Error('Sandbox request unavailable. No order or payment was sent.');
  return data;
}
export async function checkSandboxAuth(client){
  const {data,error}=await client.functions.invoke(trialFunction,{body:{role:'landlord',action:'vendor_status'}});
  if(error||!data||data.mode!=='simulation'||data.paid_orders_enabled!==false||data.package_id!==PACKAGE_ID)throw Error('Authentication diagnostic unavailable.');
  return data;
}
export function describeConnection(data){
  const state=data?.state;
  if(state==='authenticated')return 'Sandbox credential accepted. A vendor-provided sample application is still needed to verify a real lookup.';
  if(state==='verified'){const count=Number.isInteger(data.report_count)?data.report_count:0;const done=Number.isInteger(data.completed_count)?data.completed_count:0;return 'Premier #52: the separate fictional vendor order was accepted. Report status: '+(data.application_status||'Unknown')+' — '+done+' of '+count+' reports completed.';}
  if(state==='auth_rejected')return 'RedTrends rejected the sandbox token. Ask RedTrends to confirm the credential and API Order privilege.';
  if(state==='not_configured')return 'Sandbox token or sample application ID has not been configured.';
  if(state==='fixture_unavailable')return 'The configured vendor sample application was not accessible.';
  if(state==='rate_limited')return 'Please wait one minute before trying again.';
  if(state==='inconclusive'){
    const codes=[data.controlStatus,data.providerStatus].filter(Number.isInteger);
    return 'Connection could not be verified'+(codes.length?' (HTTP '+codes.join(' / ')+')':'')+'. Ask RedTrends for a confirmed working sandbox sample application.';
  }
  return 'Sandbox connection could not be reached. No order was created.';
}
export function mountScreening(client,root,role,initialRef=''){
  let disposed=false,busy=false,selected=initialRef;
  const top=node('div',undefined,'rt-card'), body=node('div'),status=node('p','', 'rt-message'),diag=node('p','', 'rt-note');
  status.setAttribute('role','status');diag.setAttribute('role','status');
  top.append(node('h3','Red Trends Technologies — Premier #52 (Sandbox)'),node('p','Premier: credit, TeleCheck, address history, eviction, criminal and BLJ. Fictional test mode; no paid checks or real applicant data.','rt-test'));
  const refresh=button('Refresh test applications',()=>load());
  top.append(refresh);
  if(role==='landlord'){
    const check=button('Check Premier test status',async()=>{
      check.disabled=true;diag.textContent='Reading the separate fictional Premier order status…';
      try{const result=await checkSandboxAuth(client);if(!disposed)diag.textContent=describeConnection(result);}
      catch(e){if(!disposed)diag.textContent=e.message;}
      finally{check.disabled=false;}
    });
    top.append(check,diag);
  }
  const preview=node('a','Try a sample screening','button');preview.href='screening-preview.html';preview.target='_blank';preview.rel='noopener noreferrer';top.append(preview);
  root.replaceChildren(top,status,body);
  function render(rows){
    body.replaceChildren();
    if(!rows.length){body.append(node('p',role==='landlord'?'No synthetic test applications have been enabled. A fictional linked tenant/application must be allowlisted for the test.':'No invitation for a synthetic screening has been posted.'));return;}
    const select=node('select'),wrap=node('label','Synthetic application'),card=node('article',undefined,'rt-card');
    for(const r of rows){select.add(new Option('Test application '+r.application_id.slice(0,8)+' · '+(label[r.phase]||'Unknown state'),r.application_id));}
    if(rows.some(r=>r.application_id===selected))select.value=selected;
    const draw=()=>{
      selected=select.value;const r=rows.find(r=>r.application_id===selected);
      if(!r)return;card.replaceChildren(node('strong',label[r.phase]||'Unknown state'));
      const action=(title,name,extra={})=>card.append(button(title,()=>load({action:name,ref:r.application_id,version:r.version,...extra})));
      if(role==='landlord'){
        action('Read Premier sandbox status','check_connection');
        if(r.phase==='new'){
          const payer=node('select');payer.add(new Option('Landlord pays (simulation only)','landlord'));payer.add(new Option('Tenant pays (simulation only)','tenant'));
          const payerLabel=node('label','Simulated payer');payerLabel.append(payer);card.append(payerLabel,button('Invite test tenant',()=>{
            if(confirm('Post a synthetic consent invitation? No charge or provider order will occur.'))load({action:'invite',ref:r.application_id,version:r.version,payer:payer.value,confirmed:true});
          }));
        }
        if(r.phase==='simulated')card.append(node('p','Sample only — no consumer report, payment, or rental decision was made.'));
      }else if(r.phase==='invited'){
        const consent=node('input');consent.type='checkbox';const consentLabel=node('label','  I consent to this fictional Premier #52 sandbox demonstration only.');consentLabel.prepend(consent);
        const agree=button('Give test consent',()=>load({action:'consent',ref:r.application_id,version:r.version,confirmed:true}));agree.disabled=true;consent.onchange=()=>{agree.disabled=!consent.checked;};
        card.append(consentLabel,agree);action('Decline','decline');
      }else if(r.phase==='consented')action('Run sample simulation','simulate');
      else if(r.phase==='simulated')card.append(node('p','Simulation complete. No report was requested for this applicant and no fee was charged.'));
    };
    select.onchange=draw;wrap.append(select);body.append(wrap,card);draw();
  }
  async function load(change){
    if(busy||disposed)return;busy=true;refresh.disabled=true;body.inert=true;status.textContent=change?'Running sandbox action…':'Loading synthetic tests…';
    try{
      const response=change?await sandboxRequest(client,role,change.action,change):{};
      if(disposed)return;
      const entries=await sandboxRequest(client,role,'list');
      if(disposed)return;
      if(!Array.isArray(entries.entries))throw Error('Invalid sandbox list');
      render(entries.entries.filter(r=>typeof r.application_id==='string'&&Number.isInteger(r.version)&&Object.hasOwn(label,r.phase)));
      status.textContent=response.connection?describeConnection(response.connection):response.notice||'';
    }catch(e){if(!disposed)status.textContent=e.message||'Sandbox unavailable.';}
    finally{busy=false;refresh.disabled=false;body.inert=false;}
  }
  void load();return ()=>{disposed=true;root.replaceChildren();};
}
