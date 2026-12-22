// Shared staging-only panel. Never fall back to the live screening or payment function.
const phases = {
  new: "Ready to invite", invited: "Awaiting test consent",
  consented: "Simulation consent recorded", declined: "Test invitation declined",
  simulated: "Simulation complete"
};
const connectionMessages = {
  verified: "Sandbox API authentication verified. No screening or payment was requested.",
  not_configured: "Sandbox connection not configured. Ask the administrator to set a staging token and existing test application ID.",
  auth_rejected: "Sandbox credentials rejected. Ask the administrator to check the staging token.",
  fixture_unavailable: "The configured sandbox test application was not found or is inaccessible.",
  rate_limited: "Sandbox rate limit reached. Wait before checking again.",
  unavailable: "Sandbox connection unavailable. Try again later."
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
export function mountScreening(client, root, role, initialRef = "") {
  let closed = false, busy = false, selected = initialRef || "";
  const box = el("div"), status = el("p", "", "rt-message"), list = el("div");
  const header = el("div", undefined, "rt-row");
  const refresh = el("button", "Refresh", "secondary");
  refresh.type = "button";
  header.append(el("h3", "Red Trends v4 — staging"), refresh);
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  box.append(header, el("p", "Simulation only · $0 · Paid orders disabled", "rt-test"),
    el("p", "Only administrator-designated fictional test applications are available. No consumer report or payment will be ordered."), status, list);
  root.replaceChildren(box);

  async function request(body) {
    const { data, error } = await client.functions.invoke("red-trends-v4-trial", { body: { ...body, role } });
    if (error || data?.error) throw Error("Trial action unavailable. Refresh and try again, or contact the administrator.");
    if (data?.mode !== "simulation" || data?.paid_orders_enabled !== false)
      throw Error("The staging-only function could not be verified. No further actions are enabled. Contact the administrator.");
    return data;
  }
  function render(entries) {
    if (!Array.isArray(entries) || entries.some(row => !row || typeof row.application_id !== "string" ||
        !uuid.test(row.application_id) || !Object.hasOwn(phases, row.phase) ||
        !Number.isSafeInteger(row.version) || row.version < 0 ||
        (row.payer != null && !["landlord", "tenant"].includes(row.payer)))) {
      throw Error("Unexpected trial response. No further actions are enabled.");
    }
    list.replaceChildren();
    if (!entries.length) {
      list.append(el("p", role === "tenant" ? "No test invitations yet." : "No enabled fictional test applications."));
      return;
    }
    if (selected && !entries.some(row => row.application_id === selected)) {
      // Clicking an application-specific action must NEVER select another applicant silently.
      list.append(el("p", "This application is not available for the staging trial."));
      const browse = el("button", "View other test applications");
      browse.type = "button";
      browse.onclick = () => { if (!closed && !busy) { selected = ""; render(entries); } };
      list.append(browse);
      return;
    }
    const label = el("label", "Fictional test application");
    const select = el("select");
    select.setAttribute("aria-label", "Fictional test application");
    for (const row of entries) {
      const option = el("option", "Test " + row.application_id.slice(-8));
      option.value = row.application_id;
      select.append(option);
    }
    select.value = selected || entries[0].application_id;
    label.append(select);
    const card = el("div", undefined, "rt-card");
    function show() {
      selected = select.value;
      const row = entries.find(r => r.application_id === selected);
      card.replaceChildren();
      if (!row) return;
      card.append(el("p", phases[row.phase], "rt-badge"));
      if (row.payer) card.append(el("p", "Simulated payer: " + row.payer + " · $0"));
      const buttons = el("div", undefined, "rt-links");
      const action = (title, name, args = () => ({}), confirmation) => {
        const button = el("button", title);
        button.type = "button";
        button.onclick = () => {
          if (closed || busy || (confirmation && !confirm(confirmation))) return;
          return load({ action: name, ref: row.application_id, version: row.version, ...args() });
        };
        buttons.append(button);
        return button;
      };
      if (role === "landlord") {
        if (row.phase === "new") {
          const payerLabel = el("label", "Simulated payer (no charges)");
          const payer = el("select");
          payer.setAttribute("aria-label", "Simulated payer");
          for (const p of ["landlord", "tenant"]) {
            const option = el("option", p === "landlord" ? "Landlord — $0" : "Tenant — $0");
            option.value = p;
            payer.append(option);
          }
          payer.value = "landlord";
          payerLabel.append(payer);
          card.append(payerLabel);
          action("Request simulated consent", "invite",
            () => ({ payer: payer.value, confirmed: true }),
            "Invite this fictional test tenant? No background check will be ordered.");
        }
        action("Check sandbox connection", "check_connection", undefined,
          "Check authentication against a configured fictional sandbox record? This is a read-only request.");
      } else if (role === "tenant" && row.phase === "invited") {
        card.append(el("p", "This is a test-only disclosure, not authorization for a consumer report. Your information will not be sent to Red Trends."));
        action("Consent to simulation", "consent", () => ({ confirmed: true }),
          "I consent to the fictional simulation only.");
        action("Decline simulation", "decline");
      } else if (role === "tenant" && row.phase === "consented") {
        action("Simulate completion — $0", "simulate");
      }
      card.append(buttons);
    }
    select.onchange = () => { status.textContent = ""; show(); };
    list.append(label, card);
    show();
  }
  async function load(change) {
    if (closed || busy) return;
    busy = true;
    refresh.disabled = true;
    list.inert = true;
    list.setAttribute("aria-busy", "true");
    status.textContent = change?.action === "check_connection"
      ? "Checking the sandbox with a read-only request…" : change ? "Saving simulated state…" : "Loading test applications…";
    try {
      const result = change ? await request(change) : null;
      if (closed) return;
      if (change?.action === "check_connection") {
        status.textContent = Object.hasOwn(connectionMessages, result.connection?.state)
          ? connectionMessages[result.connection.state] : connectionMessages.unavailable;
        return;
      }
      const { entries } = await request({ action: "list" });
      if (closed) return;
      render(entries);
      status.textContent = change ? "Test state saved. No charge or screening order." : "";
    } catch (error) {
      if (!closed) {
        // Do not leave stale controls enabled after an authorization, contract or network failure.
        list.replaceChildren();
        status.textContent = error.message || "The staging trial is unavailable.";
      }
    } finally {
      busy = false;
      refresh.disabled = false;
      list.inert = false;
      list.setAttribute("aria-busy", "false");
    }
  }
  refresh.onclick = () => load();
  void load();
  return () => { closed = true; root.replaceChildren(); };
}
