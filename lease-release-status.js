// Fail closed when the new SQL has not been installed or access is revoked.
// Do not disable the pre-existing lease workflow while this release is held.
export const disabledLeaseRelease=()=>({masterEnabled:false,revisionAvailable:false,revisionEnabled:false});
export async function leaseReleaseStatus(client){
 try{
  const {data,error}=await client.rpc('rb_lease_release_status');
  if(error||!data||typeof data!=='object')return disabledLeaseRelease();
  return {masterEnabled:data.master_enabled===true,revisionAvailable:data.revision_available===true,revisionEnabled:data.revision_enabled===true&&data.master_enabled===true};
 }catch{return disabledLeaseRelease();}
}
