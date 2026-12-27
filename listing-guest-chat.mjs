const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const button=(text,kind='button')=>{const b=node('button',text);b.type=kind;return b;};
const call=async(client,fn,args)=>{const {data,error}=await client.rpc(fn,args);if(error)throw error;return data;};
const denied=e=>e?.code==='42501';
const retryMessage=e=>e?.code==='P0001'?e.message:'Could not connect. Please try again.';
const uuid=()=>globalThis.crypto.randomUUID();
const foreground=(el)=>el.isConnected&&!document.hidden&&!el.closest('[hidden]')&&!el.closest('details:not([open])');

function transcript(){
 const log=node('div');log.className='rb-listing-chat-log';log.setAttribute('role','log');log.setAttribute('aria-label','Chat messages');log.tabIndex=0;
 let signature='';
 return {log,clear(){signature='';log.replaceChildren();},render(rows,mine){
   const next=rows.map(r=>r.id).join(',');if(next===signature)return;signature=next;
   const stick=log.scrollHeight-log.clientHeight-log.scrollTop<56;
   const items=rows.map(r=>{
     const box=node('article');box.className=r.sender===mine?'rb-listing-chat-mine':'rb-listing-chat-other';
     const d=new Date(r.at),label=r.sender===mine?'You':(r.sender==='guest'?'Visitor':'Listing landlord');
     box.append(node('strong',label),node('time',Number.isNaN(+d)?'':d.toLocaleString()),node('p',r.body));
     return box;
   });
   log.replaceChildren(...items);if(stick)log.scrollTop=log.scrollHeight;
 }};
}
function composer(send){
 const form=node('form'), label=node('label','Your reply'), field=node('textarea'), submit=button('Send reply','submit'), status=node('p');
 field.required=true;field.maxLength=2000;field.rows=2;label.append(field);status.setAttribute('role','status');
 form.append(label,submit,status);let pending;
 form.onsubmit=async e=>{
   e.preventDefault();const body=field.value.trim();if(!body||submit.disabled)return;
   if(pending?.body!==body)pending={body,key:uuid()};
   submit.disabled=true;status.textContent='Sending…';
   try{await send(body,pending.key);field.value='';pending=null;status.textContent='Reply sent.';}
   catch(ex){status.textContent=denied(ex)?'This conversation is closed for replies.':retryMessage(ex);}
   finally{submit.disabled=false;}
 };
 return form;
}

export function mountListingGuestChat(client,root,property,form){
 const panel=node('div'), intro=node('p','Only the landlord for this listing gets your message. Use this same browser to check replies for up to 30 days. Don’t share passwords or payment information.');
 const state=node('p');state.setAttribute('role','status');
 const {log,render}=transcript(), key='rentboss:listing-chat:'+property;
 let saved;try{saved=localStorage.getItem(key);}catch{}
 let token=saved,running=false,ready=false;
 const rpc=(p_action,more={})=>call(client,'rb_listing_guest_chat_v1',{p_action,p_property:property,p_token:token,...more});
 async function refresh(){
   if(!token||running||!foreground(root))return;
   running=true;
   try{
     const rows=await rpc('read');
     if(!root.isConnected)return;
     render(rows,'guest');state.textContent='';panel.hidden=false;form.hidden=true;ready=true;
   }catch(e){
     if(denied(e)){
       try{if(localStorage.getItem(key)===token)localStorage.removeItem(key);}catch{}
       token=null;ready=false;panel.hidden=true;form.hidden=false;state.textContent='That chat is no longer available. Start a new chat if the listing is still open.';
     }else state.textContent='Could not refresh chat. Retrying while this page is open.';
   }finally{running=false;}
 }
 const replies=composer(async(p_body,p_client)=>{await rpc('send',{p_body,p_client});void refresh();});
 panel.append(log,replies);panel.hidden=true;
 root.prepend(intro);root.append(state,panel);
 const field=id=>form.querySelector('#'+id).value.trim();
 const send=form.querySelector('button[type=submit]');send.disabled=false;
 form.onsubmit=async e=>{
   e.preventDefault();if(send.disabled)return;
   if(field('listingGuestWebsite'))return;
   send.disabled=true;state.textContent='Starting chat…';
   token??=uuid();
   try{
     await rpc('start',{p_name:field('listingGuestName'),p_email:field('listingGuestEmail'),p_phone:field('listingGuestPhone'),p_body:field('listingGuestMessage')});
     try{localStorage.setItem(key,token);}catch{}
     ready=true;form.reset();form.hidden=true;panel.hidden=false;void refresh();replies.querySelector('textarea').focus();
   }catch(ex){state.textContent=denied(ex)?'Live chat is not available for this listing.':retryMessage(ex);}
   finally{send.disabled=false;}
 };
 const poll=setInterval(()=>{if(!root.isConnected){clearInterval(poll);return;}if(ready||saved&&token)void refresh();},4000);
 root.closest('details')?.addEventListener('toggle',()=>{if(ready||saved&&token)void refresh();});
 if(saved)void refresh();
}

