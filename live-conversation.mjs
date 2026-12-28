import {mountPublicRoom} from './public-room.mjs?v=1';
const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;};
const key=c=>c.peer||[c.property_id,c.landlord_id,c.tenant_id].join('/');
const args=c=>c.peer?{p_peer:c.peer}:({p_property:c.property_id,p_landlord:c.landlord_id,p_tenant:c.tenant_id});
export const livePollMs=3000;
export function advanceChat(previous,incoming,limit=250){
 const messages=new Map(previous.map(m=>[m.id,m]));
 for(const m of incoming){if(/^\d+$/.test(m?.id))messages.set(String(m.id),{...m,id:String(m.id)});}
 return [...messages.values()].sort((a,b)=>a.id.length-b.id.length||a.id.localeCompare(b.id)).slice(-limit);
}
export function conversationContacts(members,linked){
 const membersById=new Map(members.map(c=>[c.peer,c]));
 const peerId=c=>c.other_role==='Landlord'?c.landlord_id:c.tenant_id;
 const properties=new Map();
 const propertyContacts=linked.map(c=>{
  const id=peerId(c), m=membersById.get(id);
  if(!properties.has(id))properties.set(id,new Set());
  properties.get(id).add(c.property_name);
  return {...c,online:m?.online===true};
 });
 const direct=members.map(c=>({...c,property_names:[...(properties.get(c.peer)||[])]}));
 return [...propertyContacts,...direct].sort((a,b)=>Number(b.online)-Number(a.online)||Number(Boolean(a.peer))-Number(Boolean(b.peer)));
}
export function contactLabel(c){
 const status=c.online?'🟢 Online':'Offline';
 return [status,c.other_name,c.other_role,c.peer?['Direct message',...(c.property_names||[])].join(' · '):c.property_name].filter(Boolean).join(' · ');
}
export function mountLiveConversation(root,db,allowed,{tenantInbox=false}={}){
 if(!root)return ()=>{};
 const panel=node('details',null,'rb-live-chat');panel.open=true;panel.append(node('summary','Live chat · Who’s online'));
 const hint=node('p','Choose an online member to message privately. Approved members can see your name and role while your dashboard is active.');
 const selector=node('select');selector.id='rbLiveChatSelect';selector.setAttribute('aria-label','Choose live chat conversation');selector.append(new Option('Choose someone to message',''));
 const people=node('div');people.setAttribute('aria-label','Online contacts');
 people.style.cssText='display:flex;gap:8px;flex-wrap:wrap;max-height:190px;overflow:auto';
 const count=node('p','Checking who’s online…');
 const refresh=node('button','Refresh online list');refresh.type='button';refresh.onclick=()=>void poll(true);
 const status=node('p');status.setAttribute('role','status');
 const log=node('div',null,'rb-live-log');log.setAttribute('role','log');log.setAttribute('aria-label','Live chat messages');log.setAttribute('aria-live','polite');log.tabIndex=0;
 const form=node('form',null,'rb-live-form');form.hidden=true;
 const label=node('label','Your message'),input=node('textarea');input.maxLength=2000;input.rows=2;input.required=true;label.append(input);
 const send=node('button','Send message');send.type='submit';form.append(label,send);if(tenantInbox){
  const visit=node('details'),when=node('input'),suggest=node('button','Draft viewing request','secondary');
  visit.append(node('summary','Request a viewing'));when.type='datetime-local';when.setAttribute('aria-label','Proposed visit in property local time');suggest.type='button';
  suggest.onclick=()=>{
   if(posting||!permitted()||!current)return;
   if(!when.value||!when.validity.valid){setStatus('Choose a date and time.');return;}
   if(input.value.trim()){setStatus('Finish your current draft first.');return;}
   input.value='Could I view '+current.property_name+' on '+when.value.replace('T',' at ')+' (property local time)? Please confirm.';
   input.focus();setStatus('Review your request and press Send. The landlord must confirm the visit.');
  };
  visit.append(node('p','Choose a time at the property. A request is not a confirmed booking.'),when,suggest);
  form.prepend(visit);
 }
 panel.append(hint,count,people,selector,refresh,status,log,form);root.replaceChildren(panel);
 const disposePublic=mountPublicRoom(root,db,allowed);
 let queued=false,alive=true,timer,version=0,contacts=[],current=null,messages=[],initialized=false,loading=false,posting=false,lastList=0,retry=null,autoSelect=tenantInbox;
 function permitted(){return alive&&allowed();}
 function visible(){return permitted()&&panel.open&&!document.hidden&&panel.isConnected&&panel.getClientRects().length>0;}
 function setStatus(text){status.textContent=text;}
 function paint(){
  const follow=log.scrollHeight-log.scrollTop-log.clientHeight<70||!log.children.length;
  const nodes=messages.map(m=>{
   const b=node('div',null,'rb-live-bubble'+(m.mine?' rb-live-mine':''));
   const t=new Date(m.at);const who=m.mine?'You':(current?.other_name||current?.other_role||'Other participant');
   b.append(node('small',who+(Number.isFinite(t.getTime())?' · '+t.toLocaleString():'')),node('p',m.body));
   if(!tenantInbox&&!current.peer&&!m.mine&&m.body.startsWith('Maintenance request · ')){
    const draft=node('button','Draft repair update','secondary');draft.type='button';
    draft.onclick=()=>{if(posting||!permitted())return;
     if(input.value.trim()){setStatus('Finish your current draft first.');return;}
     input.value='Re: maintenance request #'+m.id+' — ';input.focus();
    };
    b.prepend(node('strong','Repair request #'+m.id+' '));b.append(draft);
   }
   return b;
  });
  log.replaceChildren(...(nodes.length?nodes:[node('p','No live chat messages yet.')]));
  if(follow)log.scrollTop=log.scrollHeight;
 }
 async function call(op,more={}){
  const {data,error}=await db.rpc(more.p_peer||op==='pulse'?'rb_member_chat':'rb_live_chat_v1',{p_action:op,...more});
  if(error)throw Object.assign(Error('Chat could not connect.'),{code:error.code});
  return data;
 }
 function clearThread(){
  version++;current=null;messages=[];initialized=false;retry=null;
  input.value='';form.reset();form.hidden=true;log.replaceChildren();selector.value='';
 }
 function applyContacts(list){
  const options=Array.isArray(list)?list:[];
  const selected=current?key(current):'';
  if(JSON.stringify(options)!==JSON.stringify(contacts)||selector.options.length===1){
   selector.replaceChildren(new Option('Choose someone to message',''),...options.map(c=>new Option(contactLabel(c),key(c))));
   contacts=options;
   people.replaceChildren();
   for(const c of contacts.filter(x=>x.online)){
    const b=node('button',contactLabel(c),'secondary');b.type='button';
    b.onclick=()=>{if(!posting&&permitted()&&selector.value!==key(c)){selector.value=key(c);selector.onchange();}};
    people.append(b);
   }
  }
  if(current&&!contacts.some(c=>key(c)===selected))clearThread();
  else selector.value=selected;
  if(autoSelect&&!current&&contacts.length){
   const candidate=contacts.find(c=>!c.peer&&c.latest)||contacts.find(c=>!c.peer&&c.online)||(contacts.length===1?contacts[0]:null);
   if(candidate){autoSelect=false;current=candidate;selector.value=key(candidate);}
  }
 }
 async function poll(forceList=false){
  if(!visible()||posting)return;
  if(loading){if(forceList)queued=true;return;}
  loading=true;const startVersion=version;
  try{
   if(forceList||Date.now()-lastList>=9000){
    const [members,linked]=await Promise.allSettled([db.rpc('rb_member_chat',{p_action:'list'}),call('list')]);
    if(!visible())return;
    const online=members.value?.data;
    const list=conversationContacts(Array.isArray(online)?online:contacts.filter(c=>c.peer).map(c=>({...c,online:false})),Array.isArray(linked.value)?linked.value:contacts.filter(c=>!c.peer));
    count.textContent=online?online.filter(c=>c.online).length+' online'+(linked.status==='rejected'?' · Property chats unavailable':''):'Online list unavailable. Retrying…';
    if(!visible())return;
    lastList=Date.now();applyContacts(list);
   }
   if(!current&&!contacts.length&&count.textContent.includes('unavailable')){setStatus('Contacts unavailable. Refresh to retry.');return;}
   if(!current){setStatus(contacts.length?'Choose someone to message.':'No conversations yet.');return;}
   const v=version,c=current;
   const after=initialized?messages.at(-1)?.id:null;
   const rows=await call('read',{...args(c),p_after:after??null});
   if(!visible()||v!==version||posting)return;
   if(!initialized||rows.length){
    messages=advanceChat(messages,rows);initialized=true;paint();
   }
   const visit=form.querySelector('details');if(visit)visit.hidden=!!current.peer;
   form.hidden=false;setStatus('Chat is up to date.');
  }catch(e){
   if(!visible()||version!==startVersion)return;
   if(e.code==='42501'){
    clearThread();people.replaceChildren();contacts=[];lastList=0;selector.replaceChildren(new Option('Choose someone to message',''));
    setStatus('This chat isn’t available to your account.');
   }else setStatus('Chat couldn’t load. Retrying while open.');
  }finally{loading=false;if(queued){queued=false;void poll(true);}}
 }
 selector.onchange=()=>{
  autoSelect=false;
  const target=contacts.find(c=>key(c)===selector.value);
  if(posting)return;
  clearThread();
  if(target){current=target;selector.value=key(target);setStatus('Loading messages…');}
  void poll(true);
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  const body=input.value.trim();if(!body||!visible()||!current||posting)return;
  if(body.length>2000){setStatus('Please keep your message under 2,001 characters.');return;}
  const chat=current,v=version;
  if(!retry||retry.body!==body)retry={body,id:crypto.randomUUID()};
  posting=true;send.disabled=true;selector.disabled=true;setStatus('Sending…');
  try{
   await call('send',{...args(chat),p_body:body,p_client:retry.id});
   if(!permitted()||v!==version)return;
   if(input.value.trim()===body)input.value='';
   retry=null;setStatus('Sent.');
  }catch(error){
   if(permitted()&&v===version){
    if(error.code==='42501'){clearThread();lastList=0;setStatus('This conversation is no longer available.');}
    else if(error.code==='22023'){setStatus('Message wasn’t sent. Check its length or wait a minute before retrying.');}
    else setStatus('Delivery wasn’t confirmed. Retry the same message to avoid a duplicate.');
   }
  }finally{posting=false;send.disabled=false;selector.disabled=false;}
  if(!input.value.trim())void poll();
 };
 panel.ontoggle=()=>{
  if(!panel.open){clearInterval(timer);timer=null;return;}
  void poll(true);
  if(!timer)timer=setInterval(()=>void poll(),livePollMs);
 };
 async function pulse(){
  if(permitted()&&!document.hidden)try{await call('pulse');}catch{}
 }
 const heartbeat=setInterval(pulse,15000);
 void pulse().then(()=>void poll(true));
 panel.ontoggle();
 function sectionChanged(e){if(e.detail==='messages'&&permitted()){panel.open=true;void poll(true);}}
 if(tenantInbox)document.addEventListener('rb-section',sectionChanged);
 function foreground(){void pulse();if(visible())void poll(true);}
 document.addEventListener('visibilitychange',foreground);
 function leave(e){if(!e.persisted)dispose();}
 window.addEventListener('pagehide',leave);
 function dispose(){
  if(!alive)return;disposePublic();document.removeEventListener('rb-section',sectionChanged);clearInterval(heartbeat);alive=false;version++;clearInterval(timer);document.removeEventListener('visibilitychange',foreground);
  window.removeEventListener('pagehide',leave);if(root.contains(panel))root.replaceChildren();
 }
 return dispose;
}
