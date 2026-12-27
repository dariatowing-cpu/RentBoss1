const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;};
const key=c=>[c.property_id,c.landlord_id,c.tenant_id].join('/');
const args=c=>({p_property:c.property_id,p_landlord:c.landlord_id,p_tenant:c.tenant_id});
export const livePollMs=3000;
export function advanceChat(previous,incoming,limit=250){
 const messages=new Map(previous.map(m=>[m.id,m]));
 for(const m of incoming){if(/^\d+$/.test(m?.id))messages.set(m.id,m);}
 return [...messages.values()].sort((a,b)=>a.id.length-b.id.length||a.id.localeCompare(b.id)).slice(-limit);
}
export function mountLiveConversation(root,db,allowed,{tenantInbox=false}={}){
 if(!root)return ()=>{};
 const panel=node('details',null,'rb-live-chat');panel.append(node('summary','Live chat'));
 const hint=node('p','Private chat for approved landlords and tenants linked by a rental application or signed lease. It updates automatically while open. Existing messages are below.');
 const selector=node('select');selector.id='rbLiveChatSelect';selector.setAttribute('aria-label','Choose live chat conversation');selector.append(new Option('Choose a conversation',''));
 const status=node('p');status.setAttribute('role','status');
 const log=node('div',null,'rb-live-log');log.setAttribute('role','log');log.setAttribute('aria-label','Live chat messages');log.setAttribute('aria-live','polite');log.tabIndex=0;
 const form=node('form',null,'rb-live-form');form.hidden=true;
 const label=node('label','Your message'),input=node('textarea');input.maxLength=2000;input.rows=2;input.required=true;label.append(input);
 const send=node('button','Send message');send.type='submit';form.append(label,send);panel.append(hint,selector,status,log,form);root.replaceChildren(panel);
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
  const {data,error}=await db.rpc('rb_live_chat_v1',{p_action:op,...more});
  if(error)throw Object.assign(Error('Chat could not connect.'),{code:error.code});
  return data;
 }
 function clearThread(){
  version++;current=null;messages=[];initialized=false;retry=null;
  input.value='';form.hidden=true;log.replaceChildren();selector.value='';
 }
 let autoSelect=tenantInbox;
 function applyContacts(list){
  const options=Array.isArray(list)?list:[];
  const selected=current?key(current):'';
  if(JSON.stringify(options)!==JSON.stringify(contacts)||selector.options.length===1){
   selector.replaceChildren(new Option('Choose a conversation',''),...options.map(c=>new Option(tenantInbox?c.other_name+' · '+c.property_name:c.property_name+' · '+c.other_name,key(c))));
   contacts=options;
  }
  if(current&&!contacts.some(c=>key(c)===selected))clearThread();
  else selector.value=selected;
  if(autoSelect && !current && contacts.length){
   autoSelect=false;
   current=contacts.find(c=>c.latest) || (contacts.length===1?contacts[0]:null);
   if(current)selector.value=key(current);
  }
 }
 async function poll(forceList=false){
  if(!visible()||loading||posting)return;
  loading=true;const startVersion=version;
  try{
   if(forceList||Date.now()-lastList>=15000){
    const list=await call('list');
    if(!visible())return;
    lastList=Date.now();applyContacts(list);
   }
   if(!current){setStatus(contacts.length?'Choose a conversation.':'No linked conversations yet.');return;}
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
   if(e.code==='42501'){
    clearThread();contacts=[];lastList=0;selector.replaceChildren(new Option('Choose a conversation',''));
    setStatus('This chat isn’t available to your account.');
   }else setStatus('Chat couldn’t load. Retrying while open.');
  }finally{loading=false;}
 }
 selector.onchange=()=>{
  autoSelect=false;
  const target=contacts.find(c=>key(c)===selector.value);
  if(posting)return;
  clearThread();
  if(target){current=target;selector.value=key(target);setStatus('Loading messages…');}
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
  }finally{posting=false;send.disabled=false;selector.disabled=false;}
  if(!input.value.trim())void poll();
 };
 panel.ontoggle=()=>{
  if(!panel.open){clearInterval(timer);timer=null;return;}
  void poll(true);
  if(!timer)timer=setInterval(()=>void poll(),livePollMs);
 };
 function sectionChanged(e){
  if(e.detail==='messages' && permitted()){
   if(panel.open)void poll(true);
   else panel.open=true;
  }
 }
 if(tenantInbox){
  document.addEventListener('rb-section',sectionChanged);
  if(!root.closest('.hidden'))panel.open=true;
 }
 function foreground(){if(visible())void poll(true);}
 document.addEventListener('visibilitychange',foreground);
 window.addEventListener('pagehide',dispose,{once:true});
 function dispose(){
  if(!alive)return;document.removeEventListener('rb-section',sectionChanged);alive=false;version++;clearInterval(timer);document.removeEventListener('visibilitychange',foreground);
  window.removeEventListener('pagehide',dispose);if(root.contains(panel))root.replaceChildren();
 }
 return dispose;
}
