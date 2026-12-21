const $=id=>document.getElementById(id)
const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text||'';return n}
const fields={
 stripe:['Stripe','Stripe Payment Link','https://buy.stripe.com/…'],
 ach:['Bank ACH via Stripe','Stripe Payment Link with US bank payments enabled','https://buy.stripe.com/…'],
 venmo:['Venmo','Business username','@business-name'],
 zelle:['Zelle','Enrolled business email or US mobile number','payments@example.com'],
 paypal:['PayPal','PayPal.Me link','https://paypal.me/yourbusiness']
}
const bank=k=>k==='stripe'||k==='ach'
const privateCode=/(?:sk_|rk_|whsec_|sb_secret_|_secret_|bearer\s|-----BEGIN)/i
function validButton(pk,id){
 return /^pk_(live|test)_[A-Za-z0-9]{12,200}$/.test(pk)&&/^buy_btn_[A-Za-z0-9]{6,100}$/.test(id)&&!privateCode.test(pk+id)
}
function validTarget(k,v){
 if(privateCode.test(v))return false
 if(bank(k))return /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9_-]{6,180}$/.test(v)
 if(k==='paypal')return /^https:\/\/(?:www\.)?paypal\.me\/[A-Za-z0-9_-]{2,40}\/?$/i.test(v)
 if(k==='venmo')return /^@?[A-Za-z0-9_-]{3,30}$/.test(v)
 return k==='zelle'&&(/^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(v)||/^(?:\+?1)?\d{10}$/.test(v.replace(/[ ().-]/g,'')))
}
export function setup(){
 const method=$('paymentMethod'),panel=$('providerFields'),notes=$('paymentInstructions')
 function draw(){
  panel.replaceChildren()
  const k=method.value
  notes.required=!fields[k]
  if(!fields[k])return
  function input(id,label,hint){
   const l=make('label',label),i=make('input')
   Object.assign(i,{id,placeholder:hint,autocomplete:'off',spellcheck:false,maxLength:220})
   i.setAttribute('autocapitalize','none');l.append(i);panel.append(l)
  }
  input('payTarget',fields[k][1],fields[k][2])
  if(bank(k)){
   panel.append(make('p','Use a Payment Link, a Buy Button, or both for the same payment. For ACH, enable US bank accounts in Stripe.'))
   input('payKey','Stripe publishable API key only','pk_live_… or pk_test_…')
   input('payButton','Stripe Buy Button ID','buy_btn_…')
   const a=make('a','Get your Buy Button details in Stripe')
   a.href='https://dashboard.stripe.com/payment-links';a.target='_blank';a.rel='noopener noreferrer';panel.append(a)
   panel.append(make('p','Open your Payment Link → Buy button. Copy the publishable-key and buy-button-id values only. Never paste secret keys or HTML.'))
  }
 }
 method.addEventListener('change',draw)
 $('paymentForm').addEventListener('reset',()=>queueMicrotask(draw))
 draw()
}
export function record(){
 const read=id=>$(id)?.value.trim()||''
 const k=read('paymentMethod'),v=read('payTarget'),pk=read('payKey'),id=read('payButton'),notes=read('paymentInstructions')
 if(privateCode.test([v,pk,id,notes].join(' '))||/pk_|buy_btn_|<script/i.test(notes))throw Error('Remove private credentials and code from payment instructions.')
 if(!fields[k])return {method:k,instructions:notes}
 if((pk||id)&&(!bank(k)||!validButton(pk,id)))throw Error('Enter both the publishable key and Buy Button ID from Stripe, or clear both and use a Payment Link.')
 if((v||!pk)&&!validTarget(k,v))throw Error('Check the '+fields[k][1]+' and try again.')
 if(pk&&v&&pk.startsWith('pk_test_')!==v.includes('/test_'))throw Error('Use the same Stripe mode for both fields.')
 const lines=['Pay via '+fields[k][0]]
 if(v)lines.push('Destination: '+v)
 if(pk)lines.push('Stripe button: '+id+' '+pk)
 if(notes)lines.push('Note: '+notes.replace(/\s+/g,' '))
 return {method:k==='paypal'?'other':k,instructions:lines.join('\n')}
}
export function display(root,r,owner=false){
 const lines=String(r.instructions||'').split('\n')
 const k=r.method==='other'&&lines[0]==='Pay via PayPal'?'paypal':r.method
 if(!fields[k]||lines[0]!=='Pay via '+fields[k][0]||privateCode.test(r.instructions))return false
 const v=lines.find(x=>x.startsWith('Destination: '))?.slice(13)||''
 const [,id,pk]=lines.find(x=>x.startsWith('Stripe button: '))?.match(/^Stripe button: (\S+) (\S+)$/)||[]
 const button=bank(k)&&validButton(pk||'',id||'')
 if(!validTarget(k,v)&&!button)return false
 const test=pk?.startsWith('pk_test_')||v.includes('/test_')
 root.append(make('h3',fields[k][0]+(test?' · TEST ONLY':'')))
 if(!owner&&test){root.append(make('p','Test setup only. Contact your landlord.'));return true}
 const note=lines.find(x=>x.startsWith('Note: '))
 if(note)root.append(make('p',note))
 if(validTarget(k,v)){
  root.append(make('p',v))
  const target=k==='venmo'?'https://venmo.com/u/'+v.replace(/^@/,''):k==='zelle'?'':v
  if(target){
   const a=make('a','Open '+fields[k][0]);a.href=target;a.target='_blank';a.rel='noopener noreferrer';root.append(a)
  }
  if(owner){
   const body=encodeURIComponent([lines[0],target||v,note].filter(Boolean).join('\n'))
   const mail=make('a','Email instructions'),sms=make('a','Text instructions')
   mail.href='mailto:?subject=Rent%20payment&body='+body
   sms.href='sms:'+(/iPhone|iPad|iPod/.test(navigator.userAgent)?'&':'?')+'body='+body
   root.append(make('p'),mail,' · ',sms)
  }
 }
 if(button){
  root.append(make('p','Stripe publishable key ending in '+pk.slice(-4)))
  const b=make('button',owner?'Preview Stripe button':'Show Stripe checkout');b.type='button'
  b.onclick=()=>{
   const frame=make('iframe')
   frame.title='Stripe checkout';frame.style.cssText='width:100%;height:420px;border:0'
   frame.setAttribute('sandbox','allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation')
   frame.srcdoc='<script async src="https://js.stripe.com/v3/buy-button.js"></script><stripe-buy-button buy-button-id="'+id+'" publishable-key="'+pk+'"></stripe-buy-button>'
   b.replaceWith(frame)
  }
  root.append(b)
 }
 return true
}
export async function tenant(client,host){
 try{
  const {data:{user}}=await client.auth.getUser()
  if(!user)throw Error()
  const {data:leases,error}=await client.from('lease_drafts').select('property_id,landlord_id,tenant_signed_at,landlord_signed_at,status,lease_start,lease_end').eq('tenant_id',user.id)
  if(error)throw error
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date())
  const seen=new Set()
  for(const l of leases){
   if(!l.tenant_signed_at||!l.landlord_signed_at||!['completed','signed','fully_signed','executed'].includes(l.status)||l.lease_start&&l.lease_start>day||l.lease_end&&l.lease_end<day||seen.has(l.property_id))continue
   const {data,error}=await client.from('payment_settings').select('method,instructions').eq('property_id',l.property_id).eq('landlord_id',l.landlord_id)
   if(error)throw error
   seen.add(l.property_id)
   for(const r of data){
    const box=make('div')
    box.append(make('p','Lease starting '+(l.lease_start||'—')+' · Property …'+String(l.property_id).slice(-4)))
    if(display(box,r))host.append(box)
   }
  }
 }catch{host.replaceChildren()}
 if(!host.childElementCount)host.append(make('p','No accessible payment links. Ask your landlord for a direct payment link.'))
 else host.prepend(make('p','Confirm the landlord, amount and payment schedule before paying. Check for an existing AutoPay agreement first.'))
}