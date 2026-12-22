
// MASTER-LEASE-STAGING ONLY. Fail closed rather than connecting a test UI
// to RentBoss1's production database. Restore reviewed production config only
// during an explicitly approved release, never while testing.
function stagingConnection(){
  const cfg=globalThis.RENTBOSS_STAGING_CONFIG;
  if(!cfg?.url||!cfg?.publishableKey)throw Error('Isolated staging database configuration required.');
  const url=new URL(cfg.url);
  const isolated=url.origin==='https://upwdrdrwolubepdqywcy.supabase.co'
    || (['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&url.protocol==='http:');
  if(!isolated||url.username||url.password||url.pathname!=='/'||url.search||url.hash)
    throw Error('Refusing to connect staging to an unverified database.');
  if(!/^sb_publishable_/.test(cfg.publishableKey))
    throw Error('Use the staging publishable key, never a service role key.');
  return cfg;
}

let clientPromise = null;

export async function db() {
  if (!clientPromise) {
    clientPromise = (async () => {
      const {url, publishableKey}=stagingConnection();
      const { createClient } = await import(
        'https://esm.sh/@supabase/supabase-js@2.120.0'
      );

      return createClient(
        url,
        publishableKey,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      );
    })().catch(error => {
      clientPromise = null;
      throw error;
    });
  }

  return clientPromise;
}

export function $(id) {
  return document.getElementById(id);
}

export function say(message, isError = false) {
  const element =
    document.getElementById('notice') ||
    document.getElementById('message');

  if (element) {
    element.textContent = message;
    element.style.color = isError
      ? '#b32635'
      : '#08796b';
  }
}

