import {createClient} from 'npm:@supabase/supabase-js@2'
import Stripe from 'npm:stripe@18'
import {schedule,action} from './logic.mjs'
const env=k=>Deno.env.get(k)||''
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'))
const plans=()=>db.from('rb_rent_plans'),months=()=>db.from('rb_rent_months')
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const usd=n=>'$'+(n/100).toFixed(2)
const stripe=()=>new Stripe(env('RENT_STRIPE_KEY'))
const options=p=>({stripeAccount:p.account})
const url='https://rentboss1.com/tenant.html#payments'
async function data(q){const {data,error}=await q;if(error)throw error;return data}
async function audit(p,event,actor=null,detail=null){
 const {error}=await db.from('rb_rent_events').insert({plan:p.id,event,actor,detail})
 if(error&&error.code!=='23505')throw error
 return !error
}
function valid(l){return l?.tenant_signed_at&&l.landlord_signed_at&&['signed','completed','fully_signed','executed'].includes(l.status)&&l.tenant_id&&l.property_id&&l.lease_start&&l.lease_end&&Number(l.monthly_rent)>0}
const lease=id=>data(db.from('lease_drafts').select('id,property_id,landlord_id,tenant_id,tenant_name,monthly_rent,lease_start,lease_end,status,tenant_signed_at,landlord_signed_at').eq('id',id).single())
function matches(l,p){return valid(l)&&l.landlord_id===p.landlord&&l.tenant_id===p.tenant&&l.property_id===p.property&&Math.round(l.monthly_rent*100)===p.cents}

async function change(m,values){
 return data(months().update(values).eq('plan',m.plan).eq('due',m.due).eq('state',m.state).eq('received',m.received).select().single())
}
async function reconcile(p,m){
 const pi=await stripe().paymentIntents.retrieve(m.intent,{expand:['latest_charge']},options(p))
 const c=pi.latest_charge
 let state='processing'
 if(pi.amount!==m.cents||pi.currency!=='usd'||pi.customer!==p.customer||c?.refunded||c?.amount_refunded||c?.disputed)state='review'
 else if(pi.status==='succeeded')state='paid'
 else if(['requires_payment_method','canceled'].includes(pi.status))state='failed'
 else if(pi.status!=='processing')state='review'
 if(state!==m.state)await change(m,{state,received:state==='paid'?m.cents:0})
}
async function notify(p,m,day){
 const {data:{user},error}=await db.auth.admin.getUserById(p.tenant)
 if(error||!user)throw Error('Tenant unavailable')
 const msg='RentBoss1: '+usd(m.cents-m.received)+' rent due '+m.due+'. '+(p.method&&p.first_debit<=m.due&&day<m.due&&!m.received?'AutoPay is scheduled.':'Please pay the remaining balance. If already paid, contact your landlord.')
 for(const channel of ['email','sms']){
  const mail=channel==='email'
  if(mail?(!p.email_on||!user.email_confirmed_at||!user.email):(!p.sms_on||!user.phone_confirmed_at||user.phone!==p.phone))continue
  const key=channel+'-'+m.due+'-'+day
  if(!await audit(p,key))continue
  try{
   const response=mail?await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env('RESEND_API_KEY'),'Content-Type':'application/json'},body:JSON.stringify({from:env('RENT_FROM'),to:[user.email],subject:'Rent reminder · '+m.due,text:msg})}):
   await fetch('https://api.twilio.com/2010-04-01/Accounts/'+env('TWILIO_SID')+'/Messages.json',{method:'POST',headers:{Authorization:'Basic '+btoa(env('TWILIO_SID')+':'+env('TWILIO_TOKEN'))},body:new URLSearchParams({From:env('TWILIO_FROM'),To:'+'+user.phone.replace(/^\+/,''),Body:msg+' Reply STOP to opt out.'})})
   if(!response.ok)throw Error('Delivery rejected')
   await audit(p,key+'-accepted')
  }catch{await audit(p,key+'-check-delivery');console.error('Check reminder delivery',p.id,key)}
 }
}
async function tick(){
 const day=today()
 let errors=0
 for(const p of await data(plans().select('*').order('id'))){
  try{
   const l=await lease(p.id)
   for(const m of await data(months().select('*').eq('plan',p.id))){
    if(m.intent&&['processing','paid'].includes(m.state)){await reconcile(p,m);continue}
    if(!matches(l,p)||m.due<l.lease_start||m.due>l.lease_end||day>l.lease_end||m.cents!==p.cents)continue
    const job=action(p,m,day)
    if(job==='notify')await notify(p,m,day)
    if(job==='debit'){
     const locked=await change(m,{state:'submitting'})
     const current=await data(plans().select('*').eq('id',p.id).single())
     if(!current.active||current.method!==p.method||action(current,m,today())!=='debit'){await change(locked,{state:'open'});continue}
     const pi=await stripe().paymentIntents.create({currency:'usd',amount:m.cents,customer:p.customer,payment_method:p.method,payment_method_types:['us_bank_account'],confirm:true,off_session:true,metadata:{plan:p.id,due:m.due}},{...options(p),idempotencyKey:'rent-'+p.id+'-'+m.due})
     await change(locked,{state:'processing',intent:pi.id})
    }
   }
  }catch{errors++;console.error('Review rent plan',p.id)}
 }
 return {errors}
}

