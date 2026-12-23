// Trusted renderer. Release flags must stay disabled until hosted signing verification passes.
// Render from the authenticated, completed database snapshot; never accept PDF bytes from a caller.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import * as pdfLib from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";
import { buildLeasePDF } from "../../../combined-lease-v1.js";
const url=Deno.env.get("SUPABASE_URL")!;
const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const allowedOrigin=Deno.env.get("RB_LEASE_ORIGIN") || "https://rentboss1.com";
const templateUrl=Deno.env.get("RB_MASTER_TEMPLATE_URL") || "https://raw.githubusercontent.com/dariatowing-cpu/RentBoss1/5a37d45f52cde434a792a51dec4ad1927831133f/ny-lease.pdf";
Deno.serve(async request=>{
 const origin=request.headers.get("Origin");
 const cors={"Access-Control-Allow-Origin":allowedOrigin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(origin&&origin!==allowedOrigin)return respond({error:"Origin not allowed"},403);
 if(request.method==="OPTIONS")return new Response(null,{headers:cors});
 if(request.method!=="POST")return respond({error:"Method not allowed"},405);
 const auth=request.headers.get("Authorization")??"";
 if(!auth.startsWith("Bearer "))return respond({error:"Sign in required"},401);
 try{
  const caller=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await caller.auth.getUser(auth.slice(7));
  if(authError||!user)return respond({error:"Sign in required"},401);
  const {leaseId}=await request.json();
  if(typeof leaseId!=="string"||!(/^[0-9a-f-]{36}$/i.test(leaseId)))return respond({error:"Invalid lease ID"},400);
  const {data:row,error}=await caller.from("lease_drafts").select("*").eq("id",leaseId).maybeSingle();
  if(error||!row||row.status!=="completed"||![row.landlord_id,row.tenant_id].includes(user.id))return respond({error:"Lease unavailable"},403);
  const previous=await caller.rpc("rb_read_master_pdf",{p_lease_id:leaseId});
  if(previous.error)return respond({error:"PDF storage unavailable"},503);
  if(previous.data)return respond(previous.data);
  // The only allowed template URL is configured by the deployer and its content hash is checked by buildLeasePDF.
  if(!templateUrl?.startsWith("https://"))return respond({error:"Template not configured"},503);
  const fontUrl=new URL("assets/lease-unicode.ttf",templateUrl);
  const fontResponse=await fetch(fontUrl,{redirect:"error"});
  if(!fontResponse.ok)return respond({error:"Lease font unavailable"},503);
  const fontBytes=await fontResponse.arrayBuffer();
  const blob=await buildLeasePDF(row,"",{pdfLib,fontkit,fontBytes,fetch:()=>fetch(templateUrl,{redirect:"error"})});
  const bytes=new Uint8Array(await blob.arrayBuffer());
  let binary="";for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  const service=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const saved=await service.rpc("rb_store_master_pdf",{p_lease_id:leaseId,p_pdf_base64:btoa(binary)});
  if(saved.error)return respond({error:"PDF storage failed"},503);
  const canonical=await caller.rpc("rb_read_master_pdf",{p_lease_id:leaseId});
  if(canonical.error||!canonical.data)return respond({error:"PDF retrieval failed"},503);
  return respond(canonical.data);
 }catch{return respond({error:"Unable to generate canonical PDF. Contact support."},500);}
});
