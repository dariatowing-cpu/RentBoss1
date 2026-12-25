// Keep public content available even if authentication is unavailable.
import {db} from './config.js';
import {mountPublicPortalNav} from './portal-nav.js?v=referral100';
const root=document.createElement('div');
root.id='rbPortalNav';root.hidden=true;
document.body.prepend(root);
const options={};
if(document.body.dataset.portalPage==='screening'){
  const refreshButton=document.createElement('button');
  refreshButton.type='button';
  refreshButton.onclick=()=>location.reload();
  options.refreshButton=refreshButton;
  options.activeByRole={landlord:'screeningSection',tenant:'screening',admin:'adminScreenings'};
}
try{await mountPublicPortalNav(root,await db(),options);}catch{root.hidden=true;}
