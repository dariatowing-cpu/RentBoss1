# Automatic rental syndication — provider-gated foundation

This branch is **not a live publishing integration**. The production Marketing assistant still prepares manual posting workflows. No feed URL is exposed, no partner credentials are present, and no property has been sent to a third party.

## First implemented adapter: RentalSource

`syndication/rentalsource-feed.mjs` generates the XML snapshot described in the [official feed specification](https://www.rentalsource.com/api/), updated December 21, 2026. Once a provider accepts an authenticated feed and its processing schedule, additions, updates, and withdrawals can be reflected automatically on subsequent successful imports. RentalSource's platform agreement and any charges must be reviewed and accepted separately.

The adapter requires a trusted server-side approved connection, a complete current snapshot, explicit per-property/per-provider opt-in, matching landlord ownership, availability and legal authority confirmation, a verified public contact, postal code, actual property coordinates, and approved public property photo URLs. The stable property ID is used for updates. Unavailable or opted-out listings are excluded; invalid eligible listings and incomplete snapshots fail closed to avoid unintentionally withdrawing existing external ads. Do not pass flags or metadata directly from an untrusted client. Do not publish the feed or any secrets to GitHub Pages.

## Production activation blockers

- RentalSource: an accepted software-platform integration agreement, confirmed fees and feed access method, processing report access, and agreed photo delivery.
- Dwellsy: free syndication program; obtain its official partner schema and connection approval before implementing its adapter.
- Zillow / Trulia / HotPads: Zillow's developer program requires approval before developing the feed and a provider test before activation.
- Apartments.com network: approved vendor feed connection and property eligibility.
- Zumper / PadMapper: published custom-feed minimum of 50 properties, agreement and approved feed.
- Rentler: approved client credentials, complete listing schema, and tested partner agreement.
- Nextdoor: approved Publish API access and per-landlord OAuth / business profile authorization. Existing ShareKit is a manual confirmation flow, not publishing.
- Other listing sites: confirm authorization and provider-specific requirements. No automated login, CAPTCHA bypass, credential harvesting or unattended payment.

## Before enabling automatic posting in Marketing

1. Implement protected server-side, landlord-specific opt-in storage and verify property ownership, account authorization, and live availability for every request. Existing database has no ZIP/latitude/longitude columns; collect and validate these fields when required by the provider.
2. Accept the partner agreement only with explicit owner approval, and any landlord-specific charges only with explicit landlord consent. Store credentials server-side; never in browser code, repository, or client storage.
3. Implement the provider's approved delivery and access-control method, enforce complete snapshots and stable listing identifiers, and obtain partner approval on fictional/sandbox fixtures where allowed. Do not send a test ad to production.
4. Integrate the existing Submit Selected Websites action with authorized providers only. Show pending approval, queued, submitted, provider-confirmed published, withdrawal pending, or failed as distinct states. Do not mark a feed entry as published merely because it was generated. Prevent duplicate posting across overlapping networks.
5. Confirm withdrawal behavior and provider processing reports, including retry and reconciliation for partial failures. Stop Marketing must never falsely report removal.
6. Run staging and production checks without changing signed leases or upgrading Supabase. Keep provider activation disabled until all checks pass.

Tests: `node tests/rentalsource-feed.test.mjs` (fictional records only). This commit adds code and checks, not a database migration, public endpoint, provider account, or live publishing.
