import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { probeSandbox } from "./probe.ts";
const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const allowed = new Set(["https://rentboss1.com", "https://www.rentboss1.com", "https://dariatowing-cpu.github.io"]);
const gate = new Map<string,number>();
function isServerKey(key: string): boolean {
  if (!key) return false;
  if (service && key === service) return true;
  try {
    const keys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return key.startsWith("sb_secret_") && Object.values(keys).some(value => typeof value === "string" && value === key);
  } catch { return false; }
}
Deno.serve(async req => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin",
    "Access-Control-Allow-Origin": allowed.has(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
  const respond = (value: Record<string,unknown>, status=200) => new Response(JSON.stringify({...value,mode:"sandbox",paid_orders_enabled:false}),{status,headers});
  if(origin&&!allowed.has(origin)) return respond({error:"Origin denied"},403);
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(req.method!=="POST") return respond({error:"POST required"},405);
  try {
    const authorization = req.headers.get("authorization")||"";
    const bearer=authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const apiKey=req.headers.get("apikey") || "";
    let actor="service-role";
    // Modern secret keys are supplied on apikey; validate them against server-only env.
    // JWT verification is handled here for user calls via auth.getUser.
    if(!isServerKey(apiKey) && !(service && bearer === service)) {
      if(!bearer) return respond({error:"Sign in"},401);
      const client=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
      const { data:{user},error }=await client.auth.getUser(bearer);
      if(error||!user) return respond({error:"Sign in"},401);
      const {data:profile,error:profileError}=await client.from("landlords").select("status").eq("id",user.id).maybeSingle();
      if(profileError||profile?.status!=="approved") return respond({error:"Approved landlord required"},403);
      actor=user.id;
    }
    const raw=await req.text();
    if(raw.length>256)return respond({error:"Request too large"},413);
    let body;try{body=JSON.parse(raw)}catch{return respond({error:"Invalid request"},400)}
    if(!body||body.action!=="check_auth"||Object.keys(body).length!==1)return respond({error:"Only the diagnostic action is enabled"},400);
    const now=Date.now();
    for(const [key,time] of gate) if(now-time>=60000)gate.delete(key);
    if(gate.has(actor))return respond({state:"rate_limited"},429);
    gate.set(actor,now);
    const result=await probeSandbox(Deno.env.get("RED_TRENDS_STAGING_TOKEN"));
    return respond(result);
  } catch {return respond({state:"unavailable"},500)}
});
