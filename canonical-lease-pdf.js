// Both parties retrieve the same immutable bytes, never regenerate final copies in the browser.
export async function canonicalLeasePDF(client,leaseId){
  const result=await client.rpc('rb_read_master_pdf',{p_lease_id:leaseId});
  if(result.error)throw Error('Canonical signed PDF is unavailable. Refresh or contact support.');
  let data=result.data;
  if(!data){
    const generated=await client.functions.invoke('master-lease-pdf',{body:{leaseId}});
    if(generated.error||!generated.data)throw Error('Canonical PDF generation is unavailable. Please retry or contact support.');
    data=generated.data;
  }
  if(typeof data.pdf!=='string'||!(/^[a-f0-9]{64}$/i.test(data.sha256)))throw Error('Signed PDF verification failed.');
  const bytes=Uint8Array.from(atob(data.pdf),c=>c.charCodeAt(0));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==data.sha256.toLowerCase()||new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('Signed PDF integrity verification failed.');
  return new Blob([bytes],{type:'application/pdf'});
}
