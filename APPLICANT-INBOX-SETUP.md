# Applicant inbox setup

1. Confirm this is the RentBoss1 Supabase project used in config.js.
2. In SQL Editor, first verify the prerequisite portal migration (rb_requests, rb_requests_api, rb_tenant_status), properties and lease_drafts exist. If they do not, install the required prior migrations and verify the schema before proceeding.
3. Open supabase/migrations/202612170005_applicant_inbox.sql, copy the entire file and run it in a new SQL Editor query. It is transactional; do not run individual fragments.
4. Verify:

```sql
select to_regprocedure('public.rb_inbox_api(text,uuid,text,boolean)') as inbox_api,
       to_regclass('rb_inbox_private.messages') as private_messages,
       to_regclass('rb_inbox_private.leases') as private_leases;
```

5. Test with two approved test tenants and two approved test landlords: submit via the existing form, check that only the correct landlord can see a submission, select both applicants for one property and confirm only separate private threads, test Archive/Trash/Restore, approve a test applicant, send a draft with matching applicant name and property, sign as the tenant, and countersign as the landlord. Confirm another landlord/tenant cannot access the request even with its ID. Confirm old application and property functions still work.

Existing application form and screening invitations are unchanged. The new inbox uses the existing portal request IDs; older standalone applications are still listed separately. Delete is reversible Trash. No email provider is configured: private messages and approval/lease notices appear in the tenant portal, and individual email drafts can be opened manually. No automatic email is claimed. The lease is an immutable snapshot of the landlord's draft terms, not an automatically generated legally sufficient lease or PDF. Use complete, reviewed lease terms. For credit-related denials based on consumer reports, provide an appropriate individual adverse-action notice (FTC guidance: https://www.ftc.gov/business-guidance/resources/using-consumer-reports-what-landlords-need-know). No decision is made automatically from credit data.

The new inbox falls back to the existing portal requests UI until the migration is installed. The SQL must be validated on the actual database; the connected project was not accessible during development.