import { createClient } from "npm:@supabase/supabase-js@2.95.0";
const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const allowed = new Set(["https://rentboss1.com","https://www.rentboss1.com","https://dariatowing-cpu.github.io"]);
// An isolated preview may be hosted on a different explicitly configured HTTPS origin.
const previewOrigin = Deno.env.get("RED_TRENDS_TRIAL_ALLOWED_ORIGIN");
if (previewOrigin) {
  try {
    const parsed = new URL(previewOrigin);
    if (parsed.protocol === "https:" && parsed.origin === previewOrigin) allowed.add(previewOrigin);
  } catch { /* invalid configuration: reject that origin */ }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = "application_id,phase,payer,consented_at,consent_version,version";
const trial = { mode: "simulation", paid_orders_enabled: false, package_id: 52, package_name: "Premier" } as const;
const actions = new Set(["list", "invite", "consent", "decline", "simulate", "check_connection", "vendor_status"]);

// Only synthetic run metadata, never provider report contents or credentials.
async function checkConnection(admin:any) {
  const {data,error}=await admin.from("rb_rt52_sandbox_run").select("state,application_status,report_count,completed_count,http_status").eq("id","premier-doc-fixture-v1").maybeSingle();
  if(error||!data)return {state:"not_configured",package_id:52};
  return {state:data.state==="submitted"?"verified":data.state,package_id:52,application_status:data.application_status,report_count:data.report_count,completed_count:data.completed_count,http_status:data.http_status};
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const headers = {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",
    "Access-Control-Allow-Origin":allowed.has(origin)?origin:"null",
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Access-Control-Allow-Methods":"POST, OPTIONS"};
  const out = (data:Record<string,unknown>,status=200) => new Response(JSON.stringify({...data,...trial}),{status,headers});
  if (origin && !allowed.has(origin)) return out({error:"Origin denied"},403);
  if (req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if (req.method!=="POST") return out({error:"POST required"},405);
  try {
    const auth=req.headers.get("authorization")||"";
    if (!auth.startsWith("Bearer ")) return out({error:"Sign in"},401);
    const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
    const {data:{user},error:authErr}=await client.auth.getUser(auth.slice(7));
    if(authErr||!user) return out({error:"Sign in"},401);
    const raw=await req.text();
    if(raw.length>4096) return out({error:"Request too large"},413);
    let b;try{b=JSON.parse(raw)}catch{return out({error:"Invalid JSON"},400)}
    if(!b||!["landlord","tenant"].includes(b.role))return out({error:"Invalid role"},400);
    if(!actions.has(b.action))return out({error:"Action unavailable"},409);
    const owner=b.role==="landlord";
    if(["check_connection","vendor_status"].includes(b.action)&&!owner)return out({error:"Landlord test only"},403);
    const roleColumn=owner?"landlord_id":"tenant_id";
    const admin=createClient(url,secret,{auth:{persistSession:false}});
    if(owner){
      const {data,error}=await client.from("landlords").select("status").eq("id",user.id).maybeSingle();
      if(error||data?.status!=="approved")return out({error:"Landlord not approved"},403);
    } else {
      const {data,error}=await client.rpc("rb_tenant_status");
      if(error||data!=="approved")return out({error:"Tenant not approved"},403);
    }
    if(b.action==="vendor_status")return out(await checkConnection(admin));
    let q=client.from("applications").select("id,landlord_id,tenant_id").eq(roleColumn,user.id)
      .not("tenant_id","is",null);
    if(b.action!=="list"){
      if(typeof b.ref!=="string"||!uuid.test(b.ref))return out({error:"Invalid application"},400);
      q=q.eq("id",b.ref);
    }
    const {data:apps,error:ae}=await q.limit(200);
    if(ae)throw Error("Application lookup failed");
    const ids=(apps||[]).filter(a=>a.landlord_id!==a.tenant_id&&a.landlord_id&&a.tenant_id).map(a=>a.id);
    if(!ids.length)return b.action==="list"?out({entries:[]}):out({error:"Not available"},404);
    const {data:rows,error:re}=await admin.from("rb_rt4_trials").select(fields).in("application_id",ids);
    if(re)throw Error("Trial lookup failed");
    if(b.action==="list")return out({entries:(rows||[]).filter(r=>owner||r.phase!=="new")});
    const row=rows?.find(r=>r.application_id===b.ref);
    if(!row)return out({error:"Test application not enabled"},404);
    if(b.version!==row.version)return out({error:"Refresh and try again"},409);
    // Only an approved landlord with an allowlisted, owned synthetic application can
    // initiate this fixed-fixture GET. Do not save a provider response or alter test state.
    if(b.action==="check_connection")return out({connection:await checkConnection(admin)});
    let patch:Record<string,unknown>={};
    if(owner&&b.action==="invite"&&row.phase==="new"&&["landlord","tenant"].includes(b.payer)&&b.confirmed===true){
      patch={phase:"invited",payer:b.payer};
    }else if(!owner&&b.action==="consent"&&row.phase==="invited"&&b.confirmed===true){
      patch={phase:"consented",consented_at:new Date().toISOString(),consent_version:"simulation-premier-52-v1"};
    }else if(!owner&&b.action==="decline"&&row.phase==="invited"){
      patch={phase:"declined"};
    }else if(!owner&&b.action==="simulate"&&row.phase==="consented"&&row.consented_at&&row.consent_version==="simulation-premier-52-v1"){
      patch={phase:"simulated"};
    }else return out({error:"Action unavailable"},409);
    const {data,error}=await admin.from("rb_rt4_trials").update({...patch,version:row.version+1,updated_at:new Date().toISOString()})
      .eq("application_id",row.application_id).eq("version",row.version).select(fields).maybeSingle();
    if(error)throw Error("Update failed");
    if(!data)return out({error:"Refresh and try again"},409);
    return out({entry:data,notice:"Simulation only. No charge or provider order."});
  }catch{return out({error:"Screening test unavailable; no paid order was sent"},500)}
});

