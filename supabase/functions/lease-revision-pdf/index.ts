// Trusted renderer; release flags default to disabled. No caller-provided PDF bytes or agreement terms.
import {createClient} from "npm:@supabase/supabase-js@2.120.0";
import * as pdfLib from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";
import {buildRevisionPDF} from "../../../revision-document.js";
const url=Deno.env.get("SUPABASE_URL")!;
const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const originAllowed=Deno.env.get("RB_LEASE_ORIGIN") || "https://rentboss1.com";
const fontUrl=Deno.env.get("RB_REVISION_FONT_URL") || "https://raw.githubusercontent.com/dariatowing-cpu/RentBoss1/5a37d45f52cde434a792a51dec4ad1927831133f/assets/lease-unicode.ttf";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function base64(bytes:Uint8Array){let binary="";for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(binary);}
async function sha(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");}
Deno.serve(async request=>{
 const cors={"Access-Control-Allow-Origin":originAllowed||"null","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
 const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(!originAllowed||!fontUrl?.startsWith("https://"))return response({error:"Revision renderer not configured"},503);
 const origin=request.headers.get("Origin");if(origin&&origin!==originAllowed)return response({error:"Origin not allowed"},403);
 if(request.method==="OPTIONS")return new Response(null,{headers:cors});
 if(request.method!=="POST")return response({error:"Method not allowed"},405);
 const auth=request.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))return response({error:"Sign in required"},401);
 try{
  const caller=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await caller.auth.getUser(auth.slice(7));
  if(authError||!user)return response({error:"Sign in required"},401);
  const body=await request.json(),mode=body?.mode;
  const id=mode==="preview"?body.leaseId:body.revisionId;
  if(!["preview","review","final"].includes(mode)||typeof id!=="string"||!uuid.test(id))return response({error:"Invalid request"},400);
  const recordResult=mode==="preview"?await caller.rpc("rb_preview_revision",{p_lease_id:id}):await caller.rpc("rb_get_lease_revision",{p_revision_id:id});
  if(recordResult.error||!recordResult.data)return response({error:"Revision unavailable or not ready for review"},403);
  const record=recordResult.data;
  if(mode==="final"){
   if(record.status!=="completed")return response({error:"Both signatures required"},409);
   const prior=await caller.rpc("rb_read_revision_pdf",{p_revision_id:id});
   if(prior.error)return response({error:"PDF lookup failed"},503);
   if(prior.data)return response(prior.data);
  }
  const fontResponse=await fetch(fontUrl,{redirect:"error"});
  if(!fontResponse.ok)return response({error:"Lease font unavailable"},503);
  const fontBytes=await fontResponse.arrayBuffer();
  let bytes:Uint8Array;
  try{bytes=await buildRevisionPDF(record,{pdfLib,fontkit,fontBytes});}
  catch{return response({error:"Unable to render revision. Review unsupported characters or document length."},422);}
  const pdf=base64(bytes),sha256=await sha(bytes);
  const service=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  if(mode==="preview"){
   const attested=await service.rpc("rb_record_revision_review",{p_lease_id:id,p_agreement_sha256:record.agreement_sha256});
   if(attested.error)return response({error:"Review verification failed"},503);
   return response({pdf,sha256,record});
  }
  if(mode==="review")return response({pdf,sha256,record});
  const saved=await service.rpc("rb_store_revision_pdf",{p_revision_id:id,p_pdf_base64:pdf});
  if(saved.error)return response({error:"Canonical revision PDF storage failed"},503);
  const final=await caller.rpc("rb_read_revision_pdf",{p_revision_id:id});
  if(final.error||!final.data)return response({error:"Canonical revision PDF unavailable"},503);
  return response(final.data);
 }catch{return response({error:"Unable to process revision PDF"},500);}
});
