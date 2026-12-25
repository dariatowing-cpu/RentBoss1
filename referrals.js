import {db} from './config.js';
const linkText='Join me on RentBoss1 to manage rentals or apply for a home. I may earn $100 if you and your landlord sign a lease on RentBoss1 or if you become a paid landlord member.';
const node=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const subject='Join me on RentBoss1';
const advertisementUrl='https://youtube.com/shorts/nIB7ZdBd5Ck?is=TyBB2CmnoCY9Od_e';
const invitation=url=>linkText+' '+url;
const pasteApps=[
 ['Instagram','https://www.instagram.com/direct/inbox/'],
 ['Messenger','https://www.messenger.com/'],
 ['TikTok','https://www.tiktok.com/messages'],
 ['Snapchat','https://web.snapchat.com/'],
 ['Discord','https://discord.com/channels/@me'],
 ['YouTube','https://www.youtube.com/'],
 ['Nextdoor','https://nextdoor.com/'],
 ['WeChat','https://web.wechat.com/'],['Viber','https://www.viber.com/'],['Signal','https://signal.org/'],
 ['Quora','https://www.quora.com/'],['Truth Social','https://truthsocial.com/'],['Gab','https://gab.com/'],
 ['Rumble','https://rumble.com/'],['Twitch','https://www.twitch.tv/'],
 ['Slack','https://app.slack.com/']
];
export function shareLinks(url,device=navigator){
 const link=encodeURIComponent(url),message=encodeURIComponent(invitation(url));
 const ios=/iPhone|iPad|iPod/.test(device.userAgent)||(device.platform==='MacIntel'&&device.maxTouchPoints>1);
 return [
  ['Text message','sms:'+(ios?'&':'?')+'body='+message],
  ['Email','https://mail.google.com/mail/?view=cm&fs=1&su='+encodeURIComponent(subject)+'&body='+message],
  ['Facebook','https://www.facebook.com/sharer/sharer.php?u='+link],
  ['WhatsApp','https://wa.me/?text='+message],
  ['LinkedIn','https://www.linkedin.com/sharing/share-offsite/?url='+link],
  ['X','https://twitter.com/intent/tweet?text='+message],
  ['Telegram','https://t.me/share/url?url='+link+'&text='+encodeURIComponent(linkText)],
  ['Threads','https://www.threads.net/intent/post?text='+message],
  ['Bluesky','https://bsky.app/intent/compose?text='+message],
  ['Reddit','https://www.reddit.com/submit?url='+link+'&title='+encodeURIComponent(linkText)],
  ['Tumblr','https://www.tumblr.com/widgets/share/tool?canonicalUrl='+link+'&caption='+encodeURIComponent(linkText)],
  ['LINE','https://social-plugins.line.me/lineit/share?url='+link],
  ['Pinterest','https://www.pinterest.com/pin/create/button/?url='+link+'&description='+encodeURIComponent(linkText)]
 ];
}
function anchor(name,href){
 const a=node('a',name);a.href=href;a.rel='noopener noreferrer';
 if(href.startsWith('https:'))a.target='_blank';
 return a;
}
function sharePanel(url,current,actions){
 const panel=node('div'),social=node('div'),more=node('details'),apps=node('div');
 actions.className=social.className=apps.className='invite-actions';
 const box=node('div'),hint=node('p'),options=node('div'),draft=node('textarea'),feedback=node('p');
 box.className='invite-draft';box.hidden=true;
 options.className='invite-actions';
 feedback.setAttribute('role','status');
 draft.readOnly=true;draft.value=invitation(url);draft.rows=3;
 draft.setAttribute('aria-label','Invitation to share');
 const copy=node('button','Copy invitation');copy.type='button';
 async function copyInvitation(){
  if(!current())return;
  try{await navigator.clipboard.writeText(draft.value);feedback.textContent='Invitation copied. Paste it into your message.';}
  catch{if(current()){draft.focus();draft.select();feedback.textContent='Copy the selected invitation, then paste it into your message.';}}
 };
 function show(text,...links){
  hint.textContent=text;feedback.textContent='';
  options.replaceChildren(copy,...links);box.hidden=false;
 }
 copy.onclick=copyInvitation;
 box.append(hint,draft,options,feedback);
 const primary=['Facebook','WhatsApp','Text message','Email','LinkedIn','X'];
 const links=new Map(shareLinks(url));
 for(const name of [...primary,...Array.from(links.keys()).filter(key=>!primary.includes(key))]){
  const href=links.get(name);
  const a=anchor(name,href);a.setAttribute('data-network',name);
  if(name==='Text message'){
   const mobile=/Android|iPhone|iPad|iPod/.test(navigator.userAgent)||href.startsWith('sms:&');
   a.onclick=event=>{
    if(!mobile)event.preventDefault();
    show('Choose a recipient in your texting app. If the message is blank, copy and paste the invitation. Google Messages on the web requires a paired phone.',
     anchor('Open texting app',href),anchor('Google Messages','https://messages.google.com/web/'));
   };
  }
  if(name==='Email'){
   a.title='Compose in Gmail';
   const query='subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(invitation(url));
   a.onclick=()=>show('Email opens a Gmail draft. Add a recipient or choose another email app below.',
    anchor('Outlook','https://outlook.live.com/mail/0/deeplink/compose?'+query),anchor('Default email app','mailto:?'+query));
  }
  if(primary.includes(name))actions.append(a);
  else social.append(a);
 }
 const summary=node('summary','Show all sharing options');more.ontoggle=()=>{summary.textContent=more.open?'Show fewer options':'Show all sharing options';};more.append(summary,social,node('p','Choose an app, copy the invitation, then open the app and paste it into your message or post.'),apps);
 for(const [name,href] of pasteApps){
  const b=node('button',name);b.type='button';
  b.onclick=()=>{if(current()){show('Paste the invitation into '+name+'.',anchor('Open '+name,href));box.scrollIntoView({block:'nearest'});void copyInvitation();}};
  b.setAttribute('data-network',name);
  b.title='Copy invitation for '+name;
  (['Instagram','YouTube','TikTok','Messenger'].includes(name)?actions:apps).append(b);
 }
 panel.append(actions,box,more);
 return {panel,more};
}
const dollars=cents=>Number.isSafeInteger(cents)?'$'+(cents/100).toFixed(2):'—';
export function rewardMessage(item){
 if(item.role!=='tenant'&&item.role!=='landlord')return item.status||'Signup confirmed';
 const tenant=item.role==='tenant';
 if(item.status==='Reward paid')return Number.isSafeInteger(item.reward_cents)&&item.reward_cents>0?dollars(item.reward_cents)+' reward paid':'Reward paid · amount unavailable';
 if(Number.isSafeInteger(item.due_cents)&&item.due_cents>0)return dollars(item.due_cents)+' due to you · '+(tenant?'Lease signed':'Paid membership verified');
 return tenant?'$100.00 when the tenant and landlord both sign a lease':'$100.00 when the landlord you referred activates a paid membership';
}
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
  const field=node('textarea');field.readOnly=true;field.rows=3;field.wrap='soft';field.className='invite-combined-links';field.value=advertisementUrl+'\n\n'+url;field.setAttribute('aria-label','RentBoss1 YouTube advertisement link and your personal referral link');
  field.title='Your link ends in '+data.code.slice(-4)+'. Check these four characters before sharing.';
  const videoActions=node('div');videoActions.className='invite-actions';
  const copyBoth=node('button','Copy both links');copyBoth.type='button';
  const copyVideo=node('button','Copy video link');copyVideo.type='button';
  const videoStatus=node('p');videoStatus.setAttribute('role','status');
  copyBoth.onclick=async()=>{
   if(!current())return;
   try{await navigator.clipboard.writeText(field.value);if(current())videoStatus.textContent='Both links copied.';}
   catch{if(current()){field.focus();field.select();videoStatus.textContent='Copy both selected links.';}}
  };
  copyVideo.onclick=async()=>{
   if(!current())return;
   try{await navigator.clipboard.writeText(advertisementUrl);if(current())videoStatus.textContent='YouTube advertisement link copied.';}
   catch{if(current()){field.focus();field.setSelectionRange(0,advertisementUrl.length);videoStatus.textContent='Copy the selected video link.';}}
  };
  const watchVideo=anchor('Watch on YouTube',advertisementUrl);watchVideo.setAttribute('data-network','YouTube');
  videoActions.append(copyBoth,copyVideo,watchVideo);
  const actions=node('div');actions.className='invite-actions';
  function button(title,fn){const b=node('button',title);b.type='button';b.onclick=()=>{if(current())return fn();};actions.append(b);}
  button('Share & Earn $100',async()=>{
   if(!navigator.share){more.open=true;more.querySelector('summary').focus();return;}
   try{await navigator.share({title:'RentBoss1',text:linkText,url});}
   catch(e){if(current()&&e.name!=='AbortError')status.textContent='Choose another app or copy the link.';}
  });
  button('Copy referral link',async()=>{
   try{await navigator.clipboard.writeText(url);status.textContent='Referral link copied.';}
   catch{if(current()){field.focus();field.setSelectionRange(advertisementUrl.length+2,field.value.length);status.textContent='Copy the selected referral link.';}}
  });
  button('QR code',async()=>{
   try{
    const {default:QR}=await import('./invite-qr.js');
    if(!current())return;
    const q=new QR(0,0);q.addData(url);q.make();
    const canvas=node('canvas'),n=q.getModuleCount();
    canvas.width=canvas.height=(n+8)*10;
    canvas.setAttribute('aria-label','Scan to open your referral link');
    canvas.style.cssText='width:230px;max-width:100%;height:auto;display:block';
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#003d3d';
    for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))ctx.fillRect((c+4)*10,(r+4)*10,10,10);
    const save=node('a','Download QR code');save.download='RentBoss1-invite.png';save.href=canvas.toDataURL();
    const close=node('button','Close');close.type='button';close.onclick=()=>status.replaceChildren();
    status.replaceChildren(canvas,save,node('br'),close);
   }catch{if(current())status.textContent='QR code unavailable. Copy your link instead.';}
  });
  const {panel,more}=sharePanel(url,current,actions);
  const count=node('h3','Confirmed signups ('+data.signups.length+')');
  const results=node('ul');results.className='invite-list';
  const details=node('details');
  details.append(node('summary','Referral details · Total due to you: '+dollars(data.due_cents)));
  const wrap=node('div');wrap.className='rb-ref-table';wrap.tabIndex=0;
  const table=node('table');table.setAttribute('aria-label','Your referrals');
  const header=node('tr'),head=node('thead'),body=node('tbody');
  for(const title of ['Member','Account','Signup date','Status','Due to you']){
   const th=node('th',title);th.scope='col';header.append(th);
  }
  head.append(header);table.append(head,body);wrap.append(table);
  for(const item of data.signups){
   const entry=node('li'),date=node('time',item.date);
   date.dateTime=item.date;
   const reward=node('span',rewardMessage(item));
   reward.className='invite-reward'+(item.role==='tenant'&&!item.due_cents&&item.status!=='Reward paid'?' tenant-reward':'');
   const mark=node('span');mark.className='invite-mark';mark.setAttribute('aria-hidden','true');
   entry.append(node('strong',item.name||'Private member'),mark,reward,date);
   results.append(entry);
   const row=node('tr');
   for(const value of [item.name||'Private member',item.role==='landlord'?'Landlord':item.role==='tenant'?'Tenant':'—',item.date,item.status||'Confirmed',dollars(item.due_cents)])row.append(node('td',value));
   body.append(row);
  }
  status.textContent='';
  details.append(wrap);
  const footer=node('div');footer.className='invite-footer';
  const refresh=node('button','Refresh referrals');refresh.type='button';refresh.onclick=()=>{if(current())void loadPanel(root,client);};
  footer.append(refresh,details);
  root.replaceChildren(node('h3','YouTube advertisement and your personal referral link'),field,videoActions,videoStatus,panel,status,node('p','Share with contacts using your device’s share menu. For Instagram, YouTube, TikTok and Messenger, copy the invitation and paste it into your post or message.'),
   node('p','Tenants and landlords can refer others. Earn $100 when a referred tenant and their landlord both sign a lease on RentBoss1. Earn $100 when a referred landlord’s first paid RentBoss1 membership is verified. Each referral earns one reward. Signups, approvals and renewals alone earn $0. Previously earned rewards retain their original amount. When sharing your link, mention that you may earn a reward.'),
   count,node('p',data.signups.length?'First names appear only with permission. Dates are shown in UTC.':'New signups appear after email confirmation.'),results,footer);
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