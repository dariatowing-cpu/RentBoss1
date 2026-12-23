// One renderer and text representation for the preview and the immutable final amendment.
import {layout} from './lease-fields.js';
import {LEASE_FONT_SHA} from './combined-lease-v1.js';
const FIELD_LABELS={19:'Tenant 1 email',20:'Tenant 1 phone',22:'Tenant 2 email',23:'Tenant 2 phone',25:'Tenant 3 email',26:'Tenant 3 phone',29:'Landlord email',30:'Landlord phone',43:'Rent due time',44:'Rent due day',75:'Pets prohibited',76:'Pets allowed as listed',81:'No smoking',82:'Smoking permitted',83:'Smoking outdoors only',84:'Insurance required',85:'Insurance not required',89:'Late fee',91:'Sprinkler system present',92:'No sprinkler system',94:'Rent stabilized',95:'Not rent stabilized',96:'RentBoss1 maintenance requests',98:'Email communications',101:'Contact telephone',124:'Other booking platform'};
export function revisionLines(record){
 const s=record?.snapshot,p=s?.proposal;
 if(s?.format!=='rentboss-amendment-v1'||!p?.fields||typeof p.content!=='string'||typeof p.terms!=='string'||!(/^[a-f0-9]{64}$/.test(record.agreement_sha256||'')))throw Error('Invalid amendment snapshot');
 const state=record.status==='completed'?'COMPLETED':record.status==='sent'?'LANDLORD SIGNED — TENANT REVIEW':'UNSIGNED REVIEW COPY';
 if(record.status==='completed'&&![record.landlord_signature,record.landlord_signed_at,record.tenant_signature,record.tenant_signed_at,record.landlord_consent_version,record.tenant_consent_version].every(Boolean))throw Error('Incomplete signatures');
 const fields=Object.entries(p.fields).sort(([a],[b])=>Number(a)-Number(b)).map(([k,v])=>{
   const label=FIELD_LABELS[k]||layout[k]?.[0];if(!label)throw Error('Unknown amendment field');
   const value=v===true||v==='monthly-v1'?'Selected':v===false?'Not selected':v===''?'Not specified':String(v);
   return label+' [field '+k+']: '+value;
 });
 return [
 'RENTBOSS1 — LEASE REVISION / AMENDMENT',state,
 'Original lease ID: '+s.base_lease_id,'Revision number: '+s.revision_no,
 'Prior revision ID: '+(s.prior_revision_id||'None'),'Prior revision digest: '+(s.prior_revision_sha256||'None'),
 'Original agreement digest: '+s.original_sha256,'Revision agreement digest: '+record.agreement_sha256,
 'Property ID: '+s.property_id,'Property: '+s.property_address,'Landlord: '+s.landlord_name,'Tenant: '+s.tenant_name,'',
 'REVISED TERMS FOR REVIEW',
 'Read this amendment together with the original signed lease and prior completed amendments. The original documents remain unchanged. This revision is proposed until both original parties sign. Review the revised wording and field entries together before signing; resolve any inconsistency before you consent.',
 '', 'REVISED AGREEMENT WORDING',p.content,'','REVISED FIELD ENTRIES',...fields,
 '', 'ADDITIONAL TERMS',p.terms||'None entered','',
 'ELECTRONIC SIGNATURE RECORD',
 'Landlord: '+(record.landlord_signature||'Not signed'),
 'Landlord signed at (UTC): '+(record.landlord_signed_at||'Not signed'),
 'Landlord consent version: '+(record.landlord_consent_version||'Not recorded'),
 'Tenant: '+(record.tenant_signature||'Not signed'),
 'Tenant signed at (UTC): '+(record.tenant_signed_at||'Not signed'),
 'Tenant consent version: '+(record.tenant_consent_version||'Not recorded')
 ];
}
function normalized(text){
 const s=String(text).replace(/\r\n?/g,'\n').replace(/\t/g,'    ');
 if(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(s))throw Error('Unsupported invisible control character in lease');
 return s;
}
export function revisionText(record){return revisionLines(record).map(normalized).join('\n');}
async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
export async function buildRevisionPDF(record,{pdfLib,fontkit,fontBytes}){
 if(await digest(fontBytes)!==LEASE_FONT_SHA)throw Error('Lease font integrity check failed');
 const pdf=await pdfLib.PDFDocument.create();pdf.registerFontkit(fontkit);
 const font=await pdf.embedFont(fontBytes,{subset:true});const glyphs=new Set(font.getCharacterSet());
 const text=revisionText(record);
 for(const ch of text)if(ch!=='\n'&&!glyphs.has(ch.codePointAt(0)))throw Error('Unsupported character in agreement; correct the text before signing');
 const ink=pdfLib.rgb(.09,.15,.20), muted=pdfLib.rgb(.25,.33,.39);
 const size=10.5,lineHeight=15,maxWidth=516;
 let page,y;
 function next(){
   if(pdf.getPageCount()>=160)throw Error('Amendment exceeds supported PDF size');
   page=pdf.addPage([612,792]);y=739;
 }
 function line(value){if(y<58)next();if(value)page.drawText(value,{x:48,y,size,font,color:ink});y-=lineHeight;}
 function wrap(raw){
   if(!raw){line('');return;}
   let out='';
   for(const word of raw.split(/(\s+)/)){
     if(out&&font.widthOfTextAtSize(out+word,size)>maxWidth){line(out.trimEnd());out='';}
     for(const ch of word){if(out&&font.widthOfTextAtSize(out+ch,size)>maxWidth){line(out);out='';}out+=ch;}
   }
   if(out)line(out.trimEnd());
 }
 next();for(const raw of text.split('\n'))wrap(raw);
 const pages=pdf.getPages();
 for(let i=0;i<pages.length;i++)pages[i].drawText('RentBoss1 | Revision '+record.snapshot.revision_no+' | '+(i+1)+' / '+pages.length,{x:48,y:30,size:9,font,color:muted});
 const fixed=new Date(record.tenant_signed_at||record.landlord_signed_at||'2000-01-01T00:00:00Z');
 if(!Number.isFinite(fixed.getTime()))throw Error('Invalid signature date');
 pdf.setCreationDate(fixed);pdf.setModificationDate(fixed);pdf.setTitle('RentBoss1 lease revision '+record.snapshot.revision_no);pdf.setCreator('RentBoss1');pdf.setProducer('RentBoss1 revision renderer v1');
 const bytes=await pdf.save();if(bytes.length>10485760)throw Error('Amendment PDF too large');
 return bytes;
}
export async function verifiedRevisionBlob(data){
 if(typeof data?.pdf!=='string'||!(/^[a-f0-9]{64}$/.test(data.sha256||'')))throw Error('Revision PDF unavailable');
 const bytes=Uint8Array.from(atob(data.pdf),c=>c.charCodeAt(0));
 if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-'||await digest(bytes)!==data.sha256)throw Error('Revision PDF integrity verification failed');
 return new Blob([bytes],{type:'application/pdf'});
}
