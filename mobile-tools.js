(()=>{

 function update(nav){
  const tabs=nav.querySelector('.rb-portal-tabs');
  if(!tabs)return;
  const links=[...nav.querySelectorAll('a.rb-portal-tab')];
  if(!links.length){nav.querySelector('.rb-jump')?.remove();return;}
  let select=nav.querySelector('.rb-jump');
  if(!select){
   select=document.createElement('select');select.className='rb-jump';
   select.setAttribute('aria-label','Jump to a dashboard section');
   select.onchange=()=>{if(select.value==='')return;const a=nav.querySelectorAll('a.rb-portal-tab')[Number(select.value)];select.value='';a?.click();};
   tabs.after(select);
  }
  const labels=links.map(a=>a.textContent.trim());
  const current=links.find(a=>a.getAttribute('aria-current')==='page');
  const prompt=current?current.textContent.trim()+' · All sections':'All dashboard sections…';
  if(select.dataset.labels===JSON.stringify(labels)){if(select.options[0].text!==prompt)select.options[0].text=prompt;return;}
  select.dataset.labels=JSON.stringify(labels);
  select.replaceChildren(new Option(prompt,''),...labels.map((s,i)=>new Option(s,i)));
 }
 function start(){
  const root=document.querySelector('.rb-portal-nav');
  if(!root)return false;
  new MutationObserver(()=>update(root)).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-current']});
  update(root);return true;
 }
 if(!start()){
  const observer=new MutationObserver(()=>{if(start())observer.disconnect();});
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
 }
})();
