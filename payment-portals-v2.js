const monthly='Stripe monthly rent'
const $=id=>document.getElementById(id)
const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text||'';return n}
const fields={
 subscription:[monthly,'Monthly Stripe subscription link','https://buy.stripe.com/…'],
 stripe:['Stripe','Stripe Payment Link','https://buy.stripe.com/…'],
 ach:['Bank ACH via Stripe','Stripe Payment Link with US bank payments enabled','https://buy.stripe.com/…'],
 venmo:['Venmo','Business username','@business-name'],
 zelle:['Zelle','Enrolled business email or US mobile number','payments@example.com'],
 paypal:['PayPal','PayPal.Me link','https://paypal.me/yourbusiness']
}
const validPortal=v=>/^https:\/\/billing\.stripe\.com\/p\/login\/[a-zA-Z0-9_-]{6,180}$/.test(v)&&!privateCode.test(v)
const validAmount=v=>/^\d{1,6}(\.\d{1,2})?$/.test(v)&&Number(v)>0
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
  if(k==='subscription'){
   const help=make('a','Create a Stripe Payment Link')
   help.href='https://dashboard.stripe.com/payment-links/create';help.target='_blank';help.rel='noopener noreferrer'
   panel.append(help,make('p','Select a recurring monthly USD price for the full rent, fixed quantity one. Enable US bank accounts in Stripe for ACH. Check the first payment date and enable duplicate subscription prevention in Stripe.'))
   input('monthlyAmount','Monthly rent in USD (must match Stripe)','1500.00')
   input('managePortal','Optional Stripe customer portal login for cancellation','https://billing.stripe.com/p/login/…')
   const check=make('input'),label=make('label')
   check.id='monthlyConfirm';check.type='checkbox';check.style.width='auto'
   label.append(check,' I verified the recipient, monthly price and billing terms in Stripe. Removing this link or ending the lease does not cancel a subscription.')
   panel.append(label)
  }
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
 if(k==='subscription'){
  const amount=read('monthlyAmount'),portal=read('managePortal')
  if(!validTarget('stripe',v)||!validAmount(amount)||portal&&!validPortal(portal))throw Error('Check the monthly Stripe link, USD amount and optional portal login.')
  if(!$('monthlyConfirm').checked)throw Error('Confirm monthly billing in Stripe before saving.')
  return {method:'stripe',instructions:[monthly,v,Number(amount).toFixed(2),portal,notes.replace(/\s+/g,' ')].join('\n').trimEnd()}
 }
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
export function display(root,r,owner=false,lease=null){
 const lines=String(r.instructions||'').split('\n')
 if(r.method==='stripe'&&lines[0]===monthly){
  const [,url,amount,portal,note]=lines
  if(!validTarget('stripe',url)||!validAmount(amount)||portal&&!validPortal(portal)||privateCode.test(r.instructions))return false
  const test=url.includes('/test_')
  if(!owner&&test)return false
  root.append(make('h3','Monthly AutoPay · $'+amount+' USD'+(test?' · TEST ONLY':'')))
  if(note)root.append(make('p',note))
  const link=(title,href)=>{
   const a=make('a',title);a.href=href;a.target='_blank';a.rel='noopener noreferrer'
   a.style.cssText='display:inline-block;background:#105342;color:white;padding:12px 16px;border-radius:8px;font-weight:bold;margin:6px 0'
   root.append(a)
   return a
  }
  if(owner){
   root.append(make('p','Stripe controls withdrawals. Cancel existing subscriptions separately in Stripe at move-out.'))
   link('Preview monthly checkout',url)
   if(!test){
    const body=encodeURIComponent('Optional monthly rent subscription · $'+amount+' USD. Check your first charge date and amount. Skip if AutoPay is active. Charges continue until canceled. '+url+(portal?' Manage: '+portal:' Contact your landlord to cancel.'))
    root.append(make('br'));link('Email invitation','mailto:?subject=Monthly%20rent&body='+body);root.append(' ');link('Text invitation','sms:'+(/iPhone|iPad|iPod/.test(navigator.userAgent)?'&':'?')+'body='+body)
   }
  }else if(!lease||Number(lease.monthly_rent)!==Number(amount)){
   root.append(make('p','Monthly rent could not be matched to your lease. Contact your landlord before paying.'))
  }else{
   root.append(make('p','Stripe may charge you today and every month until canceled, even after move-out. Confirm the payee, amount and billing date in Stripe. Skip if you already paid or have AutoPay.'))
   const a=link('Subscribe · $'+amount+' / month',url)
   a.onclick=e=>{if(!confirm('Continue to Stripe for recurring rent? Only complete checkout if the terms match your lease and you have no existing AutoPay.'))e.preventDefault()}
  }
  root.append(make('br'))
  if(portal)link('Manage subscription',portal)
  else root.append(make('p','Contact your landlord to cancel in Stripe.'))
  return true
 }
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
  const {data:leases,error}=await client.from('lease_drafts').select('property_id,landlord_id,tenant_signed_at,landlord_signed_at,status,lease_start,lease_end,monthly_rent').eq('tenant_id',user.id)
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
    if(display(box,r,false,l))host.append(box)
   }
  }
 }catch{host.replaceChildren()}
 if(!host.childElementCount)host.append(make('p','No accessible payment links. Ask your landlord for a direct payment link.'))
 else host.prepend(make('p','Confirm the landlord, amount and payment schedule before paying. Check for an existing AutoPay agreement first.'))
}
export async function testReceipts(client,root,owner){
 const {data,error}=await client.from('rb_stripe_test_payments')
  .select('payment_intent_id,amount_cents,currency,paid_at,lease_id')
  .eq('tenant_id',owner).order('paid_at',{ascending:false}).limit(50)
 if(error||!data?.length||!root.isConnected)return
 const panel=make('details')
 panel.append(make('summary','Stripe test receipts (up to 50 recent records)'),make('p','Sandbox only. These do not prove payment of rent.'))
 for(const row of data){
  const n=Number(row.amount_cents),date=new Date(row.paid_at)
  if(!row.paid_at||!Number.isFinite(date.getTime())||!Number.isSafeInteger(n)||n<=0||String(row.currency).toLowerCase()!=='usd')continue
  const amount=(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
  const button=make('button','Download TEST receipt · '+date.toLocaleDateString()+' · '+amount)
  button.type='button'
  button.onclick=()=>{
   if(!root.isConnected)return
   const text=['RENTBOSS1 — TEST ONLY','No real payment. Not proof of rent paid.',amount,date.toISOString(),'Lease: '+row.lease_id,'Test transaction: '+row.payment_intent_id].join('\n')
   const a=make('a','Download')
   a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
   a.download='TEST-rent-'+date.toISOString().slice(0,10)+'.txt'
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  panel.append(button)
 }
 if(panel.childElementCount>2)root.append(panel)
}
