# Install the isolated trial
Do not change the GitHub Pages source or deploy to main. Real Red Trends ordering and Stripe checkout are not implemented in these trial endpoints. No live database has been modified. The website project is vuhavhknmgyiyqfakfyj; connector permission was denied for this project.
1. Run install-trial.sql in that project's SQL Editor only; schema guard aborts if required columns/RPC are unavailable.
2. Create Edge Function red-trends-v4-trial (Verify JWT enabled) using trial-edge.ts. Use existing Supabase system secrets. Do not put service_role in GitHub or browser.
3. Optionally create red-trends-v4-webhook from webhook-edge.ts with Verify JWT disabled, since Red Trends does not sign requests. Use RED_TRENDS_STAGING_TOKEN in Edge Function Secrets. No webhook is active without a registered pre-existing staging provider order, matching reference and hashed 256-bit callback secret. The trial UI does not register or transmit any orders. Webhooks make only authenticated staging GETs, never POSTs. Poll fallback and production order lifecycle are not deployed.
4. Designate only a fictional test application already linked to approved fictional landlord/tenant accounts. Insert the UUID into rb_rt4_trials using the SQL editor; do not enter real tenants.
5. The staging branch landlord.html and tenant.html point to trial-ui.mjs. Existing production main is unmodified. Test using an isolated deployment, not existing live GitHub Pages.
Local tests: node red-trends-v4/adapter.test.mjs and node red-trends-v4/trial-edge.test.mjs (Node 24). Tests use mocks, not provider staging or real Supabase. No paid orders or payment took place. Test payer choice is simulated even in NY; real applicant billing eligibility, approved package and price must be verified before a future live deployment.

## Read-only connection test (dashboard v2)

Use the existing `red-trends-v4-staging` Git branch and isolated preview only. Deploy the updated **red-trends-v4-trial** endpoint with user JWT verification; do not replace the separate existing `redtrends-screening` or `red-trends` functions. Verify the preview and endpoint are using the intended project, not any unrelated Supabase project. For a preview hosted elsewhere, set `RED_TRENDS_TRIAL_ALLOWED_ORIGIN` to its exact HTTPS origin if needed.

The landlord panel can now check the v4 API connection without creating any order:

1. In Edge Function Secrets, set `RED_TRENDS_STAGING_TOKEN` to a vendor-issued **sandbox** token and `RED_TRENDS_STAGING_TEST_APPLICATION_ID` to the ID of an **existing fictional sandbox application supplied by Red Trends**. Do not create an order to obtain this ID. Never put tokens in GitHub, the browser, or chat.
2. Sign in as the approved fictional test landlord and open Background Checks. Select the designated fictional test application and click **Check sandbox connection**.
3. The endpoint authenticates the landlord, checks ownership and the trial allowlist, and performs only a GET to the fixed sandbox /v4/applications list endpoint with ids and fields=id,status. It returns a coarse connection result, never applicant data, token, provider application ID, report content or payment link. No configuration or accessible fixture means it cannot verify the connection.
4. Request simulated consent, sign in as the corresponding approved fictional tenant, consent (or decline), and simulate completion. Refresh in the landlord portal. No charge or provider order is possible in this endpoint.

The dashboard refuses to operate on responses that do not explicitly identify themselves as simulation-only with paid orders disabled. Deploy the matching UI and trial function together. Old or unavailable trial functions fail closed; other portal tabs and saved external invitations remain independent.

Local verification: `node --test red-trends-v4/*.test.mjs`. Tests mock Supabase and provider responses and exercise both portal roles, API authentication outcomes, a fixed read-only host, the disabled checkout/order paths, application selection and handling of old or unavailable endpoints. They do not establish real provider authentication. The actual website project's function and schema must still be inspected before deploying any change; do not treat the simulated workflow as production consent or a consumer screening report.
