# Task Tracker

_Last updated: 2026-12-31 (create and assign tasks; first pull requests of the juniors for Sales; repository public)_

Legend: **done** · **in progress** · **review** · **pending** · **blocked**.
Lane = parallel work stream (each parallel lane runs in its own git worktree with its own test database).

## Phase 0A — Core platform (`phase-0a-core-platform`)

Plan: `docs/superpowers/plans/2026-12-16-phase-0a-core-platform.md`

| # | Task | Status | Wave / lane | Implementer | Reviewer(s) | Commits | Depends on |
|---|---|---|---|---|---|---|---|
| 1 | Monorepo, toolchain, local services | done | — | engineer | reviewer | 9b086f5, 11ce209 | — |
| 2 | Core schema and migrations | done | — | engineer | reviewer | aad03a1, bef73ec | 1 |
| 3 | RLS and tenant transactions | done | — | engineer | reviewer | b3de877, 225687a | 2 |
| 4 | Money and tax | done | — | engineer | reviewer | ee88dcc | 1 |
| 5 | RBAC | done | — | engineer | reviewer | a83ab38 | 1 |
| 6 | Mutation kernel (audit + outbox) | done | — | engineer | reviewer | a04ba34 | 3, 5 |
| 7 | Worker and outbox dispatcher | done | — | engineer | reviewer | 5ec797f, 1d199dc | 6 |
| 8 | Authentication and signup | done | — | engineer (opus) | security-reviewer (opus), reviewer | 350e66f, eadc6b6 | 5, 6 |
| 9 | Members, invitations, roles, teams, org switching | done | B / lane B1 (`org/src/members/*`) | engineer | security-reviewer | 5cd21a0, 0f828cc, merge a50ce8d | 8 |
| 10 | Org settings, currencies, tax rates | done | B / lane B2 (`org/src/settings/*`) | engineer | reviewer | d057b63 | 4, 8 |
| 11 | Design system v1 | done | A / lane A1 (`packages/ui/**`) | engineer | reviewer | 8d6f2c4, fc0c09d (merged) | 1 |
| 12 | App shell, auth pages, home, command palette | done | C | engineer (opus) | reviewer, security-reviewer (2 re-reviews) | 726bc28, f817f8b, 89000ac | 8, 9, 10, 11 |
| 13 | Settings screens and e2e isolation | done | D | engineer (opus) | reviewer, security-reviewer (1 re-review), qa-engineer | b6997ee, 8673793, QA 077da54 | 9, 10, 12 |
| 14 | CI and developer docs | done | E | engineer | reviewer | 7ec8149, e9a4359, 86fa008, e703638, f7c611c | all |
| — | Final whole-branch review | done (changes requested) | E | — | security-reviewer + reviewer (opus) | final-review.md, final-security-review.md | 1–14 |
| — | Pre-merge fixes (sec I-1, quality I-1, sec M-1 migration 0010, quality M-1/M-2) | done | F (`fix/phase0a-premerge`) | engineer (opus) | security-reviewer (approved, 3 Minor → #3, #4) | f17166f, c0a5f96, 7abc869, d355266, merge d700a69 | final review |
| — | Merge to main | done | — | — | Technical Lead (delegated) | PR #14 ee8ce79, tag v0.1.0-phase0a | all |

## Current work (2026-12-24)

| Lane | Task | Owner | State | Notes |
|---|---|---|---|---|
| HOME | Home dashboard, module menu, task calendar actions, activity page | own session (opus) | done (#214) | 2026-12-31. Plan `docs/superpowers/plans/2026-12-31-home-dashboard.md`. Open: Sales, To collect and Overdue cards when Finance has the read function; no "+" on Journal, Finance has no address that opens its form; rupee grouping (12,45,000) only on Home so far; Home no longer uses `getDealFigures`, `getDirectoryFigures` and `getMemberFigures`, only their tests do: keep them for a report or delete them |
| NAV | One Sales group in the menu, print for lists and records | own session (opus) | done (#221) | 2027-01-01. Open: lists do not know their full number of rows, so the print note names only the printed ones |
| ACCOUNT | Account menu, My account (name, password, signed-in devices) | own session (opus) | done (#225) | 2027-01-01. Security review approved. Open: the email address cannot be changed |
| CSV | Directory CSV import and export | orchestrator + engineers | done | The Technical Lead decided on 2026-12-24 that the orchestrator finishes Ashiq's open CSV work. Merged: row validation #109 and export formatting #111 (both started by Ashiq), export buttons and route #128, import wizard and page #130 (closes #79). Security reviews approved |
| F2e | Early browser pass before the demo | qa-engineer, then engineers | done | Two fix lanes merged: demo seed history #126; dates that do not change after loading #127 |
| AUD-A | Repo audit, backend fixes | engineer (sonnet), security-reviewer (opus) | done | PR #129: row lock on company and person updates, outbox rows inserted in chunks, NUL byte in list search, 10 s database connection timeout, audit IP from `TRUSTED_IP_HEADER`, Caddyfile checked and applied on deploy |
| AUD-B | Repo audit, pickers and forms | engineer (sonnet) | done | PR #131: company and person pickers search on the server, the person, company and deal forms send only what the user changed, the owner error is shown, a failed picker search shows an error; the deals e2e no longer depends on timing, one `initials` helper |
| F2 | Full regression and demo walk-through | qa-engineer (sonnet) | done | On the code of `develop` after PR #131: unit 575, integration 466, build, e2e 28 on the production build; demo script 12 of 12 steps, no blocking bug, 4 visible ones |
| POL | Fixes for those 4 bugs | engineer (sonnet) | done | PR #134: CSV import removes the apostrophe the export guard adds; Home activity names the kind of record; deal close date shown like the other pages; "No open tasks" text |
| SIM | Simulated company: seven people with different roles used the app for a working week with invented data | qa tester (opus) | done | 23 findings: 1 P1, 5 P2, 12 P3, 5 P4. Tenant isolation, figures on Home and Overview, role changes and handover held. Fixed so far: F-1, F-6 (deal page), F-13, F-22, F-23 and the wording part of F-17 (by PR #145), F-8 (by PR #144), F-3, F-4, F-5, F-14 and F-16 (by PR #147) |
| ORG | F-1: a page showed one organization and saved into another | engineer (opus), security-reviewer (opus) | done | PR #139, approved after 1 fix round. Follow-up ORG-2: every create compares the organization the page shell shows with the active one on the server |
| PD-A | Deals: currency, lock order, NUL checks, shared helpers | engineer, security-reviewer (opus) | done | PRs #138 and #144; year 0 and surrogates #141 |
| PD-B | CSV follow-ups and activity wording | engineer (sonnet) | done | PR #145 |
| CF-A | Custom fields settings page (#36) | engineer (sonnet) | done | PR #143; second round in PR #149 |
| CF-B | Custom fields on Directory screens (#37) | engineer (opus) | done | PR #142, approved after 1 fix round (an unfinished date erased the stored value) |
| SIM-IMPORT | Import problems found by the simulated company | engineer (sonnet), security-reviewer (opus) | done | PR #147, approved after 1 fix round |
| DEAL-INPUT | Decimal comma, unfinished close date | engineer (sonnet) | done | PR #148, approved after 1 fix round |
| CF-2 | Custom fields settings page, second round | engineer (sonnet) | done | PR #149. CI found a page bug: `DataTable` keys rows by position, so an open row menu passed to another field |
| LIMITS | Import and export limits (plan item 6, migration 0021) | engineer (sonnet), security-reviewer (opus) | done | PR #150, approved after 1 fix round |
| ROW-ID | Stable row ids in `DataTable` for every table | engineer (sonnet) | done | PR #153, approved after 1 fix round. Root cause of the CF-2 bug |
| SIM-UI | F-6 (timeline), F-7, F-15, F-19, F-20 | engineer (sonnet), security-reviewer (opus) | done | PR #151, approved after 2 fix rounds. The review found a slow pattern in the website check (one request could block the server); fixed before the merge. The Technical Lead decided on 2026-12-26 that everyone who can open a deal may read its earlier lost reasons |
| FILTERS | Custom field filters (plan item 1), F-10, F-11, "New company" and "New person" in Ctrl+K | engineer (sonnet), security-reviewer (opus) | done | PR #154, approved after 3 fix rounds, no migration. The Ctrl+K entries moved to DEAL-CF. Still open: the measurement with 500,000 people |
| UI-2 | Leftovers from the reviews: phone layout of record pages, focus after dialogs, board after a failed move | engineer (sonnet) | done | PR #155, approved after 1 fix round |
| IMPORT-2 | Import follow-ups: rows with errors by number, repeated company names, clearer text after a second import | engineer (sonnet) | done | PR #156. The same file imported twice at the same time was still open here; solved by IMPORT-REPEAT |
| DEAL-CF | Custom fields on deals (item 3), "New company" and "New person" in Ctrl+K | engineer (sonnet) | done | PR #158; leftovers PR #160: a pipeline switch and a filter change made together are both kept |
| DEAL-CF-3 | Four findings of the 2026-12-27 review: the deals list sends only what it shows, deals search like the companies list, field names read once, one constant for the filter limit | engineer (sonnet) | done | PR #162 |
| MERGE | Find and merge duplicate companies and people, server part (item 2) | engineer (opus), security-reviewer (opus) | done | PR #159, migration 0022, approved after 1 fix round |
| MERGE-2 | Undo of a company merge can overwrite a company set by hand between two merges (review R2, with test R1); `rls.sql` can deadlock with a running app at every deploy (reproduced) | engineer (opus), security-reviewer (opus) | done | PR #165, approved. One Minor (undo after an undone later merge) is fixed with the merge screens |
| MERGE-SCREENS | Duplicates pages, merge dialog, undo, "Merged into" notice (item 2) | engineer (sonnet), security-reviewer (opus) | done | PR #168, approved |
| ORG-2 | Every change checks the organization the page shows | engineer (opus), security-reviewer (opus) | done | PR #161, approved after 1 fix round. R-1 (two settings pages could keep values of the previous organization) solved by ORG-3 |
| MEASURE | Search and filters measured with 50,000, 200,000 and 500,000 people (item 4) | engineer | done | No case above 300 ms at 50,000 people; at 500,000 the slowest took 2.0 s |
| SEARCH | Faster Ctrl+K search, migration 0023 (`pg_trgm`, three database functions) | engineer (opus), security-reviewer (opus) | done | PR #167, approved. Ctrl+K only. Very common words are slower for team or own scope at 500,000 people (worst case 163 to 517 ms), accepted |
| FIN | Phase 2, Finance: plan and first part | own session | in progress | Plan `docs/superpowers/plans/2026-12-27-finance.md`, decided 2026-12-27; India first and Saudi Arabia second since 2026-12-29, the revised plan with migration 0025 is approved. FIN-1 (tax rounding) done, FIN-2 (tables of the books, Accountant role, migration 0024) done, FIN-3 (service for setup, accounts, journal and numbers) done, FIN-4 (screens, PR #187) done, FIN-5a (invoice tables, migration 0025) done, FIN-5b (Indian books, PR #215) done, opening balances on the Accounts page done, FIN-5c (documents service) written, its review is next. FIN-5d (list of items and services, migration 0026) approved 2026-12-31 |
| ORG-3 | Settings pages never write values of another organization (R-1); time limit of integration tests 20 s instead of 5 s | engineer (sonnet), security-reviewer (opus) | done | PR #171, approved |
| IMPORT-REPEAT | A part of a file that the same person imported within the last hour is skipped | engineer (sonnet), security-reviewer (opus) | done | PR #173, approved after 1 fix round. No migration. Accepted limit (M2): a row that was refused stays skipped for up to an hour if the unchanged part is sent again after its cause was removed in Orbit; a corrected file is a new part |
| LEFTOVERS | Six small leftovers: creation time in the merge dialog in the organization's time zone, text for an out-of-date settings page, test for its key, "New deal" stays on the board, `E2E_PORT`, focus after "Load more" | engineer (sonnet), security-reviewer (opus) | done | PR #177, approved |
| DEV-500 | Signed-in pages answered 500 in the development server since #155 (missing `"use client"` in `dropdown-menu.tsx`) | orchestrator, reviewer (sonnet) | done | PR #178, approved |
| TASKS-CREATE | "New task" on the Tasks page and in the calendar, linked to a company, person or deal; Owners and Admins can give a task to somebody else | engineer (sonnet), reviewer (sonnet) | done (#213) | Decided by the Technical Lead 2026-12-31: the permissions stay as they are, no migration |
| IMPORT-3 | Import that accepts ordinary files: country names, full names, more column names, warnings instead of refused rows, sample file | engineer (opus) | done (#227) | 2027-01-01, branch `feature/import-cleaning`. The Technical Lead's file with 500 companies was refused because of country names. Open, small: "Preferred Email" is not guessed from its values; "Ann Lee, Sales Manager" in a name column; files without an email column create people again when they are imported again later |
| PLUS-FILTER | "+" menu in the top bar; filters on fields for companies and people | engineer (opus) | done (#226) | 2027-01-01, branch `feature/list-filters`, after a comparison with Zoho CRM and Twenty. Open, small: "UAE", "UK" and "USA" in the country filter (use `countryCode` of the import); phone numbers are compared as typed |
| OPENING | Opening balances on the Accounts page | Finance session | done (#228) | 2027-01-01, asked for by the Technical Lead: every balance stays 0, because nothing can post yet. Through `postEntry` against account 3900, correction by reversal, no migration Not for Accounts receivable, which must equal the open invoices |
| TASK-SEARCH | Search for tasks by text, person and date; calendar with a menu on each task | engineer (opus) | done (#230) | 2027-01-02. Not in the version of the real-data test. Open, small: the search text is lost when "Next month" is clicked before the search has loaded; measure the search with 20,000 tasks |
| AUDIT-0102 | Fix the findings of the Technical Lead's audit of 2027-01-02: layout, menus, forms, deals, lists, settings | 3 engineers (opus), 1 engineer (sonnet), orchestrator | done (#234, #235) | 2027-01-02. Each part reviewed on its own; settings by the security reviewer. Not in the version of the real-data test yet. Chapters 5 to 7 of the audit file were cut off and are not covered. |
| AUDIT-REST | What the audit leaves open | orchestrator | open | Activity timeline on record pages; `/directory` under `/crm` with redirects; custom fields as import targets; deals import; `loadMorePeopleAction` and `loadMoreTasksAction` need the check of the shown organization; Cancel in the Finance dialogs. Needs the Technical Lead: exchange rates (migration), sorting of people without a last name (migration). |
| E2E-FLAKY | Find out why a menu or dialog was not in the expected state in two browser tests | orchestrator | open | Failed once in #231, passed on the second run of the same commit: `custom-fields.spec.ts:44` ("Restore" disappears during the click) and `crm-tasks-notes.spec.ts:287` ("Edit task" stays open after Escape). A real bug is not ruled out |
| SATURDAY | Test with real data on 2027-01-02 on the development computer | orchestrator, Technical Lead | open | Own database, backup before and after; the data stays on this computer |
| ASHIQ | Components and functions without a database | Ashiq | in progress | Merged: #174 CRM dates and long titles (PR #179), #186 amount in words (PR #192), #183 days in stage (PR #189; the stage date is not stored yet, connecting it is a later task), #185 GSTIN check (PR #191), #175 invoice status (PR #182). Changes requested: #195 payment form with TDS (PR #203), #184 notification list (PR #190), #176 printed invoice (PR #188). Then #220 Excel import (large, after IMPORT-3), #210 table of items (FIN-5d), #211 payment summary (FIN-8) |
| HINAN | #193 line editor for invoices and quotes; #194 activity column; #206; #207; #75 e2e test for the CRM Overview | Hinan | in progress | Merged: #193 line editor (PR #200). PR #216 (#194) approved, needs screenshots and the merge of `develop`. Then #217 deals list with columns, sorting, selection and export (large), #206 list of invoices and quotes (FIN-7), #207 close date filter and total. #74 was delivered with PR #93; check, then close |
| RAZEEN | #17 forbidden tests for teams; #196 billing details of a customer; #208; #209 | Razeen | in progress | PR #199 (#17) is approved, but comes from a copy for which GitHub runs no checks; a new pull request from the main repository is needed. PR #205 (#196): changes requested. Then #218 next task of every deal (large), #208 item form (FIN-5d), #209 report of lost reasons |
| JAMAL | #197 status badge for quotes (first task); #198 settings start page | Jamal | in progress | PR #204 (#197): changes requested. Then #219 deal page with stage path and contact card (large), #198 |
| CRM-CONNECT | Connect the juniors' parts: close date filter, sorting and total (#207), report of lost reasons (#209) | CRM session | waits for #207 and #209 | Query of the deals list with a filter and sorting by close date, a query for the lost deals, and the pages. The totals and the report count only deals the user may see |
| CRM-GAPS | What the simulated company missed, after "create and assign tasks" | – | open | Order: people linked to companies on import; "closing this month" total with close date filter and sorting; change the owner of one deal; activity per person; stuck deals; deal export; report of lost reasons; total across currencies. Check each one against the current version before building |
| Deferred | Small, open since 2026-12-29 | – | open | Company list shows the creation date in UTC, the merge dialog in the organization's time zone (#177, M-2); focus is lost when the last "Load more" returns nothing (#177, M-1); text `directory.duplicates.created` is unused (#177, M-4); old `usage_counters` rows are never deleted (needs a migration); erasing a person must also cover `record_merges` (#168); other lists with a hidden table header may scroll sideways on a phone, as the Tasks page did (not checked, 2026-12-31) |

## Current work (2026-12-23)

Swarm wave from the 2026-12-22 repo audit: four lanes in parallel worktrees, each reviewed, merged one at a time.

| Lane | Task | Owner | State | Notes |
|---|---|---|---|---|
| A | Removing a member reassigns their records | engineer (opus) | done | PR #101 merged: companies/people/deals `owner_id` → `reassignToUserId` inside `removeMember`; reassign target locked with the owners; one audit row per record via new kernel `auditMany` (1k-row chunks) + summary row; `for share` on `assertActiveMember` in crm/directory; guard test on `owner_id` tables. Security review: approve after 2 fix rounds. Boundary exception user-approved (DECISIONS 2026-12-23) |
| B | Custom-field money uses core `formatMoney` | engineer (sonnet) | done | PR #100 merged: exact bigint formatting, amounts capped at the schema's 18 digits (review caught "$∞" for 309+ digits) |
| C | Worker logs outbox events dropped after max attempts | engineer (sonnet) | done | PR #99 merged: one `console.error` without payload, `dispatchBatch` returns `dropped`. No index migration (needs approval) |
| D | `@orbit/core/contact` subpath; directory schemas use core helpers | engineer (sonnet) | partly done | PR #98 merged: subpath + pin test. Schema switch held: core helpers accept `a..b@x.com` (no 254 cap) and IDN domains. Ashiq told on #76 |
| — | Docs: #94 review fixes, spec drift report + manager summary | orchestrator | done | PRs #95, #97 (`docs/team-reports/2026-12-23_DRIFT_REPORT.md`, `…-drift-summary-for-manager.md`) |
| — | main restored to v0.1.0 | orchestrator | done | #88 (Razeen, health check) targeted `main` and was squash-merged with most of develop; reverted by #104 (user choice, no force-push). Health check moved to develop in #105 (`await connection()` so it is not prerendered). Razeen told on #17 to target develop |
| E | Pipeline and stage settings page `/settings/pipelines` | engineer (opus) | done | PR #107 merged after 3 fix rounds (missing limit messages; e2e Escape closed the toast, not the dialog; axe label-in-name on "Make default") |
| F | Directory import writes audit rows with `auditMany` | engineer (sonnet) | done | PR #106 merged (one insert per chunk; emit still per row: no outbox batch helper) |
| — | Junior PRs | orchestrator | — | #96 (Ashiq B1-1) and #93 (Hinan A2 /crm Overview) merged with notes; #109 (Ashiq B1-2) and #111 (Ashiq B1-3) changes requested (chunkRows O(n²); test gaps) |
| — | Flaky saved-views e2e | orchestrator | done | PR #112: the Radix toast announcer matched the same text; exact match |
| TN | CRM Tasks and Notes (plan `2026-12-23-crm-tasks-notes.md`, approved; DECISIONS 2026-12-23) | orchestrator + engineers | done | #108 plan. T1 #110 merged (migration 0020, `crm.note.*`/`crm.task.*`, removeMember reassigns activities; security review approve). Merged: T2+T2b #114, T3 #115 (service; security review approve), T4 #117 (unified record timeline, dashboard activity = notes + tasks), W2 #119 (tasks calendar, Home "My open tasks" card), W1 #121 (record page Notes/Tasks sections), T9 #122 (demo notes and tasks), W3 #123 (My tasks list). #120 fixed an unhandled-rejection flake in the T3 int test. T8 #125 (e2e for notes, tasks, calendar and the Home card, with axe) |
| FRI | Friday 2026-12-25 manager demo: finish the CRM (plan `2026-12-23-crm-friday-finish.md`) | orchestrator + engineers | in progress | F1 ⌘K record search merged (#118, 3 fix rounds). Tasks/Notes and CSV export/import are merged. Left: F2 QA gate, demo script, dry run; code freeze Fri 12:00. Finance/ZATCA stays Phase 2 (user 2026-12-23) |
| P1R | Rest of Phase 1 (plan `2026-12-24-phase-1-remainder.md`, approved 2026-12-24) | orchestrator + engineers | in progress | First, from existing issues and the deferred list: deal and CSV follow-ups, #36 (from Razeen) and #37 (from Hinan), moved by Technical Lead decision 2026-12-24. Item 5 (Home query) done (PR #137). Then filters, limits (migration 0021), custom fields on deals, duplicate merge (0022). Search (0023) is not approved: measure first |

## Current work (2026-12-22)

Goal set by the Technical Lead: a pitchable app as soon as possible (partial is fine), without lowering the phase. Phase 1 (CRM) stays the target.

| Lane | Task | Owner | State | Notes |
|---|---|---|---|---|
| — | CRM Deals T1–T8 | orchestrator | done | PRs #62, #63, #65, #66, #67, #69, #71 merged; migration 0019, `@orbit/module-crm`, deals list/record/new-deal dialog, kanban board, Home open-deals figure, e2e |
| S | CRM Deals T9: demo seed deals | orchestrator | done | PR #82 merged: 23 demo deals; rerun guard allows extra deals |
| QA | QA agent | orchestrator | done | PR #64 merged: `.claude/skills/orbit-qa`, `qa/` folder, QA journeys in CI, first QA run |
| — | Open QA bugs | — | open | BUG-002 and BUG-003 fixed in PR #85 (merged); BUG-004 open (security, Technical Lead) |
| — | Shared RecordActivity (#57) | Hinan | done | PR #68 merged (company and person record pages) |
| — | Deal record page uses shared RecordActivity (#70) | orchestrator | done | PR #86 merged; PR #91 adds labels for every audited deal field |
| — | Custom field value formatter (#43) | Ashiq | done | PR #49 merged |
| plan | CRM widgets and import/export plan | architect-researcher | done | PR #72 merged: `docs/superpowers/plans/2026-12-22-crm-widgets-and-import.md` with approved decisions |
| P0 | Directory csv subpath + papaparse + import/export contract | orchestrator | done | PR #80 merged (`@orbit/module-directory/csv` client-safe subpath) |
| B2-1 | Directory import/export backend | Technical Lead | done | PR #81 merged (chunked import mutations with scoped dedupe, export audit) |
| — | CRM dashboard query | Hinan | done | PR #83 merged (stage, won/lost, owner, activity per currency and scope) |
| — | Contact helpers (#25) | Ashiq | merged, post-merge review | PR #41 merged by its author on 2026-12-22 while changes were still requested (CI green). Process breach: juniors do not merge to `develop`. Post-merge review: keep as is (all requested changes made, 54 unit tests pass, no Critical/Important). Minor follow-ups for Ashiq: BOM in `contact/index.ts`; `normalizePhone` keeps the trunk 0 (`+44 (0) 20…` → `+4402…`); `normalizeEmail` accepts `a..b@x.com` and rejects IDN domains; `www.com` → null; add a `./contact` subpath before the first client use |
| — | Junior issues | Hinan / Ashiq / Razeen | assigned (open) | Hinan #37 then #74, #75 (#73 done via #83); Ashiq #76–#79; Razeen #88 (health check, replaces #35), #36, #17 |

Also merged 2026-12-22: #87 (docs checkpoint), #89 (QA step timeout + report upload on failure), #90 (no negative zero in money custom fields; BOM stripped). Open: #88 (razrug, health check; changes requested: rebase on develop, add test; replaces #35). PR #84 (dev-watch agent) is closed — workflow on hold, see deferred issues.

Developers (GitHub, 2026-12-22):
- Hinan: #73 done (PR #83). Next #37 (custom fields on Directory screens), then #74 (CRM Overview page) and #75 (its e2e). Unassigned from #70 (done by PR #86).
- Ashiq: #43 done (PR #49); #25 merged by himself (PR #41, see above). Next #76 → #77 → #78 → #79 (no Docker needed).
- Razeen: PR #88 (health check) changes requested: rebase on `develop` (branch is old and touches 12 docs files), add an int test, check `/api/health` is public; then close #35. Then #36 and #17.
- Technical Lead / orchestrator: B2-2 and B2-3 after #78 and #79 merge; BUG-004 (security).

## Current work (2026-12-17)

- Tasks 1–14 done; `pnpm check` green at f7c611c (unit 153, int 94, e2e 9).
- Final reviews: quality (0 Critical / 4 Important / 8 Minor) and security (0 / 2 / 6) — both "not ready to merge".
- Pre-merge fix branch `fix/phase0a-premerge` in progress (see row F).
- GitHub: private repo `shahimjod/business-os` created; `main` = docs root commit 7f59610 until Phase 0A merges via PR; teammates invited (write). Team process docs in `docs/team/` + `AGENTS.md`.

## Current work (2026-12-21)

Goal set by the Technical Lead: a pitchable app as soon as possible (partial is fine), without lowering the phase. Phase 1 (CRM) stays the target.

| Lane | Task | Owner | State | Notes |
|---|---|---|---|---|
| — | Directory screens (Group C) | orchestrator | done | PR #55 merged (squash 53ab063); sidebar keyboard e2e updated for the Directory row |
| — | Speed fixes | orchestrator | done | PR #56 merged: People list company names in one query (was one getCompany per company), record pages load members/people/activity in parallel, `loading.tsx` skeletons on the four Directory routes |
| 3 | Saved views (Group D) Tasks 6–8 | engineer (sonnet) | in review (PR #61) | migration 0018; task, security and fix-round reviews approved; e2e `directory-views.spec.ts` first runs in CI |
| seed | Demo tenant seed (#6) | engineer (sonnet) | done (task + security review approved) | worktree `seed`, `pnpm db:seed:demo`, demo org with 4 role users, teams, ~30 companies / ~80 people, `docs/demo/walkthrough.md`; no migration |
| plan | CRM Deals plan (pipelines, stages, deals, kanban, record page) | architect-researcher (opus) | done (PR #59; A1–A4 approved) | `docs/superpowers/plans/2026-12-21-crm-deals.md`; backend lane (migration 0019) starts after saved views merges |
| review | PR #49 (Ashiq, #43 formatter) | reviewer (sonnet) | in progress | first review |

Developers (GitHub, 2026-12-21):
- Hinan: #31–#33 closed as completed by #55 (comment on each). Assigned #57 (shared record activity list, new, Phase 1) and keeps #37 (custom fields on Directory screens, now unblocked; formatter from #43 when PR #49 merges).
- Razeen: PR #35 (#21) changes requested since 2026-12-19, CI red; nudged. Then #17, then #36.
- Ashiq: PR #41 (#25) changes requested since 2026-12-19; nudged. PR #49 (#43) under review.
- GitHub milestones added for Phases 2–11 (roadmap unchanged).

Follow-ups still open: Combobox server search (company picker capped at 100/20); unshare a removed/demoted admin's shared views (security L2); user deletion blocked by `companies.owner_id`/`people.owner_id` no-action FKs; sidebar "Clear filters" keeps the search text. Done today: people list N+1 (PR #56); record-activity dedupe moved to Hinan (#57).

## Current work (2026-12-20)

- UI direction "unslop" approved (DECISIONS 2026-12-20): labeled 232px sidebar replaces the rail; Home first, then Directory screens. Spec merged (PR #42); mockup `docs/design/orbit-ui-mockup-v2.html`. Home + shell merged (PR #45, e2e green in CI). Custom fields backend merged (PR #44). Backend (plan `docs/superpowers/plans/2026-12-20-home-figures-and-timeline.md`): #39 figures/counts done (task + security review approve), PR open; #40 activity timeline merged (PR #48). Home figures strip merged (PR #50). Module pages design approved (PR #52; plan `docs/superpowers/plans/2026-12-20-module-pages.md`): Group A layouts merged (PR #53); Group B Directory backend merged (PR #54); Group C Directory screens built by the orchestrator per user instruction 2026-12-20 ("dont wait for hinan you build them"), lanes C0–C4 each task-reviewed, 4 e2e green (branch `feature/directory-screens`); Hinan's #31–#33 stay assigned to him until the user decides. Group D saved views: Tasks 6–7 task + security reviews approve; fix round in progress (cascade test, cap advisory lock, 23514 mapping); Task 8 menu next. Follow-ups: dedupe the two `record-activity.tsx` renderers; Combobox server search (people/person company picker capped at 100/20); people list company names N+1 → one batch query; unshare a removed/demoted admin's shared views (security L2); user deletion blocked by `companies.owner_id`/`people.owner_id` no-action FKs. Sidebar counts and the record timeline UI wait for Hinan’s Directory screens (#31–#33). Deferred: custom roles must grant `org.audit.values` explicitly, not via wildcards. Hinan resumed #31 (adds a Directory group to `navRegistry`). Ashiq: PR #41 changes requested, then #43. Razeen: PR #35 changes requested, then #17, then #36.
- Custom fields F1+F2 done (security review approve after 1 Important + 4 Minor fixed, re-review approve); merged via PR. #36 (Razeen) and #43 (Ashiq) unblocked on the backend side.

- Directory: backend merged (#29, migrations 0013/0014); web dependency (#30); design spec + mockup `docs/design/directory-screens.md` (#34, adds `DataTable` `footer`). Screens #31 → #32 → #33 assigned to Hinan.
- Custom fields (#12 part 1): plan `docs/superpowers/plans/2026-12-20-custom-fields.md`. F1+F2 backend in progress (engineer opus, worktree, branch `feature/custom-fields-core`, migration 0015 — the only migration lane this wave). F3 settings UI #36 (Razeen, after #17 and PR #35). F4 Directory custom fields #37 (Hinan, after #33 and F2).
- Juniors: Hinan #16 done (PR #23 merged), now #31. Razeen PR #35 (#21) changes requested (build fails on `runtime` export, tests/timeout missing); #17 still open. Ashiq #25 in progress.
- Remaining in #12: audit-log viewer (waits on the Member/Viewer access question below), tenant export/delete, FX job.

## Earlier (2026-12-19)

- Pre-staging integration `chore/pre-staging`: lane A `fix/security-pre-staging` (#3 rate limiting, #4 hardening; migrations 0011, 0012) and lane B `chore/staging-deploy` (image, compose, Caddy, deploy workflow, CI SHA pinning). Both security-reviewed; fix rounds done. Follow-ups: #26 (per-account limits, token-free invite URLs).
- Staging server: postponed by the Technical Lead until the Oracle/DuckDNS/Brevo accounts exist (`docs/deploy/STAGING_SETUP.md`).
- Juniors: Hinan #16 (PR #23, changes requested), Razeen #17 then #21, Ashiq #25 (no Docker on his machine — no-DB tasks only). #6 demo seed on hold.
- Directory plan merged (`docs/superpowers/plans/2026-12-19-directory.md`); D1–D3 done (engineer opus; security review approve, 5 Minor fixed: composite tenant FK, scoped peopleCount/companyName/company links, customFields cap). Next: H1–H3 issues for Hinan.
- PR #27 merged (b30831d): #3 and #4 closed. PR #23 (Hinan): code approved, PR description pending.

## Blocked

- None.

## Open questions for the user

- Billing provider (Stripe invite-only in India; Razorpay or Paddle) and when to bring up the free staging server: see the 2026-12-23 manager summary.
- Member and Viewer roles currently get `org.audit.read` (full audit log incl. before/after values). Confirm, or restrict to Admin/Owner. 2027-01-01: the values and the history of the whole organization need `org.audit.values` (Owner, Admin).
- Duplicate signup returns a generic success (anti-enumeration) instead of a "user exists" error. Confirm (UI will say "check your email").
- Invitees must create their own organization at signup (they become Owner of an extra trial tenant). Confirmed by the TL on 2027-01-02: signup from an invitation link skips the organization (#231, issue 5). The simulation (F-2) showed the effect: login opens that empty organization, and invited people do not find their company.
- Should giving a task to somebody else need `crm.task.create` for the team or for all?
- Invite cap 50 per tenant per hour. Confirm the number.
- Module ownership and developer skills/capacity (`docs/team/MODULE_OWNERSHIP.md` is a proposal).

## Pre-flight rulings (cross-task conflicts found before Task 1)

| Pair / task | Produces vs consumes | Finding | Ruling |
|---|---|---|---|
| T1 self | Step 1 git init | repo + branch + .gitignore already created in bootstrap | Ruling: T1 extends .gitignore, skips git init — done by controller — none |
| T2↔T3 | T2 migrate executes rls.sql; T3 creates it | T2 can't run before file exists | Ruling: T2 creates placeholder rls.sql — plan edited — none |
| T3↔T7 | worker reads all tenants' outbox | plan used ownerDb at runtime | Ruling: role orbit_worker (BYPASSRLS, DML only, not owner) + workerDb; app never holds owner creds — security hardening within spec §6.3 intent — extra role to manage |
| T5↔T8 | DEFAULT_ROLES member "module create/update" + `*.read` wildcard | can() supports only prefix wildcards; org module has no member-writable perms | Ruling: defaultRoleGrants(roleKey) expands concrete perms at role creation; memberWritable arg — plan edited — existing tenants' roles need re-sync when modules add perms (Phase 1) |
| T6↔T8 | createOrganization needs tenant before ctx.tenantId exists | defineMutation unusable | Ruling: T6 exports writeAudit/emitEvent; T8 uses withoutTenant + withTenant — plan edited — none |
| T8/T9↔T3 | memberships/invitations cross-tenant lookups under RLS | would need owner creds | Ruling: SECURITY DEFINER functions user_memberships / invitation_by_token_hash — plan edited — must pin search_path |
| T9↔T13 | inviteMember "sends email" | outbox payload would carry token / service-mailer coupling | Ruling: service returns token, web action emails after commit — plan edited — none |

## Rulings during execution

Format: decision — why — cost if wrong. Architecture-level decisions are also in `docs/DECISIONS.md`.

- implementers run strictly sequentially (skill forbids parallel implementers; shared root files) — user asked for parallel "wherever possible"; parallelism limited to controller bookkeeping during reviews — slower wall-clock.
- MinIO image chainguard/minio:latest (minio/minio removed from Docker Hub, quay 401) — dev-only service — swap if a pinned image is preferred.
- vitest.config.ts with projects unit/int (Vitest 4 dropped workspace file) — plan file name outdated — none.
- "ports bound 0.0.0.0 with weak creds" elevated Minor→Important (security: superuser postgres/postgres reachable on LAN) — cheap fix — none.
- I3 audit_log UPDATE/DELETE revoke → carried into Task 2 dispatch (audit_log table created there) + test that app DELETE fails — none.
- Important 1 fix shape — later tasks' int tests (T6, T8-T10) also need DB injection, so keep the setter but move it to subpath export `@orbit/core/testing` and make it throw unless NODE_ENV === 'test' — removing it entirely would force env juggling in every package — cost: subpath still importable, guarded at runtime.
- C1 remove pg-boss from the worker for now (unused for outbox dispatch; boss.start needs DDL the DML-only worker role lacks). Spec's "Jobs: pg-boss" stays for scheduled/background jobs in 0B, which will provision its schema via migration as orbit_owner — not an architecture change, YAGNI for 0A — cost: 0B re-adds dependency.
- I4 backoff needs a column — add outbox_events.available_at timestamptz not null default now(); failure sets available_at = now() + least(2^attempts, 3600) seconds; claim requires available_at <= now(); partial index updated — small schema addition within T7 scope — none.
- user_memberships(p_user_id text) not uuid — Better Auth ids are text (plan typo) — none.
- Better Auth/Next 16 APIs verified from installed node_modules types (context7 unauthenticated); BA must map to hand-written tables, no BA migrations — if BA can't, implementer reports BLOCKED.
- slug collision → -2, -3…; unique index backstop with one random-suffix retry.
- getRequestContext not int-tested here; covered by T13 e2e.
- duplicate signup returns Better Auth's generic success (token null, no 2nd email, 1 user) instead of user-exists error — anti-enumeration is the safer behaviour; brief's literal "error" would leak registered emails — cost: brief test wording changed; UI must say "check your email".
- createOrganization uses one withTenant tx incl. tenants insert (tenants has no RLS) instead of withoutTenant+withTenant — avoids orphan tenant on failure — none.
- duplicate-email test in apps/web (module may not import apps) — none.
- M3 elevated to Important — web loading owner/worker DB creds from root .env violates global constraint "web never holds owner or worker credentials" — fix in round 1.
- M4 (btrim in email CHECK) folded into round 1 — closes the spec partial — one migration.

## Follow-ups scheduled

- **Before any internet-facing deployment (security I-2):** Better Auth rate limit runs only with NODE_ENV=production, keeps counters in process memory, and keys on the left-most X-Forwarded-For (spoofable; absent header = one shared bucket). Configure `advanced.ipAddress` for the real proxy and shared `rateLimit` storage (DB/Redis). Spec §6.4.
- Spec §8 demo-tenant seed + per-phase walkthrough not done for 0A — ruling: deferred to 0B start (seed script for a demo tenant with members/teams/tax rates) — cost: 0A demo is manual.
- Deferred from 0A scope (not built, now tracked): org logo upload (needs files/S3, 0B-d), pricing page (needs billing, 0B-a).
- 0B security hardening from final review: worker role DML on Better Auth tables + worker loads full .env (M-2); production config validation — reject http BETTER_AUTH_URL and the .env.example secret (M-3); HSTS + full CSP (M-4); pin CI actions by SHA (M-5); invite token in URL path hits access logs (M-6).

- Invariant: any server `redirect()` of a post-auth target must use `safeNext()` output verbatim, never decoded again.


## Deferred issues (minor; triaged in the final branch review)
- Wave 2026-12-24:
  - Import follow-ups: show which rows had errors on the result screen; better text when the same file runs in a second tab; the check step before an import has no limit of its own (acceptable now, it writes nothing); names repeated inside one file without a domain are not reported.
  - At 375 px a deal page scrolls sideways when a member's name is long and has no spaces (`record-page.tsx`).
  - **When staging exists:** an admin reinstalls `/opt/orbit/deploy.sh` by hand (`docs/deploy/RUNBOOK.md`); until then the Caddyfile fix from PR #129 has no effect.
  - Custom fields cannot be filled from a CSV, so an organization with a required custom field cannot import that kind of record.
  - Sign-up: the user's name has no NUL check, and a crafted organization name gets the wrong message (`apps/web/src/lib/auth.ts`). Do it with the invite-aware signup, with a security review.
  - Privacy: erasing a person must also search the audit log's `after.view.q`, which stores the list search used for an export.
  - Audit follow-ups: the `Tabs` component in `packages/ui` is unused; finished outbox events are never deleted; the staging deploy does not wait for CI.
  - Moving a lost deal to another Lost stage without a reason clears the saved reason; the timeline does not show the lost reason yet.
  - Directory: an address is saved as one object, so two people editing different address lines at the same time overwrite each other (last save wins).
  - Tests: `auth.int.test.ts` "revokes every existing session of the user" can exceed the 5 s timeout on a busy machine.
  - Home activity does not show the name of the changed record (names need permission checks); a long title in the deal timeline is cut off; the CRM Overview writes "2 Nov" where other pages write "Nov 2".
  - Open question for the Technical Lead: should reassigning a task require team or all scope on `crm.task.create`?
- Wave 2026-12-23:
  - (a) #99 minors: the "dropped" log runs inside the transaction (a failed commit could log twice); no test that attempt 8→9 does not log.
  - (b) #101: `updateDeal`/`setOwner` naming a member who is being removed can deadlock (40P01, one side aborts, no data damage); marked `shortcut:`, retry if it shows up in logs. A viewer can be chosen as reassign target (can read, cannot edit).
  - (c) Directory schemas switch to the core contact helpers after Ashiq's `fix/contact-helper-minors` (IDN domains accepted as punycode, user 2026-12-23); update `contact-schemas.test.ts` rows in the same change.
  - (d) Drift report findings (spec vs code) not yet planned: Tasks/Notes + calendar, custom fields on deals, custom-field filters + GIN index, pipeline/stage settings UI, duplicate merge, ⌘K record search, public API.
  - (f) PR #107: `service-errors.test.ts` hardcodes the service message strings; export them from `pipelines.ts` so a text change fails a test. No rename-pipeline UI yet.
  - (g) CSV export (#111): a leading space before a formula character and full-width ＝＋－＠ are not guarded (not in the plan; OWASP lists them).
  - (h) Other e2e specs may still close dialogs with Escape while a toast is open; prefer the Close button.
  - (e) Worktrees from this wave: `.claude/worktrees/agent-*` (lanes A–D) can be removed with the older list below; test DBs `orbit_test_reassign`, `orbit_test_outbox`, `orbit_test_contact`. Item (a) of the 2026-12-22 import follow-ups (batch audit writes) can now use `auditMany`.
- Saved views (PR #61, security review minors): no admin moderation of shared views (a removed/demoted sharer's shared views stay visible and only the owner can rename/delete); shared view names can mimic built-in or colleagues' names; column choice is not saved into a view (spec §5.1 says it is) — stays per browser. Archived built-in uses `archived=true` (plan said `archived=1`; `parseView` accepts true/false).
- CRM Deals / Directory import (deferred 2026-12-22): a DB trigger making `pipeline_stages.kind` immutable; locale-aware decimal-comma money parsing; a service-side `canArchive` flag for deals; B2-1's inline dedupe helpers to be replaced after B1-2 merges.
- Directory import / export follow-ups (2026-12-22):
  - (a) import audit/outbox writes are one INSERT per row; batch them in the kernel (Technical Lead);
  - (b) check with EXPLAIN that the people email dedupe uses the index under RLS;
  - (c) B2-2 must call `recordCompanyExport` / `recordPersonExport` only inside the export route with the real streamed row count, and add a per-user rate limit on the import action;
  - (d) show a clear message when a tenant has required custom fields that block import;
  - (e) PR #84 dev-watch workflow dropped (PR closed, branch deleted, 2026-12-22): the Technical Lead no longer needs it.
- Activity history (2026-12-22): custom field changes show "Unknown field" on company, person and deal timelines (`customFields.<key>` has no label); map them to the field definition label.
- Process (2026-12-22): `develop` has no enforced review rule, so a junior could merge his own PR (#41). GitHub Free private repos cannot enforce branch protection; rule stays by agreement until the repo plan changes.
- Old worktrees under `.claude/worktrees/` (crm-a, crm-b, crm-n, crm-w1, crm-w2, crm-w3, crm-e, crm-s, docs-wi, review-49, m86) are merged and can be removed; test DBs `orbit_test_crmw1` / `orbit_test_crmw3` may need `owner orbit_owner`.

| Task | Issue |
|---|---|
| 1 | unpinned images, no minio/mailpit healthchecks |
| 1 | apps/web tsconfig does not extend tsconfig.base.json |
| 1 | eslint 10 unmet peer warning (eslint-plugin-import via eslint-config-next) |
| 1 | root package.json lacks "type":"module" (vite config warning noise) |
| 1 | placeholder db:migrate/db:seed/e2e scripts exit 0 |
| 1 | boundary relative-path rule covers only ../../ depth; deeper traversal bypasses |
| 1 | init.sql comment relies on Task 2 USAGE re-grant (carried into T2 dispatch) |
| 2 | no DB CHECK constraints for enum-like text columns |
| 2 | no composite (tenant_id, id) FKs; membership_roles lacks unique (membership_id, role_id) |
| 2 | activities/audit_log PK (id) must become (id, created_at) before monthly partitioning |
| 2 | global-setup / CLI env + pool handling |
| 2 | test gaps (see task-2-review.md) |
| 2 | vitest config coupling to packages/db global setup |
| 2 | test setup superuser fallback postgres/postgres; document DATABASE_URL_TEST_SUPERUSER in .env.example + README, clear error — carry to Task 14 |
| 2 | currencies revoke test covers orbit_app only (TRUNCATE not granted by defaults — checked init.sql grants S/I/U/D only) |
| 3 | withTenant doesn't validate tenantId as UUID (fails closed; obscure cast error) |
| 3 | withoutTenant doesn't reset app.tenant_id to '' (defense in depth) |
| 3 | rls test never closes its pool; resets setter to undefined |
| 3 | rls.sql idempotency checked by hand only, no test |
| 3 | test fixtures interpolate SQL strings (test-only) |
| 3 | exports map blocks deep imports into @orbit/core (intended); tsconfig uses bundler resolution so ./testing resolves |
| 4 | per_document same tax id in inclusive + exclusive lines rounded twice |
| 4 | POLICY to record in Phase 2 spec — tax computed on unrounded net for fractional quantities |
| 4 | rateBps not validated in compute (negative / inclusive -10000 → zero divisor); Task 10 validates 0..100000 at input |
| 4 | quantity with negative den accepted |
| 4 | taxByRate plain object — "__proto__" id hazard (ids are UUIDs in practice); use Map or Object.create(null) |
| 4 | test gaps — ISO check one-directional; no tests for den 0, zero rate, parseMoney edge inputs, tie through computeLine |
| 4 | `${number}` cast in formatMoney relies on ES2023 Intl typings |
| 5 | can() — grant with unknown scope string can mask wider valid grant; skip invalid scopes |
| 5 | can() permission arg unvalidated ("org." matches org.*) |
| 5 | PRODUCT DECISION for user — member/viewer get org.audit.read at all (logged in PROJECT_STATUS) |
| 5 | test gaps — bare org.member, org.memberx, **, empty, mixed case |
| 6 | late emit/audit after run resolves silently dropped — add closed flag that throws |
| 6 | outbox `?? {}` turns explicit null payload into {} |
| 6 | error classes don't set .name |
| 6 | redundant undefined check in writeAudit |
| 6 | defineQuery, null userId, queue ordering untested |
| 6 | def.name unused; safeParse throws on async refinements |
| 7 | beforeEach delete-all scope in dispatcher test |
| 7 | missing tests for multi-handler, '*' handler, last_error truncation |
| 7 | TDD RED not observed for initial implementation |
| 7 | listener error handler can double-reconnect/leak client (guard listener !== c); clean 'end' not reconnected |
| 7 | shutdown — pool end throw skips process.exit; second SIGINT ignored while handler hangs |
| 7 | timed-out handler not cancelled (late side effect may overlap retry; idempotency contract covers) |
| 7 | ORDER BY id vs available_at index — claim may sort all eligible rows; consider ORDER BY available_at, id |
| 7 | backoff test 0/0 assertion relies on 1s window |
| 8 | M1 audit IP from spoofable x-forwarded-for (decide trusted-proxy policy at deploy, 0B) |
| 8 | M2 two orbit_app pools per process |
| 8 | M5 user_memberships doesn't filter tenant status (suspended tenants) — revisit with billing 0B |
| 8 | M6 test SQL string interpolation |
| 8 | M7 freeSlug one query per taken slug |
| 8 | M8 definer fn owned by DDL-capable orbit_owner; optional NOLOGIN definer role |
| 8 | `auth` constructed at import — `next build` without BETTER_AUTH_URL throws (CI must set it) |
| 8 | prod URL check fails open if NODE_ENV unset (next start sets production) |
| 8 | dev default port hard-coded 3000 |
| 8 | 0007 CHECK not NOT VALID — fails on existing padded emails (none exist pre-launch) |
| 8 | invitations email CHECK lacks btrim (Task 9 owner should align) |
| 8 | owner/worker creds already in shell env still inherited by web process (deploy concern) |
| 10 | base-currency auto-enable writes tenant_currencies without its own audit/event |
| 10 | setCurrencyEnabled audits/emits on no-ops |
| 10 | org.settings.updated `changed` lists submitted keys, not changed ones |
| 10 | tenant_currencies join relies on RLS alone (no tenant predicate) |
| 10 | when tax-rate partial unique index lands, map 23505 → tax_rate_name_taken |
| 10 | test gaps (re-enable base currency, UTC accepted, empty update) |
| 9 | M2 grant scope ignored in member/team mutations |
| 9 | M4 owner-role invitation stays valid after inviter loses owner |
| 9 | M5 ForbiddenError message prefix; expose a code field |
| 9 | changeMemberRole race test covers change-first only (remove-first untested) |
| 9 | concurrent accept of two sibling invites by same user can deadlock (40P01 → 500) |
| 0009 | deterministic tax-create race test can pass via pre-check if B is slower than the 300ms sleep; poll pg_stat_activity for a Lock wait before release |
| 0009 | restore/rename and team race tests do not force the race (loser may fail at pre-check); reuse gated-tx pattern |
| 0009 | ~~stale "shortcut: app-level check only" comment~~ — fixed in d355266 |
| QA-B | prettier not installed; ESLint covers src only (tests never linted) — Task 14 |
| QA-B | packages/ui has no component tests (contrast/focus/page-range only) — cover via Task 12 e2e + axe |
| QA-B | deleteTeam / setTeamMembers lack Member/Viewer Forbidden tests (share org.team.manage with createTeam) |
| 12 | M-5 audit IP from left-most X-Forwarded-For (same as T8 M1; decide trusted-proxy policy at deploy) |
| 12 | Ctrl/⌘K hint has no automated test |
| 12 | e2e checks drawer toggle visible but never opens it; no assertion that UI CSS is generated |
| 12 | checklist "profile" ticks on any tenant.updated audit row, incl. no-op updates |
| 12 | axe runs in light theme only (dark contrast unverified in e2e); e2e runs against `next dev`, not `next start` |
| 12 | invite: unexpected switchOrganization errors after a successful join are logged, user lands in first active org |
| 13 | invite cap per tenant only; self-serve signup → many tenants × 50/h; consider trial-tenant cap, per-user/global cap, signup rate limit (0B) |
| 13 | org name appears verbatim in invite subject (phishing text); consider neutral subject |
| 13 | 403/404 settings views return HTTP 200 under streaming (decision logged); no e2e with a low-privilege custom role |
| 13 | roleOverrides reset and "Removed member" label untested (no React render harness in web unit tests) |
| 13 | `data-id` on tax-rate edit button exists only for e2e |
| 13 | Toaster mounted only in settings layout |
| 13 | no `getTaxRate`; deep link filters `listTaxRates`, archived rate → Not found |
| 13 | `@orbit/ui` lacks Checkbox, Switch, toast provider (native checkbox / role=switch button / local toaster used) |
| QA-13 | undoing a role change shows no confirmation toast |
| 14 | GitHub workflow never run on GitHub (psql on runner, Node 26 in setup-node, pnpm 12 action, Playwright deps, secure cookies on http://localhost under next start, worker lifetime) |
| 14 | ci.yml migrate/seed duplicate e2e global-setup (harmless) |
| 14 | DATABASE_URL_TEST_SUPERUSER documented in README only; not in .env.example; fallback error message not improved |
