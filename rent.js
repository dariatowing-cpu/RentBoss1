export async function mountRent(client,role,root){
 const landlord=role==='landlord'
 const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n}
 const usd=n=>'$'+(n/100).toFixed(2)
 const status=el('p','Loading rent schedule…'),body=el('div')
 root.replaceChildren(el('h2','Scheduled rent & AutoPay'),status,body)
 async function call(op,params={}){
  const {data,error}=await client.functions.invoke('rent',{body:{op,role,...params}})
  if(error)throw error
  return data
 }
 async function render(){
  const {result}=await call('list')
  body.replaceChildren()
  status.textContent=result.length?'Use this shared ledger for scheduled rent. Browser-only entries do not stop withdrawals.':'No signed fixed-term leases available.'
  for(const r of result){
   const box=el('article'),msg=el('p')
   body.append(box)
   box.append(el('h3',r.name+' · '+r.rent+' monthly'),el('p',r.start+' – '+r.end+' · Lease '+r.id.slice(-6)),msg)
   function button(label,op,args=()=>({})){
    const b=el('button',label);b.type='button';box.append(b)
    b.onclick=async()=>{
     const input=args()
     if(!input)return
     b.disabled=true
     try{
      const response=await call(op,{id:r.id,...input})
      if(response.url){location.assign(response.url);return}
      await render()
      if(response.message)status.textContent=response.message
     }catch{msg.textContent='Could not confirm this action. Refresh to check before trying again.'}
     finally{b.disabled=false}
    }
   }
   if(r.active===undefined){
    if(landlord)button('Schedule rent','start',()=>{
     const first=prompt('First full unpaid month (YYYY-MM-01). Rent will be scheduled on the 1st through '+r.end+'. Exclude prepaid and prorated months.')
     return first&&{first}
    })
    continue
   }
   box.append(el('p',r.active?'AutoPay '+(r.auto?'on':'off')+' · Email '+(r.email?'on':'off')+' · Text '+(r.sms?'on':'off'):'Schedule stopped'))
   if(r.active&&landlord)button('Stop schedule','stop',()=>confirm('Stop future debits and alerts? Pending withdrawals may still complete.')&&{})
   if(r.active&&!landlord){
    button(r.email?'Disable emails':'Enable rent emails','alerts',()=>({email:!r.email,sms:r.sms}))
    button(r.sms?'Disable texts':'Enable rent texts','alerts',()=> (r.sms||confirm('Receive RentBoss1 texts at your verified number 3 days before rent, on the due date and every 3 days while unpaid. Message rates may apply. Reply STOP to opt out.'))&&{sms:!r.sms,email:r.email})
    if(!r.auto)button('Set up bank AutoPay','setup',()=>confirm('Authorize '+r.rent+' from your bank on the first of each future unpaid month through '+r.end+' for this lease. Cancel here before processing. Continue to Stripe?')&&{consent:true})
    if(r.pending)button('Finish bank verification','finish')
    if(r.auto||r.pending)button('Cancel AutoPay','cancel',()=>confirm('Stop future withdrawals? Pending payments may still complete.')&&{})
   }
   const table=el('table'),head=el('tr')
   for(const h of ['Due','Rent','Received','Balance','Status'])head.append(el('th',h))
   table.append(head)
   const wrap=el('div');wrap.style.overflow='auto';wrap.append(table);box.append(wrap)
   for(const m of r.rows){
    const tr=el('tr')
    for(const v of [m.due,usd(m.cents),usd(m.received),usd(m.cents-m.received),m.state])tr.append(el('td',v))
    table.append(tr)
    if(landlord&&r.active&&m.state==='open')button('Record outside payment · '+m.due,'receipt',()=>{
     const v=prompt('New total received in dollars for '+m.due+'. Any payment skips AutoPay for this month.')
     if(!v||!/^\d+(\.\d{1,2})?$/.test(v))return
     return confirm('Confirm total received $'+v+'?')&&{due:m.due,amount:Math.round(Number(v)*100)}
    })
   }
   box.append(el('strong','Total received · '+usd(r.rows.reduce((n,m)=>n+m.received,0))))
  }
 }
 try{await render()}catch{status.textContent='Scheduled payments are unavailable. Contact your landlord before paying another way.'}
}