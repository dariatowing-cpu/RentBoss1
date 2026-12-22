import {createClient} from "npm:@supabase/supabase-js@2.95.0";
const url=Deno.env.get("SUPABASE_URL")!;
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const token=Deno.env.get("RED_TRENDS_STAGING_TOKEN");
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(b=>b.toString(16).padStart(2,"0")).join("");
Deno.serve(async(req:Request)=>{
  const reply=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
  if(req.method!=="POST")return reply(405);
  try{
    // Red Trends sends unsigned callbacks; this secret must be randomly generated per staging order.
    const callback=new URL(req.url).searchParams.get("token")||"";
    if(!/^[a-f0-9]{64}$/.test(callback)||!token)return reply(401);
    const raw=await req.text();if(raw.length>65536)return reply(413);
    const b=JSON.parse(raw);
    const id=b?.eventName==="reorder"?b.applicationId:b?.id;
    const ref=b?.eventName==="reorder"?b.yourReference:b?.extendedFields?.webhook_data?.yourReference;
    if(typeof id!=="string"||!/^[0-9]{1,30}$/.test(id)||typeof ref!=="string")return reply(400);
    const db=createClient(url,key,{auth:{persistSession:false}});
    const digest=await hash(callback);
    const {data:r,error}=await db.from("rb_rt4_trials")
      .select("application_id,provider_id,provider_reference,provider_checked_at")
      .eq("provider_id",id).eq("provider_reference",ref).eq("callback_hash",digest).maybeSingle();
    if(error||!r)return reply(401);
    if(r.provider_checked_at&&Date.now()-Date.parse(r.provider_checked_at)<30000)return reply(204);
    const res=await fetch("https://api.staging.redtrends.com/v4/applications/"+id,{
      method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},
      redirect:"error",signal:AbortSignal.timeout(10000)
    });
    if(!res.ok)return reply(502);
    const actual=await res.json();
    if(actual.id!==id||actual.extendedFields?.webhook_data?.yourReference!==ref)return reply(409);
    const status=["Pending","Processing","Completed","Merged"].includes(actual.status)?actual.status:"Unknown";
    let update=db.from("rb_rt4_trials").update({provider_status:status,provider_paid:actual.isPaid===true,provider_checked_at:new Date().toISOString()})
      .eq("application_id",r.application_id).eq("provider_id",id).eq("callback_hash",digest);
    update=r.provider_checked_at?update.eq("provider_checked_at",r.provider_checked_at):update.is("provider_checked_at",null);
    const {error:ue}=await update;if(ue)return reply(500);
    return reply(204);
  }catch{return reply(400)}
});
