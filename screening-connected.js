// Live RedTrends sandbox, fixed fictional accounts only; never sends applicant fields.
export const PACKAGE_ID=52;
const endpoint='red-trends-premier-workflow';
const actions=new Set(['list','invite','consent','decline','submit','refresh']);
const label={new:'New fictional screening',invited:'Awaiting tenant consent',consented:'Consent recorded',declined:'Declined',reserved:'Submitting — do not retry',submitted:'Provider processing',completed:'Screening complete',rejected:'Provider rejected order',unknown:'Order status uncertain — contact administrator'};
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el};
const button=(title,fn)=>{const b=node('button',title);b.type='button';b.onclick=fn;return b};
export async function requestConnected(client,role,action,args={}){
 if(!['landlord','tenant'].includes(role)||!actions.has(action))throw Error('Action unavailable.');
 const body={role,action};
 if(action!=='list'){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.ref||'')||!Number.isInteger(args.version))throw Error('Invalid fictional application.');
  body.ref=args.ref;body.version=args.version;
  if(action==='invite'){if(!['landlord','tenant'].includes(args.payer)||args.confirmed!==true)throw Error('Confirm the invitation.');body.payer=args.payer;body.confirmed=true;}
  if(action==='consent'){if(args.confirmed!==true)throw Error('Confirm fictional consent.');body.confirmed=true;}
  if(action==='submit'){if(args.confirm_free!==true)throw Error('Confirm the free sandbox order.');body.confirm_free=true;}
 }
 const {data,error}=await client.functions.invoke(endpoint,{body});
 if(error||data?.error||data?.mode!=='sandbox'||data?.paid_orders_enabled!==false||data?.fictional_only!==true||data?.package_id!==PACKAGE_ID)throw Error('Sandbox action unavailable. Refresh the existing record; never repeat an uncertain order. Only provisioned fictional accounts are enabled.');
 return data;
}
export function mountScreening(client,root,role,initialRef=''){
 let disposed=false,busy=false,selected=initialRef;
 const top=node('article',undefined,'rt-card'),body=node('div'),notice=node('p','','rt-message');notice.setAttribute('role','status');
 top.append(node('h3','Red Trends Technologies — Premier #52'),node('p','Connected sandbox • fictional accounts only • $0 • no payment or real consumer report.','rt-test'));
 const refresh=button('Refresh fictional screening list',()=>load());top.append(refresh);
 const preview=node('a','Offline demonstration (no provider connection)','button');preview.href='screening-preview.html';preview.target='_blank';preview.rel='noopener noreferrer';top.append(preview);
 root.replaceChildren(top,notice,body);
 function render(rows){
  body.replaceChildren();
  if(!rows.length){body.append(node('p',role==='landlord'?'No fictional screening has been provisioned for this account.':'No fictional invitation has been sent.'));return;}
  const select=node('select'),wrap=node('label','Fictional screening'),card=node('article',undefined,'rt-card');
  for(const r of rows)select.add(new Option('Test '+r.application_id.slice(0,8)+' · '+label[r.phase],r.application_id));
  if(rows.some(r=>r.application_id===selected))select.value=selected;
  const draw=()=>{
   selected=select.value;const r=rows.find(r=>r.application_id===selected);if(!r)return;
   card.replaceChildren(node('strong',label[r.phase]));
   const act=(title,action,args={})=>card.append(button(title,()=>load({action,ref:r.application_id,version:r.version,...args})));
   if(role==='landlord'&&r.phase==='new'){
    const payer=node('select');payer.add(new Option('Landlord selected (sandbox: $0)','landlord'));payer.add(new Option('Tenant selected (sandbox: $0)','tenant'));
    const pl=node('label','Payer preference for eventual production');pl.append(payer);
    card.append(pl,button('Request fictional tenant consent',()=>load({action:'invite',ref:r.application_id,version:r.version,payer:payer.value,confirmed:true})));
   }
   if(role==='tenant'&&r.phase==='invited'){
    const consent=node('input');consent.type='checkbox';const cl=node('label',' I consent to a fictional Premier #52 screening in the free RedTrends sandbox. No real data or payment.');cl.prepend(consent);
    const agree=button('Give test consent',()=>load({action:'consent',ref:r.application_id,version:r.version,confirmed:true}));agree.disabled=true;consent.onchange=()=>agree.disabled=!consent.checked;
    card.append(cl,agree);act('Decline','decline');
   }
   if(r.phase==='consented'&&role==='landlord')card.append(button('Submit free Premier #52 test',()=>{if(confirm('Send one fictional RedTrends sandbox order for $0? No actual applicant or payment is submitted.'))load({action:'submit',ref:r.application_id,version:r.version,confirm_free:true});}));
   if(r.phase==='consented'&&role==='tenant')card.append(node('p','Waiting for landlord to start the free sandbox order.'));
   if(['submitted','completed'].includes(r.phase)){
    const done=Number.isInteger(r.completed_count)?r.completed_count:0,total=Number.isInteger(r.report_count)?r.report_count:0;
    card.append(node('p','RedTrends status: '+(r.application_status||'Unknown')),node('p',done+' of '+total+' fictional reports completed.'));
    if(r.phase==='submitted')act('Refresh RedTrends status','refresh');
    card.append(node('p','Test only. No rental eligibility decision or real consumer report.'));
   }
   if(['reserved','unknown','rejected'].includes(r.phase))card.append(node('p','Do not submit again. The administrator must reconcile this test.'));
  };
  select.onchange=draw;wrap.append(select);body.append(wrap,card);draw();
 }
 async function load(change){
  if(busy||disposed)return;busy=true;refresh.disabled=true;body.inert=true;notice.textContent=change?'Working…':'Loading fictional screening…';
  try{
   const result=change?await requestConnected(client,role,change.action,change):{};
   if(disposed)return;
   const data=await requestConnected(client,role,'list');if(disposed)return;
   if(!Array.isArray(data.entries))throw Error('Invalid sandbox response.');
   render(data.entries.filter(r=>typeof r.application_id==='string'&&Number.isInteger(r.version)&&Object.hasOwn(label,r.phase)));notice.textContent=result.notice||'';
  }catch(e){if(!disposed)notice.textContent=e.message;}
  finally{busy=false;refresh.disabled=false;body.inert=false;}
 }
 void load();return ()=>{disposed=true;root.replaceChildren()};
}
