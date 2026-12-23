# Report Unpaid Rent

The landlord dashboard lists tenant records and fully signed lease contacts. A landlord must verify the due date, rent due, and received payments/credits before a balance qualifies as overdue. Property ledger totals can be imported only as a suggestion where a single tenant record matches the property; existing local totals do not identify a tenant. Data is saved to Supabase with landlord-only row-level access.

Select overdue tenants and prepare an individual or batch of private reminders. Open each email/SMS composer; the landlord checks the recipient and sends manually. Only after explicit confirmation will the system save a landlord-reported sent record and start a 72-hour follow-up window. Delivery is not independently verified. No automated credit reporting or message delivery, no eviction or statutory notice service, and no automatic action after the countdown. Actual sending would require a separately configured provider and consent/compliance review.

Default notice sources:
- NY Courts (outside NYC): https://www.nycourts.gov/help/homes-evictions/starting-case-outside-nyc
- Suffolk County housing assistance: https://www.suffolkcountyny.gov/Departments/FRES/Communications-Bureau/Emergency-Telephone-Numbers
- Long Island 211: https://www.unitedwayli.org/211
- NYC Homebase: https://portal.311.nyc.gov/article/?kanumber=KA-01041
- NYC Coalition: https://www.coalitionforthehomeless.org/our-programs/crisis-services/crisis-intervention/
- Credit reporting disputes: https://www.consumerfinance.gov/ask-cfpb/how-do-i-dispute-an-error-on-my-credit-report-en-314/

The editable template is saved on the current browser. Legal requirements depend on the tenancy and jurisdiction; the three-day reminder is not a substitute for the applicable statutory notice or legal review.
