# End Lease — staged rollout

The landlord dashboard has an End Lease tab next to Tenants. Pick the precise signed lease, confirm it has lawfully ended and possession returned, and record the actual date. No future end dates: do not mark an occupied unit available prematurely.

- The new table records ending metadata separately; both original signatures, the signed document, and payment records remain intact.
- Only the approved landlord who owns the lease/property can record an ending; authenticated participants can read their records.
- The unit returns to the existing public listing when its status permits listing and no other active/issued lease or legacy occupancy record exists.
- A subsequent fully signed lease marks the property rented.
- Legacy private PDF/inbox leases and manually managed tenant occupancy rows are not selectable in this initial implementation. They are checked conservatively before relisting, and require manual review. Expiry alone does not prove vacancy.
- Ending the lease does not cancel external recurring payment arrangements, send legal notices, or initiate eviction. Review provider arrangements independently.

## Verification and deployment gate

The migration is `supabase/migrations/202612220010_end_lease.sql`. Do not run it against production until reviewed against an isolated copy of the production schema and authenticated landlord/tenant workflows. Install the database migration before publishing the frontend. No plan upgrade is needed.

Isolated synthetic database test (PostgreSQL-compatible PGlite):
```sh
npm install --no-save @electric-sql/pglite@0.6.4
node tests/end-lease-db.test.mjs
node --test tenants-directory.test.mjs
```

The browser component test uses Playwright and a mocked RPC, not a live production tenancy. Install Playwright and its Chromium browser, then run `node tests/end-lease-ui.test.mjs` (optional `CHROMIUM_PATH` path to installed browser). The full live staging login/signing/relisting flow is a separate deployment gate.
