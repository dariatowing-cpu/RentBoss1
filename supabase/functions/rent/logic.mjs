export function schedule(start,end,first){
 if(!start||!end||!/^\d{4}-\d\d-01$/.test(first)||first<start||first>end)throw Error('Choose a first of the month inside the signed fixed term.')
 const dates=[]
 for(let d=first;d<=end;){
  if(dates.length>=120)throw Error('Term exceeds 120 months.')
  dates.push(d)
  const n=new Date(d+'T00:00Z')
  n.setUTCMonth(n.getUTCMonth()+1)
  d=n.toISOString().slice(0,10)
 }
 return dates
}
export function action(p,m,today){
 if(!p.active||m.received>=m.cents||!['open','failed'].includes(m.state))return ''
 const days=(Date.parse(today)-Date.parse(m.due))/86400000
 if(days===0&&p.method&&p.first_debit<=today&&m.state==='open'&&!m.received)return 'debit'
 return days===-3||(days>=0&&days%3===0)?'notify':''
}