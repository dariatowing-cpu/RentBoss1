const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;};
const key=c=>c.peer||[c.property_id,c.landlord_id,c.tenant_id].join('/');
const args=c=>c.peer?{p_peer:c.peer}:({p_property:c.property_id,p_landlord:c.landlord_id,p_tenant:c.tenant_id});
export const livePollMs=3000;
export function advanceChat(previous,incoming,limit=250){
 const messages=new Map(previous.map(m=>[m.id,m]));
 for(const m of incoming){if(/^\d+$/.test(m?.id))messages.set(m.id,m);}
 return [...messages.values()].sort((a,b)=>a.id.length-b.id.length||a.id.localeCompare(b.id)).slice(-limit);
}
export function mountLiveConversation(root,db,allowed){
 if(!root)return ()=>{};
 const panel=node('details',null,'rb-live-chat');panel.append(node('summary','Live chat'));
 const hint=node('p','Choose someone online to start a private chat. Your first name and role appear to approved members while this dashboard is active.');
 const heading=node('h3','Who’s online'),people=node('div');
 people.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px';
 const refresh=node('button','Refresh online members');
 refresh.type='button';
 const notice=node('small');notice.setAttribute('role','status');
 const selectedName=node('strong');
 const display=c=>c.peer?c.other_name+' · '+c.other_role+' · '+(c.online?'Online':'Offline'):c.property_name+' · '+c.other_name;
 const selector=node('select');selector.id='rbLiveChatSelect';selector.setAttribute('aria-label','Choose live chat conversation');selector.append(new Option('Choose a conversation',''));
 const status=node('p');status.setAttribute('role','status');
 const log=node('div',null,'rb-live-log');log.setAttribute('role','log');log.setAttribute('aria-label','Live chat messages');log.setAttribute('aria-live','polite');log.tabIndex=0;
 const form=node('form',null,'rb-live-form');form.hidden=true;
 const label=node('label','Your message'),input=node('textarea');input.maxLength=2000;input.rows=2;input.required=true;label.append(input);
 const send=node('button','Send message');send.type='submit';form.append(label,send);panel.append(heading,refresh,notice,people,hint,selector,selectedName,status,log,form);root.replaceChildren(panel);
 let alive=true,timer,version=0,contacts=[],current=null,messages=[],initialized=false,loading=false,posting=false,lastList=0,retry=null;
 function permitted(){return alive&&allowed();}
 function visible(){return permitted()&&panel.open&&!document.hidden&&panel.isConnected&&panel.getClientRects().length>0;}
 function setStatus(text){status.textContent=text;}
 function paint(){
  const follow=log.scrollHeight-log.scrollTop-log.clientHeight<70||!log.children.length;
  const nodes=messages.map(m=>{
   const b=node('div',null,'rb-live-bubble'+(m.mine?' rb-live-mine':''));
   const t=new Date(m.at);const who=m.mine?'You':(current?.other_role||'Other participant');
   b.append(node('small',who+(Number.isFinite(t.getTime())?' · '+t.toLocaleString():'')),node('p',m.body));
   return b;
  });
  log.replaceChildren(...(nodes.length?nodes:[node('p','No live chat messages yet.')]));
  if(follow)log.scrollTop=log.scrollHeight;
 }
 async function call(op,more={}){
  const {data,error}=await db.rpc(more.p_peer||op==='pulse'||op==='members'?'rb_direct_chat_v1':'rb_live_chat_v1',{p_action:op==='members'?'list':op,...more});
  if(error)throw Object.assign(Error('Chat could not connect.'),{code:error.code});
  return data;
 }
 function clearThread(){
  version++;selectedName.textContent='';current=null;messages=[];initialized=false;retry=null;
  input.value='';form.hidden=true;log.replaceChildren();selector.value='';
 }
 function applyContacts(list){
  const options=Array.isArray(list)?list:[];
  const selected=current?key(current):'';
  if(JSON.stringify(options)!==JSON.stringify(contacts)||selector.options.length===1){
   selector.replaceChildren(new Option('Choose a conversation',''),...options.map(c=>new Option(display(c),key(c))));
   contacts=options;
   const online=options.filter(c=>c.online);
   people.replaceChildren(...online.map(c=>{
    const button=node('button','● '+c.other_name+' · '+c.other_role);
    button.type='button';
    button.onclick=()=>{
     if(posting||key(c)===key(current||{}))return;
     selector.value=key(c);selector.onchange();
    };
    return button;
   }));
   if(!online.length)people.textContent='No other members online right now.';
  }
  if(current&&!contacts.some(c=>key(c)===selected))clearThread();
  else {
   selector.value=selected;
   if(current){current=contacts.find(c=>key(c)===selected);selectedName.textContent=display(current);}
  }
 }
 let queued=false;
 async function refreshMembers(){
  if(!permitted())return;
  panel.open=true;
  notice.textContent=' Updating…';
  await pulse();
  if(visible())void poll(true);
 }
 refresh.onclick=refreshMembers;
 document.addEventListener('rb-refresh-members',refreshMembers);
 function flush(){if(queued&&!loading&&!posting){queued=false;void poll(true);}}
 async function poll(forceList=false){
  if(!visible())return;
  if(loading||posting){queued ||= forceList;return;}
  loading=true;const startVersion=version;
  try{
   if(forceList||Date.now()-lastList>=3000){
    const [direct,linked]=await Promise.allSettled([call('members'),call('list')]);
    if(direct.status==='rejected'&&linked.status==='rejected')throw direct.reason;
    const list=[...(direct.value||[]),...(linked.value||[])];
    if(!visible())return;
    lastList=Date.now();applyContacts(list);
    notice.textContent=direct.status==='fulfilled'?' '+direct.value.filter(c=>c.online).length+' others online · '+new Date().toLocaleTimeString():' Unable to refresh members';
    if(direct.status==='rejected')people.textContent='Online list unavailable. Retrying…';
   }
   if(!current){setStatus(contacts.length?'Choose a conversation.':'No conversations yet.');return;}
   const v=version,c=current;
   const after=initialized?messages.at(-1)?.id:null;
   const rows=await call('read',{...args(c),p_after:after??null});
   if(!visible()||v!==version||posting)return;
   if(!initialized||rows.length){
    messages=advanceChat(messages,rows);initialized=true;paint();
   }
   form.hidden=false;setStatus('Chat is up to date.');
  }catch(e){
   if(!visible()||version!==startVersion)return;
   notice.textContent=' Refresh failed. Retrying…';
   if(e.code==='42501'){
    clearThread();people.replaceChildren();contacts=[];lastList=0;selector.replaceChildren(new Option('Choose a conversation',''));
    setStatus('This chat isn’t available to your account.');
   }else setStatus('Chat couldn’t load. Retrying while open.');
  }finally{loading=false;flush();}
 }
 selector.onchange=()=>{
  const target=contacts.find(c=>key(c)===selector.value);
  if(posting)return;
  clearThread();
  if(target){current=target;selectedName.textContent=display(target);selector.value=key(target);setStatus('Loading messages…');}
  void poll();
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
  }finally{posting=false;send.disabled=false;selector.disabled=false;flush();}
  if(!input.value.trim())void poll();
 };
 panel.ontoggle=()=>{
  if(!panel.open){clearInterval(timer);timer=null;return;}
  void poll(true);
  if(!timer)timer=setInterval(()=>void poll(),livePollMs);
 };
 function pulse(){
  if(permitted()&&!document.hidden&&panel.isConnected)return call('pulse').catch(()=>{if(permitted())notice.textContent=' Could not share your online status. Retrying…';});
 }
 const presenceTimer=setInterval(pulse,15000);
 pulse();
 panel.open=true;
 function foreground(){pulse();if(visible())void poll(true);}
 document.addEventListener('visibilitychange',foreground);
 window.addEventListener('pagehide',dispose,{once:true});
 function dispose(){
  if(!alive)return;alive=false;document.removeEventListener('rb-refresh-members',refreshMembers);clearInterval(presenceTimer);version++;clearInterval(timer);document.removeEventListener('visibilitychange',foreground);
  window.removeEventListener('pagehide',dispose);if(root.contains(panel))root.replaceChildren();
 }
 return dispose;
}
