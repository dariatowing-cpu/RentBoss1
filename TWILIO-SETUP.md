# RentBoss1 Twilio connection
The administrator dashboard has **Twilio SMS**. It authenticates the current
Supabase user and verifies administrator membership on the server. No account
secrets are stored in GitHub or in the website.

## Secure configuration
In the original RentBoss1 project's Edge Function Secrets
(https://supabase.com/dashboard/project/vuhavhknmgyiyqfakfyj/functions/secrets),
set:

- TWILIO_ACCOUNT_SID: account SID from the Twilio Console.
- TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET: dedicated API key.
- TWILIO_FROM_NUMBER: copy the number in E.164 format from Twilio.
- Leave TWILIO_TEST_SEND_ENABLED unset or false for now.
- Leave TWILIO_TEST_TO_NUMBER unset for now.

Click **Check Twilio connection**. This makes a read-only Twilio request to
verify sender ownership and SMS capability, not regulatory verification.
**Run SMS simulation** does not contact Twilio or any phone.

After toll-free approval, optionally set TWILIO_TEST_TO_NUMBER to an
administrator-owned, verified, consenting phone, different from the sender,
and set TWILIO_TEST_SEND_ENABLED=true. Explicitly confirm the test in the
administrator panel. One attempt per UTC day is reserved before sending.
A timeout is not retried and an accepted/queued result is not proof of delivery.
The test may consume trial credit or incur ordinary messaging charges.
Leave the flag false until ready. Check Twilio's delivery logs.

## Scope and safety
No automated tenant/landlord SMS, rent demands, marketing texts, verification
codes or inbound message collection are enabled. Existing SMS composer links
are unchanged. Before adding automatic delivery, integrate verified account
ownership, explicit recipient consent, opt-out processing, rate limits,
delivery tracking, and appropriate jurisdictional rules. The existing
signup consent table is private and is not exposed by this integration.
