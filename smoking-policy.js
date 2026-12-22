export const smokingPolicies = Object.freeze({
  none: 'No smoking allowed on the property',
  outside: 'Smoking permitted outside only'
});
export function smokingPolicy(property) {
  const value=property?.rb_amenities?.smoking_policy ?? property?.smoking_policy;
  return typeof value==='string' && Object.hasOwn(smokingPolicies,value)?value:'';
}
export function selectSmokingPolicy(none,outside) {
  if(none&&outside) throw new Error('Select only one smoking policy.');
  return none?'none':outside?'outside':'';
}
export function bindSmokingPolicy(none,outside) {
  none.addEventListener('change',()=>{if(none.checked)outside.checked=false;});
  outside.addEventListener('change',()=>{if(outside.checked)none.checked=false;});
}
