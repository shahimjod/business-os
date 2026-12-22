# QA backlog

What is left to explore, in priority order. The orbit-qa skill reads this first and updates it at the end of a run.

## Next

1. Directory > People: list, create, edit, archive, link to a company (no journey yet).
2. Roles: member and admin on companies and people; server-side 403 when a viewer calls a mutation directly.
3. Settings: members (invite goes to Mailpit only), teams, tax rates, currencies.
4. CRM Deals: once the board route merges (closes BUG-001), explore board, list and record pages.
5. Auth: password reset via Mailpit, session expiry, org switcher.

## Open questions (not filed as bugs)

- Company Phone accepts any text ("call me maybe" saved). Free text may be intended; product decision.
- Website validation message is only "Check this value." Could say "Enter a full URL, e.g. https://example.com".
- A viewer can select rows but the selection bar offers only "Clear selection".
- Home figures show "+28 vs last week" for a tenant created today (all records are new, so technically right).

## Run log

| Date | Scope | Result |
|---|---|---|
| 2026-12-21 | First run: auth, home, directory companies, roles (viewer), tenancy, deals nav, settings landing | 4 bugs (BUG-001..004), 6 journeys saved, all green on re-run |
