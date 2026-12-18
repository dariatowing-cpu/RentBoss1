# RentBoss1 guest messaging setup

Run `supabase/guest-inquiries.sql` as one query in the SQL Editor of the existing RentBoss1 Supabase project (the project configured in config.js). It creates a separate table and does not change applications or leases.

Verify:
```sql
select to_regclass('public.rb_guest_inquiries') as inquiry_table,
       (select relrowsecurity from pg_class where oid='public.rb_guest_inquiries'::regclass) as rls_enabled;
```

Then use a private browser window, open a public property listing, click Message landlord, send a test inquiry, and log in as the appropriate approved landlord. Check Messages. Sign in to a second landlord account and confirm the test inquiry is not visible. Verify the unauthenticated client cannot select guest inquiries, cannot insert into an unavailable property, and cannot set a custom landlord_id or property snapshot.

The property code is the last four numerical digits of its UUID, for display only (not a unique identifier or security credential). The full property UUID is used to route the message. A guest's email is self-reported; it is not verified. Replies open the landlord's email app rather than automatically delivering mail. Guest requests have an email/property throttling guard, but a production launch may need stronger bot protection such as CAPTCHA.

New guest messages store a property snapshot. Existing rental applications display current property information when available. The public listing also provides an optional full rental application for approved tenant accounts using the existing submit_rental_application RPC. No existing application records or lease workflows are replaced. The SQL was not run on production because the connected Supabase account did not have access to this project.