async function request(user,b){
 const uid=user.id
 if(b.op==='list'){
  const role=b.role==='landlord'?'landlord_id':'tenant_id'
  const leases=await data(db.from('lease_drafts').select('id,property_id,landlord_id,tenant_id,tenant_name,monthly_rent,lease_start,lease_end,status,tenant_signed_at,landlord_signed_at').eq(role,uid))
  const result=[]
  for(const l of leases){
   const p=await data(plans().select('*').eq('id',l.id).eq(role==='tenant_id'?'tenant':'landlord',uid).maybeSingle())
   if(!p&&!valid(l))continue
   const rows=p?await data(months().select('due,cents,received,state').eq('plan',l.id).order('due')):[]
   result.push({id:l.id,name:l.tenant_name,start:l.lease_start,end:l.lease_end,rent:usd(Math.round(l.monthly_rent*100)),active:p?.active,email:p?.email_on,sms:p?.sms_on,auto:!!p?.method,pending:!!p?.checkout,rows})
  }
  return {result}
 }
 const l=await lease(b.id)
 if(b.op==='start'&&valid(l)&&uid===l.landlord_id&&b.first>=today()){
  const dates=schedule(l.lease_start,l.lease_end,b.first)
  const cents=Math.round(l.monthly_rent*100)
  const p=await data(plans().insert({id:l.id,property:l.property_id,tenant:l.tenant_id,landlord:uid,cents,active:false}).select().single())
  await data(months().insert(dates.map(due=>({plan:p.id,due,cents}))))
  await data(plans().update({active:true}).eq('id',p.id))
  return {}
 }
 const p=await data(plans().select('*').eq('id',l.id).single())
 if(!p.active||![p.tenant,p.landlord].includes(uid))throw Error()
 const update=values=>data(plans().update(values).eq('id',p.id).eq('active',true).select().single())
 if(b.op==='stop'&&uid===p.landlord||b.op==='cancel'&&uid===p.tenant){
  await update({method:null,checkout:null,revoked_at:new Date().toISOString(),...(b.op==='stop'?{active:false}:{})})
  await audit(p,b.op+crypto.randomUUID(),uid)
  return {}
 }
 if(!matches(l,p))throw Error()
 if(b.op==='receipt'&&uid===p.landlord){
  const m=await data(months().select('*').eq('plan',p.id).eq('due',b.due).single())
  if(m.state!=='open'||!Number.isInteger(b.amount)||b.amount<=m.received||b.amount>m.cents)throw Error()
  await change(m,{received:b.amount,state:b.amount===m.cents?'paid':'open'})
  await audit(p,'receipt-'+m.due+'-'+b.amount,uid,{total:b.amount})
  return {}
 }
 if(uid!==p.tenant)throw Error()
 if(b.op==='alerts'){
  if(b.sms&&!user.phone_confirmed_at)return {message:'Verify your phone number before enabling texts.'}
  if(b.email&&!user.email_confirmed_at)return {message:'Verify your email before enabling reminders.'}
  await audit(p,'alerts-'+crypto.randomUUID(),uid,{sms:!!b.sms,email:!!b.email})
  await update({email_on:!!b.email,sms_on:!!b.sms,phone:b.sms?user.phone:null})
  return {}
 }
 if(b.op==='setup'&&!p.method&&b.consent===true){
  const account=JSON.parse(env('RENT_ACCOUNTS')||'{}')[p.landlord]
  if(!account||p.account&&account!==p.account)return {message:'Landlord bank payment setup is required.'}
  const opts={stripeAccount:account}
  const customer=p.customer||(await stripe().customers.create({email:user.email}, {...opts,idempotencyKey:'customer-'+p.id})).id
  const session=await stripe().checkout.sessions.create({mode:'setup',currency:'usd',customer,payment_method_types:['us_bank_account'],success_url:url,cancel_url:url,metadata:{plan:p.id}},opts)
  await audit(p,'setup-'+session.id,uid,{cents:p.cents,end:l.lease_end,terms:'monthly-first-v1'})
  await update({customer,account,checkout:session.id})
  return {url:session.url}
 }
 if(b.op==='finish'&&p.checkout){
  const session=await stripe().checkout.sessions.retrieve(p.checkout,{expand:['setup_intent']},options(p))
  const si=session.setup_intent
  if(session.status!=='complete'||si?.status!=='succeeded'||si.customer!==p.customer||session.metadata.plan!==p.id||!si.payment_method)return {message:'Bank verification is incomplete. Complete Stripe verification or restart setup.'}
  const next=await data(months().select('due').eq('plan',p.id).eq('state','open').eq('received',0).gt('due',today()).order('due').limit(1).maybeSingle())
  if(!next)return {message:'No future unpaid month is scheduled.'}
  await audit(p,'mandate-'+session.id,uid,{mandate:si.mandate,first:next.due})
  await data(plans().update({method:si.payment_method,checkout:null,consent_at:new Date().toISOString(),first_debit:next.due}).eq('id',p.id).eq('active',true).eq('checkout',p.checkout).select().single())
  return {message:'AutoPay starts '+next.due}
 }
 throw Error()
}
const headers={'Access-Control-Allow-Origin':'https://rentboss1.com','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type'}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers})
 try{
  if(req.method!=='POST')throw Error()
  if(env('RENT_JOB_SECRET')&&req.headers.get('x-rent-job')===env('RENT_JOB_SECRET'))return Response.json(await tick())
  const {data:{user},error}=await db.auth.getUser((req.headers.get('Authorization')||'').replace(/^Bearer /,''))
  if(error||!user)throw Error()
  return Response.json(await request(user,await req.json()),{headers})
 }catch{return Response.json({message:'Request failed. Refresh and verify the rent record.'},{status:400,headers})}
})
