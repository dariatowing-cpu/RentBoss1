// Shared test-only panel. Retains existing dashboard, lease, and external invitation code.
export function mountScreening(client, root, role, initialRef="") {
  let closed=false,busy=false,selected=initialRef;
  const el=(tag,text)=>{const x=document.createElement(tag);if(text)x.textContent=text;return x};
  const box=el("div"), status=el("p"), list=el("div");
  status.setAttribute("role","status");
  box.append(el("h3","Red Trends v4 — simulation"),el("p","No payment, report, or screening order will be sent. Only designated fictional test applications are available."),status,list);
  root.replaceChildren(box);
  const request=async(body)=>{
    const {data,error}=await client.functions.invoke("red-trends-v4-trial",{body:{role,...body}});
    if(error||data?.error)throw Error("Action unavailable. Refresh or contact the administrator.");
    return data;
  };
  async function load(change){
    if(closed||busy)return;busy=true; list.inert=true;
    try{
      if(change)await request(change);
      const {entries}=await request({action:"list"});
      if(closed)return;list.replaceChildren();
      status.textContent=change?"Test state saved. No charge.":"";
      if(!entries.length){list.append(el("p","No enabled test applications."));return}
      const select=el("select");select.setAttribute("aria-label","Test application");
      for(const row of entries){const opt=el("option","Test "+row.application_id.slice(-8));opt.value=row.application_id;select.append(opt)}
      select.value=entries.some(r=>r.application_id===selected)?selected:entries[0].application_id;
      const card=el("div");
      function show(){
        selected=select.value;
        const row=entries.find(r=>r.application_id===selected);card.replaceChildren();
        card.append(el("p","Status: "+row.phase),el("p",row.payer?"Simulated payer: "+row.payer:""));
        const action=(label,name,extra={})=>{
          const button=el("button",label);button.type="button";
          button.onclick=()=>load({action:name,ref:row.application_id,version:row.version,...extra});
          card.append(button);return button;
        };
        if(role==="landlord"&&row.phase==="new"){
          const payer=el("select"); payer.setAttribute("aria-label","Simulated payer");
          for(const p of ["landlord","tenant"]){const o=el("option",p+" (simulation, $0)");o.value=p;payer.append(o)}
          card.append(payer);
          const button=el("button","Request simulated consent");button.type="button";
          button.onclick=()=>{if(confirm("Invite the fictional test tenant? No screening will run."))load({action:"invite",ref:row.application_id,version:row.version,payer:payer.value,confirmed:true})};
          card.append(button);
        }
        if(role==="tenant"&&row.phase==="invited"){
          card.append(el("p","This is a test-only disclosure, not authorization for a consumer report. No information will be transmitted to Red Trends."));
          const accept=action("Consent to simulation","consent",{confirmed:true});accept.onclick=()=>{if(confirm("I consent to the fictional simulation only."))load({action:"consent",ref:row.application_id,version:row.version,confirmed:true})};
          action("Decline","decline");
        }
        if(role==="tenant"&&row.phase==="consented")action("Simulate completion — $0","simulate");
      }
      select.onchange=show;list.append(select,card);show();
    }catch(e){if(!closed)status.textContent=e.message}
    finally{busy=false;list.inert=false}
  }
  const refresh=el("button","Refresh");refresh.type="button";refresh.onclick=()=>load();box.append(refresh);
  void load();
  return ()=>{closed=true;root.replaceChildren()};
}
