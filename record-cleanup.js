// Shared, permission-checked record manager for all three RentBoss1 dashboards.
const categories=[
  ['messages','Application messages (your sent messages)','all'],
  ['guest_messages','Guest inquiry messages','owners'],
  ['lease_drafts','Unsigned electronic lease drafts','all'],
  ['shared_drafts','Unsigned shared lease drafts','all'],
  ['applications','Rental applications without linked records','all'],
  ['portal_requests','Portal applications without linked records','all'],
  ['screening_requests','Pending screening requests','all'],
  ['payment_settings','Payment instructions','owners'],
  ['properties','Properties without linked records','owners']
];
const el=(tag,label)=>{const e=document.createElement(tag);if(label!==undefined)e.textContent=label;return e;};
export function verifyCleanupReceipt(data,ids){
  const received=data?.deleted_ids;
  return Array.isArray(received)&&received.length===ids.length&&Number(data.deleted_count)===ids.length&&
    new Set(received).size===ids.length&&ids.every(id=>received.includes(id));
}
export function cleanupError(error){
  const message=error?.message||String(error||'Database error');
  return Object.assign(new Error([message,error?.details,error?.hint,error?.code?'Code: '+error.code:null].filter(Boolean).join(' · ')),{code:error?.code});
}
export async function deleteRecords(client,view,kind,ids){
  const unique=[...new Set(ids.map(String))];
  if(!unique.length||unique.length!==ids.length)throw Error('Select distinct records first.');
  const {data,error}=await client.rpc('rb_record_cleanup_v1',{p_view:view,p_kind:kind,p_ids:unique});
  if(error)throw cleanupError(error);
  if(!verifyCleanupReceipt(data,unique))throw Error('Supabase did not confirm the exact records deleted. Refresh first.');
  return unique.length;
}
export function mountRecordCleanup(client,root,view,onDeleted=()=>{}){
  if(!root)return;
  root.replaceChildren();
  const intro=el('p','Select a category, check individual records or Check All, then Delete Selected. Deleting a linked application or draft affects both parties. Unsigned shared drafts created for an eligible application may be deleted with that application after the SQL update. Signed and issued leases, payment history, accounts and records with unresolved dependencies are excluded.');
  if(view==='landlord')intro.textContent+=' Only your properties and messages are available.';
  if(view==='tenant')intro.textContent+=' Landlord-owned properties are not available for deletion.';
  const picker=el('select');picker.setAttribute('aria-label','Record category');
  for(const [kind,label,scope] of categories){
    if(scope==='owners'&&view==='tenant')continue;
    const opt=el('option',view==='admin'&&kind==='messages'?'Application messages (all accounts)':label);
    opt.value=kind;picker.append(opt);
  }
  const refresh=el('button','Refresh list');refresh.type='button';refresh.className='secondary';
  const checkAll=el('input');checkAll.type='checkbox';checkAll.style.cssText='width:20px;height:20px;margin:4px 8px;vertical-align:middle';
  const lab=el('label');lab.style.display='inline-flex';lab.style.alignItems='center';lab.append(checkAll,'Check All');
  const remove=el('button','Delete Selected');remove.type='button';remove.className='danger';remove.style.background='#b32635';
  const count=el('p','0 selected');
  const status=el('p','Choose a category and refresh.');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const list=el('div');list.style.cssText='max-height:420px;overflow:auto';
  const bar=el('div');bar.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:8px';bar.append(lab,remove,refresh);
  root.append(intro,picker,bar,count,status,list);
  let items=[],busy=false,version=0,loadedKind=null;
  function sync(){
    const checked=items.filter(x=>x.box.checked).length;
    checkAll.checked=!!items.length&&checked===items.length;
    checkAll.indeterminate=checked>0&&checked<items.length;
    count.textContent=checked+' selected of '+items.length+' eligible records';
    checkAll.disabled=busy||!items.length;
    remove.disabled=busy||!checked||loadedKind!==picker.value;
    picker.disabled=busy;refresh.disabled=busy;
    items.forEach(x=>x.box.disabled=busy);
  }
  checkAll.onchange=()=>{items.forEach(x=>x.box.checked=checkAll.checked);sync();};
  async function load(){
    if(busy)return;
    const token=++version,kind=picker.value;
    busy=true;loadedKind=null;items=[];list.replaceChildren();status.textContent='Loading eligible records…';sync();
    try{
      const rows=[];
      for(;;){
        const {data,error}=await client.rpc('rb_record_cleanup_v1',{p_view:view,p_kind:kind,p_offset:rows.length});
        if(error)throw cleanupError(error);
        if(!Array.isArray(data))throw Error('Invalid record list');
        rows.push(...data);
        if(data.length<100)break;
      }
      if(token!==version||!root.isConnected)return;
      if(new Set(rows.map(r=>r.record_id)).size!==rows.length)throw Error('Record list changed; refresh again.');
      loadedKind=kind;
      for(const row of rows){
        if(typeof row.record_id!=='string')throw Error('Invalid record ID');
        const line=el('label');line.style.cssText='display:flex;gap:8px;align-items:center;padding:10px 4px;border-bottom:1px solid #dce5eb;overflow-wrap:anywhere';
        const box=el('input');box.type='checkbox';box.style.cssText='width:20px;height:20px;margin:0;flex-shrink:0';
        box.onchange=sync;
        line.append(box,el('span',String(row.label||row.record_id)));
        list.append(line);items.push({box,id:row.record_id});
      }
      status.textContent=items.length?'Ready. Check All selects every eligible record in this category.':'No eligible records. Signed, issued or linked records cannot be deleted here.';
    }catch(e){
      items=[];loadedKind=null;list.replaceChildren();
      status.textContent=['PGRST202','42883'].includes(e.code)?'Database setup required. Install the dashboard record cleanup SQL migration.':('Could not load records: '+(e.message||e));
    }finally{busy=false;sync();}
  }
  picker.onchange=load;refresh.onclick=load;
  remove.onclick=async()=>{
    const ids=items.filter(x=>x.box.checked).map(x=>x.id),kind=loadedKind;
    if(busy||!ids.length||kind!==picker.value)return;
    if(!confirm('Permanently delete '+ids.length+' selected record(s)? This cannot be undone. Shared records may disappear for both parties. Signed or protected records will not be deleted.'))return;
    busy=true;sync();status.textContent='Deleting selected records…';
    try{
      const deleted=await deleteRecords(client,view,kind,ids);
      busy=false;await load();
      status.textContent='Permanently deleted '+deleted+' record(s).';
      try{await onDeleted(deleted);}catch{status.textContent+=' Refresh the dashboard to update other sections.';}
    }catch(e){status.textContent='Deletion not confirmed: '+(e.message||e);}
    finally{busy=false;sync();}
  };
  sync();
  // Do not load sensitive record summaries until the user requests the category.
}
