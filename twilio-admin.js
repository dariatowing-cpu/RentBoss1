// Administrator-only control panel: credentials are set on the server, never here.
const node=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const panels=new WeakMap();
export function clearTwilioAdmin(root){panels.delete(root);root.replaceChildren();}
export function mountTwilioAdmin(root,client,{canAct=()=>false}={}){
 if(panels.has(root))return;
 const mark={};panels.set(root,mark);
 const current=()=>panels.get(root)===mark&&root.isConnected&&canAct();
 const status=node('p','Checking configuration…');status.setAttribute('role','status');
 const result=node('p');result.setAttribute('role','status');
 const row=node('div');row.className='invite-actions';
 const check=node('button','Check Twilio connection'),simulate=node('button','Run SMS simulation'),test=node('button','Send administrator test SMS');
 for(const b of [check,simulate,test])b.type='button';
 check.disabled=simulate.disabled=test.disabled=true;
 const note=node('p','Live tenant and landlord SMS remains disabled. Existing manual payment reminders are unchanged.');
 root.replaceChildren(node('h3','Twilio SMS'),status,row,result,note);row.append(check,simulate,test);
 const secrets=node('a','Manage Supabase Edge Function secrets');
 secrets.href='https://supabase.com/dashboard/project/vuhavhknmgyiyqfakfyj/functions/secrets';secrets.target='_blank';secrets.rel='noopener noreferrer';
 root.append(secrets);
 let busy=false,configured=false,enabled=false,dest=null;
 async function call(operation,confirm=false){
  if(!current())return null;
  const {data,error}=await client.auth.getSession();
  if(error||!data?.session?.access_token||!current())throw Error();
  const r=await client.functions.invoke('rentboss-sms',{body:{operation,...(confirm?{confirm:true}:{})},headers:{Authorization:'Bearer '+data.session.access_token}});
  if(r.error||!r.data)throw Error();
  return r.data;
 }
 function setButtons(){
  check.disabled=busy||!configured;simulate.disabled=busy;test.disabled=busy||!enabled;
 }
 function showStatus(d){
  configured=d.configured===true;enabled=d.testEnabled===true;dest=d.testDestination||null;
  status.textContent=configured?'Credentials configured · Sender '+d.sender+(enabled?' · administrator test destination ending '+dest:' · real test sending disabled'):'Waiting for secure Twilio credentials in Supabase.';
 }
 async function run(operation){
  if(busy||!current())return;
  if(operation==='test'&&(!enabled||!confirm('Send one real SMS to the configured administrator-owned verified phone ending '+dest+'? Trial credit or a charge may apply. No tenant will be contacted.')))return;
  busy=true;setButtons();result.textContent='';
  try{
   const d=await call(operation,operation==='test');if(!d||!current())return;
   if('configured' in d)showStatus(d);
   if(operation==='check'){
    result.textContent=d.connected?(d.smsCapable?'Twilio authenticated and the sender belongs to your account. SMS capability is present; toll-free approval and real delivery are not verified.':'Sender found, but SMS capability was not confirmed.'):d.result==='credentials_rejected'?'Twilio rejected the credentials. Check the account and API key.':d.result==='number_not_found'?'The sender number was not found in this Twilio account.':'Connection could not be verified.';
   }else if(operation==='simulate'){
    result.textContent=d.simulated?'Simulation passed. No SMS was sent, no provider was contacted and no charge occurred.':'Simulation unavailable.';
   }else if(operation==='test'){
    result.textContent=d.result==='accepted'?'Twilio accepted the administrator test. Provider status: '+(d.providerStatus||'unknown')+'. Check delivery in Twilio.':d.result==='rejected'?'Provider rejected the request'+(d.code?' (code '+d.code+')':'')+'. Do not retry automatically.':d.result==='unknown'?'Outcome unknown. Check Twilio logs before further testing.':'Test not sent; connection or SMS capability was not verified.';
    if(d.logged===false)result.textContent+=' Test log update could not be confirmed; check provider logs.';
   }
  }catch{
   if(current())result.textContent='The operation could not be verified. A real test may have reached Twilio; check Twilio logs before retrying. Only one administrator test attempt is allowed per UTC day.';
  }finally{busy=false;if(current())setButtons();}
 }
 check.onclick=()=>run('check');simulate.onclick=()=>run('simulate');test.onclick=()=>run('test');
 busy=true;
 void call('status').then(d=>{if(d&&current())showStatus(d);}).catch(()=>{if(current())status.textContent='Twilio configuration status unavailable. Refresh the dashboard to retry.';}).finally(()=>{busy=false;if(current())setButtons();});
}
