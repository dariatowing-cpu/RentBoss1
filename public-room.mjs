// Public messages never use the private-message RPCs.
const make=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
export function mergeRoomMessages(previous,incoming,limit=100){
 const byId=new Map(previous.map(m=>[m.id,m]));
 for(const m of incoming)if(typeof m?.id==='string'&&/^\d+$/.test(m.id))byId.set(m.id,m);
 return [...byId.values()].sort((a,b)=>a.id.length-b.id.length||a.id.localeCompare(b.id)).slice(-limit);
}
export function mountPublicRoom(host,db,allowed){
 const panel=make('details');panel.className='rb-live-chat';
 panel.append(make('summary','Public conversation · Everyone online'));
 const notice=make('p','Everyone with an approved landlord or tenant account can read this room and participate. Do not share private contact, payment or application details.');
 const count=make('p','Open the public conversation to see who’s online.');
 const people=make('ul');people.setAttribute('aria-label','Online public chat members');
 const refresh=make('button','Refresh public conversation');refresh.type='button';
 const status=make('p');status.setAttribute('role','status');
 const log=make('div');log.className='rb-live-log';log.setAttribute('role','log');log.setAttribute('aria-live','polite');log.setAttribute('aria-label','Public messages');
 const form=make('form');form.className='rb-live-form';form.hidden=true;
 const label=make('label','Message everyone');const input=make('textarea');input.required=true;input.maxLength=2000;input.rows=2;label.append(input);
 const send=make('button','Send to public room');send.type='submit';form.append(label,send);
 panel.append(notice,count,people,refresh,status,log,form);host.append(panel);
 let live=true,busy=false,sending=false,timer=null,rows=[],retry=null;
 const visible=()=>live&&allowed()&&panel.open&&!document.hidden&&panel.isConnected&&panel.getClientRects().length>0;
 async function call(action,extra={}){
  const {data,error}=await db.rpc('rb_public_room',{p_action:action,...extra});
  if(error)throw error;return data;
 }
 function render(){
  log.replaceChildren(...rows.map(m=>{
   const row=make('div');row.className='rb-live-bubble'+(m.mine?' rb-live-mine':'');
   const time=new Date(m.at);
   row.append(make('small',[m.mine?'You':m.name,m.role,Number.isFinite(time.getTime())?time.toLocaleString():''].filter(Boolean).join(' · ')),make('p',m.body));return row;
  }));
  if(!rows.length)log.append(make('p','No public messages yet. Start the conversation.'));
 }
 async function poll(){
  if(!visible()||busy||sending)return;
  busy=true;
  try{
   const data=await call('read',{p_after:rows.at(-1)?.id??null});
   if(!visible())return;
   if(!Array.isArray(data?.messages)||!Array.isArray(data?.online))throw Error('Invalid public room response');
   const members=data.online;
   count.textContent=members.length+' online';
   people.replaceChildren(...members.map(m=>make('li',[m.name,m.role,m.mine?'(You)':''].filter(Boolean).join(' · '))));
   if(!rows.length||data.messages.length){rows=mergeRoomMessages(rows,data.messages);render();}
   form.hidden=false;status.textContent='Public conversation is up to date.';
  }catch(error){
   if(visible()){
    if(error?.code==='42501'){rows=[];log.replaceChildren();people.replaceChildren();form.hidden=true;count.textContent='Online list unavailable.';}
    status.textContent='Public conversation unavailable. Retrying…';
   }
  }finally{busy=false;}
 }
 function refreshRoom(){void poll();}
 function open(){
  if(!panel.open){if(timer!==null)clearInterval(timer);timer=null;return;}
  refreshRoom();if(timer===null)timer=setInterval(refreshRoom,3000);
 }
 panel.ontoggle=open;refresh.onclick=refreshRoom;
 document.addEventListener('visibilitychange',refreshRoom);
 form.onsubmit=async e=>{
  e.preventDefault();const body=input.value.trim();
  if(!body||body.length>2000||!visible()||sending)return;
  if(!retry||retry.body!==body)retry={body,token:crypto.randomUUID()};
  sending=true;send.disabled=true;status.textContent='Sending to everyone…';
  try{
   await call('send',{p_body:body,p_client:retry.token});
   if(!live||!allowed())return;
   if(input.value.trim()===body)input.value='';
   retry=null;status.textContent='Public message sent.';
  }catch(error){if(live&&allowed())status.textContent='Public message not confirmed. Retry the same message.';}
  finally{sending=false;send.disabled=false;refreshRoom();}
 };
 return ()=>{live=false;if(timer!==null)clearInterval(timer);document.removeEventListener('visibilitychange',refreshRoom);panel.remove();};
}
