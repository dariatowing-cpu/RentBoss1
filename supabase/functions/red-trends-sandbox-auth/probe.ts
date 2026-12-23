// Fixed high numeric sentinel; only id/status are requested and response data is discarded.
// The unauthenticated control proves whether authentication runs before validation.
export async function probeSandbox(token: string | undefined, request: typeof fetch = fetch) {
  if (!token?.trim()) return { state: "not_configured" };
  const endpoint = new URL("https://api.staging.redtrends.com/v4/applications");
  endpoint.searchParams.set("ids", "2147483647");
  endpoint.searchParams.set("fields", "id,status");
  const call = (credential?: string) => request(endpoint, {
    method: "GET",
    headers: { Accept: "application/json", ...(credential ? { Authorization: "Bearer " + credential } : {}) },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  try {
    const control = await call();
    const controlStatus=control.status;
    await control.body?.cancel();
    const result = await call(token.trim());
    const status = result.status;
    // Even when the unauthenticated control is unexpected, attempt the credentialed
    // read once. Do not claim authentication unless the control proved it was required.
    if (controlStatus !== 401) {
      await result.body?.cancel();
      return { state: "inconclusive", controlStatus, providerStatus: status };
    }
    if (status === 401 || status === 403) {
      await result.body?.cancel();
      return { state: "auth_rejected", providerStatus: status };
    }
    // The documented API returns 404 for a numeric ID absent or inaccessible to this account.
    // A 200 also proves authentication after the 401 control, but we never read its records.
    if (status === 200) {
      await result.body?.cancel();
      return { state: "authenticated", providerStatus: status, fixtureVerified: false };
    }
    if (status === 404) {
      const type = result.headers.get("content-type") || "";
      if (type.includes("application/json")) {
        const body = await result.json();
        if (body?.type === "not_found" || body?.error === "Application not found") {
          return { state: "authenticated", providerStatus: status, fixtureVerified: false };
        }
      } else await result.body?.cancel();
    } else await result.body?.cancel();
    return { state: status === 429 ? "rate_limited" : "inconclusive", providerStatus: status };
  } catch { return { state: "unavailable" }; }
}
