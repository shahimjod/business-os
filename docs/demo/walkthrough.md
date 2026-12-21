# Demo walkthrough

A seeded demo organization ("Northwind Traders") for local pitches. Dev only: the seed refuses `NODE_ENV=production` and any database that is not on localhost.

## Run it (PowerShell)

```powershell
pnpm services:up
pnpm db:migrate
pnpm db:seed            # currencies, once
$env:DEMO_PASSWORD = "choose-a-demo-password"   # optional; if unset a random one is printed once
pnpm db:seed:demo
pnpm --filter @orbit/web dev
```

Open http://localhost:3000 and sign in as one of:

| Role | Email |
|---|---|
| Owner | demo-owner@orbit.local |
| Admin | demo-admin@orbit.local |
| Member | demo-member@orbit.local |
| Viewer | demo-viewer@orbit.local |

All four share the password from `DEMO_PASSWORD` (or the one printed by the seed).

- Re-running prints `demo tenant exists` and changes nothing.
- Start over: `pnpm db:seed:demo --reset` (deletes only the demo tenant and demo users).

What is seeded: 4 users, teams Sales and Support, currencies USD (base) + EUR + GBP, two tax rates, 30 companies (2 archived), 80 people (10 unlinked, 3 archived). Records are owned by owner, admin and member in rotation.

## 5-minute click path (sign in as owner)

1. **Home.** Show the figures: company, people and member counts. One sentence: every number is computed live from the tenant's data.
2. **Directory > Companies.** 30 rows across industries.
   - Search a name, filter by industry and by owner ("My records" vs all).
   - Sort by name and by created date; open the archived filter to show the 2 archived companies.
   - Tick several rows and use a bulk action (set owner, archive), then restore.
3. **Open a company** (for example Acme Logistics). Show the record page: details, linked people, and the timeline with the audit entries. Edit the phone and watch the timeline update.
4. **Directory > People.** 80 people, most linked to a company, some unlinked. Open one and jump to its company.
5. **Settings > Members and Teams.** Show four members with roles, teams Sales and Support, and the invite dialog. Mention that invites are token-based and single use.
6. **Settings > Organization.** Base currency USD with EUR and GBP enabled, and the two tax rates.
7. **Role differences.** Sign out, sign in as `demo-viewer@orbit.local`: the Directory is read-only, create and bulk actions are absent, and Settings is restricted. Repeat as `demo-member@orbit.local` to show that members only change their own records.

Close with: multi-tenant isolation (Postgres row-level security), full audit log, and an outbox of events behind every change.
