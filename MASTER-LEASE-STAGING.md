# 18-page NY master lease — staging candidate (not production-ready)

The uploaded filled revision is an export from the existing blank `ny-lease.pdf`: 18 pages, same headings, clause language and field locations. The new packet pins the blank file SHA-256. The filled upload is intentionally not committed. Do not upload any tenant data or private signed PDF to this public repository.

## Workflow
- Open a linked, approved NY application. Draft packet is generated from application, property and landlord profile. The original 18 pages remain the master. Text and added terms append as continuation pages.
- Edit draft details in the master panel; legal signer identities and linked property remain binding to the account/application. Rent and start date use the main editor. Missing notice and disclosure detail must be completed. The template is month-to-month and the workflow currently supports one authenticated signer per party.
- Preview the whole combined document, save, consent and sign as landlord first. Tenant uses the same saved content and additional terms. Existing signing and audit triggers are reused; the new staging RPC checks exact reviewed content under a row lock. Completed export uses only saved fields and timestamps.
- Gmail opens a draft linking to the authenticated tenant portal. To email an attachment manually, download the PDF and attach it in Gmail. No automatic email or public signed-PDF links.
- No changes to payment, screening, tenant approval or existing signed records.

## Release hold
The connected project is `vuhavhknmgyiyqfakfyj` (matches config.js). No database development branch exists. This SQL is **not applied**. Do not run it on the connected project as a test. Use an isolated local/dedicated test database; no upgrade. The proposed RPC remains disabled by the private release flag by default. Verify database authorization, direct REST update rejection, row-lock concurrency, exact consent/signer audit, completed lease updates/deletes, both dashboards, and email links with synthetic accounts. Do not enable the flag until counsel approves the master and deployment is authorized. For identical byte-level delivery across devices, store a server-generated final PDF digest and immutable private file; tested deterministic exports on one runtime do not establish cross-device identity.

## NY legal review (blocking)
- §§1.8–1.9: one month total security deposit generally; remove unauthorized nonrefundable move-in fees and extra deposits.
- §§2.1–2.2: late fee limited to lesser of $50 or 5% after five-day grace period; $100 returned-payment sample cannot be a flat default; review actual-cost rule and documentation.
- §2.4: deposit deductions/return and interest administration need corrections; ensure 14-day requirement as applicable after vacating and allowable deductions.
- §2.5: occupancy/guest restriction must respect roommate and family rights, fair housing and accommodations.
- §§2.6–2.9: condition acceptance/entry/absence rules must preserve habitability, privacy, lawful notice and emergency limits.
- §§3.15–3.20: abandonment, death, property disposal, legal fees and liability release require counsel review; no self-help eviction or waiver of landlord negligence or statutory rights.
- Complete property-specific sprinkler, flood, good cause eviction coverage/exemption, lead, rent regulation, and any required local disclosures.
- House rules and additional terms must be reviewed for discriminatory language and lawful accommodations. Sample clauses/values are not in the blank master.
Sources: https://ag.ny.gov/publications/residential-tenants-rights-guide ; https://www.nysenate.gov/legislation/laws/RPP/238-A ; https://www.nysenate.gov/legislation/laws/GOB/5-328

## Tests
`node --test tests/master-lease.test.mjs tests/combined-lease-export.test.mjs`
Local synthetic PDF rendering tested with pdf-lib: 19 pages including additive text/signatures, zero remaining widgets, identical final bytes across two renders on the tested runtime. The legacy lease-signing test fixture currently fails on its mock Apply control; investigate prior to release. E2E database/browser tests pending.

## Local database testing follow-up
- Installed pinned PGlite and pdf-lib dev dependencies only; `npm ci && npm test` exercises an in-memory PostgreSQL engine. The fixture uses the verified existing signing/audit/protection function definitions and minimal fictional schema/RLS; nothing connects to Supabase.
- Local lifecycle tests exercise release hold, consent, party IDs, landlord-first ordering, changed content rejection, signature audits, protected completed lease updates/deletes, canonical immutable PDF storage and party-only identical downloads. Fixed the old checklist test fixture.
- `supabase/master-lease-pdf-staging.sql`, `supabase/functions/master-lease-pdf/index.ts` and `canonical-lease-pdf.js` provide an immutable canonical PDF path. The trusted renderer generates from saved completed row only, using a hash-pinned template. Configure RB_LEASE_ORIGIN and RB_MASTER_TEMPLATE_URL only in a separate test environment; keep service keys in Edge secrets. No Edge Function has been remotely deployed. Test with actual Supabase Auth, PostgREST, and browser before release.
- New draft includes a proposed protective rider that supersedes conflicting boilerplate, plus server-side validation of deposit/fee caps and disclosures. Counsel must review the actual form/rider and all property-specific disclosures. The release flag stays false by default; it was enabled only in the ephemeral fixture.
- Gmail compose and canonical download client are tested with synthetic data. No real Gmail message was sent. Trusted PDF rendering presently fails closed on characters outside the embedded font character set; provide a Unicode font and re-test before international names/terms are signed.

## Unicode and isolation follow-up
- Embedded licensed, subset DejaVu Sans for master previews and canonical rendering, with a SHA-256 pin and pinned fontkit. Latin extended, Greek and Cyrillic are tested by extracting the generated PDF text; unsupported glyphs fail closed. Right-to-left scripts, CJK and emoji are not yet supported. Both dashboards attempt a PDF render before the master-signing RPC; server-side Unicode validation is still a release requirement.
- Gmail uses the current portal location, so a locally hosted test no longer generates a link to production. No email was sent.
- Verified the separate RentBoss1 Smoking Staging project exists, but it lacks the lease/application/audit tables. Its existing feature schema is not replaced. The local PostgreSQL test is isolated and uses fictional IDs and data only. Full hosted Supabase Auth/Edge and dashboard E2E remain pending; do not enable signing or merge.
- Staging branch config now refuses production and requires explicit `globalThis.RENTBOSS_STAGING_CONFIG = {url, publishableKey}` before loading a dashboard; only verified smoking-stage origin or loopback is allowed. This is branch-specific and must not be merged into production without restoring the approved production configuration. The smoking-stage project is not configured by default.
