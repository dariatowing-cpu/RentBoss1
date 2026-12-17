# RentBoss1 access setup

Before publishing, verify the project in config.js and allow both https://rentboss1.com/login.html?role=tenant and https://rentboss1.com/login.html?role=landlord as an Auth redirect. Enable email confirmation and email/password login.

Before deploying the HTML, inspect the live schema and apply the registration_review migration in supabase/migrations. It assumes public.admin_users.user_id and public.landlords.id are Auth UUIDs, with a unique landlord id, writable full_name and text status, and defaults for any other required landlord columns. Check existing signup triggers and policies for compatibility first.

Sign in as an administrator and refresh Registration approvals. The queue reads existing and new Auth users with requested_role set to tenant or landlord, plus existing linked landlord profiles and tenant reviews. A requested role alone grants no access. Accounts missing role metadata and a profile need manual verification. Review existing tenant access before rollout because tenants need an approved review. Decisions take effect on the next portal check. Rental applications are separate.

These static pages guard the interface only. Verify row-level security and grants on every exposed table before deployment. Users must not be able to assign themselves admin membership or approve their own landlord account. Test cross-account reads and writes with separate users. Tenant forms remain placeholders.

Run python tests/routes.py from the repository root with Python Playwright and Chromium installed to test simulated sessions.
