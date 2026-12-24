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
  if(view==='landlord')picker.append(new Option('All messages','all_messages',true,true));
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
  let items=[],busy=false,version=0,loadedKind=null,total=0;
  function sync(){
    const checked=items.filter(x=>x.box.checked).length;
    checkAll.checked=!!items.length&&checked===items.length;
    checkAll.indeterminate=checked>0&&checked<items.length;
    count.textContent=loadedKind==='all_messages' ? total+(total===1?' message':' messages')+' · '+checked+' selected of '+items.length+' eligible for deletion' : checked+' selected of '+items.length+' eligible records';
    checkAll.disabled=busy||!items.length;
    remove.disabled=busy||!checked||loadedKind!==picker.value;
    picker.disabled=busy;refresh.disabled=busy;
    items.forEach(x=>x.box.disabled=busy);
  }
  checkAll.onchange=()=>{items.forEach(x=>x.box.checked=checkAll.checked);sync();};
  async function load(){
    if(busy)return;
    const token=++version,kind=picker.value;
    const all=kind==='all_messages';
    busy=true;loadedKind=null;items=[];list.replaceChildren();status.textContent=all?'Loading all messages…':'Loading eligible records…';sync();
    try{
      const rows=await cleanupCandidates(client,view,kind);
      if(token!==version||!picker.isConnected)return;
      total=rows.length;
      loadedKind=kind;
      for(const row of rows){
        if(typeof row.record_id!=='string')throw Error('Invalid record ID');
        const selectable=!all||row.kind==='guest_messages'||row.sender==='landlord';
        const line=el(selectable?'label':'div');line.style.cssText='display:flex;gap:8px;align-items:center;padding:10px 4px;border-bottom:1px solid #dce5eb;overflow-wrap:anywhere';
        const box=el('input');box.type='checkbox';box.style.cssText='width:20px;height:20px;margin:0;flex-shrink:0';
        box.onchange=sync;
        if(selectable){
          line.append(box);
          items.push({box,id:row.record_id,kind:all?row.kind:kind});
        }
        if(all){
          const who=row.kind==='guest_messages'?'Guest inquiry':row.sender==='landlord'?'Sent to':row.sender==='tenant'?'Received from':'System';
          const party=row.contact||'Applicant';
          const title=[row.kind==='guest_messages'||row.sender==='system'?who+' · '+party:who+' '+party,row.property_name].filter(Boolean).join(' · ');
          const info=el('div'),body=el('div',row.body||'');
          body.style.whiteSpace='pre-wrap';
          const time=row.created_at?new Date(row.created_at).toLocaleString():'';
          info.append(el('strong',title),body,el('small',[time,selectable?'':'Read only'].filter(Boolean).join(' · ')));
          if(!selectable)line.style.paddingLeft='32px';
          else box.setAttribute('aria-label','Select '+title+' '+time);
          line.append(info);
        }else line.append(el('span',String(row.label||row.record_id)));
        list.append(line);
      }
      if(all)status.textContent=total?'Newest first. Tenant replies and system messages are read only.':'No messages yet.';
      else status.textContent=items.length?'Ready. Check All selects every eligible record in this category.':'No eligible records. Signed, issued or linked records cannot be deleted here.';
    }catch(e){
      items=[];loadedKind=null;list.replaceChildren();
      status.textContent=['PGRST202','42883'].includes(e.code)?'Database setup required. Install the dashboard record cleanup SQL migration.':('Could not load records: '+(e.message||e));
    }finally{busy=false;sync();}
  }
  picker.onchange=load;refresh.onclick=load;
  remove.onclick=async()=>{
    const selected=items.filter(x=>x.box.checked),kind=loadedKind;
    if(busy||!selected.length||kind!==picker.value)return;
    if(!confirm('Permanently delete '+selected.length+' selected record(s)? This cannot be undone. Shared records may disappear for both parties. Signed or protected records will not be deleted.'))return;
    busy=true;sync();status.textContent='Deleting selected records…';
    let deleted=0, failure='';
    try{
      for(const category of new Set(selected.map(x=>x.kind))){
        if(!picker.isConnected)return;
        const ids=selected.filter(x=>x.kind===category).map(x=>x.id);
        deleted+=await deleteRecords(client,view,category,ids);
      }
    }catch(e){failure='Deletion not confirmed for remaining records. '+(e.message||e);}
    busy=false;
    if(!picker.isConnected)return;
    await load();
    status.textContent=[deleted?'Permanently deleted '+deleted+' record(s).':'',failure,status.textContent].filter(Boolean).join(' ');
    if(deleted)try{await onDeleted(deleted);}catch{status.textContent+=' Refresh the dashboard to update other sections.';}
  };
  sync();
  // Fetch private summaries only when the landlord opens this section.
  return ()=>{
    if(view!=='landlord'||busy||!picker.isConnected)return;
    picker.value='all_messages';
    return load();
  };
}


