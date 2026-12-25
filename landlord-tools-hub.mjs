// Host lifecycle for the optional tools. Only an opened tool requests its own data.
export function bindLandlordToolPanels({ledger,upkeep,client,ownerId,allowed,loaders}){
 let closed=false;
 const cleanups=[];
 for(const [name,panel,root,key] of [['ledger',ledger,ledger.querySelector('div[id]'),'mountLedgerTools'],['upkeep',upkeep,upkeep.querySelector('div[id]'),'mountUpkeepTools']]){
  let launched=false;
  const open=async()=>{
   if(launched||closed||!allowed()||!panel.open||!panel.isConnected)return;
   launched=true;
   root.textContent='Loading…';
   try{
    const module=await loaders[name]();
    if(closed||!allowed()||!root.isConnected)return;
    const cleanup=await module[key](root,client,ownerId,()=>!closed&&allowed());
    if(typeof cleanup==='function'){if(closed)cleanup();else cleanups.push(cleanup);}
    else if(cleanup&&typeof cleanup.close==='function'){if(closed)cleanup.close();else cleanups.push(()=>cleanup.close());}
   }catch{
    if(!closed&&allowed()&&root.isConnected){launched=false;root.textContent='This tool could not load. Close it and try again.';}
   }
  };
  panel.addEventListener('toggle',open);cleanups.push(()=>panel.removeEventListener('toggle',open));
  if(panel.open)void open();
 }
 return ()=>{
  if(closed)return;closed=true;for(const f of cleanups){try{f();}catch{}}
  for(const p of [ledger,upkeep]){p.open=false;p.querySelector('div[id]').replaceChildren();}
 };
}
