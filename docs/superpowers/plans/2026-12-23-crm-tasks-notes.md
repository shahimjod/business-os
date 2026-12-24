# CRM Tasks and Notes (record sections, unified timeline, My tasks, calendar) Implementation Plan

> **APPROVED 2026-12-23 (user):** Q1 (a) extend kernel `activities`; Q3 (a) `crm.note.*` / `crm.task.*`; Q2, Q4–Q8 as recommended. Recorded in `docs/DECISIONS.md` (2026-12-23) and spec §6.6. Migration 0020 is this wave’s only migration lane (Task 1).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users add notes and tasks to companies, people and deals; see them on the record page (Notes and Tasks sections) and in one unified timeline with the audit history; work their open tasks in a "My tasks" list, a month/week calendar and a Home card. The CRM Overview "activity count" switches from deal audit rows to real activities. This closes the drift-report finding "CRM Tasks and Notes objects, and the calendar view for tasks, do not exist" (`docs/team-reports/2026-12-23_DRIFT_REPORT.md:16-20`) and the accepted deviation on the unused `activities` table (`:77-82`).

**Architecture (recommended, see Q1):** Notes and tasks are rows of the existing kernel table `activities` (polymorphic `subject_type` / `subject_id`, spec §6.6), extended by one migration (0020) with typed columns. The CRM module owns the notes/tasks service (`@orbit/module-crm`), checks subject readability through the Directory tx-aware helpers (A2) and its own deal scope, and applies `scopeFilter` on `activities.owner_id` (spec §9). The kernel timeline reader (A3) becomes a record timeline that merges `audit_log` and `activities` with one keyset (`UNION ALL`, same cursor format). The calendar is a server-rendered table with no new dependency.

**Tech Stack:** Next.js 16 App Router (`cacheComponents`), React 19, `@orbit/ui`, Tailwind tokens, Drizzle 0.45 + Postgres 17 (forced RLS), zod 4, Vitest (unit + `*.int.test.ts`), Playwright + axe. **No new dependency.**

**Status:** Proposal written by architect-researcher on 2026-12-23. Format and granularity follow `docs/superpowers/plans/2026-12-21-crm-deals.md`.

**Read first:** spec `docs/specs/2026-12-16-business-os-design.md` §6.1 (boundary rule + 2026-12-23 exception), §6.6 (activity timeline, events), §7 Phase 1, §8, §9 "Record scope" and "Scale target"; `docs/superpowers/specs/2026-12-20-module-pages-design.md` §5.2 (sections rail: "Notes … appear only when those features exist") and §5.3 (Home card 4 "My open tasks"); DECISIONS 2026-12-20 (timeline from audit_log, `org.audit.values`), 2026-12-21 A2/A3/A4, 2026-12-22 (activity count), 2026-12-23 (removeMember exception). Code patterns to copy:
- `packages/modules/crm/src/deals.ts` (`assertActiveMember` :89-97, `ownerRuleViolation` :343-348, load `FOR UPDATE`, `defineMutation` shape)
- `packages/modules/crm/src/timeline.ts`, `packages/modules/directory/src/timeline.ts`
- `packages/core/src/kernel/audit-timeline.ts`
- `packages/db/drizzle/0019_crm_deals.sql` (revokes, grants backfill)
- `apps/web/src/app/(app)/crm/deals/[id]/**`, `apps/web/src/app/(app)/directory/companies/[id]/page.tsx`

## Scope

In scope:
- notes on companies, people and deals (create, edit own, archive own; plain text);
- tasks on companies, people and deals (title, due date, assignee, optional description; complete/reopen; edit; archive);
- Notes and Tasks sections on the three record pages;
- the unified record timeline (audit + notes + tasks);
- "My tasks" list `/crm/tasks` and calendar `/crm/tasks/calendar` (month and week);
- the Home "My open tasks" card;
- CRM Overview activity count from `activities`;
- `removeMember` reassigns activities;
- events, audit, permissions, tests, e2e + axe, demo seed.

Out of scope (named so nobody builds them):
- standalone tasks without a record (`subject_id` stays NOT NULL; later);
- time-of-day due times, reminders, notifications (need 0B notifications);
- rich text, @mentions, attachments on notes (files are 0B);
- calls, meetings, emails as activity kinds (Phase 10);
- rolling a deal's notes up to its company/person timeline;
- recurring tasks; drag-to-reschedule on the calendar;
- saved views, bulk actions, CSV import/export for tasks/notes;
- custom fields on tasks/notes;
- public API / webhooks (after 0B API keys);
- per-user time zone (no user tz column; drift report).

## Open questions (answer before dispatch)