// In-place deletion controls. Reuse exactly the same server-side eligibility and
// verified deletion receipt as the separate cleanup manager.
export async function cleanupCandidates(client,view,kind){
  const rows=[],seen=new Set();
  for(;;){
    const all=view==='landlord'&&kind==='all_messages';
    const {data,error}=all?await client.rpc('rb_landlord_messages_v1',{p_offset:rows.length}):
      await client.rpc('rb_record_cleanup_v1',{p_view:view,p_kind:kind,p_offset:rows.length});
    if(error)throw cleanupError(error);
    if(!Array.isArray(data))throw Error('Invalid record list');
    for(const row of data){
      if(all&&!['messages','guest_messages'].includes(row.kind))throw Error('Unknown message category.');
      const key=all?row.kind+':'+row.record_id:row.record_id;
      if(typeof row.record_id!=='string'||seen.has(key))throw Error('Record list changed; refresh again.');
      seen.add(key);rows.push(row);
    }
    if(data.length<100)return rows;
  }
}
export function inlineDeletion(client,root,kind,{view='landlord',refresh=async()=>{},canAct=()=>true,label='records'}={}){
  root.replaceChildren();
  const bar=el('div');bar.className='rb-toolbar';
  const all=el('input');all.type='checkbox';
  const checkLabel=el('label');checkLabel.className='rb-check';checkLabel.append(all,'Check All');
  const clear=el('button','Uncheck All');clear.className='secondary';clear.type='button';
  const remove=el('button','Delete Selected Forever');remove.className='danger';remove.type='button';
  const count=el('span');count.setAttribute('aria-live','polite');
  const status=el('p');status.setAttribute('role','status');
  bar.append(checkLabel,clear,remove,count);root.append(bar,status);
  let items=new Map(),eligible=null,busy=false,version=0;
  function selected(){return [...items].filter(([id,row])=>eligible?.has(id)&&row.box.checked).map(([id])=>id);}
  function sync(){
    const available=[...items.keys()].filter(id=>eligible?.has(id)),ids=selected(),locked=busy||!canAct();
    all.checked=available.length>0&&ids.length===available.length;
    all.indeterminate=ids.length>0&&!all.checked;
    all.disabled=locked||!available.length;clear.disabled=locked||!ids.length;remove.disabled=locked||!ids.length;
    count.textContent=ids.length+' selected of '+available.length+' eligible';
    for(const [id,row] of items){
      const ok=eligible?.has(id);
      if(!ok)row.box.checked=false;
      row.box.disabled=locked||!ok;
      row.hint.textContent=eligible===null?' (checking eligibility)':ok?'':' (protected or linked)';
    }
  }
  function setAll(on){for(const [id,row] of items)row.box.checked=on&&eligible?.has(id)===true;sync();}
  all.onchange=()=>setAll(all.checked);clear.onclick=()=>setAll(false);
  remove.onclick=async()=>{
    const ids=selected();
    if(busy||!canAct()||!ids.length||!root.isConnected)return;
    if(!confirm('Permanently delete '+ids.length+' selected '+label+' from RentBoss1? This cannot be undone. Protected records will not be deleted.'))return;
    busy=true;sync();status.textContent='Deleting selected '+label+'…';
    try{
      const deleted=await deleteRecords(client,view,kind,ids);
      for(const id of ids){
        const item=items.get(id);
        if(item){item.box.checked=false;item.card.remove();}
        items.delete(id);eligible?.delete(id);
      }
      status.textContent='Permanently deleted '+deleted+' '+label+'.';
      try{await refresh(deleted);}catch(e){status.textContent+=' Refresh the dashboard to update other sections.';}
    }catch(e){status.textContent='Deletion not confirmed: '+(e.message||e);}
    finally{busy=false;sync();}
  };
  function attach(card,id,description='Select for deletion'){
    id=String(id);
    if(items.has(id))throw Error('Duplicate record ID; refresh the list.');
    const wrap=el('label');wrap.className='rb-check rb-delete-check';
    const box=el('input');box.type='checkbox';box.onchange=sync;
    const hint=el('small');wrap.append(box,el('span',description),hint);
    card.prepend(wrap);items.set(id,{card,box,hint});sync();
  }
  function reset(){items.clear();eligible=null;version++;sync();}
  async function loadEligibility(rows=null){
    const token=++version;eligible=null;status.textContent='Checking which '+label+' can be deleted…';sync();
    try{
      const candidates=rows??await cleanupCandidates(client,view,kind);
      if(token!==version||!root.isConnected)return;
      eligible=new Set(candidates.map(r=>r.record_id));
      status.textContent=[...items.keys()].some(id=>!eligible.has(id))?'Check All selects eligible records only. Linked or protected records remain safe.':'';
    }catch(e){
      if(token!==version)return;
      eligible=new Set();
      status.textContent='Deletion unavailable: '+(e.message||e);
    }finally{if(token===version)sync();}
  }
  sync();
  return {attach,reset,loadEligibility,sync,isBusy:()=>busy};
}

