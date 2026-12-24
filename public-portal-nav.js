// Keep public content available even if authentication is unavailable.
import {db} from './config.js';
import {mountPublicPortalNav} from './portal-nav.js?v=tools2';
const root=document.createElement('div');
root.id='rbPortalNav';root.hidden=true;
document.body.prepend(root);
try{await mountPublicPortalNav(root,await db());}catch{root.hidden=true;}
