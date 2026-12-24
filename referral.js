// Keep the first external source in this tab until registration succeeds.
const key = 'rentboss.signupSource';
function capture() {
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
  } catch { /* Storage may be disabled. */ }

  const params = new URLSearchParams(location.search);
  const tag = params.get('utm_source') || params.get('ref') || '';
  let source = /^[a-z0-9][a-z0-9_.-]{0,79}$/i.test(tag) ? tag.toLowerCase() : '';
  if (!source && /^https?:\/\//i.test(document.referrer)) {
    const host = new URL(document.referrer).hostname.replace(/^www\./, '');
    if (host !== location.hostname.replace(/^www\./, '') &&
        host !== 'rentboss1.com' && !host.endsWith('.rentboss1.com')) source = host;
  }
  if (source) {
    try { sessionStorage.setItem(key, source); } catch { /* Use this page only. */ }
  }
  return source || 'Direct / unknown';
}
export const referralSource = capture();
const inviteKey='rentboss.invite.v1';
function captureInvite(){
  let token=new URLSearchParams(location.search).get('invite')||'';
  try{
    if(!/^[a-f0-9]{32}$/.test(token))token=sessionStorage.getItem(inviteKey)||'';
    else sessionStorage.setItem(inviteKey,token);
  }catch{}
  if(!/^[a-f0-9]{32}$/.test(token))return '';
  for(const a of document.querySelectorAll('a[href]')){
    const target=new URL(a.href,location.href);
    if(target.origin===location.origin&&target.pathname.endsWith('/register.html')){
      target.searchParams.set('invite',token);a.href=target.href;
    }
  }
  return token;
}
export const inviteCode=captureInvite();
export function clearReferral() {
  try{sessionStorage.removeItem(inviteKey);}catch{}
  try { sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
}
