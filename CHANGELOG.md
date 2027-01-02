# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions start at first public release; until then entries go under **Unreleased**.

## [Unreleased]

### Fixed
- Time zones: the settings offer only names the database knows, for example Asia/Kolkata (PR #234).
- Pages no longer scroll sideways on a laptop. A wide list scrolls in its own area, its heading and its page buttons stay in view (PR #235).
- Long menus fit the window and can be scrolled. Dialogs keep their buttons in view and have a Cancel button; required fields are marked (PRs #234, #235).
- Open deals whose close date has passed are marked "Past due", and a new deal has no close date filled in. A deal shows "Person" instead of "Contact", as everywhere else (PR #235).
- Somebody who signs up from an invitation link joins that organization and no longer gets an extra one of their own.
- The import says when a file of companies is opened under People, or the reverse, and links to the right import.
- The organization menu of somebody with one organization no longer offers a switch; it links to the organization and its members. The phone menu links to My account.
- Home and the Activity page name Finance actions, for example "set up the books", instead of "made a change".
- Amounts and numbers can be typed with Indian digit groups (1,50,000). A decimal comma is still refused.
- A file that the same person imports again within one hour does not save the same part twice; the message after a stopped import says what to do (PR #173).
- The CRM Overview writes dates like the rest of the app, and long task titles no longer break the page (PR #179).
- Settings pages never save values into another organization, and say when the page is out of date (PRs #171, #177).
- "New deal" on the board stays on the board with its filters; the company list keeps the focus after "Load more" (PR #177).
- Signed-in pages load again in the development server (PR #178).
- Nothing is saved into an organization the page does not show, for example after switching organization in another tab (PR #161).
- Undoing a merge keeps a company that a user set by hand between two merges; the database security script no longer deadlocks with a running app, and a new table is saved only together with its protection (PR #165).
- Four findings on custom fields for deals (PR #162).

### Added
- Passwords can be shown while typing (PR #234).
- A company or person can be created from the deal form; choosing a person fills in the company (PR #235).
- Deals list: export, choice of columns, and a Person column (PR #235).
- Lists of companies and people: the active filters are shown and can be removed one by one; the selected rows can be exported (PR #235).
- Search in the task list and the calendar by title, assignee, company, person or deal; "Go to date" in the calendar; the month grid shows from 640 px (PR #230).
- "+" in the top bar creates a company, person, deal or task from any page (PR #226).
- Filters on fields for companies and people, with conditions such as "contains" and "is empty"; they work with saved views and the export (PR #226).
- CSV import accepts ordinary spreadsheets: country names, one column with the full name, more header names, a sample file; an optional value that is not valid is left out with a warning instead of refusing the row (PR #227).
- Opening balances on Finance, Accounts: set, correct or remove what an account had before Orbit. The other side goes to account 3900. Not possible for Accounts receivable.
- Account menu in the top bar: name, email, role and organization, theme, My account, sign out. It replaces the two icons for theme and sign out.
- My account page (`/settings/account`): change the own name, change the password (asks for the current one and signs the other devices out), see the signed-in devices and sign the others out.
- Print for lists and records, without menu and buttons. A list says how many rows are printed when it has more.
- The menu has one group "Sales" instead of Directory and CRM.
- Home is a dashboard: open deals and deals won this month, charts with a View button (type, measure, which charts; each also as a table), my open tasks, recent activity and quick actions. "Set up Orbit" and the key figures strip are gone.
- The sidebar shows the modules; a click opens the pages of one module, "+" beside a page opens its form. The phone menu is the same.
- Task calendar: click a day to add a task, click a task to open its record, mark it done or reopen it, edit or archive it.
- "New task" on the task list, the calendar and Home; the form asks for the company, person or deal.
- Activity page, 30 at a time (`/activity`): Owners and Admins see everything that happened in the organization, everybody else their own actions.
- Screens to find, merge and undo duplicate companies and people, for Owners and Admins (PR #168).
- Finance: Indian books (FIN-5b). A company in India sets up its books with GSTIN or "not registered", State, PIN code, Indian accounts and GST rates. All books: phone and email, a first number for debit notes, and a prefix that a document already uses cannot go to another type.
- Finance: tables for invoices, credit notes, debit notes, quotes and payments (migration 0025, FIN-5a). The database refuses changes to issued documents. The books have a prefix for debit notes. No screens or services for documents yet.
- Finance: first screens. Set up and edit the books, accounts with balances, journal with debit and credit; category and exemption code on tax rates at 0 % (FIN-4). India cannot be chosen until Indian books are built.
- Finance: service for setting up the books (Saudi Arabia: 13 accounts, three VAT rates), accounts, journal, lock date and number series without gaps (FIN-3). Setup gives older tax rates above 0 % the category "standard". No screens yet.
- Finance: tables for accounts, journal and number series; the database refuses journal entries that do not balance, and booked entries cannot be changed. New system role Accountant (FIN-2, migration 0024). No screens yet.
- Ctrl+K record search is faster on large data through trigram indexes, migration 0023 (PR #167). At 500,000 people a rare name takes about 0.03 s instead of up to 4.3 s; searches with fewer than three letters or digits in a row are not faster.
- Merging duplicate companies and people with undo, server part, migration 0022 (PR #159). The screens follow.
- Finance: design and plan with Saudi Arabia as the first country (PR #164). The shared tax calculation rounds half up, once per tax rate and document; no screen uses it yet (FIN-1).
- Custom fields on deals: fill them in when creating or editing a deal, filter the deals list and the board by them, and see their names in the timeline (PRs #158, #160).
- Ctrl+K can create a company or a person (PR #158).
- Building blocks that no screen uses yet: amounts in words for Indian invoices (PR #192) and a "days in stage" label for deals (PR #189).
- CSV import: the result screen names the rows that had errors, and the check step warns when a company name without a domain appears more than once in the file (PR #156).
- Filter the companies and people lists by custom fields (choice, yes or no, date and number, up to five at once); saved views and the CSV export use the same filters (PR #154). Archived records have their own filter: a view shows either active or archived records. Views saved earlier with "Archived" now list and export archived records only.
- Hourly limits per user and organization: 50,000 imported rows and 20 exports; a stopped import says which rows were saved (PR #150, migration 0021 `usage_counters`).
- CSV import links people to their company by name; the check step counts the rows that will be skipped because the record exists, lists rows with special letters first and says up front when a required custom field blocks the import (PR #147).
- Settings page for custom fields: add, edit, reorder and archive an organization's own fields for companies and people (PR #143, issue #36).
- Custom fields on company and person screens: inputs in the create dialogs and edit forms, values on the record pages; an edit sends only the fields the user changed (PR #142, issue #37).
- The deal page shows the reason a deal was lost and marks an archived company or person (PR #140).
- Approved plan for the rest of Phase 1 (`docs/superpowers/plans/2026-12-24-phase-1-remainder.md`), with the decisions in `docs/DECISIONS.md` and three corrected spec lines.
- Directory CSV import for companies and people: upload, match columns, preview with row errors and duplicates, import in chunks (PR #130; row validation PR #109).
- Directory CSV export for companies and people with the current filters, protected against spreadsheet formula injection (PRs #111, #128).
- e2e tests for notes, tasks, the calendar and the Home card, with accessibility checks (PR #125).
- CRM Tasks and Notes: notes and tasks on company, person and deal records (Notes and Tasks sections, shown in the record timeline), tasks calendar `/crm/tasks/calendar` (month and week), Home "My open tasks" card, My tasks list `/crm/tasks` (filters, done checkbox, edit and archive, Load more); notes and tasks service in `@orbit/module-crm`; unified record timeline (audit + activities); CRM Overview activity count = notes + tasks; demo seed adds 30 notes and 24 tasks (PRs #114, #115, #117, #119, #121, #122, #123).
- ⌘K record search: the command palette finds companies, people and deals by name and opens the record on Enter (PR #118).
- Plan for the Friday 2026-12-25 manager demo (`docs/superpowers/plans/2026-12-23-crm-friday-finish.md`, PR #116).
- Pipeline and stage settings page `/settings/pipelines`: create, make default and archive pipelines; add, edit, reorder and archive stages (PR #107).
- CRM activities foundation for notes and tasks: migration 0020 extends kernel `activities`, `crm.note.*` / `crm.task.*` permissions, events; removing a member also reassigns their activities (PR #110).
- `GET /api/health` (database ping, uncached) on develop (PR #105, from Razeen’s #88).
- Directory CSV parse wrapper and column mapping with auto-suggest (PR #96, Ashiq); CRM Overview page `/crm` with four widgets (PR #93, Hinan).
- `@orbit/core/contact` client-safe subpath for the contact helpers (PR #98).
- Kernel `auditMany` on the mutation context: many audit rows in one insert, 1,000 per chunk (PR #101).
- CRM Deals (Phase 1, T1–T8): `@orbit/module-crm` with `pipelines`, `pipeline_stages` and `deals` (migration 0019, forced RLS, composite tenant FKs, `crm.deal.*` / `crm.pipeline.manage` permissions); deal service (list, record, create, update, stage move with stale-move conflict, won/lost, archive/restore, timeline), pipeline management, board query with per-currency totals, deals list, deal record page, new-deal dialog, kanban board with drag and keyboard moves, Home "Open deals" figure, and e2e coverage (PRs #62, #63, #65, #66, #67, #69, #71). T9 demo seed deals (PR #82).
- QA agent: `orbit-qa` skill (`.claude/skills/orbit-qa`), `qa/` folder, QA journeys in CI and first QA run (PR #64). Open QA bugs: BUG-002/003 fixed in PR #85 (merged); BUG-004 open (security, Technical Lead).
- Shared `RecordActivity` component for company and person record pages (PR #68, Hinan).
- Custom field value formatter in core (PR #49, Ashiq).
- Directory CSV contract (P0): `@orbit/module-directory/csv` client-safe subpath using papaparse, import/export contract (PR #80).
- CRM dashboard query `getCrmDashboard`: deals per stage, won/lost, per owner and activity, per currency and scope (PR #83, Hinan).
- Directory import/export backend: chunked `importCompanies` / `importPeople` with readable-only dedupe, export audit (PR #81).
- Contact helpers in core: email, domain, website and phone normalization, country list, person display name and initials (PR #41, Ashiq).
- Plan for CRM dashboard widgets and CSV import/export with approved decisions (`docs/superpowers/plans/2026-12-22-crm-widgets-and-import.md`, PR #72).
- Saved views on the Companies and People lists: save the current filter as a private view (or shared, with `views.view.share`), built-in views, rename/delete in Manage views, last view remembered per user; migration 0018 `saved_views` with forced RLS (PR #61).
- Demo tenant seed: `pnpm db:seed:demo` creates the Northwind Traders demo organization (owner/admin/member/viewer logins, teams, currencies, tax rates, 30 companies, 80 people on `.example` domains); idempotent, `--reset`, refuses non-local databases and production; walkthrough in `docs/demo/walkthrough.md` (#6).

### Changed
- Directory speed: the People list loads company names in one query per page (was one lookup per company); Company and Person pages load members, people and activity in parallel; loading skeletons on the four Directory pages (PR #56).

### Added
- Directory screens (module pages plan, Group C): Companies and People lists (search, filter panel, sortable Name/Created, Columns menu, Load more, bulk Archive/Restore/Change owner with Undo, create dialogs, `?company=` filter chip) and Company and Person record pages (summary, inline Edit, owner change, People card, Archive/Restore, activity history); Directory group in the sidebar; e2e with axe for all four pages.
- Directory list backend: stored `name_key` sort columns and keyset indexes (migration 0017); list filters (owner any/me/team, created, industry, archived), sort by name or created with a validated keyset cursor, `canChange` per row, `listIndustries`; bulk archive, restore and change owner (max 100, partial success `{changed, skipped}`, one audit entry per row) (module pages plan, Group B).
- Module page layouts: `ModuleListPage` (filter panel, view row, selection bar, max 100 selected, stale selections pruned) and `ModuleRecordPage` (summary line, sections rail, activity column); Home becomes a card grid (module pages plan, Group A).
- Home figures strip: Companies, People and Members with the change vs last week; hidden per permission (PR #50).
- Record activity timeline backend (#40): `getRecordTimeline` for companies and people (newest first, 20 per page, cursor paging); changed field names for every reader, old/new values only with new permission `org.audit.values` (Owner/Admin); migration 0016 adds the `audit_log` entity index.
- Home figures backend (#39): `getDirectoryFigures` (companies, people) and `getMemberFigures` (active members), each with the count 7 days ago; scope-aware, `null` without the read permission.
- App shell: one labeled sidebar replaces the icon rail; Home redesigned (title with trial line, "Set up Orbit" checklist with progress bar, compact activity rows with initials) (PR #45).
- Custom fields backend (#12 part 1): field definitions for companies and people (migration 0015) with 12 simple types, required, select options, ordering, archive/restore; values validated on every Directory write.
- Directory backend (#13): `companies` and `people` tables with forced RLS and composite tenant FK (migrations 0013, 0014 backfills Member/Viewer grants for existing organizations), `@orbit/module-directory` service (list/search/cursor pagination, get, create, update, archive/restore, change owner) with Own/Team/All scopes, audit and events. Screens follow (Hinan).
- Directory screen design (`docs/design/directory-screens.md`, mockup) and `DataTable` `footer` prop for "Load more" lists.
- Members with an organization are redirected away from `/no-organization` (#16).
- Staging deployment: production Docker image, Compose stack with Caddy HTTPS, Postgres role init, GitHub Actions deploy from `develop` to a free Oracle VM via a forced-command `deploy.sh`; `docs/deploy/STAGING_SETUP.md`, `docs/deploy/RUNBOOK.md`.
- Team process: `AGENTS.md`, `docs/team/*`, PR/issue templates, CODEOWNERS; GitHub repo, labels, milestones, issues, Projects board.

### Security
- Login rate limiting shared across processes (Postgres `rate_limit`, migration 0011), keyed only on the proxy-set `X-Real-IP` (#3).
- Worker role has no access to Better Auth tables (migration 0012) and loads only an allow-listed env (#4).
- Production startup refuses non-https `BETTER_AUTH_URL` and weak or example secrets; full CSP and HSTS headers; CI and deploy actions pinned by commit SHA; Docker base images pinned by digest (#4).
- Unverified sign-in re-sends the verification email; password reset revokes all sessions (closes email-squatting / pre-hijack).
- Migration 0010: app and worker roles can no longer DELETE tenants.

### Fixed
- Custom fields settings: an open row menu no longer passes to another field when the list changes; a second admin's save on an old version is refused; two active fields or options cannot have the same name (PR #149).
- Amounts and numbers: a comma or space is accepted only as a correct thousands separator, so "12,50" is no longer stored as 1,250; an unfinished close date is refused instead of clearing the stored one (PR #148).
- CSV import reads files saved by older Excel versions (Windows-1252) and Excel's "Unicode text" (UTF-16); a damaged file is refused with its own message (PRs #147, #150).
- After switching the organization, no page shows the old one or saves into the new one unnoticed: other tabs of the same browser show a dialog, and a member who was removed while a form was open is sent to a new page instead of saving elsewhere (PR #139).
- Deals: amount and currency are always saved together, so a teammate's currency change cannot relabel an amount; a deal keeps its currency after that currency was turned off; `updateDeal` locks in the same order as `removeMember` (PRs #138, #144).
- Text and dates that Postgres cannot store (NUL, half a surrogate pair, year 0) give a validation error instead of an error page (PRs #138, #141).
- CSV: a cut export says so, an expired session no longer saves the login page as a file, leaving a running import warns, an unreadable file has its own message, and errors name the spreadsheet row; Home and timelines name saved views and custom fields (PR #145).
- The texts for archiving a stage or pipeline say what really blocks it (PR #140).
- Home: the setup checklist no longer scans the whole audit log (PR #137).
- A phone number exported to CSV imports back unchanged; Home activity says what kind of record changed; the deal page shows the close date like the other pages; a record with only finished tasks says "No open tasks" (PR #134).
- Two people saving different custom fields on the same company or person at the same time no longer lose a value (PR #129).
- Company and person pickers find every record, not only the first ones loaded; saving a person sends only the changed fields; an owner error is shown on the form (PR #131).
- A NUL character in a list search or in record text no longer gives an error page (PRs #129, #130); a very long domain can no longer block the server (PR #130).
- Database connections time out after 10 seconds instead of waiting forever; events are written in batches (PR #129).
- Audit log entries take the IP address from the same trusted header as sign-in (PR #129).
- The deploy script checks a changed Caddyfile and applies it (PR #129).
- Dates no longer change after the page loads (PR #127); the demo data has a realistic history (PR #126).
- `main` restored to v0.1.0 after a mistaken merge of #88 (PR #104).
- Directory CSV import writes audit rows in one insert per chunk (PR #106).
- Flaky saved-views e2e toast assertion (PR #112).
- Removing a member now reassigns their companies, people and deals to the chosen member, with one audit row per record (PR #101).
- Custom-field money shows exact amounts above 2^53 minor units (bigint `formatMoney`); amounts over 18 digits show the empty value (PR #100).
- The worker logs an outbox event once when it is dropped after 10 failed attempts (PR #99).
- Money custom fields no longer show "-$0.00" for a zero amount; UTF-8 BOM removed from the formatter files (PR #90).
- Deal activity shows a readable label for every audited deal field (PR #91).
- QA journeys CI step has a 15-minute timeout and uploads its Playwright report on failure (PR #89).
- Signed-in user with no active organization sees a "no organization" page with sign-out instead of a crash; root and app error boundaries.
- Signup organization-name max length matches server (100).

## [0.1.0-phase0a] — 2026-12-17 (internal, not deployed)

### Added
- Product vision, competitor research, design direction (`docs/01-vision-research-recommendations.md`).
- Approved design spec / PRD (`docs/specs/2026-12-16-business-os-design.md`).
- Phase 0A implementation plan (`docs/superpowers/plans/2026-12-16-phase-0a-core-platform.md`).
- Project tracking: `CLAUDE.md`, `PROJECT_STATUS.md`, `CHANGELOG.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`.
- Monorepo scaffold: pnpm + Turborepo workspace, strict TypeScript, ESLint with module-boundary rule, Vitest unit/int projects, Next.js 16 app shell, Docker Compose (Postgres 17 + pgvector, Mailpit, MinIO) bound to localhost, DB roles `orbit_owner` / `orbit_app` (no RLS bypass) / `orbit_worker`. (Task 1)
- Core database schema (Drizzle): tenants, Better Auth tables, memberships, roles/permissions, teams, invitations, audit log (append-only), outbox, activities, field definitions, currencies (ISO 4217 seed, read-only to app), tenant currencies, tax rates; tenant_id-leading indexes enforced by test; migrate/seed scripts. (Task 2)
- Tenant isolation: forced Postgres RLS on every tenant-owned table (idempotent `rls.sql`), `withTenant` / `withoutTenant` transaction helpers with transaction-local tenant context, generated per-table isolation tests incl. pooled-connection leak test. (Task 3)
- Money and tax engine: bigint minor-unit `Money`, ISO 4217 exponents (incl. JPY 0, KWD 3), parse/format/add/multiply with half-even or half-up rounding, line and document tax totals (exclusive, inclusive, compound; per-line or per-document rounding). (Task 4)
- Role-based access control: permission registry (`module.resource.action`), wildcard grants, own/team/all scopes with SQL scope filter, default Owner/Admin/Member/Viewer role grants. (Task 5)
- Mutation kernel: `defineMutation` / `defineQuery` (Zod validation → permission check → tenant transaction → audit row + outbox event, all-or-nothing), typed domain errors, bigint-safe JSON for audit/outbox payloads. (Task 6)
- Background worker: outbox dispatcher (LISTEN/NOTIFY + 2s poll, `FOR UPDATE SKIP LOCKED` one event per transaction, handler timeout, exponential retry backoff up to 1h / 10 attempts, graceful shutdown). (Task 7)
- Authentication: Better Auth email + password with required verification, Argon2id, normalized emails (DB CHECK backstop), signup creates the organization (14-day trial, system roles, owner membership) atomically, `user_memberships` SECURITY DEFINER lookup, request context with validated active tenant; `BETTER_AUTH_URL` required in production; web process loads only an env allow-list. (Task 8)
- Project tooling: agent roles in `.claude/agents/` (architect-researcher, engineer, qa-engineer, security-reviewer, reviewer), `TASK_TRACKER.md`, `docs/ARCHITECTURE.md`; hybrid orchestration rules in `CLAUDE.md`.
- Members and teams: invitations by hashed token (cross-tenant lookup via `invitation_by_token_hash` SECURITY DEFINER), accept/revoke, other pending invitations for the same email revoked on accept and on member removal, role change and removal with last-owner protection, teams with members, list/switch organizations; all audited with events. (Task 9)
- Design system v1 (`packages/ui`): light/dark tokens with contrast tests, core components (button, input, select, combobox, dialog, sheet, popover, dropdown menu, tabs, toast, data table, avatar, badge, skeleton, empty state, form field, theme toggle), reduced-motion safe. (Task 11)
- CI: GitHub Actions workflow (lint, typecheck, unit, integration, build, e2e against a production build with Postgres and Mailpit services), root `pnpm check`, developer README. (Task 14)
- Settings screens: organization profile, members (invite by email, role change with undo, removal with reassignment, pending invitations), teams, tax rates (percent entry, archive with undo), currencies; server-side permission guard with 403 view; invitations limited to 50 per organization per hour, re-invite replaces the pending link; end-to-end tenant isolation tests. (Task 13)
- Web app shell (`apps/web`): module rail with mobile drawer, org switcher, theme toggle without flash, command palette (Ctrl/⌘K) with permission-filtered commands, auth pages (signup, login, verify, reset, invite accept), Home (trial banner, activity feed, getting-started checklist), i18n `t()`, Playwright e2e with axe checks. Security headers; post-auth redirects restricted to same-origin paths; email verification requires a password sign-in. (Task 12)
- Database-enforced unique tax-rate names (active, case-insensitive) and team names per organization; concurrent duplicates return `tax_rate_name_taken` / `team_name_taken`. (migration 0009)
- Organization settings: profile (name, base currency, time zone, fiscal year start), currency enable/disable (base currency protected), tax rates create/update/archive/restore with validation; every change audited with before/after. (Task 10)
