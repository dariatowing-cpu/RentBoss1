# Red Trends API v4 staging preparation
This branch is deliberately isolated from main and is not deployed. The existing landlord and tenant screening panels invoke the red-trends Edge Function. The public app config uses project vuhavhknmgyiyqfakfyj; the available Supabase connector pointed to gimlgchekznoszmrxabk (not the website project). Do not apply migrations there or change the app's project URL.
 
The adapter creates the v4 JSON request structure but cannot transmit an order. It supports read-only staging application lookup and rejects an unsigned callback unless a server-owned random token and the registered application/reference match; the status and payment information are only taken from a fresh provider GET. The caller must securely resolve the record, verify authorization, rate-limit callbacks, minimize stored data, and persist idempotently. It is not a deployable Edge Function.
 
Run `node red-trends-v4/adapter.test.mjs` for local mocked checks (no API calls). The sample package ID and all applicant data are fictional.
 
Next steps once correct Supabase access is restored:
- Inspect existing red-trends function and schema; preserve existing policies and records.
- Confirm account-approved staging package IDs, service input requirements (including provider-hosted identity steps), applicant pricing and staging credentials. Keep API token and callback secrets server-side.
- Implement per-application consent version and state transitions, ownership checks, application creation atomic reservation, and manual reconciliation after uncertain POST; v4 has no order idempotency key.
- Keep production POST disabled and test the staged UI using synthetic accounts. Provider applicant billing uses extendedFields.options.charge_applicant; do not also charge Stripe for the same screening. Tenant billing must be enabled only in verified eligible jurisdictions and within applicable limits.
- Add webhook Edge Function receiving a per-order unpredictable secret and confirm via v4 GET. No webhook signature or retries are documented; use periodic status polling and never trust payment/status or links from payload.
- Verify report ownership, disclaimers, and retention. Never render unsanitized report HTML or store report body in browser logs. No automated housing decisions.


## Dashboard trial v2

Both staging portal panels are wired to `red-trends-v4-trial` (not the legacy screening module). The approved fictional landlord can request test consent and explicitly test provider authentication; the fictional tenant can accept, decline and simulate completion. The test connection is a GET-only call with an administrator-configured existing vendor sandbox fixture and returns no consumer data. It does not create a paid or unpaid order. The UI requires an explicit simulation/paid-orders-disabled response and never falls back to the live payment or screening endpoint. See INSTALL-TRIAL.md for configuration and verification steps.

This is a staged, nonproduction integration. The original Supabase project denied connector access; neither function deployment nor a live provider test has occurred. No secrets, prices, service/package IDs, real applicant records or live payment endpoints are added by this update.
