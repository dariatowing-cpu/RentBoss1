// Shared RentBoss1 navigation. Account roles must be verified by the existing
// server-backed access checks before dashboard navigation is displayed.
export const PORTAL_NAV = Object.freeze({
 landlord:{label:'Landlord',page:'landlord.html',tabs:[
  ['propertySection','My Properties'],['applicationSection','Tenant Applications'],
  ['messageSection','Live Messages'],['leaseSection','Leases'],['screeningSection','Background Checks'],
  ['paymentSection','Rent Payments'],['unpaidRentSection','Report Unpaid Rent'],['subscriptionSection','Subscription'],
  ['toolsSection','Tools'],['marketingSection','Marketing'],['cleanupSection','Manage & Delete Records'],['tenantSection','Tenants']]},
 tenant:{label:'Tenant',page:'tenant.html',tabs:[
  ['dashboard','Dashboard'],['referrals','My Referrals'],['application','Rental Application'],['messages','Live Messages'],
  ['messageHistory','Message History'],['leases','My Lease'],['screening','Background Checks'],
  ['payments','Pay Rent'],['maintenance','Maintenance'],['cleanup','Manage & Delete Records']]},
 admin:{label:'Administrator',page:'admin.html',tabs:[
  ['adminOverview','Dashboard'],['adminLandlords','Landlord Accounts'],['adminTenants','Tenant Accounts'],['adminProperties','Properties'],
  ['adminApplications','Tenant Applications'],['adminMessages','Messages'],['adminLeases','Leases'],
  ['adminScreenings','Background Checks'],['adminPayments','Payment Instructions'],
  ['adminSubscriptions','Subscriptions'],
  ['adminTools','Tools'],
  ['adminCleanup','Manage & Delete Records']]}
});
const roleKey='rb_verified_portal_role';
export function accountName(user,profile){
 return String(profile?.full_name||user?.user_metadata?.full_name||user?.email||'Signed-in account').trim().slice(0,200)||'Signed-in account';
}
export function portalSection(role,hash){
 const id=String(hash||'').replace(/^#/,'');
 const tabs=PORTAL_NAV[role]?.tabs||[];
 if(role==='tenant'&&/^lease-[0-9a-f-]{36}$/i.test(id))return 'leases';
 if(role==='landlord'&&id==='messagesSection')return 'messageSection';
 return tabs.some(t=>t[0]===id)?id:tabs[0]?.[0];
}
function remember(role){try{sessionStorage.setItem(roleKey,role)}catch{}}
function remembered(){try{return sessionStorage.getItem(roleKey)}catch{return null}}
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function link(label,href,cls){const a=node('a',label,cls);a.href=href;return a;}
function setHeight(root){
 document.documentElement.style.setProperty('--rb-portal-nav-height',root.hidden?'0px':root.getBoundingClientRect().height+'px');
}
export function createPortalNav(root,role,{onNavigate,onSignOut,fallbackHeader,refreshButton,localIds=true}={}){
 const initial=role;let active;
 root.className='rb-portal-nav';root.hidden=true;
 const inner=node('div',undefined,'rb-portal-inner'),top=node('div',undefined,'rb-portal-top'),account=node('div',undefined,'rb-portal-account');
 const brand=link('RentBoss1','index.html','rb-portal-brand'),identity=node('div',undefined,'rb-portal-identity');
 const name=node('strong','','rb-portal-name'),badge=node('span','','rb-portal-role');identity.append(name,badge);
 const invite=link('$100.00 For Referral','referrals.html','rb-portal-home');
 if(location.pathname.endsWith('/referrals.html'))invite.setAttribute('aria-current','page');
 account.append(brand,identity,invite);
 const actions=node('div',undefined,'rb-portal-actions'),roleSelect=node('select');
 roleSelect.setAttribute('aria-label','Active portal role');roleSelect.hidden=true;
 const home=link('Home','index.html','rb-portal-home'),signout=node('button','Sign out','rb-portal-signout');signout.type='button';
 if(/\/(index\.html)?$/.test(location.pathname))home.setAttribute('aria-current','page');
 signout.onclick=()=>onSignOut?.();
 actions.append(roleSelect,home);
 if(refreshButton){
  refreshButton.classList.add('rb-portal-refresh');
  refreshButton.setAttribute('aria-label','Refresh dashboard');
  refreshButton.textContent='Refresh';
  actions.append(refreshButton);
 }
 actions.append(signout);top.append(account,actions);
 const nav=node('nav',undefined,'rb-portal-tabs');inner.append(top,nav);root.replaceChildren(inner);
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{setHeight(root);revealActive();}).observe(root);
 let links=new Map(),topLinks=[];
 function setActive(id){
  active=id;
  for(const [key,a] of links){a.classList.toggle('active-tab',key===id);if(key===id)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
  revealActive();
 }
 function revealActive(){
  // Keep the selected item in sight on narrow, horizontally scrolling menus.
  const a=links.get(active);
  if(a&&nav.contains(a)&&!root.hidden&&nav.scrollWidth>nav.clientWidth){
   const rect=a.getBoundingClientRect(),container=nav.getBoundingClientRect();
   if(rect.left<container.left)nav.scrollLeft+=rect.left-container.left;
   else if(rect.right>container.right)nav.scrollLeft+=rect.right-container.right;
  }
 }
 function build(next){
  role=next;root.dataset.portalRole=next||'';links=new Map();nav.replaceChildren();
  for(const a of topLinks)a.remove();topLinks=[];
  const model=PORTAL_NAV[role];
  nav.hidden=!model;
  if(!model)return;
  nav.setAttribute('aria-label',model.label+' navigation');
  for(const [id,label] of model.tabs){
   const a=link(label,model.page+'#'+id,'rb-portal-tab');a.dataset.portalSection=id;
   if(localIds){a.id=role==='tenant'&&id==='messageHistory'?'messageHistoryTab':'tab-'+id;a.setAttribute('aria-controls',id);}
   if(onNavigate)a.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();onNavigate(id);};
   links.set(id,a);
   if(role==='landlord'&&['toolsSection','marketingSection','cleanupSection','tenantSection'].includes(id)){
    topLinks.push(a);
    if(id==='toolsSection')actions.insertBefore(a,home);else actions.append(a);
   }else nav.append(a);
  }
  setActive(active);
 }
 build(initial);
 function show({name:display,role:next=initial,roles,active:section,onRoleChange}={}){
  if(next!==role)build(next);
  name.textContent='Welcome, '+String(display||'Signed-in account');
  badge.textContent=PORTAL_NAV[next]?.label||'Account not approved';
  if(PORTAL_NAV[next])remember(next);
  if(roles?.length>1){
   roleSelect.replaceChildren(...roles.map(r=>{const o=node('option',PORTAL_NAV[r].label);o.value=r;return o;}));
   roleSelect.value=next;roleSelect.hidden=false;roleSelect.onchange=()=>onRoleChange?.(roleSelect.value);
  }else{roleSelect.hidden=true;roleSelect.replaceChildren();roleSelect.onchange=null;}
  signout.disabled=false;
  root.hidden=false;
  if(fallbackHeader)fallbackHeader.hidden=true;
  setActive(section??active);
  setHeight(root);
 }
 function hide(){
  root.hidden=true;name.textContent='';badge.textContent='';roleSelect.hidden=true;roleSelect.replaceChildren();roleSelect.onchange=null;
  if(fallbackHeader)fallbackHeader.hidden=false;
  setHeight(root);
 }
 return {show,hide,setActive,signout,links:()=>links};
}
// Used only on non-dashboard pages. Metadata is suitable for the display name,
// never for authorization. All visible role choices require a server check.
export async function verifyPortalRoles(client,user){
 if(!user?.id)return {roles:[],profile:null};
 const check=async fn=>{try{const r=await fn();return r.error?null:r.data;}catch{return null;}};
 const [admin,profile,tenant]=await Promise.all([
  check(()=>client.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle()),
  check(()=>client.from('landlords').select('full_name,status').eq('id',user.id).maybeSingle()),
  check(()=>client.rpc('rb_tenant_status'))
 ]);
 const roles=[];
 if(admin?.user_id===user.id)roles.push('admin');
 if(profile?.status==='approved')roles.push('landlord');
 if(tenant==='approved')roles.push('tenant');
 return {roles,profile:profile?.status==='approved'?profile:null};
}
export async function mountPublicPortalNav(root,client,{refreshButton,activeByRole}={}){
 let owner,version=0;
 const bar=createPortalNav(root,null,{localIds:false,refreshButton,onSignOut:async()=>{
  const current=++version;bar.hide();owner=undefined;
  try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;location.replace('index.html');}
  catch{if(current===version)void refresh();}
 }});
 async function refresh(){
  const current=++version;bar.hide();
  try{
   const {data,error}=await client.auth.getUser();
   if(current!==version||error||!data?.user){if(current===version)owner=undefined;return;}
   const user=data.user;owner=user.id;
   const {roles,profile}=await verifyPortalRoles(client,user);
   if(current!==version||owner!==user.id)return;
   const render=role=>bar.show({name:accountName(user,role==='landlord'?profile:null),role,roles,active:activeByRole?.[role],onRoleChange:r=>{if(roles.includes(r))render(r);}});
   render(roles.includes(remembered())?remembered():roles[0]||null);
  }catch{if(current===version){owner=undefined;bar.hide();}}
 }
 client.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'||!session||session.user?.id!==owner){++version;bar.hide();owner=undefined;}
  if(event!=='SIGNED_OUT')setTimeout(refresh,0);
 });
 window.addEventListener('focus',refresh);
 window.addEventListener('pagehide',()=>{++version;owner=undefined;bar.hide();});
 window.addEventListener('pageshow',e=>{if(e.persisted)void refresh();});
 await refresh();
 return bar;
}
