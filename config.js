const authPreview = location.origin === 'http://localhost:4173';
const SUPABASE_URL = authPreview ? 'https://gimlgchekznoszmrxabk.supabase.co' :
  'https://vuhavhknmgyiyqfakfyj.supabase.co';

const SUPABASE_PUBLISHABLE_KEY = authPreview ? 'sb_publishable_EUOBUJTXg-GKrqHDBnepkw_bvQIrTGK' :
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

