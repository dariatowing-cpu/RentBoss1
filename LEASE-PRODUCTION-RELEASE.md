# RentBoss1 production rollout (legal clearance confirmed by owner)

This candidate includes the shared lease application options, the master lease template,
and a separate revision workflow for signed leases. The existing signatures and documents
are never edited or replaced. It integrates the current tenant directory, smoking rules,
accessibility settings and portal navigation.

Release safety: install the five new schema/gate scripts in dependency order, then the
trusted PDF functions with JWT checking. Both release flags default to false; the
existing signing flow remains available. Private revision drafts may be prepared.
Do not enable the flags without a hosted test of authenticated landlord and tenant
accounts, unauthorized access, verified PDF rendering/storage and downloads.
No paid background screening or payment changes are included.

Verification completed:
- 43 local automated regression tests (including hosted-schema-compatible SQL fixtures).
- Chromium revision review and signing with simulated backend, desktop and mobile.
- PostgreSQL staging transaction: authenticated role simulations, revision signing,
  outsider rejection, PDF digest using fixture bytes, and original-record preservation;
  fixture transaction rolled back.
- Both PDF functions deployed on staging with JWT verification; runtime E2E pending.

Supported master lease signing is limited to one authenticated signer per party.
Fixed-term, certain smoking choices and additional signers are deliberately blocked
in the master template until a suitable reviewed template is implemented.
