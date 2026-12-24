import assert from 'node:assert/strict';

const {propertyCode,propertyInfo,setupGuestForm,landlordGuestInbox}=await import('../guest-inquiries.js');
class E {
 constructor(tag){this.tagName=tag;this.children=[];this.value='';this.textContent='';this.hidden=false;this.disabled=false}
 append(...items){this.children.push(...items)}
 prepend(...items){this.children.unshift(...items)}
 replaceChildren(){this.children=[]}
 setAttribute(){}
 addEventListener(_,f){this.submit=f}
}
globalThis.Option=class extends E{constructor(label,value){super('option');this.textContent=label;this.value=value}};
const button=new E('button'),note=new E('p'),form=new E('form');
form.elements={guest_name:{value:' Jordan '},guest_email:{value:'jordan@example.com'},message:{value:'Hi there'},website:{value:''}};
form.querySelector=()=>button;form.reset=()=>{form.resetDone=true};
globalThis.document={createElement:t=>new E(t),getElementById:id=>id==='guestInquiryForm'?form:note};
const p={id:'11111111-2222-3333-4444-55555555abcd',property_name:'Studio',address:'Example Road',unit_number:'2',city:'Example City',state:'NY',description:'Furnished'};
assert.equal(propertyCode(p.id),'5555');assert.match(propertyInfo(p),/Furnished.*#5555/);
let inserted,fail=false;
setupGuestForm({from:table=>({insert:async row=>{inserted={table,row};return {error:fail?{code:'PGRST205'}:null}}})},p);
await form.submit({preventDefault(){}});
assert.deepEqual(inserted,{table:'rb_guest_inquiries',row:{property_id:p.id,guest_name:'Jordan',guest_email:'jordan@example.com',message:'Hi there'}});
assert.match(note.textContent,/was sent/);assert.equal(form.resetDone,true);assert.equal(button.disabled,false);
fail=true;form.resetDone=false;await form.submit({preventDefault(){}});assert.match(note.textContent,/not available/);assert.equal(form.resetDone,false);
let filter=[];const row={id:'m1',property_id:p.id,property_name:p.property_name,property_address:p.address,property_description:p.description,monthly_rent:1250,guest_name:'Jordan',guest_email:'jordan@example.com',message:'<img onerror=alert(1)>',created_at:'2026-12-17T20:00:00Z'};
const second={...row,id:'m2',guest_name:'Ana',guest_email:'ana+rent@example.com',
 message:'Phone: 555-0100\r\n\r\nIs it available? A&B + 50% #1 &bcc=other@example.com'};
const invalid={...row,id:'m3',guest_email:'a@example.com,b@example.com'};
const q={select(){return this},eq(...a){filter.push(a);return this},order(){return this},async range(){return {data:[row,second,invalid],error:null}}};
const root=new E('div');await landlordGuestInbox({from(table){assert.equal(table,'rb_guest_inquiries');return q}},root,'owner1');
assert.deepEqual(filter,[['landlord_id','owner1']]);
const walk=(e)=>[e,...e.children.filter(x=>x instanceof E).flatMap(walk)];
assert(walk(root).some(e=>e.textContent==='Studio · Property #5555'));
assert(walk(root).some(e=>e.textContent==='<img onerror=alert(1)>'&&e.tagName==='p'));
const replies=walk(root).filter(e=>e.textContent==='Reply by email');
assert.equal(replies.length,2);
for(const [i,link] of replies.entries()){
 const source=[row,second][i];
 const url=new URL(link.href);
 assert.equal(url.origin+url.pathname,'https://mail.google.com/mail/');
 assert.equal(link.target,'_blank');
 assert.equal(link.rel,'noopener noreferrer');
 assert.deepEqual(Object.fromEntries(url.searchParams),{
   view:'cm',fs:'1',to:source.guest_email,su:'Re: RentBoss1 rental inquiry — Studio #5555',
   body:i===0?'Hello Jordan,\n\n\n\nJordan wrote:\n> <img onerror=alert(1)>':
    'Hello Ana,\n\n\n\nAna wrote:\n> Phone: 555-0100\n> \n> Is it available? A&B + 50% #1 &bcc=other@example.com'
 });
}
console.log('PASS: guest submission, failure state, property ID display, owner filter, property snapshot rendering and email reply');

