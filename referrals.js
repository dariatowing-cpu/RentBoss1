import {db} from './config.js';
const linkText='Join me on RentBoss1 to manage rentals or apply for a home. I earn $10 once a landlord I refer becomes a paid RentBoss1 member.';
const node=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
export function shareLinks(url){
 const link=encodeURIComponent(url),message=encodeURIComponent(linkText+' '+url);
 return [
  ['Facebook','https://www.facebook.com/sharer/sharer.php?u='+link],
  ['WhatsApp','https://wa.me/?text='+message],
  ['Text message','sms:?body='+message],
  ['Email','mailto:?subject=Join%20me%20on%20RentBoss1&body='+message],
  ['LinkedIn','https://www.linkedin.com/sharing/share-offsite/?url='+link],
  ['X','https://twitter.com/intent/tweet?text='+message]
 ];
}
const dollars=cents=>Number.isSafeInteger(cents)?'$'+(cents/100).toFixed(2):'—';
const pending=new WeakMap();
export function clearPanel(root){
 pending.delete(root);root.replaceChildren();
}
export async function loadPanel(root,client){
 const mark={};pending.set(root,mark);
 const current=()=>pending.get(root)===mark&&root.isConnected;
 const status=node('p','Getting your personal link…');status.setAttribute('role','status');
 root.replaceChildren(status);
 try{
  const {data,error}=await client.rpc('rb_my_referrals');
  if(!current())return;
  if(error||!/^[a-f0-9]{32}$/.test(data?.code)||!Array.isArray(data.signups))throw Error();
  const url='https://rentboss1.com/?invite='+data.code;
  const field=node('input');field.type='text';field.readOnly=true;field.value=url;field.setAttribute('aria-label','Your personal referral link');
  const ownerHint=node('p','Your link ends in '+data.code.slice(-4)+'. Check these four characters before sharing. Only signups through your link count here.');
  const actions=node('div');actions.className='invite-actions';
  function button(title,fn){const b=node('button',title);b.type='button';b.onclick=()=>{if(current())return fn();};actions.append(b);}
  if(navigator.share)button('Share with contacts or apps',async()=>{
   try{await navigator.share({title:'RentBoss1',text:linkText,url});}
   catch(e){if(current()&&e.name!=='AbortError')status.textContent='Choose another app or copy the link.';}
  });
  button('Copy link',async()=>{
   try{await navigator.clipboard.writeText(url);status.textContent='Referral link copied.';}
   catch{if(current()){field.focus();field.select();status.textContent='Copy the selected link.';}}
  });
  for(const [name,href] of shareLinks(url)){
   const a=node('a',name);a.href=href;a.rel='noopener noreferrer';
   if(href.startsWith('https:'))a.target='_blank';
   actions.append(a);
  }
  const count=node('h3','Confirmed signups ('+data.signups.length+')');
  const balance=node('strong','Total due to you: '+dollars(data.due_cents));
  balance.className='rb-reward-total';
  const wrap=node('div');wrap.className='rb-ref-table';wrap.tabIndex=0;
  const table=node('table');table.setAttribute('aria-label','Your referrals');
  const header=node('tr'),head=node('thead'),body=node('tbody');
  for(const title of ['Member','Account','Signup date','Status','Due to you']){
   const th=node('th',title);th.scope='col';header.append(th);
  }
  head.append(header);table.append(head,body);wrap.append(table);
  for(const item of data.signups){
   const row=node('tr');
   for(const value of [item.name||'Private member',item.role==='landlord'?'Landlord':item.role==='tenant'?'Tenant':'—',item.date,item.status||'Confirmed',dollars(item.due_cents)])row.append(node('td',value));
   body.append(row);
  }
  status.textContent='';
  root.replaceChildren(node('h3','Your personal referral link'),field,ownerHint,actions,status,
   node('p','Tenants and landlords can refer others. You earn $10 once per referred landlord after their first paid RentBoss1 membership is verified. Tenant registrations, account approvals and renewals earn $0.'),
   balance,count,wrap,node('p',data.signups.length?'Names appear with permission. Dates are shown in UTC.':'New signups appear after email confirmation.'));
  const refresh=node('button','Refresh referrals');refresh.type='button';refresh.onclick=()=>{if(current())void loadPanel(root,client);};root.append(refresh);
 }catch{
  if(!current())return;
  status.textContent='Could not load referrals. Check that your email is confirmed and try again.';
  const retry=node('button','Retry');retry.type='button';retry.onclick=()=>{if(current())void loadPanel(root,client);};root.append(retry);
 }
}
const root=document.getElementById('invitePage');
if(root){
 const guest=document.getElementById('inviteGuest');
 let seq=0;
 const clear=()=>{seq++;clearPanel(root);guest.hidden=false;};
 async function start(){
  const client=await db();
  async function sync(){
   clear();const ticket=seq;
   const result=await client.auth.getUser();
   if(ticket!==seq||result.error||!result.data?.user)return;
   guest.hidden=true;await loadPanel(root,client);
  }
  client.auth.onAuthStateChange((event,session)=>{
   clear();if(session&&event!=='SIGNED_OUT')setTimeout(()=>sync().catch(clear),0);
  });
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',e=>{if(e.persisted)sync().catch(clear);});
  await sync();
 }
 start().catch(clear);
}