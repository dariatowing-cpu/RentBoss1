
const SUPABASE_URL =
  'https://vuhavhknmgyiyqfakfyj.supabase.co';

const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_cRaWAwV8Eaajv5ffWCt8Xg_Kb-U_aZ3';

let clientPromise = null;

export async function db() {
  if (!clientPromise) {
    clientPromise = (async () => {
      const { createClient } = await import(
        'https://esm.sh/@supabase/supabase-js@2.120.0'
      );

      return createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY,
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


// Only trusted backend code can assign app_metadata.role.
export function isTenant(user) {
  return Boolean(user?.id && !user.is_anonymous && user.app_metadata?.role === 'tenant');
}

export function protectSession(client, userId, container, allowed = () => true) {
  function leave() {
    container.hidden = true;
    location.replace('login.html');
  }
  client.auth.onAuthStateChange((event, session) => {
    if (session?.user?.id !== userId || !allowed(session.user)) leave();
  });
  window.addEventListener('pagehide', () => { container.hidden = true; });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
}
