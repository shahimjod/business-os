# Orbit — plan vs. what is built (23 Dec 2026)

**For:** management. **From:** Technical Lead.
**Question answered:** does the product being built still match the approved design, and where does it not?
**Full technical evidence:** `docs/team-reports/2026-12-23_DRIFT_REPORT.md` (every point below has file and line references there).

## Short answer

The foundations match the approved design. Accounts, organizations, roles, data separation between customers, audit history, contacts (companies and people) and the first part of the sales pipeline (deals) are all built as designed.

The gaps are features that are **not built yet**, not features built the wrong way. One real bug was found, and a fix for it is in progress.

## What needs attention

| # | Item | Status | Impact |
|---|------|--------|--------|
| 1 | **Removing a team member does not hand their records to someone else.** The screen asks who should take over, but nothing moves. | Bug. Fix in progress today. | High. Records can be left with a person who no longer has access. |
| 2 | **Tasks, Notes and the task calendar** are part of the CRM phase but not started. | Not planned yet. | High. The CRM phase cannot be closed without them. |
| 3 | **Billing, plans, admin console, extra login options (Google/Microsoft, 2-step login), API keys, notifications, data export.** | Scheduled as "Phase 0B". Billing is waiting on one decision (see below). | Needed before charging customers. Not needed for a demo. |
| 4 | Custom fields on **deals**, filtering by custom fields, managing **pipelines and stages** in the app, **merging duplicate** contacts, **quick search** for records, the **public API**. | Missing from the CRM phase. | Medium. Each one is visible in a demo if someone asks for it. |
| 5 | **CRM dashboard charts** and **contact import from spreadsheets**. | Planned and assigned (Hinan, Ashiq). Back-end parts are done. | Medium. On track. |
| 6 | **No shared test server.** The app runs only on developer machines. | Postponed on purpose. Not yet written in the decisions log. | Medium for pitching. Anyone who wants to try it needs a live demo from us. |

The remaining items are small: naming in the design document, and choices that were made on purpose and are already recorded. They need a document update, not new work.

## Decisions needed from management

1. **Billing provider.** The design assumed Stripe, but Stripe is invite-only in India. Razorpay or Paddle are the candidates. Billing work cannot start until this is decided.
2. **Order of the remaining CRM work.** My recommendation: (a) Tasks and Notes, (b) pipeline and stage settings, (c) custom fields on deals and filters, (d) quick search, (e) merge duplicates, and the public API last because it needs API keys from 0B.
3. **When to bring up the free test server.** It costs nothing (free hosting tier) but takes about a day of setup. It makes outside demos possible without a developer present.

## What this report does not cover

- The security policy text for each database table, line by line. It is covered by automated tests but was not re-read for this report.
- The marketing and pricing pages.
- The AI assistant, which is a later phase and not started.

No completion percentages are given on purpose. The plan counts features, not hours, so a percentage would be a guess.
