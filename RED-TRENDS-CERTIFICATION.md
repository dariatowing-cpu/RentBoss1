# RentBoss1 screening certification

## Current status

The Red Trends v4 integration defaults to disabled. The public screening preview is a simulation using fictional details. The existing sandbox functions remain separate. Local tests use mocks, with no Stripe or Red Trends requests.

## Evidence for vendor review

- Attachment B validation runs in both the tenant portal and the Edge Function using `supabase/functions/red-trends/rules.js`. The server constructs a new applicant object from allowed fields, using the authenticated tenant's verified email. A missing SSN requires an explicit choice.
- The server reads the approved landlord's company name, falling back to the landlord's full name. The order sends it in `extendedFields.landlord.name`. The browser cannot override the requester, package or user identity.
- The server checks application ownership, rental association, consent, payment, final authorization and revision. It reserves the order before POST. Reconcile any submitting or review state with Red Trends before further action. Never resubmit an uncertain order.
- Attachment F uses a separate authenticated report request. The server looks up the saved application ID again, derives the report ID from the fresh provider response and retrieves the report only for the linked landlord. Report details are returned as transient text with no-store headers. No vendor HTML is executed. Disclaimers and expired results block display. The viewer clears on close, tab hide, navigation or after two minutes.
- The service-only database table stores application, party and property references, request terms, rental ZIP and contact phone, consent and authorization times, payment session ID, provider application ID and workflow metadata. No applicant SSN, DOB, report ID, report body or score is written to this table. The function does not log requests, results or provider error bodies. Confirm infrastructure logging, monitoring, and retention independently with the operator before certification.
- The existing $25 plus tax checkout is limited to the landlord for this integration. No Red Trends applicant charge is requested. The sample page also illustrates tenant payment, which is disabled for real orders.

## Items to resolve before activation

1. Obtain Red Trends certification, confirm package and service prices and arrange the vendor billing card directly in the vendor's secure channel. Confirm the approved package supports the implemented applicant fields and any additional ID verification requirements. Verify the permitted applicant link hostname.
2. Confirm the missing street-type list. Current options are common abbreviations. Attachment B allows periods and suffix I. V4 rejects periods and lists IV instead of I. The form and server follow Attachment B for names and suffixes. Confirm periods and suffix I with Red Trends before enabling production. The form sends null for a declared missing SSN and the v4 adapter omits that field as specified by the API guide. The applicant may supply a Canadian postal code with a province, while the rental property must be in the US. Confirm eligibility before enabling.
3. Approve the disclosure and consent flow, tenant screening policies, adverse action processes, pricing, tax handling and report access rules. Verify any required disclaimer acceptance directly with Red Trends. Confirm production replay, monitoring and deletion procedures. The order table restricts deletion of linked applications, so coordinate retention and account deletion before activation.
4. Apply the migration, deploy the JWT-verified red-trends Edge Function and publish the portal files and shared rules together. Verify the disabled response before live configuration. Set secrets on the server only. Do not put secrets in source control or send them in chat.

| Server setting | Purpose |
| --- | --- |
| RED_TRENDS_PRODUCTION_TOKEN | Approved v4 bearer token |
| RED_TRENDS_PACKAGE_ID | Contracted positive numeric package ID |
| RED_TRENDS_APPLICANT_HOST | Approved exact hostname for tenant identity continuation |
| RED_TRENDS_DISCLOSURE | Approved disclosure text |
| RED_TRENDS_DISCLOSURE_VERSION | Change whenever the disclosure changes |
| STRIPE_SECRET_KEY | Live Stripe secret used only on the server |
| RED_TRENDS_STRIPE_PRICE | Active one-time USD 25.00 price with exclusive tax and Stripe Tax configured |
| RED_TRENDS_CERTIFIED | Leave unset until approved for live orders. Only true enables the configured service |

Changing the terms version, package or price places older workflows on hold for manual review. Use the existing payment session to reconcile expired or uncertain checkout attempts. Status updates use manual polling. No external emails, texts, automatic decisions or webhook subscriptions are created.

## Local verification

Run `node --test tests/red-trends.test.mjs` and `deno test --allow-env tests/red-trends-edge.ts` with the Deno dependencies cached. The edge test replaces all network calls and runs without network permissions. Use screening-preview.html for a simulated walkthrough.