export function mountLandlordGuestChat(client,root,canAct){
 root.replaceChildren();
 const label=node('label','Visitor conversation'), select=node('select'), state=node('p'), pane=node('div');
 select.setAttribute('aria-label','Visitor conversation');label.append(select);state.setAttribute('role','status');
 const contact=node('p'), {log,render,clear}=transcript();
 let threads=[],selected='',busy=false,listAt=0,listSig='',lastSelection='';
 const rpc=(p_action,more={})=>call(client,'rb_listing_landlord_chat_v1',{p_action,...more});
 const replies=composer(async(p_body,p_client)=>{
   const p_thread=selected;
   if(!canAct()||!p_thread||!foreground(root))throw {code:'42501'};
   await rpc('send',{p_thread,p_body,p_client});void tick();
 });
 const refresh=button('Refresh guest chats and online members');
 pane.append(contact,log,replies);pane.hidden=true;
 const wrapper=node('div');root.append(wrapper);wrapper.append(label,refresh,state,pane);
 function showSelection(){
   const item=threads.find(t=>t.id===selected);
   if(lastSelection!==selected){clear();replies.reset();lastSelection=selected;}
   pane.hidden=!item;replies.hidden=!item?.can_reply;
   if(item)contact.textContent=[item.property_name,item.name,item.email,item.phone].join(' · ')+' (visitor contact details are unverified)';
 }
 async function tick(force=false){
   if(busy||!canAct()||!foreground(wrapper))return;busy=true;
   try{
     if(force||Date.now()-listAt>10000){
       const data=await rpc('list');if(!canAct()||!wrapper.isConnected)return;
       listAt=Date.now();threads=data;
       const sig=JSON.stringify(data.map(a=>[a.id,a.property_name,a.name]));
       if(sig!==listSig){
         listSig=sig;select.replaceChildren(new Option('Choose a conversation',''),...data.map(a=>new Option(a.property_name+' · '+a.name,a.id)));
       }
       if(selected&&!threads.some(t=>t.id===selected))selected='';
       select.value=selected;showSelection();
     }
     state.textContent=threads.length?'':'No listing chats yet.';
     if(!selected)return;
     const p_thread=selected, rows=await rpc('read',{p_thread});
     if(canAct()&&wrapper.isConnected&&selected===p_thread)render(rows,'landlord');
   }catch(ex){if(canAct()&&wrapper.isConnected)state.textContent=denied(ex)?'This conversation is no longer available.':retryMessage(ex);}
   finally{busy=false;}
 }
 select.onchange=()=>{selected=select.value;showSelection();void tick();};
 refresh.onclick=()=>{
   document.dispatchEvent(new CustomEvent('rb-refresh-members'));
   void tick(true);
   document.getElementById('rbLiveConversation')?.scrollIntoView({block:'center'});
 };
 const poll=setInterval(()=>{if(!wrapper.isConnected||!canAct()){clearInterval(poll);return;}void tick();},4000);
 root.closest('details')?.addEventListener('toggle',()=>tick(true));
 void tick(true);
}
