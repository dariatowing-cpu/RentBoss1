# RentBoss1 production rollout

The owner confirmed legal review for the NY lease and revision. The candidate retains the
current tenant directory, smoking rules, accessibility settings and portal navigation.
The existing signatures and documents are never edited or replaced. Additional signers
or changed signing parties require an independent signing process. Master fixed-term
and certain smoking selections are blocked from signing pending template support.

## Verified release checks
- 45 automated regression tests passed.
- Chromium desktop and mobile revision review/signing with simulated client backend passed.
- Isolated hosted PostgreSQL transaction (rolled back) tested revision roles and preservation.
- The exact staged Edge renderer generated a 19-page master lease and amendment.
- On the isolated Supabase staging project, three actual fictional Auth accounts signed in.
  Disabled release flags blocked signing. Enabled staging flags permitted landlord-first
  signing and tenant countersigning. Both signers downloaded byte-identical canonical
  19-page master PDFs with verified SHA-256 and rendered Unicode text. An unrelated
  authenticated user was denied. Signed lease tampering was rejected.
- Hosted amendment preview, landlord signature, tenant review and signature, and final
  canonical PDF download all passed. Review and final PDF hashes were verified, signers
  received identical PDF bytes, and the original signed lease and PDF were unchanged.
- Stage release flags were reset false; account-provisioning and public fixture-test
  endpoints were closed. The test records exist only in the isolated staging project.

## Production installation
Supabase rejected/expired the connector's production migration authorization. No live
database or website changes were made by the release task.

Only the owner should approve/run `supabase/install-lease-production-release.sql`
in the original RentBoss1 project `vuhavhknmgyiyqfakfyj`. The installation is a single
transaction and checks the counts and content digest of pre-existing signed leases and
the signature audit count. It refuses an already-installed release schema and leaves
both signing flags disabled. Inspect the result before proceeding.

Then deploy the two reviewed JWT-required Edge bundles, merge this gated pull request,
verify the GitHub Pages deploy, confirm that the production renderers reject anonymous
requests, verify original lease/audit preservation and access grants, and only then
enable the reviewed live signing workflows. The previous signed PDFs are not overwritten.
No payment/screening or plan changes are included.
