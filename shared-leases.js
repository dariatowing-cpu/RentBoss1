import { inlineDeletion } from './record-cleanup.js?v=delete-all2';
import {layout,responsibility,utilityChoice} from './lease-fields.js?v=month10';
import {complete,makeLease} from './lease-pdf.js?v=editable1';
function add(parent,tag,text,cls){
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  parent.append(n);return n;
}
const groups=[
 ['Agreement date and tenant details',17,27],['Landlord details',28,31],['Property and term',32,44],
 ['Rent and payment methods',45,55],['Deposits and fees',56,60],
 ['Utilities and services',61,71],['Occupants and pets',72,80],
 ['Smoking, insurance and keys',81,87],['Additional terms and clauses',88,88],
 ['Late charges and deposit bank',89,90],['Fire sprinklers',91,93],
 ['Rent stabilization',94,95],['Maintenance contact',96,102],['Landlord signers',112,116]
];
const amounts=[46,47,56,57,58,60,119];
// The deployed RPC accepts only keys 1–120. Keep legacy booleans for drafts without a platform.
const platforms=[121,122,123,124];
function pack(fields){
  const saved={...fields}, platform=platforms.find(k=>saved[k]===true);
  // The shared draft RPC excludes 17. Slot 45 is derived from rent on export.
  if(fields[17])saved[45]='date:'+fields[17];
  delete saved[17];
  if(platform)saved[40]=(fields[40]?'fixed':'open')+'|'+platform;
  for(const k of platforms)delete saved[k];
  // Store the three independent payment flags in the former provider slot.
  if(fields[54]||fields[125]||fields[126])
    saved[54]='pay:'+ [54,125,126].map(k=>fields[k]?'1':'0').join('');
  delete saved[125];
  delete saved[126];
  return saved;
}
function unpack(fields){
  const result={...fields};
  if(typeof result[45]==='string' && result[45].startsWith('date:'))result[17]=result[45].slice(5);
  const match=/^(fixed|open)[|](121|122|123|124)$/.exec(result[40]);
  if(match){
    result[40]=match[1]==='fixed';
    result[match[2]]=true;
  }
  if(result[54]===true)result[54]='pay:100';
  const payment=/^pay:([01]{3})$/.exec(result[54]);
  [54,125,126].forEach((k,i)=>result[k]=payment?.[1][i]==='1');
  return result;
}
const choices=[platforms,[39,40],[41,42],[75,76],[81,82,83],[84,85],[91,92],[94,95]];
function utilities(grid,fields,controls){
  grid.style.cssText='grid-template-columns:1.6fr 1fr 1fr 1.2fr;align-items:center;gap:10px 4px;font-size:13px';
  add(grid,'span','');
  for(const name of responsibility){
    add(grid,'strong',name.toUpperCase()).style.cssText='text-align:center;font:italic bold clamp(9px,2.5vw,13px) Arial;color:#60676b';
  }
  for(let k=61;k<=71;k++){
    const label=layout[k][0], old=fields[k]??'', selected=utilityChoice(old);
    add(grid,'span',label);
    const boxes=responsibility.map((name,i)=>{
      const box=add(grid,'input');
      box.type='checkbox';
      box.setAttribute('aria-label',label+' — '+name);
      box.style.cssText='appearance:none;justify-self:center;width:20px;height:20px;margin:0;padding:0;border:2px solid #ed2224;border-radius:0;cursor:pointer';
      box.checked=selected===i;
      box.style.background=box.checked?'#07685f':'white';
      box.onchange=()=>{
        for(const other of boxes){
          if(other!==box)other.checked=false;
          other.style.background=other.checked?'#07685f':'white';
        }
        controls[k].value=box.checked?name:'';
        if(previous)previous.hidden=true;
      };
      return box;
    });
    controls[k]={value:responsibility[selected]??old};
    const previous=old&&selected<0?add(grid,'span','Existing agreement for '+label+' — '+old+'. Selecting a box replaces this entry.'):null;
    if(previous)previous.style.gridColumn='1/-1';
  }
}
export function suggestDeposit(row){
  const f=row.fields;
  return row.revision===1 && !row.legacy && [56,57,58].every(k=>f[k]==null||f[k]==='') &&
    Number(f[46])>0 && /^\d+(\.\d{1,2})?$/.test(f[46]) ? String(f[46]) : '';
}
function editor(parent,row){
  if(!row.legacy)add(parent,'p','Month-to-month • No smoking or vaping. See Sections 1.5 and 1.14 for conduct and termination rules.');
  else add(parent,'p','Earlier lease template. This draft retains its original term options.');
  const controls={}, form=add(parent,'div',null,'rb-edit');
  for(const [title,start,end] of groups){
    const group=add(form,'details');
    add(group,'summary',title);
    const grid=add(group,'div',null,'rb-grid');
    if(start===61){utilities(grid,row.fields,controls);continue;}
    const ids=Array.from({length:end-start+1},(_,i)=>start+i);
    if(start===32)ids.splice(ids.indexOf(41),0,...platforms);
    if(start===45){
      group.open=true;
      ids.splice(ids.indexOf(53),0,125);ids.push(126);}
    if(start===89)ids.push(119,120);
    for(const k of ids){
      if(!row.legacy&&[38,39,40,41,42,81,82,83].includes(k))continue;
      if([45,48,114,115].includes(k))continue;
      const [label,,,,,,check]=layout[k];
      const wrap=add(grid,'label',label);
      if(k===72)wrap.style.cssText="grid-column:1/-1;line-height:1.5;white-space:normal;height:auto";
      if(platforms.includes(k))wrap.style.fontStyle='italic';
      const input=add(wrap,k===88||k===89?'textarea':'input');
      controls[k]=input;
      if(check){
        wrap.style.cssText='display:flex;align-items:center;gap:10px;cursor:pointer;margin:0;min-height:40px';
        wrap.prepend(input);
        input.style.cssText='width:21px;height:21px;margin:0;flex:none;cursor:pointer;accent-color:#08796b';
        input.type='checkbox';input.checked=row.fields[k]===true;
        input.onchange=()=>{
          if(input.checked)for(const j of choices.find(a=>a.includes(k))||[])if(j!==k)controls[j].checked=false;
          if(k===39 && input.checked){controls[38].value='';controls[41].checked=controls[42].checked=false;}
        };
      }else{
        input.value=row.fields[k]??'';
        input.maxLength=k===88?10000:500;
        if(amounts.includes(k))input.inputMode='decimal';
        if(k===35)input.readOnly=true;
        if(input.tagName==='TEXTAREA'){input.rows=k===88?6:2;wrap.style.gridColumn='1/-1';}
      }
    }
    if(start===56){
      const suggested=suggestDeposit(row);
      if(suggested){
        controls[56].value=suggested;
        group.open=true;
        add(group,'p','No deposit was saved. This preview suggests one month of base rent. Confirm the amount, change it or enter 0 before sharing.');
      }
      const total=add(group,'strong');
      const updateTotal=()=>{
        const values=[56,57,58].map(k=>controls[k].value.trim().replace(/^\$/,'').replaceAll(',',''));
        const sum=complete({56:values[0],57:values[1],58:values[2]})[11];
        total.textContent='Total Deposits (§1.8) '+(sum?'$'+sum:values.some(Boolean)?'— Check amounts':'— No amount entered');
      };
      for(const k of [56,57,58])controls[k].addEventListener('input',updateTotal);
      updateTotal();
    }
    if(start===88){
      const clause=add(group,'button','+ Add clause','secondary');
      clause.type='button';
      clause.onclick=()=>{
        const input=controls[88];
        input.value+=(input.value.trim()?'\n\n':'')+'Additional clause — ';
        input.focus();
      };
    }
  }
  return ()=>{
    const values={};
    for(const [k,c] of Object.entries(controls)){
      if(c.type==='checkbox'){if(c.checked)values[k]=true;continue;}
      let v=c.value.trim();
      if(!v)continue;
      if(amounts.includes(+k)){
        v=v.replace(/^\$/,'');
        if(!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(v))throw Error('Check the amount for '+layout[k][0]+'.');
        v=v.replaceAll(',','');
      }
      values[k]=v;
    }
    if(values[39]&&(values[38]||values[41]||values[42]))throw Error('Clear fixed term details for month-to-month rentals.');
    if(values[38]&&values[37]&&Date.parse(values[38])<=Date.parse(values[37]))throw Error('End date must follow start date.');
    if(!row.legacy)values[39]='monthly-v1';
    return values;
  };
}
export async function loadShared(client,role,ref=null){
  const root=document.getElementById('sharedLeases');
  const owner=role==='landlord';
  const frame=document.createElement('div');
  root.replaceChildren(frame);
  const notice=add(frame,'p','Loading shared drafts…');
  notice.setAttribute('role','status');
  async function fetchRows(args={}){
    const {data,error}=await client.rpc('rb_shared_leases',{view_as:role,...args});
    if(error){
      if(error.code==='PGRST202')throw Error('Shared leases need the RentBoss1 database update.');
      throw Error(error.code==='P0001'?error.message:'Unable to load or update the lease. Try refreshing.');
    }
    return data.map(row=>{
      const fields=unpack(row.fields);
      const legacy=fields[39]!=='monthly-v1' && (row.revision>1 || !!(fields[38]||fields[40]||fields[41]||fields[42]||fields[82]||fields[83]));
      return {...row,fields,legacy};
    });
  }
  function render(rows,saved=false){
    if(!root.contains(frame))return;
    if(ref)rows=rows.filter(row=>row.ref===ref);
    frame.replaceChildren(notice);
    const toolbar=add(frame,'div');
    const deletion=inlineDeletion(client,toolbar,'shared_drafts',{view:role,label:'shared lease drafts',canAct:()=>root.contains(frame),refresh:async n=>{await loadShared(client,role,ref);const status=root.querySelector('[role=status]');if(status)status.textContent=n+' shared lease draft(s) permanently deleted.';}});
    notice.textContent=saved?'Updated draft shared in both dashboards.':rows.length?'New York • Unsigned drafts for review. Check dates and amounts before signing a separate agreement.':'No shared New York drafts yet.';
    const count=document.getElementById('sharedCount');
    if(count)count.textContent=rows.length+' shared lease draft'+(rows.length===1?'':'s');
    for(const row of rows){
      const f=row.fields;
      const card=add(frame,'article',null,'item rb-history-card');
      const box=add(card,'details',null,'rb-document');
      deletion.attach(card,row.ref,'Select shared lease draft');
      if(ref===row.ref)box.open=true;
      const rent=complete(f)[7];
      add(box,'summary',[row.label||f[32],f[18]||f[19],rent?'$'+rent+' / month':'Rent pending','Revision '+row.revision].join(' · '));
      add(box,'p','Updated '+new Date(row.changed).toLocaleString()+' · '+[f[32],f[33],f[34],f[35],f[36]].filter(Boolean).join(', '));
      if(owner)add(box,'p','Review your email, phone, and notice address. Saving shares every filled field and additional clause with this applicant. Clear anything you want to keep private. The requested move-in date is provisional.');
      else if(f[88])add(box,'p',f[88],'rb-pre');
      if(owner)add(box,'p','Edit the fields here and choose Save and share revision to update the shared draft. Downloaded PDFs are editable local copies. Changes in a PDF reader stay in that file.');
      const get=owner?editor(box,row):()=>f;
      const actions=add(box,'div'),status=add(box,'p');
      status.setAttribute('role','status');
      function button(title,fn){
        const b=add(actions,'button',title);b.type='button';
        b.onclick=async()=>{
          b.disabled=true;status.textContent='Working…';
          try{await fn(get());}catch(e){status.textContent=e.message;}
          finally{b.disabled=false;}
        };
      }
       button(owner?'Download editable draft PDF':'Download lease PDF',async fields=>{
        const blob=await makeLease(fields,owner?'LANDLORD PREVIEW':'REV '+row.revision,row.legacy,owner);
        if(!root.contains(frame))return;
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob);link.download='RentBoss1-draft-'+row.revision+'.pdf';
        link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
        status.textContent='PDF ready.';
      });
      if(owner)button('Save and share revision',async fields=>{
        const deposits=complete(fields)[11];
        if(!confirm('Total Deposits (§1.8) '+(deposits?'$'+deposits:'not entered')+'\nShare these changes, including contact information, with the applicant for '+row.label+'?')){status.textContent='Changes not shared.';return;}
        render(await fetchRows({draft_ref:row.ref,expected_revision:row.revision,new_fields:pack(fields)}),true);
      });
    }
    void deletion.loadEligibility();
  }
  try{
    const rows=await fetchRows(ref?{draft_ref:ref}:{});
    render(rows);
    if(ref && !rows.some(r=>r.ref===ref))notice.textContent='This application has no linked shared New York draft available. Return to Tenant Applications or contact RentBoss1 support. No unrelated tenant draft was selected.';
    frame.querySelector('details[open]')?.scrollIntoView({block:'start'});
  }catch(e){notice.textContent=e.message;}
}