| # | Question | Recommendation | Why | Cost | Touches |
|---|---|---|---|---|---|
| Q1 | **Where notes/tasks live. NEEDS USER APPROVAL** (kernel table contract). (a) extend kernel `activities` (polymorphic subject) with typed columns; (b) new CRM tables `crm_notes` / `crm_tasks` with typed `company_id` / `person_id` / `deal_id` FKs; (c) notes in `activities`, tasks in a CRM table. | **(a)** | Spec §6.6 names `activities` (polymorphic) as the kernel timeline table with "one timeline component"; DECISIONS 2026-12-22 and the drift report both assume "Tasks/Notes write `activities`". The table exists, is forced-RLS (`packages/db/src/rls.sql:1-19`) and unused, so nothing to migrate. One table = one timeline `UNION ALL` branch, one dashboard query, one `removeMember` reassignment. (b) gives DB subject FKs but splits the timeline into three sources and diverges from §6.6; (c) splits it into two. | Kernel table gets 6 columns and CHECKs naming CRM subject types/kinds; each later module extends the CHECKs in its own migration. Due-date queries do not align with the planned monthly `created_at` partitioning (spec §9); acceptable at 2M rows. | T1, T3, T4 |
| Q2 | **Read rule.** (a) visible iff the caller can read the **subject** AND holds `crm.<kind>.read` whose scope covers `owner_id`; (b) visible iff the subject is readable (inheritance, like the audit timeline 2026-12-20). | **(a)** | Spec §9: one shared `scopeFilter` on `owner_id` for every list. Default roles hold `read all` for both, so (a) behaves like (b) today; custom roles later get the narrower rule with no redesign. Never shows anything attached to a record the caller cannot read. | One extra predicate per query. Cross-record lists (My tasks, calendar) post-filter subject readability per page (Risks). | T3, T4 |
| Q3 | **Permission names. NEEDS USER APPROVAL** (RBAC registry, A4 precedent). (a) `crm.note.read/create/update/archive`, `crm.task.read/create/update/archive`, registered in `packages/core/src/rbac/permissions.ts`; (b) a kernel namespace `activity.note.*` / `activity.task.*`, so notes on companies survive a tenant without the CRM entitlement. | **(a)** | Spec §7 lists Tasks and Notes as Phase 1 CRM objects; events are `crm.task.*`; same path as `crm.deal.*` (`permissions.ts:54-57`). (b) only matters once entitlements exist (0B). | Revisit with the import-order-independent registry A4 already owes. A later rename needs a grants migration. | T1 |
| Q4 | **Assigning a task to someone else.** (a) mirror deals: owner = caller unless the caller's `crm.task.create` scope is `team`/`all` (rule of `ownerRuleViolation`, `deals.ts:343-348`); members (`own`) self-assign, Owner/Admin assign anyone; (b) member default `crm.task.create` scope `team`, so members assign to teammates. | **(a)** for this slice | Smallest, already security-reviewed rule. Switching to (b) is a one-line default-grant change plus one backfill row. | Members cannot hand a task to a colleague until a role grants `team`. | T1, T3 |
| Q5 | **Due date type.** (a) `due_date date`, required on tasks; "today"/"overdue" in the tenant time zone (`tenants.time_zone`, `packages/db/src/schema/tenancy.ts:11`); (b) `due_at timestamptz` + `all_day`. | **(a)** | Calendar dates need no conversion, no DST bugs, no user tz (none exists). Required date keeps sort and keyset simple (no NULLS ordering). Times come with reminders (0B). | A later due time adds nullable `due_time time`; no data change. | T1, T3, W2 |
| Q6 | **Dashboard "activity count".** Supersedes DECISIONS 2026-12-22. (a) notes + tasks created per week on visible deals of the selected pipeline; (b) deal audit rows plus activities. | **(a)** | The CRM meaning of activity (logged work); stays pipeline-scoped like every other widget; needs no Directory join. | Numbers drop for tenants without notes/tasks; demo seed adds them. Label values change in en.ts only; the `/crm` page code (Hinan, #74) is untouched. | T4, T2 |
| Q7 | **Subject integrity.** (a) no FK on the polymorphic subject; the service checks readability under RLS in the same transaction; (b) nullable typed `company_id` / `person_id` / `deal_id` with composite tenant FKs (0019 pattern) + CHECK that the matching one equals `subject_id`. | **(a)** | A cross-tenant `subject_id` fails the readability check (other tenants' rows are invisible under RLS). If a bug let one through, the row still lives in the caller's tenant pointing at nothing, and the other tenant never sees it (RLS): no confidentiality impact. Subjects are archive-only (`0019_crm_deals.sql:93`), so no dangling deletes. (b) makes a kernel table reference module tables and needs DDL per new subject type. | Integrity relies on the service (T3 tests, security review). | T1, T3 |
| Q8 | **`removeMember` reassigns activities** (notes + tasks, archived included, one audit row each as `<kind>.owner_changed`). | **Yes** | Spec §9 "an admin must reassign their records"; the guard test (`packages/modules/org/test/members.int.test.ts:518-524`) fails once `activities.owner_id` exists. `activities` is a kernel table, so this is **not** a new module-boundary exception. | Org service + test change in T1; one DECISIONS line. | T1 |

Decided here (not architectural):
- notes are plain text, rendered as text with `whitespace-pre-wrap` (no HTML, no XSS surface);
- the service allows notes/tasks on archived records; the UI hides Add on archived records (as `AddPerson`, `companies/[id]/page.tsx:89`);
- a task's "page" is its subject record (`…/<id>#tasks`); no task record page;
- week starts Monday (matches `date_trunc('week')`, `dashboard.ts:129`);
- the calendar is read-only (complete/edit happen in the list and record sections).

## Global Constraints

- **Test-first.** Failing tests first, red, implement, green. Integration tests on real Postgres, each lane on `orbit_test_<lane>`.
- **Tenancy.** `tenant_id` stays the leading index column; forced RLS comes from `rls.sql` and the generated isolation test. Archive only: `REVOKE DELETE ON activities FROM orbit_app`; `REVOKE INSERT, UPDATE, DELETE ON activities FROM orbit_worker` (default privileges grant both full DML: `docker/postgres/init.sql:15`).
- **Scope.** Reads: subject readable AND `visible(ctx, scope, activities.ownerId)` with the kind's read scope (Q2). Writes: the kind's update/archive scope covers `owner_id` and the subject is still readable. Out of scope → `NotFoundError`, never `ForbiddenError`. Owner filters (`me`/`team`) only narrow.
- **Subjects.** `subjectType ∈ {company, person, deal}`. Company/person readability only via `readableCompanyNames` / `readablePersonNames` (`packages/modules/directory/src/service.ts:173,184`) with CRM's own `tx` (A2); deals via `visibleDeals` (`packages/modules/crm/src/internal.ts:49`) under `crm.deal.read`. CRM never reads `companies`/`people` directly.
- **Kernel.** Every mutation through `defineMutation`; no mutation inside another.
- **Events** (ids only; `CrmActivityEvent = { tenantId; activityId; kind: "note" | "task"; subjectType; subjectId }`): `crm.note.created`, `crm.note.updated`, `crm.note.archived`, `crm.task.created`, `crm.task.updated`, `crm.task.completed`, `crm.task.reopened`, `crm.task.archived` (spec §8: every mutation emits).
- **Audit.** `entityType` `note`/`task`, `entityId` = activity id. Actions `note.created|updated|archived|owner_changed`, `task.created|updated|completed|reopened|archived|owner_changed`. `after` is the row (includes text; see Risks).
- **Permissions** (Q3) in `packages/core/src/rbac/permissions.ts`: read `crm.note.read`, `crm.task.read`; member-writable `crm.note.create|update|archive`, `crm.task.create|update|archive`. 0020 backfill: member `read all`, `create/update/archive own`; viewer `read all`.
- **Module boundary.** Apps import only existing `@orbit/module-crm` exports (`./service`, `./events`, `./figures`, `./timeline`); no new entry.
- **No new dependency.** Calendar = pure date helper + server-rendered `<table>`. No date library is installed (`apps/web/package.json`, `packages/ui/package.json`); `@orbit/ui` has no calendar/date picker (`packages/ui/src/components/`).
- **Client/server split** as in the Deals plan (client components never import `@orbit/core` root, `@orbit/db`, `@orbit/module-*`, DB-touching `src/lib`).
- **UI rules** as in the Deals plan. **Only T2 edits `packages/core/src/i18n/en.ts`.** Overdue shows text ("Overdue") plus colour, never colour alone (WCAG 1.4.1).
- **Migrations.** Only T1: `0020_activities_tasks_notes.sql` (renumber if another lane lands 0020 first; regenerate on the merged snapshot chain).
- **Shared files.** Only the orchestrator edits root `package.json`, lockfile, tracking docs, `docs/**`.
- **Gates.** New pages pass `expectNoSeriousA11yViolations`; `pnpm lint`, `pnpm typecheck`, lane tests green before review. T1, T3, T4 → `security-reviewer`; others → `reviewer`.

## Review Focus

1. **Cross-record leakage.** With custom grants `directory.company.read own`, a member cannot list, read, create, complete or archive a note/task on a company they cannot read: read → `NotFoundError`; create → `ValidationError` on `subjectId` ("unknown record"). Calendar and My tasks drop tasks whose subject became unreadable. T3.
2. **Foreign ids.** Another tenant's `subjectId`, an unknown `subjectType`, a deal id sent as `subjectType: "company"`: `ValidationError`, never 500, never a row. A raw `orbit_app` insert of `kind = 'task'` without `due_date` raises `23514`. T1, T3.
3. **Owner scope on writes.** A member cannot edit/archive another member's note (`NotFoundError`), cannot complete a task assigned to someone else (`NotFoundError`), cannot create a task for someone else (`ForbiddenError`, Q4). T3.
4. **Timeline merge.** Merged pages have no gaps or repeats across both sources, including identical `created_at`; audit-only cursors stay valid; archived activities and kinds without a read grant are excluded; activity items never carry `before`/`after`. T4.
5. **Time zone.** Tenant `time_zone = 'Pacific/Auckland'`: "today"/"overdue" follow `(now() at time zone tz)::date`, not the server's or runner's date. T3.

## Dependency graph

```
P0  Q1–Q8 answered; develop's latest migration is 0019
T1  backend foundation: schema, 0020, perms, events, removeMember     [lane A, ONLY migration lane]
T2  i18n keys + nav item + task tabs                                  [lane N, parallel with T1, no DB]
T2b calendar date helper (pure)                                       [lane C, parallel with T1, no DB]
T1 ─┬─ T3 notes + tasks service, subjects, lists, calendar query      [lane A]
    └─ T4 unified record timeline (kernel) + dashboard activity       [lane B, parallel with T3]
orchestrator: merge T1, T3, T4; full suite
T2+T3+T4 ─ W1 record sections + timeline rendering + shared actions   [lane W1]
T2+T2b+T3 ─ W2 calendar page + Home "My open tasks" card              [lane W2, parallel with W1]
T3 ─────── T9 demo seed notes/tasks                                   [lane S, parallel with W1/W2]
W1 ─────── W3 My tasks list page                                      [lane W3]
W1+W2+W3 ─ T8 e2e crm-tasks-notes.spec.ts + axe                       [qa]
```

Waves: 1. T1 ∥ T2 ∥ T2b. 2. T3 ∥ T4. 3. W1 ∥ W2 ∥ T9. 4. W3. 5. T8.

T1 creates placeholder files so T3 and T4 never edit the same file. File scopes within each wave are disjoint (W1 owns the three record pages and `record-activity.tsx`; W2 owns the calendar route and Home `page.tsx`; T9 owns `apps/web/src/demo/*`).

### Suitability (no people assigned)

| Task | Needs DB/Docker | Size / risk | Suitable for |
|---|---|---|---|
| T1 | yes | high, security, migration | Technical Lead / engineer (opus) |
| T2 | no | low | junior without Docker |
| T2b | no | low–medium, pure TS + unit tests | junior without Docker |
| T3 | yes | high, security | Technical Lead / engineer (opus) |
| T4 | yes | high, security, kernel | Technical Lead / engineer (opus) |
| W1 | yes (dev server) | medium | junior frontend with Docker (with reviewer) |
| W2 | yes (dev server) | medium | junior frontend with Docker |
| W3 | yes (dev server) | medium | junior frontend with Docker |
| T8 | yes | medium | junior test engineer (qa-engineer) |
| T9 | yes | low | junior with Docker |

---

## Task 1: Backend foundation (schema, migration 0020, permissions, events, removeMember)

**Lane A · engineer (opus) · security-reviewer**

**Files:**
- Modify: `packages/db/src/schema/kernel.ts` (`activities` columns, checks, indexes)
- Create: `packages/db/drizzle/0020_activities_tasks_notes.sql` + `meta/0020_snapshot.json` + `_journal.json` entry (`pnpm --filter @orbit/db db:generate --name activities_tasks_notes`, then hand-edit the tail)
- Modify: `packages/core/src/rbac/permissions.ts`
- Modify: `packages/core/test/rls.int.test.ts` (the `activities` factory at :32 must satisfy the new constraints: `subject_type 'company'`, `kind 'note'`, `owner_id '${U}'`, `body '{"text":"n"}'`)
- Modify: `packages/modules/crm/src/events.ts` (8 constants + `CrmActivityEvent`)
- Create placeholders (`export {};`): `packages/modules/crm/src/activity-schemas.ts`, `subjects.ts`, `notes.ts`, `tasks.ts`; modify `packages/modules/crm/src/service.ts` (re-export them)
- Modify: `packages/modules/org/src/members/service.ts` (`removeMember` reassign block :436-446) and `OrgMemberRemoved.reassigned` in `packages/modules/org/src/members/events.ts:22`
- Modify: `packages/modules/org/test/members.int.test.ts` (guard list :523 becomes `["activities", "companies", "deals", "people"]`; reassignment test covers a note and a task)
- Create: `packages/modules/crm/test/activities-foundation.int.test.ts`; modify `packages/modules/crm/test/grants-backfill.int.test.ts`

**Schema (`activities` after 0020):**
- existing: `id` (UUIDv7 app-side, `packages/db/src/schema/_helpers.ts:5`), `created_at`, `tenant_id`, `subject_type text not null`, `subject_id uuid not null`, `kind text not null`, `body jsonb not null`, `actor_user_id text` (creator);
- new: `updated_at timestamptz not null default now()`; `owner_id text not null → user.id` (note author / task assignee); `title text`; `due_date date` (`mode: "string"`); `completed_at timestamptz`; `archived_at timestamptz`; `body` gains `default '{}'::jsonb`;
- `body` shape: `{ "text": string }` for notes (1..10,000 chars), `{ "text"?: string }` for tasks (description ≤ 2,000), validated by zod with the DB backstop below;
- checks:
  - `activities_kind_chk`: `kind in ('note','task')`;
  - `activities_subject_type_chk`: `subject_type in ('company','person','deal')`;
  - `activities_shape_chk`: `(kind = 'task' and title is not null and due_date is not null) or (kind <> 'task' and title is null and due_date is null and completed_at is null)`;
  - `activities_title_chk`: `length(title) between 1 and 200`;
  - `activities_body_chk`: `jsonb_typeof(body) = 'object' and octet_length(body::text) <= 40000`;
- indexes:
  - replace `activities_subject_idx` (`kernel.ts:58`, no `id`) with `(tenant_id, subject_type, subject_id, created_at desc, id desc)`, the shape of `audit_log_tenant_entity_created_idx` (`kernel.ts:23`);
  - `activities_task_owner_due_idx (tenant_id, owner_id, due_date, id) where kind = 'task' and archived_at is null` (My tasks, Home, calendar `owner=me`);
  - `activities_task_due_idx (tenant_id, due_date, id) where kind = 'task' and archived_at is null` (calendar `team`/`any`);
  - `activities_tenant_owner_idx (tenant_id, owner_id)` (`removeMember`);
  - `activities_tenant_created_idx (tenant_id, created_at)` (dashboard weekly count);
- no `UNIQUE (tenant_id, id)` and no subject FK (Q7). A unique constraint without `created_at` would also block the planned monthly partitioning (spec §9).

`ADD COLUMN owner_id text NOT NULL` without a default fails loudly if any row exists. No code writes `activities` today, so dev/CI have none, and that failure is the intended guard. A `DO` emptiness check would not work: `orbit_owner` sees no rows under forced RLS without `app.tenant_id`.

Migration tail (hand-written): `REVOKE DELETE ON "activities" FROM orbit_app;` `REVOKE INSERT, UPDATE, DELETE ON "activities" FROM orbit_worker;` then the grants backfill `DO $$ … $$` copied from `0019_crm_deals.sql:99-117` with rows `('member','crm.note.read','all')`, `('member','crm.note.create','own')`, `('member','crm.note.update','own')`, `('member','crm.note.archive','own')`, `('member','crm.task.read','all')`, `('member','crm.task.create','own')`, `('member','crm.task.update','own')`, `('member','crm.task.archive','own')`, `('viewer','crm.note.read','all')`, `('viewer','crm.task.read','all')`, ending with `set_config('app.tenant_id', '', true)`.

**Interfaces produced:**
```ts
// packages/core/src/rbac/permissions.ts
registerPermissions("crm", ["crm.note.read", "crm.task.read"],
  ["note", "task"].flatMap((r) => ["create", "update", "archive"].map((a) => `crm.${r}.${a}`)));

// packages/modules/crm/src/events.ts
export const CRM_NOTE_CREATED = "crm.note.created"; // + CRM_NOTE_UPDATED, CRM_NOTE_ARCHIVED, CRM_TASK_CREATED, CRM_TASK_UPDATED,
                                                    //   CRM_TASK_COMPLETED, CRM_TASK_REOPENED, CRM_TASK_ARCHIVED
export type CrmActivityEvent = { tenantId: string; activityId: string; kind: "note" | "task";
  subjectType: "company" | "person" | "deal"; subjectId: string };

// packages/modules/org/src/members/events.ts
reassigned: { companies: number; people: number; deals: number; activities: number };
```
`removeMember` reassigns every `activities` row with `owner_id = removed` (archived included), auditing each as `${row.kind}.owner_changed` with `entityType: row.kind`.

- [x] **Step 1: Write the failing tests.**
  - `activities-foundation.int.test.ts`:
    - `orbit_app cannot delete activities` (`42501`);
    - `orbit_worker cannot write activities` (`42501` on insert);
    - `task without due_date violates activities_shape_chk` (`23514`); `note with a title violates it` (`23514`);
    - `unknown kind and unknown subject_type are rejected` (`23514`);
    - `body over 40000 bytes is rejected` (`23514`);
    - `member default grants`: `defaultRoleGrants("member")` contains `{ permission: "crm.task.create", scope: "own" }` and `{ permission: "crm.note.read", scope: "all" }`; viewer holds only the two reads of these.
  - `grants-backfill.int.test.ts`: delete a tenant's member/viewer `crm.note.*`/`crm.task.*` grants, run the 0020 block as owner; the 8 member and 2 viewer grants are back.
  - `rls.int.test.ts`: generated isolation test green with the new factory.
  - `members.int.test.ts`: `removeMember reassigns notes and tasks (archived included) with one <kind>.owner_changed audit row each`; guard list updated.
- [x] **Step 2: Run** `pnpm vitest run --project int packages/modules/crm/test/activities-foundation packages/modules/crm/test/grants-backfill packages/core/test/rls.int.test.ts packages/modules/org`. Expected: FAIL.
- [x] **Step 3: Implement** schema → generate → hand-edit tail → `pnpm db:migrate` → permissions → events → placeholders → org change.
- [x] **Step 4: Run** the int tests above and `pnpm vitest run --project unit packages/core`. Expected: PASS.
- [x] **Step 5: Run** `pnpm lint && pnpm typecheck`. Expected: PASS.
- [x] **Step 6: Commit** `feat(crm): activities columns for notes and tasks (0020), crm.note/task permissions, removeMember reassigns activities`. Request **security review**.

---

## Task 2: i18n keys, Tasks nav item, task tabs

**Lane N · engineer (sonnet) · reviewer · parallel with T1 · no DB**

**Files:**
- Modify: `packages/core/src/i18n/en.ts` (all keys below; the only task that edits it)
- Modify: `apps/web/src/components/shell/nav-registry.ts` + `nav-registry.test.ts`
- Create: `apps/web/src/components/crm/task-tabs.tsx` (copy `deal-tabs.tsx`: "List" `/crm/tasks`, "Calendar" `/crm/tasks/calendar`)

**Interfaces produced:**
- Nav item in the `crm` group after Deals (`nav-registry.ts:36-40`): `{ id: "tasks", label: "nav.tasks", href: "/crm/tasks", icon: ListTodo, permission: "crm.task.read", activePrefix: "/crm/tasks" }`. `ListTodo` and `CalendarDays` exist (`apps/web/node_modules/lucide-react/dist/lucide-react.d.ts:15369,4124`).
- `TaskTabs({ active: "list" | "calendar" })`.
- Keys:
  - nav/pages: `nav.tasks`, `crm.tasks`, `crm.tasks.list`, `crm.tasks.calendar`, `crm.tasks.new`, `crm.tasks.empty`, `crm.tasks.noMatch`;
  - task fields: `crm.task.field.title|dueDate|owner|description|related|status|created`;
  - task states/actions: `crm.task.open`, `crm.task.done`, `crm.task.overdue`, `crm.task.dueToday`, `crm.task.markDone` ("Mark {title} done"), `crm.task.reopen`, `crm.task.edit`, `crm.task.archive`, `crm.task.archived`;
  - filters: `crm.tasks.filter.owner|status|due`, `crm.tasks.due.any|overdue|today|next7`, `crm.tasks.status.open|done|any`;
  - notes: `crm.note.add`, `crm.note.label`, `crm.note.placeholder`, `crm.note.save`, `crm.note.edit`, `crm.note.archive`, `crm.note.archiveConfirm`, `crm.note.empty`, `crm.note.edited`;
  - sections: `module.section.notes`, `module.section.tasks`, `crm.tasks.sectionEmpty`;
  - timeline: `timeline.note.added` ("{actor} added a note"), `timeline.task.added` ("{actor} created a task"), `timeline.task.due` ("Due {date}"), `timeline.task.completed`;
  - calendar: `crm.calendar.month`, `crm.calendar.week`, `crm.calendar.previousMonth|nextMonth|previousWeek|nextWeek|today`, `crm.calendar.more` (plural "+{count} more"), `crm.calendar.noTasksDay`, `crm.calendar.caption` ("Tasks due in {month}"), `crm.calendar.truncated`;
  - Home: `home.tasks` ("My open tasks"), `home.tasks.empty`, `home.tasks.viewAll`;
  - Home feed: `activity.note.created`, `activity.task.created`, `activity.task.completed` (`describeHomeActivity` looks up `activity.<action>` first: `apps/web/src/components/module/record-activity.tsx:72-80`);
  - errors: `errors.activity_archived`;
  - dashboard (Q6; keys stay, values change): `crm.dashboard.activity` → "Activity, last 8 weeks"; `crm.dashboard.activity.caption` → "Notes and tasks per week"; `crm.dashboard.activity.total` → `{ one: "{count} activity", other: "{count} activities" }`.

- [x] **Step 1: Write the failing tests** in `nav-registry.test.ts`: `Tasks is visible with crm.task.read`; `Tasks is hidden without it`; `currentLink is "parent" on /crm/tasks/calendar`.
- [x] **Step 2: Run** `pnpm vitest run --project unit apps/web/src/components/shell`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the unit tests and `pnpm --filter @orbit/web typecheck`. Expected: PASS. (The nav link 404s until W3; merge T2 before or with wave 3.)
- [x] **Step 5: Commit** `feat(web): Tasks nav item, task tabs and i18n keys`.

---

## Task 2b: Calendar date helper (pure)

**Lane C · engineer (sonnet) · reviewer · parallel with T1 · no DB**

**Files:** Create `apps/web/src/components/crm/calendar.ts` + `calendar.test.ts`.

**Interfaces produced** (ISO `YYYY-MM-DD` / `YYYY-MM` strings in and out; arithmetic in UTC on date-only values, never local time):
```ts
export function parseMonth(s: string | undefined, today: string): string;  // invalid/missing -> month of today ("2026-12")
export function parseDay(s: string | undefined, today: string): string;    // invalid/missing -> today
export function monthGrid(month: string): string[][];                      // 6 rows x 7 ISO dates, Monday first
export function weekDays(day: string): string[];                           // Mon..Sun of day's week
export function shiftMonth(month: string, n: number): string;
export function addDays(day: string, n: number): string;
export function gridRange(month: string): { from: string; to: string };    // first and last cell (42 days)
```

- [x] **Step 1: Write the failing tests** in `calendar.test.ts`:
  - `monthGrid("2026-12")[0][0]` is `"2026-11-30"`; the last cell is `"2027-01-10"`;
  - `monthGrid("2027-02")` has 6 rows, contains `"2027-02-28"`, not `"2027-02-29"`; `monthGrid("2028-02")` contains `"2028-02-29"`;
  - `weekDays("2026-12-23")` is `"2026-12-21"` … `"2026-12-27"`; `weekDays("2026-12-21")[0]` is `"2026-12-21"`;
  - `shiftMonth("2026-12", 1)` is `"2027-01"`; `shiftMonth("2026-01", -1)` is `"2025-12"`;
  - `addDays("2026-03-28", 2)` is `"2026-03-30"` (across the EU DST change);
  - `parseMonth("2026-13", "2026-12-23")` and `parseMonth("x", "2026-12-23")` give `"2026-12"`; `parseDay("2026-02-30", "2026-12-23")` gives `"2026-12-23"`;
  - `gridRange("2026-12")` is `{ from: "2026-11-30", to: "2027-01-10" }`.
- [x] **Step 2: Run** `pnpm vitest run --project unit apps/web/src/components/crm/calendar`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the tests and `pnpm --filter @orbit/web typecheck`. Expected: PASS.
- [x] **Step 5: Commit** `feat(web): calendar date helper for the tasks calendar`.

---

## Task 3: Notes and tasks service (subjects, CRUD, lists, calendar query)

**Lane A · engineer (opus) · security-reviewer · after T1**

**Files:**
- Modify: `packages/modules/crm/src/activity-schemas.ts`, `subjects.ts`, `notes.ts`, `tasks.ts` (T1 placeholders)
- Modify: `packages/modules/crm/src/internal.ts` (move `assertActiveMember` from `deals.ts:89-97` and a permission-parameterised `ownerRuleViolation(ctx, scope, ownerId, permission)` from `deals.ts:343-348`) and `packages/modules/crm/src/deals.ts` (import them; behaviour unchanged)
- Test: `packages/modules/crm/test/activity-schemas.test.ts` (unit), `notes.int.test.ts`, `tasks.int.test.ts`, `task-lists.int.test.ts`

**Interfaces consumed:** `readableCompanyNames`, `readablePersonNames` (`@orbit/module-directory/service`); `visible`; `visibleDeals`, `actor`, `invalid` (`internal.ts`); T1 events.

**Interfaces produced:**
```ts
// activity-schemas.ts
export const SUBJECT_TYPES = ["company", "person", "deal"] as const;
export const subjectRef = z.object({ subjectType: z.enum(SUBJECT_TYPES), subjectId: z.uuid() });
export const noteText = z.string().trim().min(1).max(10_000);
export const dueDate = z.iso.date().refine((d) => d >= "2000-01-01" && d <= "2100-12-31");
export const createNoteInput = subjectRef.extend({ text: noteText });
export const updateNoteInput = z.object({ id: z.uuid(), text: noteText });
export const createTaskInput = subjectRef.extend({ title: z.string().trim().min(1).max(200), dueDate,
  text: z.string().trim().max(2000).optional(), ownerId: z.string().min(1).max(64).optional() });
export const updateTaskInput = z.object({ id: z.uuid(), title: z.string().trim().min(1).max(200).optional(), dueDate: dueDate.optional(),
  text: z.string().trim().max(2000).nullable().optional(), ownerId: z.string().min(1).max(64).optional() });
export const setTaskDoneInput = z.object({ id: z.uuid(), done: z.boolean() });
export const idInput = z.object({ id: z.uuid() });
export const listTasksInput = z.object({ owner: z.enum(["me", "team", "any"]).default("me"),
  status: z.enum(["open", "done", "any"]).default("open"), due: z.enum(["any", "overdue", "today", "next7"]).default("any"),
  cursor: z.string().max(256).optional(), limit: z.number().int().min(1).max(100).default(50) });
export const taskCalendarInput = z.object({ from: dueDate, to: dueDate, owner: z.enum(["me", "team", "any"]).default("me") });
  // refine: to >= from and span <= 42 days

// subjects.ts
export type SubjectRef = z.infer<typeof subjectRef>;
/** Names of readable subjects among refs, keyed `${type}:${id}`: companies/people via Directory (A2), deals via visibleDeals. */
export async function subjectNames(tx: AppTx, ctx: RequestContext, refs: SubjectRef[]): Promise<Map<string, string>>;
/** "write": ValidationError on subjectId ("unknown record"); "read": NotFoundError(subjectType). Returns the name. */
export async function assertSubject(tx: AppTx, ctx: RequestContext, ref: SubjectRef, mode: "read" | "write"): Promise<string>;

// notes.ts
export type Note = { id: string; subjectType: SubjectType; subjectId: string; text: string; ownerId: string; ownerName: string | null;
  createdAt: Date; updatedAt: Date; canChange: boolean; canArchive: boolean };
export const createNote:  (ctx, input) => Promise<Note>;   // crm.note.create; owner = caller; subject readable
export const updateNote:  (ctx, input) => Promise<Note>;   // crm.note.update; scope covers owner_id
export const archiveNote: (ctx, { id }) => Promise<void>;  // crm.note.archive

// tasks.ts
export type Task = { id: string; subjectType: SubjectType; subjectId: string; subjectName: string; title: string; text: string | null;
  dueDate: string; completedAt: Date | null; ownerId: string; ownerName: string | null; createdAt: Date;
  overdue: boolean; canChange: boolean; canArchive: boolean };
export const createTask:  (ctx, input) => Promise<Task>;   // crm.task.create; ownerId ≠ caller needs the Q4 scope + assertActiveMember
export const updateTask:  (ctx, input) => Promise<Task>;   // crm.task.update; owner change: ownerRuleViolation(…, "crm.task.update")
export const setTaskDone: (ctx, input) => Promise<Task>;   // crm.task.update; same state -> unchanged, no audit, no event
export const archiveTask: (ctx, { id }) => Promise<void>;  // crm.task.archive
export const listTasks:   (ctx, input) => Promise<{ items: Task[]; nextCursor: string | null; today: string }>; // crm.task.read
export const getTaskCalendar: (ctx, input) => Promise<{ items: Task[]; today: string; truncated: boolean }>;  // crm.task.read; cap 500
/** Record sections: null for a kind the caller cannot read; NotFoundError when the subject is unreadable. */
export const getRecordActivities: (ctx, input: SubjectRef) => Promise<{
  notes: { count: number; items: Note[] } | null;      // 5 newest active notes
  tasks: { openCount: number; items: Task[] } | null;  // 5 open tasks by (due_date, id)
  today: string }>;
```

**Rules:**
- **Load for write:** `SELECT … FOR UPDATE` by `id` and `kind` with `visible(ctx, scope, activities.ownerId)`; missing → `NotFoundError(kind)`; then `assertSubject(…, "read")`; `archivedAt` set → `ConflictError("activity_archived")`.
- **today:** `select (now() at time zone tenants.time_zone)::date::text` in the same transaction (DB clock, as `dashboard.ts:59-60`). `overdue = completedAt === null && dueDate < today`. Filters: `overdue` = open and `due_date < today`; `today` = `due_date = today`; `next7` = `due_date between today and today + 6`.
- **List keyset:** order `(due_date asc, id asc)`, cursor `[dueDate, id]` base64url, `ValidationError` on path `cursor` when malformed; served by the two partial indexes. Rows whose subject is unreadable are dropped after the page query (`subjectNames`); `nextCursor` comes from the last raw row, so a page may hold fewer than `limit` items. Put a `shortcut:` comment on that line (upgrade: a SQL subject predicate once Directory exports one).
- **Calendar:** `due_date between from and to`, order `(due_date, completed_at is not null, id)`, limit 501 → `truncated`.
- **Owner names:** one `user` join (`user.name`), as `readAuditTimeline` does (`audit-timeline.ts:84`).
- **canChange / canArchive:** active, and the kind's update/archive scope covers `owner_id` (Directory rule, `directory/src/service.ts:146-148`).
- **Completion:** `done: true` sets `completed_at = now()`, audit `task.completed`, event `crm.task.completed`; `done: false` clears it, `task.reopened`, `crm.task.reopened`.

- [x] **Step 1: Write the failing tests.**
  - `activity-schemas.test.ts` (unit): `noteText` rejects `""`, `"   "` and 10,001 chars, accepts 10,000; `dueDate` rejects `"2026-02-30"`, `"1999-12-31"`, `"2101-01-01"`, `"2026-12-23T00:00:00Z"`; `taskCalendarInput` rejects `to < from` and a 43-day span.
  - `notes.int.test.ts`:
    - `createNote on a company, a person and a deal writes one note.created audit row and one crm.note.created event each`;
    - `subject in another tenant is ValidationError on subjectId` (Review Focus 2);
    - `deal id sent as subjectType company is ValidationError on subjectId`;
    - `member cannot create a note on a company outside their company read scope` (custom grants `directory.company.read own`; Review Focus 1);
    - `member cannot update or archive m2's note: NotFoundError` (Review Focus 3);
    - `admin can archive m2's note`; `update after archive raises ConflictError("activity_archived")`;
    - `getRecordActivities returns the 5 newest notes and the full count; notes is null without crm.note.read`;
    - `getRecordActivities on an unreadable subject is NotFoundError`.
  - `tasks.int.test.ts`:
    - `createTask defaults owner to caller; audit task.created; event crm.task.created`;
    - `member creating a task for m2 is ForbiddenError; admin can; an inactive member is ValidationError on ownerId` (Q4, Review Focus 3);
    - `setTaskDone true twice writes one audit row and one event`;
    - `setTaskDone false reopens: completedAt null, crm.task.reopened`;
    - `member cannot complete a task assigned to m2: NotFoundError`;
    - `update strips unknown keys (kind, subjectId)`;
    - existing `deals.int.test.ts` stays green after the `internal.ts` move.
  - `task-lists.int.test.ts`:
    - `listTasks owner=me status=open orders by due date then id and pages without gaps` (7 tasks, limit 3);
    - `owner=team does not widen an own-scope reader`;
    - `due=overdue|today|next7 follow the tenant time zone` (tenant `Pacific/Auckland`; expected values computed from the DB's `(now() at time zone tz)::date`, never hard-coded; Review Focus 5);
    - `a task whose subject the caller cannot read is dropped from listTasks and getTaskCalendar` (Review Focus 1);
    - `getTaskCalendar returns tasks in range only, archived excluded, truncated at 500`;
    - `garbage cursor is ValidationError on cursor`.
- [x] **Step 2: Run** `pnpm vitest run --project int packages/modules/crm` and `pnpm vitest run --project unit packages/modules/crm`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the same commands and `pnpm lint && pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Commit** `feat(crm): notes and tasks service on activities: record sections, my tasks, calendar query`. Request **security review**.

---

## Task 4: Unified record timeline (kernel) and dashboard activity count

**Lane B · engineer (opus) · security-reviewer · after T1, parallel with T3**

Tests insert `activities` rows with raw SQL as `orbit_app` inside `withTenant`; they never import T3's service.

**Files:**
- Modify: `packages/core/src/kernel/audit-timeline.ts` (rename the reader to `readRecordTimeline`; merge activities)
- Create: `packages/core/src/kernel/activity-kinds.ts`
- Modify: `packages/core/src/index.ts` (:23; export `readRecordTimeline`, `ACTIVITY_READ`, types)
- Modify: `packages/modules/crm/src/timeline.ts`, `packages/modules/directory/src/timeline.ts` (call `readRecordTimeline`; one line each)
- Modify: `packages/modules/crm/src/dashboard.ts` (step 7, :126-135)
- Test: create `packages/core/test/record-timeline.int.test.ts`; modify `packages/modules/crm/test/dashboard.int.test.ts` (rewrite the :176 test)

**Interfaces produced:**
```ts
// activity-kinds.ts — in core like crm.* permissions (A4), so Directory timelines can apply it without importing CRM
export const ACTIVITY_READ = { note: "crm.note.read", task: "crm.task.read" } as const;
export type ActivityKind = keyof typeof ACTIVITY_READ;

// audit-timeline.ts — flat, additive (no union), so existing callers and tests keep compiling
export type TimelineItem = {
  id: string; source: "audit" | "activity"; action: string;          // activity rows: "note.created" | "task.created"
  actorName: string | null; createdAt: Date; changedFields: string[]; // [] for activity rows
  via?: string;                                                       // audit rows only
  before?: unknown; after?: unknown;                                  // audit rows only, only with org.audit.values
  activity?: { kind: ActivityKind; text: string | null; title: string | null; dueDate: string | null;
               completedAt: Date | null; ownerId: string; ownerName: string | null };
};
export async function readRecordTimeline(tx: AppTx, ctx: RequestContext,
  entity: { entityType: string; entityId: string; cursor?: string | undefined }): Promise<Timeline>;
```

**Merge.** One statement: `(select … from audit_log where entity_type = $1 and entity_id = $2 and (created_at, id) < cursor order by created_at desc, id desc limit 21) union all (select … from activities where subject_type = $1 and subject_id = $2 and archived_at is null and <kind read predicate> and (created_at, id) < cursor order by created_at desc, id desc limit 21) order by created_at desc, id desc limit 21`. Each branch uses its `(tenant_id, type, id, created_at desc, id desc)` index (T1 adds the activities one). The cursor stays `[createdAtMicros, id]` (`audit-timeline.ts:50-60`), so existing cursors stay valid; the order is total because UUIDs are unique across both tables. Use `tx.execute(sql…)` or drizzle `unionAll` (`packages/db/node_modules/drizzle-orm/pg-core/query-builders/select.d.ts:662`); map both branches to one column shape (`null` for the other source's fields).

**Kind read predicate:** for each `[kind, perm]` in `ACTIVITY_READ`, `scope = can(ctx.grants, perm)`: no grant → kind excluded; `all` → `kind = $k`; `own`/`team` → `kind = $k and scopeFilter(…, activities.ownerId)`; no `ctx.userId` below `all` → excluded (mirrors `visible`, `directory/src/service.ts:68-69`). Both module timelines keep checking subject readability first.

**Dashboard (Q6).** Replace step 7 with a count over `activities a join deals on deals.id = a.subject_id and a.subject_type = 'deal'` where `${where}` (pipeline + `visibleDeals`), `a.archived_at is null`, the kind read predicate and `a.created_at` in the 8-week window, grouped by `date_trunc('week', a.created_at at time zone tz)`. `WeekSlice` and `CrmDashboard` are unchanged, so the `/crm` page needs no code change.

- [x] **Step 1: Write the failing tests.**
  - `record-timeline.int.test.ts`:
    - `merges audit and activity rows newest first`;
    - `pages across both sources without gaps or repeats` (12 audit + 13 activity rows, pages of 20 and 5, four rows sharing one `created_at`; Review Focus 4);
    - `an audit-only cursor from before the change still works`;
    - `archived activities are excluded`;
    - `without crm.task.read tasks are excluded and notes shown`; `crm.note.read own shows only own notes`;
    - `activity items carry text, title, dueDate, completedAt, ownerName and never before/after, even with org.audit.values`.
  - `packages/modules/directory/test/timeline.int.test.ts` and `packages/modules/crm/test/timeline.int.test.ts` stay green unchanged.
  - `dashboard.int.test.ts`: replace the :176 test with `activity counts notes and tasks on visible deals of the pipeline per week; excludes other pipelines, archived activities, company subjects and audit rows`; add `own-scope member counts only activities on own deals`.
- [x] **Step 2: Run** `pnpm vitest run --project int packages/core/test/record-timeline packages/modules/crm/test/dashboard packages/modules/crm/test/timeline packages/modules/directory/test/timeline`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the same command and `pnpm lint && pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Commit** `feat(core): record timeline merges audit_log and activities; CRM activity count from activities`. Request **security review**.

---

**Orchestrator step between waves 2 and 3:** merge T1, then T3 and T4 (T2, T2b any time); `pnpm install`; `pnpm test && pnpm test:int`; branch the wave-3 lanes from the result. Record the approved Q-answers in `docs/DECISIONS.md` and the spec (§6.6 activities columns; §7 Phase 1 line naming this plan). Tell the `/crm` Overview owner that the activity widget copy and numbers change with T4.

---

## Task W1: Record page Notes/Tasks sections, timeline rendering, shared actions

**Lane W1 · engineer (sonnet) · reviewer · after T2, T3, T4**

**Files:**
- Create: `apps/web/src/app/(app)/crm/tasks/actions.ts` (all note/task server actions; W2/W3 import from here)
- Create: `apps/web/src/components/crm/record-notes.tsx` (client: composer + list, edit/archive own), `record-tasks.tsx` (client: open tasks, complete checkbox, Add/Edit), `task-dialog.tsx` (client: title, due date `<input type="date">`, assignee `Select` when allowed, description)
- Modify: `apps/web/src/components/module/record-activity.tsx` + `record-activity.test.ts` (render `source: "activity"` items)
- Modify: `apps/web/src/app/(app)/directory/companies/[id]/page.tsx`, `apps/web/src/app/(app)/directory/people/[id]/page.tsx`, `apps/web/src/app/(app)/crm/deals/[id]/page.tsx` (two sections each)

**Interfaces consumed:** T3 service functions; T4 timeline items; `runAction` (`apps/web/src/lib/action-result.ts`); `loadMemberOptions`; `RecordSection` (`apps/web/src/components/module/record-page.tsx:6-11`).

**Interfaces produced:**
```ts
// apps/web/src/app/(app)/crm/tasks/actions.ts ("use server"; each wraps runAction and returns its ActionResult)
export async function createNoteAction(input: { subjectType: SubjectType; subjectId: string; text: string }): Promise<ActionResult>;
// also: updateNoteAction({ id, text }), archiveNoteAction({ id }), createTaskAction(input), updateTaskAction(input),
//       setTaskDoneAction({ id, done }), archiveTaskAction({ id })

// record-notes.tsx / record-tasks.tsx
export function RecordNotes(props: { subject: SubjectRef; notes: Note[]; count: number; canCreate: boolean; archived: boolean }): JSX.Element;
export function RecordTasks(props: { subject: SubjectRef; tasks: Task[]; openCount: number; canCreate: boolean;
  canAssign: boolean; members: MemberOption[]; archived: boolean; today: string }): JSX.Element;
```

**Behaviour:**
- Sections after Overview and the existing related sections: `{ id: "tasks", label: t("module.section.tasks"), count: openCount }`, `{ id: "notes", label: t("module.section.notes"), count }`. A section is omitted when `getRecordActivities` returns `null` for its kind (module-pages spec §5.2).
- Notes: `<textarea>` with a visible label; Save disabled while empty or pending; list shows author, relative time, "(edited)" when `updatedAt > createdAt`, and the text with `whitespace-pre-wrap`; Edit/Archive only when `canChange`/`canArchive`; archive asks for confirmation.
- Tasks: each row has a native checkbox (accessible name `crm.task.markDone` with the title), title, due date (`tabular-nums`; "Overdue" text + danger tone), assignee. "Add task" opens `TaskDialog` (the assignee select only when the caller's `crm.task.create` scope is team/all). "View all" links to `/crm/tasks?owner=any` (no subject filter in this slice).
- After any action: `router.refresh()` (pattern: `apps/web/src/app/(app)/crm/deals/[id]/deal-actions.tsx:30`); errors toast via `runAction`.
- `RecordActivity`: an activity item renders `timeline.note.added` + the text clamped to 4 lines, or `timeline.task.added` + title + `timeline.task.due` + a done badge. Audit items render as today.

- [x] **Step 1: Write the failing tests** in `record-activity.test.ts`: `renders a note item's text as plain text` (`"<b>x</b>"` appears literally); `renders a task item with due date and done state`; `audit items render unchanged`.
- [x] **Step 2: Run** `pnpm vitest run --project unit apps/web/src/components/module`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the unit tests and `pnpm --filter @orbit/web typecheck`; manual smoke with `pnpm dev` (add/edit/archive a note on a company; add/complete a task on a deal; check the timeline). Expected: PASS.
- [x] **Step 5: Commit** `feat(web): notes and tasks sections on company, person and deal pages; unified timeline`.

---

## Task W2: Tasks calendar (month/week) and Home "My open tasks" card

**Lane W2 · engineer (sonnet) · reviewer · after T2, T2b, T3; parallel with W1**

**Files:**
- Create: `apps/web/src/app/(app)/crm/tasks/calendar/page.tsx` (server only), `loading.tsx`
- Create: `apps/web/src/components/crm/task-calendar.tsx` (server component: month table, week list, small-screen agenda)
- Modify: `apps/web/src/app/(app)/page.tsx` (Home card; only this file)

**Interfaces consumed:** `getTaskCalendar`, `listTasks` (T3); T2b helpers; `TaskTabs` (T2).

**Behaviour:**
- URL `/crm/tasks/calendar?view=month&month=2026-12&owner=me` or `?view=week&day=2026-12-23`; `guardPage("crm.task.read")`; `today` from the service (tenant time zone); invalid params fall back through the T2b parsers, never a 500.
- Header: `TaskTabs active="calendar"`; Month/Week links with `aria-current="page"` on the active one; previous/next/today links with explicit accessible names (`crm.calendar.previousMonth` …); owner filter (me/team/any) as links.
- Month (≥ 768px): `<table>` with `<caption>` (`crm.calendar.caption`) and `<th scope="col" abbr="Monday">Mon</th>` headers; one `<td>` per day with a `<time dateTime>` day number and a `<ul>` of up to 3 task links (to the subject record `#tasks`; done tasks struck through plus sr-only "done"), then `crm.calendar.more` linking to the week view of that day. Today's cell has `aria-current="date"`; days outside the month are muted but keep ≥ 4.5:1 contrast. No roving tabindex: cells are not widgets, the links are tabbable in reading order.
- Week: seven `<section aria-labelledby>` blocks (day heading + task list; `crm.calendar.noTasksDay` when empty).
- Below 768px the table is `hidden` and an agenda list (days with tasks only) is shown; `display:none` keeps only one of them in the accessibility tree.
- `truncated` → a notice (`crm.calendar.truncated`) with a link to the list.
- Home card (module-pages spec §5.3 item 4): add `listTasks(ctx, { owner: "me", status: "open", limit: 5 })` to the `Promise.all` (`page.tsx:18-23`); on `ForbiddenError` the card is hidden. Up to 5 rows (title link, related name, due date, "Overdue"), `home.tasks.empty` when none, `home.tasks.viewAll` → `/crm/tasks`.

- [x] **Step 1: Test.** Server components have no unit seam; T8 asserts the calendar and the Home card with axe. `apps/web/e2e/shell.spec.ts` (Home axe) must stay green.
- [x] **Step 2: Implement.**
- [x] **Step 3: Run** `pnpm --filter @orbit/web typecheck`; manual smoke: month and week navigation by keyboard only, 200% zoom, dark theme. Expected: PASS.
- [x] **Step 4: Commit** `feat(web): tasks calendar (month, week) and My open tasks on Home`.

---

## Task W3: "My tasks" list page

**Lane W3 · engineer (sonnet) · reviewer · after W1**

**Files (all new):** `apps/web/src/app/(app)/crm/tasks/page.tsx`, `tasks-view.tsx` (client), `loading.tsx` (`ListPageSkeleton`); `apps/web/src/components/crm/task-view.ts` + `task-view.test.ts` (pure URL parser)

**Interfaces consumed:** `listTasks` (T3); actions and `TaskDialog` (W1); `ModuleListPage` (`apps/web/src/components/module/list-page.tsx:13-27`); `TaskTabs` (T2).

**Interfaces produced:**
```ts
// task-view.ts — same enums as listTasksInput; unknown values fall back to defaults
export function parseTaskView(sp: Record<string, string | string[] | undefined>): { owner: "me" | "team" | "any"; status: "open" | "done" | "any"; due: "any" | "overdue" | "today" | "next7" };
export function toTaskSearchParams(v: ReturnType<typeof parseTaskView>): string;
```

**Behaviour:** `ModuleListPage` titled `crm.tasks` with `TaskTabs active="list"`; filters Owner (me/team/any, limited by scope as `directory/people/page.tsx` does), Status, Due; columns: done checkbox, Title, Due (overdue text + tone), Related (link to the subject record), Assignee, Created; row menu Edit (dialog) / Archive when allowed; "Load more" (keyset); empty states `crm.tasks.empty` / `crm.tasks.noMatch`; no bulk selection. The checkbox calls `setTaskDoneAction`, then `router.refresh()`.

- [x] **Step 1: Write the failing tests** in `task-view.test.ts`: defaults are `{ owner: "me", status: "open", due: "any" }`; `owner=bogus` falls back to `"me"`; `toTaskSearchParams(parseTaskView(x))` round-trips and omits defaults.
- [x] **Step 2: Run** `pnpm vitest run --project unit apps/web/src/components/crm/task-view`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the tests and `pnpm --filter @orbit/web typecheck`; manual smoke. Expected: PASS.
- [x] **Step 5: Commit** `feat(web): My tasks list with filters and completion`.

---

## Task T8: E2E: notes, tasks, calendar, Home, accessibility

**Lane qa · qa-engineer (sonnet) · reviewer · after W1, W2, W3**

**Files:** Create `apps/web/e2e/crm-tasks-notes.spec.ts`.

**Interfaces consumed:** `signUpAndLogIn`, `expectNoSeriousA11yViolations` (`apps/web/e2e/helpers/`).

- [x] **Step 1: Write the test** `tasks and notes: add on records, complete, calendar, home, a11y`:
  1. Sign up; create company "Globex". Its page shows Notes and Tasks in the sections rail. Add note "Called, wants a demo": it appears in Notes and in the Activity timeline ("added a note"). Run axe.
  2. Add task "Send proposal" due today; the Tasks section count is 1. Run axe.
  3. Create deal "Globex renewal"; on its page add task "Follow up" due in 3 days.
  4. Open `/crm/tasks`: both tasks listed, "Send proposal" first. Tick it: it leaves the open list; `?status=done` shows it. Run axe.
  5. Open `/crm/tasks/calendar`: the caption names the current month; "Follow up" is in its day cell; today's cell has `aria-current="date"`. Switch to Week; use "Next week" / "Previous week" by keyboard. Run axe on both views.
  6. Open Home: "My open tasks" lists "Follow up", not "Send proposal".
  7. Edit the Globex note: the timeline still shows it once. Archive it: it leaves the section and the timeline.
- [x] **Step 2: Run** `pnpm --filter @orbit/web e2e crm-tasks-notes`. Expected: PASS. Dates in assertions are computed for the tenant's default time zone (UTC), never the runner's local time.
- [x] **Step 3: Commit** `test(e2e): notes, tasks, calendar and home card with axe`.

---

## Task T9: Demo seed notes and tasks

**Lane S · engineer (sonnet) · reviewer · after T3; parallel with W1/W2**

**Files:** Create `apps/web/src/demo/activities-data.ts`; modify `apps/web/src/demo/seed-demo.ts`, `apps/web/src/demo/seed-demo.int.test.ts`.

**Rules:** use the CRM service (`createNote`, `createTask`, `setTaskDone`), as the Deals seed uses `createDeal` (`apps/web/src/demo/seed-demo.ts:17`). About 30 notes and 24 tasks across seeded companies, people and deals; owners spread over the demo members; due dates from today − 10 to today + 30 relative to the DB date (so the calendar always has content); 8 completed, 4 overdue. Idempotent like the existing seed.

- [x] **Step 1: Write the failing test** `demo seed creates notes and tasks on every subject type; a re-run keeps the counts`.
- [x] **Step 2: Run** the demo-seed int test. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run.** Expected: PASS. Seed dev and check the calendar and the CRM Overview activity widget by eye.
- [x] **Step 5: Commit** `feat(web): demo seed notes and tasks`.

---

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Note text is stored in `audit_log.after` (append-only, retained ≥ 1 year: spec §5 item 6). Archived notes stay readable to Owner/Admin through `org.audit.values`. | Privacy; future erasure requests. | Accept for Phase 1 (true of every record field today). Tenant data deletion (0B) needs an audit-redaction design. Flag in the T1/T3 security review. |
| Post-filtering unreadable subjects shrinks list pages. | A page can show fewer than `limit` rows; "Load more" still works. | Default roles read all, so nothing is dropped today; `shortcut:` comment; upgrade when Directory exports a SQL readability predicate. |
| `TimelineItem` gains `source` / `activity`. | Consumers assuming audit-only fields (`record-activity.tsx`, module timeline tests). | Flat additive type; `action` and `changedFields` stay on every item; existing timeline tests must pass unchanged (T4 gate). |
| Migration number collision with other Phase 1 gaps (deal custom fields, GIN index). | Broken drizzle snapshot chain. | One migration lane per wave; T1 regenerates on the merged chain and takes the next free number. |
| `ADD COLUMN owner_id NOT NULL` fails if any environment has `activities` rows. | Migration aborts. | Intended guard; no writer exists. If staging ever has rows, backfill from `actor_user_id` first. |
| Kernel `activities` CHECKs name CRM subject types and kinds. | Later modules must extend them. | Each module's migration replaces the CHECK; note it in ARCHITECTURE.md. |
| "Today" and the calendar use the tenant time zone. | Users in other zones see the tenant's day near midnight. | Spec §6.6 also wants user tz; no column exists (drift report). Revisit with user preferences. |
| The `/crm` Overview (open work, #74) shows the activity widget. | Copy and numbers change under an open PR. | Keys unchanged; only en.ts values change (T2); `CrmDashboard` type unchanged (T4). Warn the owner before merging T4. |
| `removeMember` gains a fourth reassignment with a kind-dependent audit action. | Slower removal for heavy users. | `activities_tenant_owner_idx`; same transaction pattern already reviewed in PR #101. |

## Verified in the codebase (2026-12-23, branch `feature/web-health-check-develop` = develop + 1 commit)

- `activities` columns `id, created_at, tenant_id, subject_type, subject_id, kind, body jsonb not null, actor_user_id`; index `(tenant_id, subject_type, subject_id, created_at desc)` without `id`: `packages/db/src/schema/kernel.ts:45-60`, `packages/db/drizzle/0000_next_sersi.sql:132,235`. Only `kernel.ts` and `packages/core/test/rls.int.test.ts:32` reference the table (grep over `packages/**`, `apps/**`).
- Forced RLS applied to every `tenant_id` table: `packages/db/src/rls.sql:1-19`. Default privileges grant app and worker full DML: `docker/postgres/init.sql:15`.
- `rls.int.test.ts:32` inserts an activity with `subject_type 's'`, `kind 'k'` and no owner; it breaks under the new constraints (T1 updates it).
- CRM permissions registered in core: `packages/core/src/rbac/permissions.ts:54-57`. Revokes and grants backfill: `packages/db/drizzle/0019_crm_deals.sql:93-117`.
- Kernel audit reader: `PAGE = 20` (:22), microsecond cursor `[createdAt, id]` (:50-60), caller checks record read first (:62-65): `packages/core/src/kernel/audit-timeline.ts`. Callers: `packages/modules/crm/src/timeline.ts`, `packages/modules/directory/src/timeline.ts`. `audit_log_tenant_entity_created_idx` includes `id desc`: `kernel.ts:23`. Export: `packages/core/src/index.ts:23`.
- A2 helpers return readable names (no archived filter): `packages/modules/directory/src/service.ts:173-201`; `visible`: :68-69; `canChange` rule: :146-148.
- `assertActiveMember` (with `FOR SHARE` against `removeMember`) and `ownerRuleViolation` are private to `packages/modules/crm/src/deals.ts:89-97,343-348`; `visibleDeals`: `packages/modules/crm/src/internal.ts:49`.
- Dashboard reads `tenants.time_zone` (:59-60) and counts deal audit rows (:126-135): `packages/modules/crm/src/dashboard.ts`; its test: `packages/modules/crm/test/dashboard.int.test.ts:176`. `tenants.time_zone` defaults to `UTC`: `packages/db/src/schema/tenancy.ts:11`.
- `removeMember` reassigns companies/people/deals: `packages/modules/org/src/members/service.ts:436-446`; guard test: `packages/modules/org/test/members.int.test.ts:518-524`.
- `RecordSection { id, label, count?, content }`: `apps/web/src/components/module/record-page.tsx:6-11`. Timeline renderer and Home sentence lookup: `apps/web/src/components/module/record-activity.tsx:5-14,72-80,83`. Record pages pass `timeline.items`: `companies/[id]/page.tsx:118`, `people/[id]/page.tsx:104`, `crm/deals/[id]/page.tsx:128`.
- Home `Promise.all`: `apps/web/src/app/(app)/page.tsx:18-23`. Module-pages spec Home card 4 "My open tasks": `docs/superpowers/specs/2026-12-20-module-pages-design.md:111`; Notes section rule: :100.
- Nav CRM group: `apps/web/src/components/shell/nav-registry.ts:36-40`. Icons `ListTodo`, `CalendarDays`: `apps/web/node_modules/lucide-react/dist/lucide-react.d.ts:15369,4124`.
- No date library in `apps/web/package.json` or `packages/ui/package.json`; no calendar or date-picker component in `packages/ui/src/components/`.
- Drizzle `date(…, { mode: "string" })`: `packages/db/node_modules/drizzle-orm/pg-core/columns/date.d.ts:46-47` (already used at `packages/db/src/schema/crm.ts:94`); `unionAll`: `packages/db/node_modules/drizzle-orm/pg-core/query-builders/select.d.ts:662`.
- Dashboard activity copy lives in en.ts keys `crm.dashboard.activity*`: `docs/superpowers/plans/2026-12-22-crm-widgets-and-import.md:386-388`.

---

After each task: update `TASK_TRACKER.md`, `PROJECT_STATUS.md`, `CHANGELOG.md`, the plan checkboxes and the ledger `.superpowers/sdd/2026-12-23-crm-tasks-notes/progress.md`. After T1 and T4, update `docs/ARCHITECTURE.md` (activities columns, migration 0020, record timeline, permissions). Record Q1–Q8 in `docs/DECISIONS.md`; for Q1 and Q6 also amend the spec (§6.6, §7 Phase 1) and supersede the 2026-12-22 activity-count line.
