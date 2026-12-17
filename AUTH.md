# RentBoss1 access setup

Before publishing, verify the project in config.js and allow both https://rentboss1.com/login.html?role=tenant and https://rentboss1.com/login.html?role=landlord as an Auth redirect. Enable email confirmation and email/password login.

Registration requests do not grant access. After verifying a tenant, assign role = tenant in their Supabase Auth app_metadata through a trusted server using auth.admin.updateUserById. Preserve other app_metadata fields. Existing tenants need this assignment too. Never put a secret key in this site. Landlords need an approved landlords row keyed by id. Administrators need an admin_users row keyed by user_id.

These static pages guard the interface only. Verify row-level security and grants on every exposed table before deployment. Users must not be able to assign themselves admin membership or approve their own landlord account. Test cross-account reads and writes with separate users. Tenant forms remain placeholders.

Run python tests/routes.py from the repository root with Python Playwright and Chromium installed to test simulated sessions.