// The thread API has no message identifiers; use server-provided exact IDs,
// not a guess based on body text, to present deletable sent messages here.
export async function mountSentMessageDeletion(client,root,options={}){
  root.replaceChildren();
  const heading=el('h3','Sent application messages');
  const info=el('p','Select your sent messages below. Received and system messages are protected from deletion by either participant.');
  const toolbar=el('div'),list=el('div'),reload=el('button','Refresh sent messages');reload.className='secondary';reload.type='button';
  root.append(heading,info,toolbar,reload,list);
  const controls=inlineDeletion(client,toolbar,'messages',{...options,label:'messages',refresh:async n=>{
    if(!list.children.length)list.textContent='No deletable sent messages.';
    await options.refresh?.(n);
  }});
  async function load(){
    if(controls.isBusy())return;
    reload.disabled=true;controls.reset();list.textContent='Loading sent messages…';
    try{
      const rows=await cleanupCandidates(client,options.view||'landlord','messages');
      list.replaceChildren();
      for(const row of rows){
        const card=el('div',row.label||row.record_id);card.className='item';
        list.append(card);controls.attach(card,row.record_id,'Select message');
      }
      if(!rows.length)list.textContent='No deletable sent messages.';
      await controls.loadEligibility(rows);
    }catch(e){list.textContent='Could not load deletable sent messages: '+(e.message||e);}
    finally{reload.disabled=false;}
  }
  reload.onclick=load;await load();
}

// Where a list supplies no stable row identifier, show the exact server-provided
// candidates directly within its dashboard section instead of guessing IDs.
export async function mountCategoryDeletion(client,root,kind,{view='landlord',title,label='records',canAct=()=>true,refresh=async()=>{}}={}){
  root.replaceChildren();
  const head=el('h3',title||'Delete '+label),toolbar=el('div'),list=el('div');
  const reload=el('button','Refresh '+label);reload.type='button';reload.className='secondary';
  const info=el('p','Check All selects every eligible record below. Permanently deleted records cannot be restored.');
  root.append(head,info,toolbar,reload,list);
  const controls=inlineDeletion(client,toolbar,kind,{view,label,canAct,refresh:async n=>{
    if(!list.children.length)list.textContent='No eligible '+label+' remain.';
    await refresh(n);
  }});
  let loading=false;
  async function load(){
    if(loading||controls.isBusy()||!canAct())return;
    loading=true;reload.disabled=true;controls.reset();list.textContent='Loading '+label+'…';
    try{
      const rows=await cleanupCandidates(client,view,kind);
      if(!root.contains(toolbar)||!canAct())return;
      list.replaceChildren();
      for(const row of rows){
        const card=el('article',row.label||row.record_id);card.className='item rb-history-card';
        list.append(card);controls.attach(card,row.record_id,'Select for permanent deletion');
      }
      if(!rows.length)list.textContent='No eligible '+label+'. Linked or protected records are excluded.';
      await controls.loadEligibility(rows);
    }catch(e){list.textContent='Could not load '+label+': '+(e.message||e);}
    finally{loading=false;reload.disabled=false;}
  }
  reload.onclick=load;
  await load();
  return {load};
}
export function protectedDeleteMark(card,reason='Protected record — cannot be permanently deleted'){
  const label=el('label');label.className='rb-check rb-delete-check';
  const checkbox=el('input');checkbox.type='checkbox';checkbox.disabled=true;
  label.append(checkbox,el('span',reason));card.prepend(label);
}
