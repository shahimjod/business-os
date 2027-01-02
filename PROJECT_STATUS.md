# Project Status

_Last updated: 2027-01-02 (fixes from the Technical Lead's audit merged, #234 and #235; before that: first Finance screens merged; create and assign tasks in progress; new home page with charts, module menu and task calendar actions in review; repository public)_

**Current phase:** 1 — CRM (Directory done; CRM Deals T1–T9 merged; Tasks and Notes, CRM Overview, CSV import/export and custom fields for companies, people and deals merged; the rest of Phase 1 is being finished). 2 — Finance: planning started 2026-12-27 in its own session. 0A done (`v0.1.0-phase0a`); 0B items run alongside
**Branches:** `main` (released), `develop` (integration, GitHub default); work on `feature/*` PRs into `develop`
**GitHub:** https://github.com/shahimjod/business-os · board https://github.com/users/shahimjod/projects/1
**Plan:** `docs/superpowers/plans/2026-12-16-phase-0a-core-platform.md`
**Execution mode:** hybrid orchestration (see CLAUDE.md): parallel engineer lanes in worktrees, independent reviewers, security review for auth/tenancy.
**Staging (free, auto-deploy from develop):** setup guide `docs/deploy/STAGING_SETUP.md` (in progress)
**Project report (for management):** `docs/team-reports/PROJECT_REPORT.md` · latest daily report `docs/team-reports/2026-12-19.md`
**Detailed tracker:** `TASK_TRACKER.md` (lanes, rulings, deferred issues). **Architecture as built:** `docs/ARCHITECTURE.md`.

## Phase 0A tasks

| # | Task | Status | Commits | Notes |
|---|---|---|---|---|
| 1 | Monorepo, toolchain, local services | done | 9b086f5, 11ce209 | MinIO image chainguard/minio (minio/minio gone); vitest.config.ts projects unit/int |
| 2 | Core schema and migrations | done | aad03a1, bef73ec | Better Auth tables hand-written (text ids); audit_log append-only + currencies read-only via REVOKE; test reset uses superuser only for CREATE EXTENSION vector |
| 3 | RLS and tenant transactions | done | b3de877, 225687a | forced RLS on all tenant_id tables; per-table isolation tests; test DB override only via `@orbit/core/testing` (NODE_ENV=test guard) |
| 4 | Money and tax | done | ee88dcc | bigint money, half-even rounding, per-line/per-document tax, inclusive + compound; exponent table tested against seed |
| 5 | RBAC | done | a83ab38 | permission registry, prefix wildcards, widest-scope merge, scopeFilter, defaultRoleGrants |
| 6 | Mutation kernel (audit + outbox) | done | a04ba34 | defineMutation/defineQuery; atomic audit + outbox; bigint-safe jsonb serializer |
| 7 | Worker and outbox dispatcher | done | 5ec797f, 1d199dc | LISTEN/NOTIFY + 2s poll, SKIP LOCKED claim per event, 30s handler timeout, exponential backoff (available_at), clean shutdown; pg-boss deferred to 0B |
| 8 | Authentication and signup | done | 350e66f, eadc6b6 | Better Auth on hand-written tables, Argon2id, verified email; signup creates org in one tx; user_memberships SECURITY DEFINER; web env allow-list (no owner/worker creds); anti-enumeration on duplicate signup |
| 9 | Members, invitations, roles, teams, org switching | done | 5cd21a0, 0f828cc | invitations by hashed token (SECURITY DEFINER lookup, migration 0008), last-owner guard, sibling invitations revoked on accept/remove, teams, org switching; security review + re-review clean |
| 10 | Org settings, currencies, tax rates | done | d057b63 | org profile (tz, fiscal month, base currency), currency enable/disable, tax rates CRUD + archive; all audited |
| 11 | Design system v1 | done | 8d6f2c4, fc0c09d | tokens (light/dark, contrast-tested), core components, focus ring compile test |
| 12 | App shell, auth pages, home, command palette | done | 726bc28, f817f8b, 89000ac | shell (rail/drawer, org switcher, theme), cmdk palette, auth pages, Home (trial banner, audit feed gated by org.audit.read, checklist), Playwright e2e + axe; security: no auto sign-in after verify, safeNext hardened, security headers |
| 13 | Settings screens and e2e isolation | done | b6997ee, 8673793, 077da54 | organization, members (invite, role, remove+reassign, invitations), teams, tax rates (percent↔bps), currencies; server-side guard + 403; invite cap 50/h; isolation e2e |
| 14 | CI and developer docs | done | e9a4359, 86fa008, e703638, f7c611c | GitHub Actions (Postgres+Mailpit services, e2e on next start), README, root `pnpm check`; prod-mode e2e handles Better Auth 3/10s signup limit by honouring 429 retry-after | | |

## Blocked

- None.

## Next step

_2027-01-01 (checkpoint for new sessions):_ the live state of every session is in the shared checkpoint `.superpowers/CHECKPOINT.md` in the main folder (local, not in git).

- **2027-01-02:** the manager tests with real data on the development computer. Code freeze in the evening of 2027-01-01.
- **Merged since the last entry:** tasks from the Tasks page (#213), invoice tables and Indian books (#201, #215), Home dashboard (#214), Sales menu and print (#221), line editor (#200), invoice status (#182).
- **Merged in the evening:** import that accepts ordinary files (#227), "+" menu and field filters (#226), own actions in the history (#223), account menu and My account (#225), opening balances and Indian digit groups (#228). This is the version for the test on 2027-01-02.
- **In progress:** invoices, credit and debit notes (FIN-5c, Finance session), not part of the test.
- **Juniors:** one large task each: #217 Hinan, #218 Razeen, #219 Jamal, #220 Ashiq, after their open corrections.
- **Merged on 2027-01-02, after the test version:** search for tasks (#230), invited people no longer get an extra organization (#231).
- **Rules since 2027-01-01:** compare every feature with Zoho CRM and Twenty first (ideas only, no code); one shared checkpoint and one code graph for all sessions (`CLAUDE.md`).
- Nothing is deployed.

_2026-12-31:_ three sessions work side by side. CRM and Sales are finished first, all other modules later.

- **CRM session:** merged since the last entry: CRM dates and long titles (#179), amount in words (#192) and the "days in stage" label (#189). In progress: create a task from the Tasks page and give it to somebody else (branch `feature/create-tasks`). Next: the list CRM-GAPS in the tracker. This session also reviews the juniors' pull requests.
- **Finance session (Phase 2):** merged: the first screens (#187) and the revised plan (#181). The invoice tables (FIN-5a, migration 0025) are in PR #201. A list of items and services (migration 0026) is approved and follows after FIN-5c.
- **Home page session:** new home page with charts, a new menu and an activity page (design version A).
- **Juniors:** see the rows ASHIQ, HINAN, RAZEEN and JAMAL in the tracker. The GSTIN check (PR #191) comes first, FIN-5b needs it.
- **GitHub:** the repository is public since 2026-12-31 and the checks run again. Nothing private in commits, issues, pull requests or logs; an open security problem is reported to the Technical Lead, not on GitHub. Merges only with an approved review and a green check. `develop` and `main` have no branch protection (Technical Lead, 2026-12-31: not now).
- Nothing is deployed.

_2026-12-29 (checkpoint for new sessions):_ two sessions work side by side.

- **CRM session (rest of Phase 1):** merged since the last entry: the merge screens (#168), settings pages that never write another organization's values (#171), the protection against double imports (#173) six small leftovers (#177) and a fix for the development server (#178; before it signed-in pages answered 500 in `pnpm dev`). Next: the Technical Lead chooses from the ten features the simulated company missed. Nothing is deployed.
- **Finance session (Phase 2):** keeps its own lines below and in the tracker.
- **Ashiq:** issues #174 and #175 can start, #176 waits for the revised invoice plan.
- Browser tests run on another port with `E2E_PORT` (default 3000).

_2026-12-27, night:_ two sessions work side by side.

- **CRM session (rest of Phase 1):** merged: custom fields on deals (#158, #160, #162), merging duplicates on the server (#159, #165), the organization check (#161) and the faster Ctrl+K search (#167, migration 0023). In review: the merge screens (#168). Then: two settings pages that can keep values of the previous organization (R-1), the 5 s limit of integration tests, and a proposal for two imports of the same file at once.
- **Finance session (Phase 2):** the plan is decided (`docs/superpowers/plans/2026-12-27-finance.md`), with Saudi Arabia as the first country; since 2026-12-29 India is the primary market and Saudi Arabia the second, and the revised plan with migration 0025 is approved. FIN-1 (tax rounding) is done. The tables of the books and the Accountant role (FIN-2, migration 0024) are done, and so is the service that sets up the books and posts to the journal (FIN-3). The screens for the books (FIN-4) and the invoice tables with migration 0025 (FIN-5a) are done. An Indian company can set up its books with GSTIN, State, accounts and GST rates (FIN-5b). Next: FIN-5c, the service for invoices and notes.
- Rules since 2026-12-27: reuse first, and one session per module (`CLAUDE.md`, "Rules").

_2026-12-27:_ merged since the last entry: table rows that keep their identity (#153), small screen problems found by the simulated company (#151), custom field filters in the lists (#154), leftovers from the reviews (#155) and import follow-ups (#156). In progress: custom fields on deals (plan item 3) and the server part of merging duplicates (plan item 2, migration 0022). Then the merge screens, the organization check on every create (ORG-2) and the measurement for search and filters with 500,000 people, which is still required before the filter item counts as closed. Nothing is deployed.

_2026-12-25:_ merged today: import problems found by the simulated company (#147), amounts and unfinished dates (#148), the second round on the custom fields settings page (#149), and hourly limits for import and export with migration 0021 (#150). In progress: small screen problems (#151, in review), custom field filters in the lists, and stable row ids in the shared table. Then custom fields on deals, merging duplicates (migration 0022) and the search measurement. The demo version (tag `demo-2026-12-25`) is unchanged. Nothing is deployed.

_2026-12-24, later:_ the Technical Lead lifted the code freeze after the dry run passed. The manager demo runs from the tested version (`9817a22`); new work goes to `develop` through reviewed PRs. The plan for the rest of Phase 1 is approved: `docs/superpowers/plans/2026-12-24-phase-1-remainder.md` (custom-field filters, duplicate merge, custom fields on deals, import/export limits, Home query; faster search only after a measurement). In progress: deal and CSV follow-ups, the custom fields settings page (#36) and the custom fields on Directory screens (#37), both moved from the juniors to the orchestrator by the Technical Lead, and a simulated company that uses the app in every role.

_2026-12-24:_ the features planned for the Friday 2026-12-25 manager demo are merged: Tasks and Notes (T1–T9), ⌘K record search, CSV export (#128) and import (#130). A repo audit found 14 issues. Fixes for 11 are merged (#129, #131, and the slow domain check in #130); 3 wait until after Friday (see "Wave 2026-12-24" in `TASK_TRACKER.md`). The full regression passed on the merged code (unit 575, integration 466, e2e 28 on the production build), and QA walked through all 12 steps of the demo script (`docs/team-reports/2026-12-25-demo-script.md`) without a blocking bug. The four small bugs it found are fixed (#134). A dry run on the final code passed 12 of 12 steps. Left: one click-through by hand and a demo data reset before the meeting (`docs/superpowers/plans/2026-12-23-crm-friday-finish.md`, task F2). Nothing is deployed.

_2026-12-22:_ CRM Deals T1–T8 merged (PRs #62, #63, #65, #66, #67, #69, #71); T9 merged (PR #82). Follow-ups merged: #86 deal page shared activity, #89 QA CI step, #90 formatter negative zero, #91 deal field labels. QA agent merged (PR #64: `.claude/skills/orbit-qa`, `qa/`, QA journeys in CI); open QA bugs: BUG-002/003 fixed in PR #85 (merged), BUG-004 open (security, Technical Lead). PR #68 merged (Hinan, shared RecordActivity); PR #49 merged (Ashiq, custom field value formatter). New plan `docs/superpowers/plans/2026-12-22-crm-widgets-and-import.md` merged (PR #72). P0 merged (PR #80, `@orbit/module-directory/csv` with papaparse and import/export contract); B2-1 merged (PR #81, chunked Directory import/export backend); CRM dashboard query merged (PR #83). Open PRs: #82 (CRM Deals T9), #86 (deal record page uses shared RecordActivity), #87 (docs checkpoint). PR #84 (dev-watch) is closed — on hold after security review. Issues #73–#75 are Hinan's and #76–#79 are Ashiq's.

_2026-12-19:_ pre-staging integration (`chore/pre-staging`: #3 rate limiting, #4 hardening, staging deploy files) → PR into `develop`. Staging server waits for the Technical Lead to create the Oracle/DuckDNS/Brevo accounts (`docs/deploy/STAGING_SETUP.md`), then GitHub secrets per `docs/deploy/RUNBOOK.md` and the first deploy. Then Directory D1–D3 (`docs/superpowers/plans/2026-12-19-directory.md`). Juniors: Hinan #16 (PR #23), Razeen #17 → #21, Ashiq #25.

## Known risks / follow-ups

- OPEN PRODUCT QUESTION: Member and Viewer roles currently get `org.audit.read` (see full audit log incl. before/after values). Confirm or restrict to Admin/Owner.
- OPEN PRODUCT QUESTION: duplicate signup returns a generic success (anti-enumeration) instead of a "user exists" error. Confirm.
- Better Auth / Next.js 16 APIs verified from installed packages (context7 needs `/mcp` auth for live docs).

## Resume checkpoint — 2026-12-23

- Merged today: #95 (docs fixes), #97 (spec drift report + manager summary), #98 (`@orbit/core/contact` subpath), #99 (worker logs dropped outbox events), #100 (exact custom-field money format), #101 (member removal reassigns records; kernel `auditMany`). Later: #104 (main reverted to v0.1.0), #105 (health check on develop), #96, #93, #106, #107 (pipeline settings), #108 (Tasks/Notes plan), #110 (Tasks/Notes foundation, migration 0020), #112 (flaky e2e).
- Decisions: Tasks/Notes stored in kernel `activities`; `crm.note.*`/`crm.task.*` permissions; dashboard activity count = notes + tasks (DECISIONS 2026-12-23).
- Decision: org may write `owner_id` on companies/people/deals in `removeMember` (DECISIONS 2026-12-23).
- Open for the user: billing provider; staging timing (manager summary). Who merged #88 into main from the Technical Lead account is unknown.
- Evening: #114 (Tasks/Notes i18n, nav, calendar helper), #115 (notes and tasks service), #116 (Friday plan), #117 (unified record timeline), #118 (⌘K record search), #119 (tasks calendar, Home card), #120 (int test flake), #121 (record Notes/Tasks sections), #122 (demo notes and tasks), #123 (My tasks list).
- Next for the orchestrator: Friday demo plan `docs/superpowers/plans/2026-12-23-crm-friday-finish.md`: T8 e2e (running); CSV export/import after Ashiq #111/#109/#79; F2 QA gate + demo script (Thursday evening); freeze Fri 12:00. A pre-T9 dev tenant needs `pnpm db:seed:demo -- --reset`.
- Open for the Technical Lead: should reassigning a task need `crm.task.create` team/all scope (today `crm.task.update` scope decides; same result for default roles)? Default: defer to after Friday.
- Waiting on juniors: Hinan #75 (e2e for /crm) and #37; Ashiq #109 and #111 fixes, then #79; Razeen #17 → #36.

## Resume checkpoint — 2026-12-22

- `develop` at the end of 2026-12-22 includes CRM Deals T1–T9 (#62, #63, #65, #66, #67, #69, #71, #82), QA agent (#64), shared activity (#68, #86, #91), formatter (#49, #90), CSV contract P0 (#80), import/export backend B2-1 (#81), CRM dashboard query A1 (#83), contact helpers (#41), QA CI step (#89), checkpoints (#87, #92).
- CI: the saved-views e2e flake (Radix Toast announcer duplicated the toast text) is fixed in #92.
- Next for the orchestrator: B2-2 import page, actions and export route once Ashiq's B1-3 (#78) and B1-4 (#79) merge, with the constraints in TASK_TRACKER deferred (c)/(d); then B2-3 e2e. BUG-004 (cross-tenant record returns 200, not 404) is security and stays with the Technical Lead.
- Waiting on juniors: Hinan #37 → #74 → #75; Ashiq #76–#79; Razeen #88 fixes → #36 → #17.
- PR #41 post-merge review: keep as is; minor follow-ups listed in TASK_TRACKER.

## Resume checkpoint — 2026-12-21

- `develop` includes PR #55 (Directory screens) and PR #56 (speed fixes).
- Background lanes: `views` (saved views, engineer resumed), `seed` (demo seed, test DB `orbit_test_seed`), Deals plan (architect, writes only the plan file), PR #49 review. When each reports: task review → fix loop → PR → CI → merge → docs.
- Next wave after saved views merges: Deals backend (only migration lane, 0019), then web list/board/record lanes in their own worktrees.
- Old worktrees `dir-c1..c4`, `dir-shell`, `perf`, `layouts`, `dirlist`, `figures`, `strip`, `timeline` are merged and can be removed.

## Resume checkpoint — 2026-12-20

- `develop` includes Directory backend (#29), design spec (#34), Hinan #16 (#23).
- Running: custom-fields F1+F2 engineer lane (`feature/custom-fields-core`, test DB `orbit_test_cf`). When it reports: security review → fix loop → PR → full suite → docs → tell Razeen (#36) and later Hinan (#37) they can start.
- Waiting on juniors: Hinan #31; Razeen PR #35 fixes + #17; Ashiq #25.
- Staging server still postponed (accounts). Open product questions in `TASK_TRACKER.md`.

## Resume checkpoint — end of 2026-12-19

- `develop` = b30831d (PR #27: #3 rate limiting, #4 hardening, staging deploy files; migrations 0011, 0012). #3/#4 closed. Follow-ups #26.
- Directory D1–D3 done (migrations 0013/0014, `@orbit/module-directory`), security-reviewed; merged via PR. Next: H1–H3 issues for Hinan (plan `docs/superpowers/plans/2026-12-19-directory.md`).
- PR #23 (Hinan, #16): code approved on re-review; waiting for him to fill the PR description, then merge after CI.
- Ashiq: #25 (no Docker on his PC — no-DB tasks only). Razeen: #17 then #21. #6 on hold.
- Staging server postponed until the Technical Lead creates Oracle/DuckDNS/Brevo accounts; then GitHub secrets per `docs/deploy/RUNBOOK.md` and first deploy.
- Old agent worktrees under `.claude/worktrees/` (lanes A/B, merged) can be removed with `git worktree remove`.

## Resume checkpoint — end of 2026-12-17

- `main` = `v0.1.0-phase0a` (PR #14). `develop` = default branch. Board: https://github.com/users/shahimjod/projects/1
- Open PR #18 (team roster + approved ownership + this checkpoint + `docs/team-reports/2026-12-17.md`) — merge after CI green if not already merged.
- Team (2026-12-18): Ashiq assigned #6, Razeen assigned #17; personal setup + task guides posted on each issue. Hinan accepted the invitation and is assigned #16 (verified 2026-12-18). All four members have repository access.
- Next for the Technical Lead: write plans for Directory (#13), notifications/files (#10), audit viewer + custom-field UI (#12) so juniors can start main work; answer open product questions (TASK_TRACKER.md).
- Before any deployment: #3 (rate limiting) and #4 (hardening).
- Local leftovers safe to delete: `D:/claude projects/business-os-wt/` (old worktree folders, not registered).

## Session notes — 2026-12-17

- Task 14 done: root script `check` (not `ci`: `pnpm ci` is pnpm's built-in clean install), esbuild build script disallowed so frozen installs pass; workflow not yet run on GitHub.
- Task 13: b6997ee + fix round 8673793; spec review approved (10 Minor), security approved after re-review (I-1 invite abuse fixed). QA green: 077da54 adds 5 settings-flow e2e (role undo, remove+reassign, teams, currencies, dark axe, mobile drawer). Suite: unit 153, int 94, e2e 9.
- Task 12 done: 726bc28 + security fix rounds f817f8b (no auto sign-in after verify, safeNext, headers, audit-feed gate, invite without membership) and 89000ac (safeNext dot segments); spec review approved, security re-review 2 clean. Suite: unit 118, int 88, e2e 1.
- QA regression after wave B green (unit 87, int 83 stable, web build ok); 3f8ce45 adds authz + cross-tenant member tests.
- Migration 0009 unique tax-rate/team names: eaf6ba7 + fix 2a4d92e (create path was unmapped; forced-race test added); review clean. Suite: unit 87, int 79 ×3.
- Merged `phase-0a/t9` (a50ce8d) and `phase-0a/t11`; migration 0008 applied to dev DB `orbit`; full suite green (unit 87, int 73, typecheck forced uncached, lint).
- Worktrees `t9`, `t10`, `t11` can be removed (`git worktree remove ../business-os-wt/<lane>`); lane DBs `orbit_test_b1`/`orbit_test_b2` kept for the next wave.
- `pnpm install` prints `ERR_PNPM_IGNORED_BUILDS` for esbuild — pre-existing, harmless.

### Services required

Docker Desktop, then `pnpm services:up`: postgres (5432; DBs `orbit`, `orbit_test`, `orbit_test_b1`, `orbit_test_b2`), mailpit (1025/8025), minio (9000–9001, unused yet). If the volume is recreated, re-create lane DBs as in `docker/postgres/init.sql`.
