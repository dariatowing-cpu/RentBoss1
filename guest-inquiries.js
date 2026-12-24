import { inlineDeletion } from './record-cleanup.js?v=delete-all2';
// No account or rental application is required for a guest inquiry.
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node;};
export function propertyCode(id){return String(id||'').replace(/\D/g,'').slice(-4).padStart(4,'0');}
export function propertyInfo(p){
  if(!p)return '';
  const address=[p.address,p.unit_number?'Unit '+p.unit_number:'',p.city,p.state].filter(Boolean).join(', ');
  return [p.property_name,address,p.description, p.id?'Property #'+propertyCode(p.id):''].filter(Boolean).join(' · ');
}
function currency(amount){
  return amount==null?'':Number(amount).toLocaleString('en-US',{style:'currency',currency:'USD'})+' / month';
}
export function setupGuestForm(client,p){
  const form=document.getElementById('guestInquiryForm');
  const note=document.getElementById('guestInquiryStatus');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=form.querySelector('button[type=submit]');
    if(button.disabled)return;
    const name=form.elements.guest_name.value.trim(),email=form.elements.guest_email.value.trim(),message=form.elements.message.value.trim();
    if(!name||!email||!message){note.textContent='Enter your name, email and message.';return;}
    if(form.elements.website.value){note.textContent='Unable to submit this inquiry.';return;}
    button.disabled=true;note.textContent='Sending your inquiry...';
    try{
      const {error}=await client.from('rb_guest_inquiries').insert({property_id:p.id,guest_name:name,guest_email:email,message});
      if(error){
        if(['PGRST205','42P01','42501'].includes(error.code))throw new Error('Messaging is not available yet. Please try again later.');
        if(error.code==='P0001')throw new Error(error.message);
        throw new Error('Message could not be sent. Please check your details and try again.');
      }
      form.reset();note.textContent='Your message was sent to the landlord. They can reply to the email address you provided.';
    }catch(e){note.textContent=e.message||'Message could not be sent.';}
    finally{button.disabled=false;}
  });
}
export async function landlordGuestInbox(client,root,ownerId,properties=[],canAct=()=>root.isConnected){
  root.replaceChildren();
  const filters=el('div',null,'grid'),label=el('label','Property'),select=el('select');
  select.append(new Option('All properties',''));
  const status=el('p');status.setAttribute('role','status');
  const results=el('div'), refresh=el('button','Refresh messages','secondary'),more=el('button','Load more','secondary');
  refresh.type=more.type='button';more.hidden=true;label.append(select);filters.append(label);
  const deletionRoot=el('div');root.append(filters,deletionRoot,refresh,status,results,more);
  let page=0,busy=false;
  const deletion=inlineDeletion(client,deletionRoot,'guest_messages',{label:'guest messages',canAct:()=>!busy&&canAct(),refresh:async n=>{await load(true,true);status.textContent='Permanently deleted '+n+' guest message(s). '+status.textContent;}});
  const known=new Map();
  for(const p of properties){known.set(p.id,true);select.append(new Option(p.property_name+' #'+propertyCode(p.id),p.id));}
  function card(row){
    const c=el('article',null,'item');
    c.append(el('h3',row.guest_name),el('p',row.guest_email+' (unverified guest email)'),el('small',new Date(row.created_at).toLocaleString()));
    c.append(el('h4',[row.property_name,'Property #'+propertyCode(row.property_id)].filter(Boolean).join(' · ')),
      el('p',[row.property_address,currency(row.monthly_rent)].filter(Boolean).join(' · ')));
    if(row.property_description)c.append(el('p',row.property_description,'rb-pre'));
    c.append(el('h4','Message'),el('p',row.message,'rb-pre inquiry-body'));
    if(/^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(row.guest_email)){
      const a=el('a','Reply by email');
      const name=row.guest_name.replace(/[\r\n]+/g,' ').trim();
      const quote=row.message.split(/\r\n?|\n/).map(line=>'> '+line).join('\n');
      const gmail=new URL('https://mail.google.com/mail/');
      gmail.search=new URLSearchParams({
        view:'cm',fs:'1',to:row.guest_email,
        su:'Re: RentBoss1 rental inquiry — '+row.property_name+' #'+propertyCode(row.property_id),
        body:'Hello '+name+',\n\n\n\n'+name+' wrote:\n'+quote
      }).toString();
      a.href=gmail.href;
      a.target='_blank';
      a.rel='noopener noreferrer';
      a.title='Open a reply in Gmail with the original message';
      c.append(a);
    }
    return c;
  }
  async function load(reset,fromDeletion=false){
    if(busy||(!fromDeletion&&deletion.isBusy()))return;
    busy=true;deletion.sync();refresh.disabled=more.disabled=select.disabled=true;status.textContent='Loading messages...';
    if(reset){page=0;results.replaceChildren();deletion.reset();}
    try{
      let query=client.from('rb_guest_inquiries').select('id,property_id,property_name,property_address,property_description,monthly_rent,guest_name,guest_email,message,created_at').eq('landlord_id',ownerId).order('created_at',{ascending:false}).order('id',{ascending:false});
      if(select.value)query=query.eq('property_id',select.value);
      const pageSize=40;
      const {data,error}=await query.range(page*pageSize,page*pageSize+pageSize-1);
      if(error)throw error;
      for(const row of data||[]){
        if(!known.has(row.property_id)){known.set(row.property_id,true);select.append(new Option(row.property_name+' #'+propertyCode(row.property_id),row.property_id));}
        const messageCard=card(row);results.append(messageCard);deletion.attach(messageCard,row.id,'Select message');
      }
      page++;
      status.textContent=results.children.length?results.children.length+' message(s) shown.':'No property inquiries yet.';
      more.hidden=(data||[]).length<pageSize;
      await deletion.loadEligibility();
    }catch(e){status.textContent=['PGRST205','42P01','42501'].includes(e.code)?'Guest messaging is not installed yet. Ask the administrator to run the guest-inquiries SQL.':'Could not load messages. Please try again.';more.hidden=true;}
    finally{busy=false;refresh.disabled=more.disabled=select.disabled=false;deletion.sync();}
  }
  refresh.onclick=()=>load(true);select.onchange=()=>load(true);more.onclick=()=>load(false);
  await load(true);
}

