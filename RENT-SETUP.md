# RentBoss1 payment setup · sandbox preview

Keep production disabled. Use separate test accounts and synthetic leases. Never put credentials, bank details or private payment records in GitHub or public payment instructions.

1. Install install-rent-preview.sql on a staging Supabase project with lease_drafts. Verify landlord and tenant IDs, signed status and both signature timestamps. Enable phone verification for SMS. Set the function's CORS origin and Stripe return URL to the staging website before testing.
2. In Stripe Connect test mode enable US bank accounts for a test connected landlord. Set function secrets RENT_STRIPE_KEY (test secret only) and RENT_ACCOUNTS (JSON mapping landlord UUID to verified connected acct_ ID). Verify account ownership directly before mapping. This uses direct charges. Do not send keys to renters. Stripe hosts bank setup.
3. Configure RESEND_API_KEY, RENT_FROM (verified sender), TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM with test destinations and opt-out handling. Set RENT_JOB_SECRET to a random high entropy value. Use a separate project for testing.
4. Deploy with supabase functions deploy rent --no-verify-jwt. The handler validates user tokens with getUser and the scheduler with a separate secret. In Supabase Cron configure an hourly POST to /functions/v1/rent with JSON {} and x-rent-job from Vault. Limit to daytime Eastern hours. Test manually first. Monitor errors and audit events.
5. Landlord schedules only full unpaid months of a signed fixed lease. Tenant opts into messages and completes Stripe setup, returns to Payments and taps Finish bank verification. Only future months are eligible. Cancel before the worker starts. Off-platform payments must be entered in the shared ledger before processing. A partial payment skips that month's debit. Browser entries never sync. Never run two recurring methods for one lease.
6. For manual payments save only verified public business handles, official hosted links or instructions to contact the landlord. Use PayPal / Other for PayPal. Add the provider name in the text. Verify the tenant and recipient before sending. Record the total after confirming settlement. No API settlement sync for Venmo, Zelle or PayPal.

## Before production

Test Stripe success, failure, microdeposit delays, returns, disputes, revoked mandates, concurrent cancellation and receipts, and provider outages. Add signed webhook reconciliation, retries with delivery tracking, pagination, recovery for interrupted schedule creation and submitting states, and operator alerts. Current polling can miss records or exceed runtime at scale. Reconcile review, failed and stalled payments manually before retrying. No automated debit retries. Reminder attempts are deduplicated and failed sends require review. Review consent, delivery timing and provider requirements. Confirm tenant and landlord access using separate test sessions. Do not deploy to production until these checks and provider onboarding are complete.

Run node supabase/functions/rent/test.mjs for schedule tests.
