import {db,$} from './config.js';
import {mountScreening} from './screening-connected.js';
const role=new URLSearchParams(location.search).get('role');
const validRole=['landlord','tenant'].includes(role);
const login='login.html'+(validRole?'?role='+role+'&view=screening':'');
let dispose,client,activeId;
function close(message){
 dispose?.();dispose=undefined;activeId=undefined;
 $('screening').hidden=true;
 $('notice').textContent=message;
 $('signIn').href=login;$('signIn').hidden=false;
 $('signOut').hidden=true;
}
try{
 if(!validRole)throw Error('Choose your assigned fictional role.');
 client=await db();
 const {data,error}=await client.auth.getUser();
 const user=data?.user,metadata=user?.app_metadata;
 if(error||!user||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(metadata?.rentboss_rt52_fixture||'')||metadata?.rentboss_rt52_role!==role)throw Error('Sign in with the assigned fictional account role.');
 activeId=user.id;
 $('heading').textContent=role==='landlord'?'Landlord background checks':'Tenant background checks';
 $('notice').textContent='Verified fictional '+role+' account.';
 $('signOut').hidden=false;$('screening').hidden=false;
 dispose=mountScreening(client,$('screening'),role);
 client.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'||!session||session.user?.id!==activeId)close('Test session ended. Sign in again.');
 });
 $('signOut').onclick=async()=>{close('Signing out…');try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;location.replace(login);}catch{close('Unable to sign out. Close this tab and retry.');}};
}catch(e){close(e.message||'Unable to verify fictional account.');}
