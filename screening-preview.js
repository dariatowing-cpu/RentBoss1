import { mountScreening } from './screening.js?v=rt5';
const $=id=>document.getElementById(id);
let role='landlord',phase='new',payer='landlord',close;
const suggested=()=>({new:'landlord',invited:'tenant',accepted:payer,checkout:payer,paid:'tenant',processing:'landlord',completed:'landlord'})[phase];
const guidance={
 new:['1 of 6 · Choose the payer','As landlord, confirm the sample request and select Request tenant consent.'],
 invited:['2 of 6 · Review the request','Switch to Tenant. Read the sample disclosure, then accept or decline.'],
 accepted:['3 of 6 · Simulate checkout','Use the selected payer’s view and press the payment button. This demo never opens Stripe.'],
 checkout:['4 of 6 · Confirm payment','Press Verify payment to simulate a successful Stripe response.'],
 paid:['5 of 6 · Authorize the check','Use the Tenant view to confirm submission with the fictional details.'],
 processing:['6 of 6 · Check progress','Select Check provider status to simulate completion.'],
 completed:['Screening complete','Switch to Landlord to view report status. No rental decision was made.'],
 declined:['Request declined','No payment or order was created. Select Start over to try again.']
};
function refresh(){
 const target=suggested();
 $('step').textContent=guidance[phase][0];$('tip').textContent=guidance[phase][1];
 $('next').hidden=!target||role===target;
 $('next').textContent=target==='tenant'?'Switch to Tenant →':'Switch to Landlord →';
 for(const id of ['landlord','tenant'])$(id).setAttribute('aria-pressed',String(role===id));
}
const mock={functions:{async invoke(_, {body:b}){
 const ny=$('scenario').value==='NY';
 if(b.action==='list'){
   refresh();
   return {data:{label:'Example screening package',mode:'staging',fields:['v4'],disclosure:'Sample disclosure only. This demonstration uses fictional information and does not run a background check.',
     entries:phase==='new'&&role==='tenant'?[]:[{ref:'demo',terms:'demo',person:role==='tenant'?'Avery Sample':'Alex Example',
       property:ny?'10 Sample Lane, Example, NY':'22 Example Road, Sample City',state:ny?'NY':'',allowTenant:!ny,phase,
       payer,checkoutOwner:payer===role,canVerify:phase==='checkout',paid:['paid','processing','completed'].includes(phase)}]}};
 }
 if(b.action==='invite')payer=b.payer;
 if(b.action==='report')return {data:{report:{count:1,service:'Sample report',status:'Completed',text:'Fictional report for Alex Example. No bureau was contacted.'}}};
 phase=({invite:'invited',consent:'accepted',decline:'declined',checkout:'checkout',verify:'paid',submit:'processing',refresh:'completed'})[b.action]||phase;
 return {data:{}};
}}};
new MutationObserver(()=>{
 for(const [key,value] of Object.entries({phone:'5555550115',zip:'11795',firstname:'Alex',lastname:'Example',middlename:'',dob:'2000-01-01',streetNumber:'12',streetName:'Example',suite:'',city:'Sample City',state:'NY',ssn:''})){
   const field=$('panel').querySelector('input[name="'+key+'"]');
   if(field){field.value=value;field.readOnly=true}
 }
 const noSSN=$('panel').querySelector('[name=noSSN]');
 if(noSSN){
   noSSN.checked=true;
   noSSN.onclick=e=>e.preventDefault();
   noSSN.dispatchEvent(new Event('change'));
   $('panel').querySelector('[name=streetType]').value='St';
 }
}).observe($('panel'),{childList:true,subtree:true});
function show(id){close?.();role=id;refresh();close=mountScreening(mock,$('panel'),role)}
$('scenario').onchange=$('reset').onclick=()=>{phase='new';payer='landlord';show('landlord')};
$('next').onclick=()=>show(suggested());
for(const id of ['landlord','tenant'])$(id).onclick=()=>show(id);
show('landlord');
