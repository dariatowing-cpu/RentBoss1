# Signed lease revision workflow — release candidate

This implements a separate, numbered amendment PDF for an original agreement already completed by its two authenticated parties. It never overwrites, deletes, or re-signs the original agreement. It does not silently become a replacement of the original 18-page PDF. Both parties see the full proposed wording, all entered lease field values, the original and prior-revision identifiers and digests, their names, consent records, and signing timestamps. Initial unsigned drafts continue using the existing signing workflow.

## User flow
1. Landlord: Edit signed lease → edit terms/options → Save & review complete revision PDF. The renderer validates and attests the exact saved snapshot. Edits invalidate review.
2. Landlord types original legal name, consents and signs. The immutable numbered proposal appears for the original tenant in My Lease. Only one revision may await tenant signature at a time.
3. Tenant reviews landlord-signed PDF and consents using the original tenant name. The server verifies tenant account ID and the exact reviewed digest. It records the second signature against the same snapshot.
4. Both parties can download the identical canonical signed PDF. A trusted Edge Function creates and stores the bytes once, and clients verify SHA-256 before download. PDF generation can be retried if temporarily unavailable. The original lease and completed revisions remain accessible. Gmail opens an optional draft linking to the tenant portal; no email is automatically sent.
5. A subsequent revision starts from the last completed revision and identifies its digest and revision number.

## Gates
- Staging-only code. Keep both private.rb_master_release and private.rb_revision_release disabled until separate legal approval and deployment authorization. The master branch has existing unresolved legal review, template and hosted-integration requirements. This workflow signs an amendment to a completed single-landlord/single-tenant agreement; additional independent adult signers remain blocked. A landlord-only signed original can save a proposal but cannot issue a revision until the original is completed.
- The connected RentBoss1 Smoking Staging project (upwdrdrwolubepdqywcy) lacks applications, lease_drafts and lease_signature_audit. Do not install a synthetic public schema over that project's existing property and landlord tables. Use a complete isolated lease staging project/branch with synthetic accounts, no billing upgrades.
- Install master-lease-staging.sql, master-lease-pdf-staging.sql, lease-revision-drafts-staging.sql, then lease-revision-signing-staging.sql in the isolated lease environment (after verifying base schema and existing protect/audit triggers). Apply updated portal approval bridge for application preferences. The release flags are off by default. Never execute the SQL on production as a test.
- Deploy lease-revision-pdf Edge Function in the isolated environment, bundling revision-document.js, lease-fields.js and combined-lease-v1.js. Configure RB_LEASE_ORIGIN to the isolated portal origin and RB_REVISION_FONT_URL to the approved HTTPS copy of the pinned assets/lease-unicode.ttf. Keep service key solely in Edge secrets. Run actual Auth/PostgREST dashboard, PDF renderer, and authorization tests. No remote function or migration has been applied to production.
- After counsel approves the actual template/amendment and property-specific terms, verify hosted staging and advisors, review conflicts with current main, restore production config explicitly (the staging config rejects production), confirm rollback/backup, and deploy. Only then enable the relevant production release flags.

## Local verification
`node --test tests/lease-application-options.test.mjs tests/lease-revision-db.test.mjs tests/lease-revision-signing.test.mjs tests/revision-document.test.mjs`
- Isolated PostgreSQL tests cover private drafts, disabled release flags, unauthorized parties, review attestation, stale review hash, signer name and consent, duplicate publication/countersigning, audit snapshots, unmodifiable history, canonical PDF role checks, identical readback and next revision linkage.
- Real PDF-lib tests cover deterministic output, Unicode font hash, both signatures, integrity verification and unsupported glyph/control rejection.
- Chromium fixture with mocked RPC/Edge responses exercises the landlord and tenant UI on desktop and mobile (typed signature field values simulated). This does not establish live Auth/PostgREST behavior.

Full branch regression: `npm test` — 26 passed, 0 failed. Applicant action fixture now checks both existing applications and submitted lease preferences. Desktop and mobile mocked revision flows also passed.
