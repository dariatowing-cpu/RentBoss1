# Accessibility release
Ported only accessibility changes from PR #11 onto production main (current smoking policy and tenant directory retained). No master lease changes.
- Both rental applications show nine optional accessibility checkboxes. Public selections are temporary; portal selections use only the existing private draft. Neither enters landlord review, screening or leases.
- Property owners can select verified features in Add/Edit Property; unchecked features are not advertised. The new public view column exposes strictly allowlisted true accessibility flags only, never arbitrary amenities or private draft data.
- Apply `supabase/accessibility-listings.sql` to the verified RentBoss1 project before publishing the frontend. The migration appends one view column, leaves rows and existing columns/grants intact, and is idempotent.
- Tested against a local PostgreSQL-compatible database using the production view definition, fictional records and anonymous role; 28 Node regression tests passed. Chromium tested actual production-candidate property, tenant and landlord pages at mobile/desktop sizes with a fictional Supabase adapter, with no live data writes.
