// Bind a dashboard to one verified identity for its entire lifetime.
// A new identity needs a fresh document so it cannot inherit rendered records.
export function watchPortal(client, approved, browser = window) {
  let owner, observed, closed = false, revision = 0;
  function close() {
    if (closed) return;
    closed = true;
    browser.document.documentElement.hidden = true;
    browser.location.reload();
  }
  function bind(id) {
    if (!id || (observed !== undefined && observed !== id) || (owner && owner !== id)) close();
    if (closed) return false;
    owner = id;
    return true;
  }
  async function recheck() {
    if (!owner || closed) return;
    const current = ++revision;
    try {
      const {data, error} = await client.auth.getUser();
      if (current !== revision || closed) return;
      if (error || data?.user?.id !== owner) return close();
      if (!await approved(owner) && current === revision) close();
    } catch {
      if (current === revision) close();
    }
  }
  client.auth.onAuthStateChange((event, session) => {
    observed = session?.user?.id ?? null;
    if (!owner || closed) return;
    if (event === 'SIGNED_OUT' || observed !== owner) return close();
    // Run Supabase queries outside the Auth callback.
    if (event !== 'INITIAL_SESSION') setTimeout(recheck, 0);
  });
  browser.addEventListener('focus', recheck);
  browser.addEventListener('pagehide', () => {
    browser.document.documentElement.hidden = true;
  });
  browser.addEventListener('pageshow', event => {
    if (event.persisted) close();
  });
  return bind;
}
