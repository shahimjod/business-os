# CRM dashboard widgets + Directory CSV import/export: Implementation Plan

> **For agentic workers and junior developers:** follow the tasks in order, test-first. Steps use checkbox (`- [ ]`) syntax. Every task ends with a "Definition of done" you can check alone. If something in this plan is wrong or missing, stop and ask in the GitHub issue; do not guess.

**Goal:** Two Phase 1 slices (spec `docs/specs/2026-12-16-business-os-design.md` §7 Phase 1):
- **Module A: CRM dashboard widgets** on real data: pipeline by stage, won/lost over time, open deals by owner, deal activity count.
- **Module B: CSV import (with column mapping and dedupe by email/domain) and CSV export** for Directory companies and people.

**Owners:**
- Module A: Hinan (`hinancodes`), one lane. Has Docker. Starts after his issue #37 (custom fields on Directory screens) is merged.
- Module B, Lane B1: Ashiq (`Ashik123-ash`). No Docker. Pure TypeScript and client UI only: unit tests, lint and typecheck, no database. He pushes the review fixes on PR #41 / #49 first.
- Module B, Lane B2: orchestrator (Technical Lead). Server, database writes, permissions, routes, e2e.

**Tech stack:** Next.js 16.5 App Router (`cacheComponents`), React 19.3, `@orbit/ui`, Tailwind v4 tokens, Drizzle 0.45 + Postgres 17 (forced RLS), zod 4, Vitest (unit + `*.int.test.ts`), Playwright + axe.
- New dependency: `papaparse` 5.7.2 (Module B only; see Q2).
- Module A adds **no** dependency.

**Status:** Plan written by architect-researcher on 2026-12-22. Open questions Q1, Q2, Q5 below need the user's answer before Module B starts. Module A has no blocking question; Q3 and Q4 record calls made in this plan, which the user may override.

---

## Decisions (answered by the user 2026-12-22)

Q1 = **A** (client-driven chunks, 10k cap). Q2 = **approved** (papaparse + `./csv` subpath). Q5 = **read permission + audit row**. Q3, Q4, Q6 stand as written. No migration. The questions are kept below for the record.

## Questions as asked

**Q1. How the import runs. NEEDS USER APPROVAL (architecture: worker DB role, new dependency, migration).**

The dispatch asked for a pg-boss background job. That is not possible without architecture changes:
- pg-boss is **not installed**. `apps/worker/package.json` has only `@orbit/db`, `drizzle-orm` and `pg`. DECISIONS 2026-12-16 says pg-boss's schema must be created by a migration, because the worker role has no DDL rights.
- The worker **cannot write** companies or people:
  - `packages/db/drizzle/0013_directory.sql:58` runs `REVOKE INSERT, UPDATE, DELETE ON "companies", "people" FROM orbit_worker`.
  - Directory services write through `withTenant`, which uses `appDb()` from `DATABASE_URL_APP` (`packages/core/src/tenancy/with-tenant.ts:8-13`).
  - The worker env allow-list loads only `DATABASE_URL_WORKER` (`docs/ARCHITECTURE.md` "Events and worker").
- There is no file storage (no `files` table, no MinIO client), so an uploaded file has nowhere to wait for a job.

| Option | What changes | Cost |
|---|---|---|
| **A (recommended for this slice)** Client-driven chunks | The browser parses the CSV, validates it and sends ≤ 1,000 rows (≤ 800 KB JSON) per server-action call. Each call runs one Directory mutation in **one transaction per chunk**. Cap: 10,000 rows per import. | No migration, no worker change, no new role. The user must keep the tab open (a `beforeunload` warning is shown). A failed chunk stops the import, and earlier chunks stay committed. Imports above 10k rows wait for option B. |
| B pg-boss background job | Adds the `pg-boss` dependency and a migration for its schema. Adds an `import_jobs` table (migration) and staging for the rows (jsonb in the job table, or file storage). Gives the worker a second credential (`orbit_app`) so it writes through `withTenant` under RLS. Runs the job with a stored request context (user id plus grants re-resolved at run time). | ~2 extra lanes. Two migrations. A DB-role/credential change that needs security review. A job status UI with polling. |

The **B1 contract below is the same for both options** (typed rows in chunks of ≤ 1,000), so Ashiq's lane does not wait for this answer. Lane B2 is written for option A. If B is chosen, B2-1 and B2-2 are re-planned.

**Q2. New dependency `papaparse` and a new client-safe Directory subpath. NEEDS USER APPROVAL (new dependency, module boundary surface).**
- Adds `papaparse@^5.7.2` (MIT, zero dependencies, `papaparse.min.js` 18.6 KB, about 6.9 KB gzipped; checked from the npm tarball 2026-12-22) and `@types/papaparse@^5.5.3` to `packages/modules/directory/package.json`.
- Adds the export `"./csv": "./src/csv/index.ts"` to the same file.

`./csv` is pure code (zod + papaparse, no DB), so client components may import it. Precedent: `./figures`, `./timeline` and `./views` were added the same way.

Why papaparse:
- It handles quoted fields, embedded newlines, `""` escapes, CRLF, BOM, and delimiter auto-detection (`,` `;` tab `|`). Excel in European locales writes `;`.
- It has a `preview` row cap, and streaming (`step` / `chunk` / `worker`) for later larger imports (https://www.papaparse.com/docs).
- Rejected alternatives:
  - `csv-parse` is Node-stream first and needs a separate browser build.
  - A hand-written parser is the classic source of quote and newline bugs.

Without approval, B1-1 becomes "write an RFC 4180 parser" (+1 day, more risk).

**Q3. Widgets on a new CRM Overview page `/crm`, not on Home (call made; the user may override).** Why:
- The approved module-pages spec says Home is cards and "No charts this round" (`docs/superpowers/specs/2026-12-20-module-pages-design.md` §5.3).
- Home is cross-module. A tenant may later buy Finance without CRM (spec §9, "Companies & People live in core").
- Four aggregate queries would slow the first page every user sees.

Home keeps its "Open deals" figure. A sidebar item **Overview** is added to the CRM group.

**Q4. "Activity count" means deal changes from the audit log (call made).** No tasks, notes, calls or meetings exist yet. The `activities` table (`packages/db/src/schema/kernel.ts:45`) is never written. The widget counts `audit_log` rows with `entity_type = 'deal'` for deals the caller can read (the same visibility as the record timeline, DECISIONS 2026-12-20 #40), per week for the last 8 weeks. When Tasks/Notes ship, the widget switches to `activities`.

**Q5. Export permission and audit. NEEDS USER APPROVAL (security policy).**
- Recommended: export needs the read permission only (`directory.company.read` / `directory.person.read`). The rows are scope-filtered exactly like the list. Each export writes one audit row (`company.exported` / `person.exported`, with the row count and filters) and is capped at 10,000 rows.
- Alternative: new `directory.company.export` / `directory.person.export` permissions (Owner/Admin only). This needs a grants-backfill migration (copy of 0014) and a migration lane.

**Q6. Dedupe rules (call made; security reviewer to confirm).**
- Dedupe matches only records the importing user can **read** (any archive state). Matching hidden records would leak their existence through the "duplicate" count.
- Duplicates are **skipped**, never updated. "Update existing records" is out of scope.

**Migration needed:** **no** (with Q1 = A and Q5 = recommended).

---

## Read first

- Spec §6.1 (module boundary rule), §6.2 (request flow), §6.3 (tenancy), §7 Phase 1, §8 (quality bar), §9 (record scope, scale: "CSV import use ... chunked (1k rows)").
- `docs/ARCHITECTURE.md` (whole file).
- `docs/DECISIONS.md` 2026-12-20 and 2026-12-21 entries (A1 per-currency totals, A2 cross-module reads).
- `docs/superpowers/specs/2026-12-20-module-pages-design.md` §5.1 (the list header has an **Import** secondary action), §5.3.
- `docs/design/directory-screens.md` §7 (calm-density UI rules).
- Code to copy:
  - `packages/modules/crm/src/board.ts` (scope + per-currency sums);
  - `packages/modules/crm/src/figures.ts` (database clock);
  - `packages/modules/crm/test/board.int.test.ts` (`insertDeals`, `freshTenant`);
  - `packages/modules/directory/src/service.ts` (`visible`, `createCompany`, `resolveCustomFields`, bulk rules);
  - `apps/web/src/app/(app)/page.tsx` (cards, `dl`, `tabular-nums`);
  - `apps/web/src/components/crm/money.ts` (`formatTotals`);
  - `apps/web/src/components/crm/board-state.ts` + test (pure state helpers tested without a DOM);
  - `apps/web/src/components/directory/filter-panel.test.tsx` (`renderToStaticMarkup` tests).

## Scope

In scope:
- the `/crm` Overview page with 4 widgets;
- the `getCrmDashboard` query;
- the CSV parser wrapper, column mapping with auto-suggest, row validation, in-file and database dedupe, chunking;
- the import wizard (upload, map, preview, import, done) for companies and people;
- the bulk import mutations;
- CSV export of the current list view for companies and people, with formula-injection guarding;
- e2e + axe for both modules.

Out of scope (named so nobody builds them):
- FX conversion (A1);
- chart libraries;
- Home charts;
- custom fields in import or export;
- "update existing" on duplicate;
- duplicate merge (a separate Phase 1 item);
- linking people to companies by company **name** (only by company domain);
- a "Full name" column split;
- importing deals;
- non-UTF-8 encodings (Windows-1252 files show replacement characters; documented in the wizard hint);
- imports above 10,000 rows (Q1-B);
- a downloadable error report;
- the public API;
- the pg-boss job (Q1-B).

---

## Global Constraints

- **Test-first.** Write the failing test, run it red, implement, run it green. Never skip or `.only` a test.
  - Integration tests (`*.int.test.ts`) run against real Postgres on the lane's own `orbit_test_<lane>` DB (worktree `.env`).
  - **Lane B1 writes no `*.int.test.ts` and no e2e.**
- **Tenancy and scope.**
  - Every read and write goes through `defineQuery` / `defineMutation` (`packages/core/src/kernel/mutation.ts`) inside `withTenant`.
  - Rows and aggregates use the same `visible(ctx, scope, ownerColumn)` predicate (`packages/modules/directory/src/service.ts:59`).
  - Out-of-scope means "not there", never `ForbiddenError`.
  - The owner filter only narrows.
- **Money.** `bigint` minor units. Sums are computed in SQL as `sum(amount)::text`, then `BigInt(text)`. Never `Number`. Totals are **per currency** (DECISIONS A1). Bar lengths use **counts**, never money, so currencies never share one scale.
- **Module boundary.**
  - CRM imports Directory only via `@orbit/module-directory/service` (ESLint regex `eslint.config.mjs:10-12`).
  - The web app imports module subpaths listed in each `package.json` `exports`.
  - Module B adds `@orbit/module-directory/csv` (Q2).
- **Client/server split.**
  - Client components (`"use client"`) may import only:
    - `@orbit/core/i18n`;
    - `@orbit/core/money`;
    - `@orbit/ui`;
    - `lucide-react`;
    - `next/*`, `react`;
    - `@orbit/module-directory/csv` (after P0);
    - `@/components/**` files that do not touch the DB;
    - `import type` from anything (erased at build).
  - They never import:
    - `@orbit/core` (root; it pulls `pg`), `@orbit/db`;
    - `@orbit/module-*/service`, `/figures`, `/timeline`, `/views`;
    - `@/lib/directory.ts`, `@/lib/request-context.ts`, `@/lib/settings-guard.ts`.
  - The files in `packages/modules/directory/src/csv/` never import `../service`, `../views`, `@orbit/db` or the `@orbit/core` root. A unit test enforces this (P0).
- **UI rules (juniors: read this twice).**
  - Use `@orbit/ui` components (`Button`, `Select*`, `FormField`, `Input`, `Badge`, `EmptyState`, `Skeleton`, `Dialog*`, `DataTable`). Plain semantic HTML (`table`, `dl`, `section`, `h2`) styled with tokens is fine for server-rendered tables.
  - No other UI library.
  - Tokens only: classes like `bg-surface-1`, `border-border`, `text-text-muted`, `bg-accent`, `bg-success`, `bg-danger`, `rounded-(--radius-md)`. Never hex colours or arbitrary pixel colours.
  - Base text is 14px (`text-sm`); nothing under 12px (`text-xs`). Numbers, money and dates use `tabular-nums`.
  - Every interactive control gets `focusRing` (`@orbit/ui`). Motion only via `orbit-transition`.
  - Every input has a visible label (`FormField` or `<label htmlFor>`). Every table has a `<caption>` (it may be `sr-only`) and `<th scope="col">`.
  - Colour is never the only signal: every bar has its number in text next to it, and bars are `aria-hidden`.
  - Every visible string goes through `t()`. No string literals in JSX.
- **i18n (`packages/core/src/i18n/en.ts` is shared by three lanes).**
  - Each lane **appends only**, as one block, directly **after its anchor line**, so git merges cleanly.
  - Never edit, reorder or delete existing keys.

  | Lane | Anchor line (insert after it) | Keys |
  |---|---|---|
  | A (Hinan) | `  "home.figures.openDeals": "Open deals",` | `nav.crmOverview`, `crm.dashboard.*` (Task A2) |
  | B1 (Ashiq) | `  "directory.newPerson": "New person",` | `directory.import.*`, `directory.export.*` (Task B1-4) |
  | B2 (orchestrator) | `  "activity.currency.updated": "{actor} changed enabled currencies",` | `activity.company.exported`, `activity.person.exported` (Task B2-2) |

  `MessageKey` is `keyof typeof en`, so a missing key is a **type error**: run typecheck.
- **Shared files.**
  - Only the orchestrator edits root `package.json`, `pnpm-lock.yaml`, `apps/web/package.json`, `packages/modules/*/package.json`, `next.config.ts`, the tracking docs and `docs/**`.
  - A junior who needs a dependency asks in the issue.
- **Branches.**
  - `feature/crm-dashboard` (Hinan), `feature/directory-csv-lib` (Ashiq, tasks B1-1..B1-3), `feature/directory-import-wizard` (Ashiq, B1-4), `feature/directory-import-server` (orchestrator).
  - Each lane opens a PR to `develop` using the repo template (`Closes #<issue>`, checklist, "AI assistance").
- **Gates.**
  - Lint, typecheck and the lane's tests are green before review. New pages pass `expectNoSeriousA11yViolations` (`apps/web/e2e/helpers/a11y.ts`).
  - Reviewers: A1 and B2-1 get `security-reviewer` (scope in aggregates; bulk writes, dedupe oracle, export). The others get `reviewer`.

## Review Focus

1. **Scope leaks in aggregates (A1).**
   - A Member with `own` scope sees only their deals in every widget: stage counts and totals, won/lost months, owner rows (only their own), and the activity count.
   - The audit rows of another member's deal never count.
   - Archived deals are excluded from byStage, wonLost and byOwner.
2. **Money (A1, A2).**
   - USD and EUR in one stage are two totals, never one sum.
   - `3 × 999999999999999` sums exactly to `2999999999999997n`.
   - Bars scale by count only.
3. **Time buckets (A1).** Months and weeks are in the **tenant time zone** (`tenants.time_zone`), use the database clock, and fill empty buckets with zero. Order is oldest → newest.
4. **Import trust boundary (B2-1).**
   - The server re-validates every row with the same zod schema (`importCompaniesInput` / `importPeopleInput`). Client-side validation is UX only.
   - More than 1,000 rows, an invalid row, or an unknown key raises `ValidationError`, and the chunk writes **nothing** (one transaction).
   - Owner is always the caller.
   - Required custom fields are still enforced (`resolveCustomFields` is called once per chunk).
5. **Dedupe without an existence oracle (B2-1).** A domain or email that belongs only to a record the caller cannot read is **not** reported as a duplicate. `companyDomain` links only to a readable, active company; otherwise the row is reported as "unlinked".
6. **CSV injection and parsing (B1-1, B1-3).**
   - Every exported cell that starts with `=` `+` `-` `@`, tab or CR gets a leading `'`. This includes multi-line values. Papaparse's built-in regex `/^[=+\-@\t\r].*$/` misses them, because `.` does not match `\n`: `node_modules/papaparse/papaparse.js:299`, checked in 5.7.2.
   - Import parses with `header: false` (arrays), so a header such as `__proto__` or `constructor` never becomes an object key.
7. **Caps.**
   - File > 5 MB, > 10,000 data rows or > 50 columns is refused before any upload.
   - Each server call is ≤ 1,000 rows and ≤ 800 KB. Next's default server-action body limit is 1 MB (`apps/web/node_modules/next/dist/docs/app/api-reference/config/next-config-js/serverActions.md:67-71`), and `next.config.ts` sets none.
   - Export stops at 10,000 rows and says so.

## Dependency graph

```
Prereqs: Hinan's #37 merged · Q1, Q2, Q5 answered (Module B only)
Wave 1   A1 dashboard query [Hinan]        P0 csv package + contract [orchestrator]
Wave 2   A2 /crm page + widgets [Hinan]    B1-1 parse + mapping [Ashiq]     B2-1 import/export mutations [orch]
Wave 3   A3 e2e [Hinan]                    B1-2 rows/dedupe/chunk [Ashiq]
Wave 4                                     B1-3 export formatting [Ashiq]   (B2-2 may start: uses B1-2/B1-3)
Wave 5                                     B1-4 wizard UI + i18n [Ashiq]    B2-2 web page, actions, export route [orch]
Wave 6                                     B2-3 e2e import/export [orch]
```

File scopes are disjoint inside each wave. `en.ts` is appended by A2, B1-4 and B2-2 at different anchors. No migration in any task.

---

# Module A: CRM dashboard widgets (owner: Hinan)

## Task A1: `getCrmDashboard` query — PR #83 (merged, Hinan)

**Lane A · engineer · security-reviewer**

**Files:**
- Create: `packages/modules/crm/src/dashboard.ts`
- Modify: `packages/modules/crm/src/internal.ts`: move `dealReadFilter` (and `visibleDeals`) here from `board.ts`, unchanged, as exports.
- Modify: `packages/modules/crm/src/board.ts`: delete the two local consts and import them from `./internal`. No behaviour change: `board.int.test.ts` stays green, untouched.
- Modify: `packages/modules/crm/src/service.ts`: add `export * from "./dashboard";`.
- Test: `packages/modules/crm/test/dashboard.int.test.ts`, `packages/modules/crm/test/dashboard-fill.test.ts` (unit).

**Interfaces produced:**
```ts
// packages/modules/crm/src/dashboard.ts
import type { MoneyTotal } from "./board";
import type { StageKind } from "./pipelines-read";

export const DASHBOARD_MONTHS = 6;
export const DASHBOARD_WEEKS = 8;

export type StageSlice = { stageId: string; name: string; kind: StageKind; count: number; totals: MoneyTotal[] };
export type MonthSlice = { month: string /* "YYYY-MM" */; won: number; lost: number; wonTotals: MoneyTotal[] };
export type OwnerSlice = { ownerId: string; count: number; totals: MoneyTotal[] };
export type WeekSlice = { weekStart: string /* "YYYY-MM-DD", Monday */; count: number };
export type CrmDashboard = {
  pipeline: { id: string; name: string };
  pipelines: { id: string; name: string }[];
  byStage: StageSlice[];   // active stages in position order, zero rows included
  wonLost: MonthSlice[];   // exactly DASHBOARD_MONTHS entries, oldest first
  byOwner: OwnerSlice[];   // open deals; count desc, then ownerId asc
  activity: { total: number; weeks: WeekSlice[] }; // exactly DASHBOARD_WEEKS entries, oldest first
};

/** Pure: the n month keys ending at `current` ("2026-12", 3) -> ["2026-10","2026-11","2026-12"]. */
export function monthKeys(current: string, n: number): string[];
/** Pure: the n Monday dates ending at `currentMonday` ("2026-12-21", 2) -> ["2026-12-14","2026-12-21"]. */
export function weekKeys(currentMonday: string, n: number): string[];

export const getCrmDashboard: (ctx: RequestContext, input: { pipelineId?: string }) => Promise<CrmDashboard>;
// defineQuery({ name: "crm.dashboard.get", permission: "crm.deal.read", input: z.object({ pipelineId: z.uuid().optional() }) })
```

**Query rules.** All of these run in the one `defineQuery` transaction.
1. Choose the pipeline exactly as `getBoard` does (`board.ts:43-52`): call `ensureDefaultPipeline`, then pick the requested pipeline, else the default, else the first active one. An unknown, archived or other-tenant id raises `NotFoundError("pipeline")`.
2. `where = and(eq(deals.pipelineId, p.id), visibleDeals(ctx, scope))`. The `owner` filter is not offered on this page.
3. Time zone: `select time_zone from tenants where id = ctx.tenantId` (`tenants.timeZone`, `packages/db/src/schema/tenancy.ts:11`). Clock: one statement `select to_char(date_trunc('month', now() at time zone $tz), 'YYYY-MM') as month, to_char(date_trunc('week', now() at time zone $tz), 'YYYY-MM-DD') as week`. That is the database clock, as in `figures.ts`.
4. **byStage:** `select stage_id, currency, count(*)::int, sum(amount)::text from deals where <where> and archived_at is null group by stage_id, currency order by currency`. Join it in JS onto `loadStages(tx, p.id)`. Stages with no deals get `count: 0, totals: []`.
5. **wonLost:** `select to_char(date_trunc('month', closed_at at time zone $tz), 'YYYY-MM') m, status, currency, count(*)::int, sum(amount)::text from deals where <where> and archived_at is null and status in ('won','lost') and closed_at >= (date_trunc('month', now() at time zone $tz) - interval '5 months') at time zone $tz group by 1,2,3`. Fill in JS over `monthKeys(month, 6)`. `wonTotals` comes only from `won` rows and is sorted by currency.
6. **byOwner:** `... where <where> and archived_at is null and status = 'open' group by owner_id, currency`. Group in JS. Sort by count desc, then ownerId asc.
7. **activity:** `select to_char(date_trunc('week', a.created_at at time zone $tz), 'YYYY-MM-DD') w, count(*)::int from audit_log a join deals d on d.id = a.entity_id where a.entity_type = 'deal' and <where on d> and a.created_at >= (date_trunc('week', now() at time zone $tz) - interval '7 weeks') at time zone $tz group by 1`.
   - Archived deals **are** included: archiving is activity.
   - Fill over `weekKeys(week, 8)`. `total` is the sum.
   - Uses `audit_log_tenant_entity_created_idx` (0016).
   - Use drizzle `sql` templates with `${deals.x}` column references (as `board.ts`), never string concatenation. Pass `$tz` as a bound parameter.

- [x] **Step 1: Write the failing tests.**

  `dashboard-fill.test.ts` (unit):
  - `monthKeys("2026-12", 6)` equals `["2026-07","2026-08","2026-09","2026-10","2026-11","2026-12"]`.
  - `monthKeys("2027-02", 3)` equals `["2026-12","2027-01","2027-02"]` (year wrap).
  - `weekKeys("2026-12-21", 3)` equals `["2026-12-07","2026-12-14","2026-12-21"]`.
  - `weekKeys("2027-01-04", 2)` equals `["2026-12-28","2027-01-04"]`.

  `dashboard.int.test.ts`: copy `insertDeals` / `freshTenant` from `board.int.test.ts`. Set `closed_at` / `status` and `created_at` of `audit_log` with raw SQL through `asTenant` (`test/helpers.ts`).
  1. `byStage lists every active stage in order with per-currency totals`: Lead has USD 100 + USD 250 + EUR 40, so Lead is `count 3, totals [{EUR,40n},{USD,350n}]`. Qualified is `count 0, totals []`. There are 6 entries.
  2. `big amounts sum exactly`: 3 × `999999999999999n` in Lead gives `2999999999999997n`.
  3. `archived deals are excluded from byStage, wonLost and byOwner`.
  4. `wonLost has 6 months oldest first with zeros`: a won deal closed now is in the last month (`won 1`). A lost deal closed 2 months ago is in index 3 (`lost 1`). A won deal closed 7 months ago appears nowhere. Every other month is `{won:0,lost:0,wonTotals:[]}`.
  5. `wonLost buckets in the tenant time zone`: set the tenant `time_zone = 'Pacific/Auckland'`. A deal with `closed_at = <first day of the current UTC month> - interval '2 hours'` counts in the **current** month (local time is already the next day).
  6. `byOwner counts open deals per owner, sorted by count`: u1 has 2 open, u2 has 1 open + 1 won, giving `[{ownerId:u1,count:2}, {ownerId:u2,count:1}]`.
  7. `member own scope sees only own deals in all four widgets`: m1 (own) sees only m1's deals. byOwner has only m1. `activity.total` counts only audit rows of m1's deals (Review Focus 1).
  8. `activity counts deal audit rows per week, excludes other pipelines and other entity types`: insert audit rows (`entity_type 'deal'`, this week ×2, 3 weeks ago ×1; `entity_type 'company'` ×5; a deal in pipeline 2 ×1). The result is `total 3`, last week 2, index 4 equals 1.
  9. `grants [] raise ForbiddenError`. `viewer can read`.
  10. `other-tenant pipelineId raises NotFoundError`.
  11. `fresh tenant: default pipeline, 6 zero stages, 6 zero months, empty byOwner, total 0`.
- [x] **Step 2: Run** `pnpm vitest run --project unit packages/modules/crm/test/dashboard-fill` and `pnpm vitest run --project int packages/modules/crm/test/dashboard`. Expected: FAIL.
- [x] **Step 3: Implement** `dashboard.ts`, move `dealReadFilter`, and add the re-export.
- [x] **Step 4: Run** the two commands, then `pnpm vitest run --project int packages/modules/crm` (board stays green), then `pnpm lint && pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Commit** `feat(crm): dashboard query (stage, won/lost, owner, activity) per currency and scope`. Open the PR and request **security review**.

**Definition of done (A1):**
- [x] All 4 unit and 11 int tests pass.
- [x] `board.int.test.ts` passes unchanged.
- [x] `grep -n "Number(" packages/modules/crm/src/dashboard.ts` finds nothing applied to money.
- [x] Every statement includes `visibleDeals(ctx, scope)`.
- [x] Lint and typecheck are green.

---

## Task A2: `/crm` Overview page, widgets, nav item, i18n keys

**Lane A · engineer · reviewer · after A1**

**Files:**
- Create: `apps/web/src/app/(app)/crm/page.tsx` (server component)
- Create: `apps/web/src/app/(app)/crm/loading.tsx`: 4 `Skeleton` cards in the same grid.
- Create: `apps/web/src/components/crm/dashboard-format.ts` + `dashboard-format.test.ts` (pure)
- Create: `apps/web/src/components/crm/bar-cell.tsx` (server-safe, no `"use client"`) + `bar-cell.test.tsx`
- Create: `apps/web/src/components/crm/pipeline-picker.tsx` (`"use client"`)
- Modify: `apps/web/src/components/shell/nav-registry.ts` + `nav-registry.test.ts`
- Modify: `packages/core/src/i18n/en.ts` (append the block below at the Lane A anchor)

**Interfaces:**
```ts
// dashboard-format.ts
/** 0 when max is 0; otherwise round(value / max * 100), at least 2 when value > 0 (a visible sliver). */
export function barPercent(value: number, max: number): number;
/** "2026-12" -> "Dec 2026" (Intl "en", month short, year numeric, timeZone "UTC"). */
export function monthLabel(month: string): string;
/** "2026-12-21" -> "21 Dec" (Intl "en-GB", day numeric, month short, timeZone "UTC"). */
export function weekLabel(monday: string): string;

// bar-cell.tsx
export function BarCell(props: { value: number; max: number; tone: "accent" | "success" | "danger"; label: string }): JSX.Element;
// Renders: <div class="flex items-center gap-2"><span class="w-10 text-right tabular-nums">{label}</span>
//   <div aria-hidden class="h-2 flex-1 rounded-full bg-surface-2"><div class="h-2 rounded-full bg-{tone}" style={{ width: `${pct}%` }} /></div></div>

// pipeline-picker.tsx ("use client"): @orbit/ui Select; onValueChange -> router.push(`/crm?pipeline=${id}`)
export function PipelinePicker(props: { pipelines: { id: string; name: string }[]; current: string }): JSX.Element; // render only when pipelines.length > 1
```

**Page (`crm/page.tsx`):**
1. `export const instant = false;`.
2. `const { ctx } = await guardPage("crm.deal.read")`.
3. Read `searchParams.pipeline` (a string only).
4. Load in parallel: `getCrmDashboard(ctx, { pipelineId })` and `loadMemberOptions(ctx).catch(() => [])`. On `NotFoundError` / `ValidationError` with a `pipelineId`, retry without it (copy `loadBoard` in `crm/deals/board/page.tsx:13-21`).
5. Layout: `h1` `t("crm.dashboard.title")`, the `PipelinePicker` on the right, then a `grid gap-4 lg:grid-cols-2` of four `<section aria-labelledby>` cards (`rounded-(--radius-md) border border-border bg-surface-1`). Each card has an `h2` and a `<table>` with `<caption className="sr-only">`. Under the grid, a footnote `t("crm.dashboard.perCurrency")` in `text-xs text-text-muted`.

| Card | Columns (`th scope="col"`) | Bar |
|---|---|---|
| `crm.dashboard.byStage` | Stage · Deals · Value | count, `accent`, max = largest stage count |
| `crm.dashboard.wonLost` | Month · Won · Lost · Won value | won `success`, lost `danger`, max = largest of all won/lost counts |
| `crm.dashboard.byOwner` | Owner · Deals · Value | count, `accent` |
| `crm.dashboard.activity` | Week of · Changes | count, `accent`; above the table, `<p className="text-xl font-medium tabular-nums">{t("crm.dashboard.activity.total", { count })}</p>` |

Cell rules:
- Value cells use `formatTotals(totals)` from `@/components/crm/money`, or `t("crm.dashboard.none")` when the totals are empty.
- An owner name comes from `memberNameMap(members).get(ownerId) ?? t("crm.dashboard.unknownOwner")`.
- Cards whose data is all zero show `EmptyState` with `title={t("crm.dashboard.empty")}`, `description={t("crm.dashboard.emptyBody")}`, instead of the table. byStage still shows the table, because stage names are useful.

**Nav:** in the `crm` group, insert **before** `deals`:
```ts
{ id: "crm-overview", label: "nav.crmOverview", href: "/crm", icon: LayoutDashboard, permission: "crm.deal.read" }
```
There is no `activePrefix`, so it is active on `/crm` only. `LayoutDashboard` exists in `lucide-react` 1.92.0 (`apps/web/node_modules/lucide-react/dist/lucide-react.d.ts`).

**i18n block (append after `  "home.figures.openDeals": "Open deals",`):**
```ts
  "nav.crmOverview": "Overview",
  "crm.dashboard.title": "CRM overview",
  "crm.dashboard.byStage": "Pipeline by stage",
  "crm.dashboard.byStage.caption": "Deals and value per stage in {pipeline}",
  "crm.dashboard.wonLost": "Won and lost, last 6 months",
  "crm.dashboard.wonLost.caption": "Deals won and lost per month",
  "crm.dashboard.byOwner": "Open deals by owner",
  "crm.dashboard.byOwner.caption": "Open deals and value per owner",
  "crm.dashboard.activity": "Deal activity, last 8 weeks",
  "crm.dashboard.activity.caption": "Deal changes per week",
  "crm.dashboard.activity.total": { one: "{count} change", other: "{count} changes" },
  "crm.dashboard.col.stage": "Stage",
  "crm.dashboard.col.deals": "Deals",
  "crm.dashboard.col.value": "Value",
  "crm.dashboard.col.month": "Month",
  "crm.dashboard.col.won": "Won",
  "crm.dashboard.col.lost": "Lost",
  "crm.dashboard.col.wonValue": "Won value",
  "crm.dashboard.col.owner": "Owner",
  "crm.dashboard.col.week": "Week of",
  "crm.dashboard.col.changes": "Changes",
  "crm.dashboard.none": "—",
  "crm.dashboard.unknownOwner": "Other member",
  "crm.dashboard.empty": "No deals yet",
  "crm.dashboard.emptyBody": "Create deals to see them here.",
  "crm.dashboard.perCurrency": "Values are shown per currency, without conversion.",
  "crm.dashboard.pipeline": "Pipeline",
```

- [ ] **Step 1: Write the failing tests.**
  - `dashboard-format.test.ts`:
    - `barPercent(0, 0)` is `0`; `barPercent(5, 10)` is `50`; `barPercent(1, 1000)` is `2`; `barPercent(10, 10)` is `100`.
    - `monthLabel("2026-12")` is `"Dec 2026"`; `weekLabel("2026-12-21")` is `"21 Dec"`.
  - `bar-cell.test.tsx` (`renderToStaticMarkup`):
    - the output contains `aria-hidden="true"`, `width:50%` and the label text `5`;
    - `tone="danger"` contains `bg-danger`.
  - `nav-registry.test.ts`:
    - `Overview is visible with crm.deal.read and hidden without it`;
    - `currentLink(overview, "/crm")` is `"parent"`; `currentLink(overview, "/crm/deals")` is `null`.
- [ ] **Step 2: Run** `pnpm vitest run --project unit apps/web/src/components/crm apps/web/src/components/shell`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add the i18n block first (typecheck needs it).
- [ ] **Step 4: Run** the unit tests, `pnpm --filter @orbit/web typecheck`, `pnpm lint`. Start `pnpm dev`, sign in, open `/crm` and check light and dark themes and 375px width.
- [ ] **Step 5: Commit** `feat(web): CRM overview page with pipeline, won/lost, owner and activity widgets`.

**Definition of done (A2):**
- [ ] The unit tests pass.
- [ ] `/crm` renders with real data.
- [ ] No string literal in JSX: `grep -nE ">[A-Za-z]" apps/web/src/app/(app)/crm/page.tsx` finds nothing.
- [ ] No `"use client"` in `page.tsx` or `bar-cell.tsx`.
- [ ] The page has 4 `h2`, 4 `caption` and no hex colours.
- [ ] The sidebar shows CRM → Overview, Deals.

---

## Task A3: e2e `crm-dashboard.spec.ts` + axe

**Lane A · engineer · reviewer · after A2 (and after PR #71 crm-deals e2e is merged, to reuse its deal helpers)**

**Files:** Create `apps/web/e2e/crm-dashboard.spec.ts`.

Test `crm overview: widgets reflect real deals, a11y`:
1. `signUpAndLogIn(page, "CrmDash")` (`e2e/helpers/auth.ts`).
2. Create 2 deals with the New deal dialog on `/crm/deals`: "Alpha deal" amount 100, "Beta deal" amount 250. Copy the steps from `crm-deals.spec.ts` (PR #71).
3. Open "Beta deal" and click **Mark won**.
4. Click the sidebar link "Overview". Expect `/crm` and heading level 1 "CRM overview".
5. `page.getByRole("table", { name: /Deals and value per stage/ })`: the row "Lead" contains `1`; the row "Won" contains `1`.
6. `getByRole("table", { name: "Deals won and lost per month" })`: the last row's Won cell is `1`.
7. `getByRole("table", { name: "Open deals and value per owner" })`: one row with the signed-up user's name and `1`.
8. The text `/\d+ changes/` is visible, with a number ≥ 3 (2 created + 1 won).
9. `await expectNoSeriousA11yViolations(page)`.

- [ ] **Step 1:** Write the spec. **Step 2:** `pnpm e2e -- crm-dashboard` (Docker services up, `pnpm db:migrate`). Expected: PASS.
- [ ] **Step 3: Commit** `test(e2e): CRM overview widgets and axe`.

**Definition of done (A3):** the spec passes locally and in CI; axe reports no serious or critical violations.

---

# Module B: CSV import and export (Directory companies and people)

## Task P0: Package setup and the B1/B2 contract (orchestrator, before B1 and B2 start) — PR #80 (merged)

**Lane: orchestrator · after Q1/Q2 answers**

**Files:**
- Modify: `packages/modules/directory/package.json`: add `"./csv": "./src/csv/index.ts"` to `exports`, `"papaparse": "^5.7.2"` to `dependencies`, `"@types/papaparse": "^5.5.3"` to `devDependencies`. Run `pnpm install`.
- Create: `packages/modules/directory/src/csv/contract.ts` (below, final)
- Create, with `export {};` placeholders: `src/csv/parse.ts`, `src/csv/mapping.ts`, `src/csv/rows.ts`, `src/csv/export-format.ts`
- Create: `src/csv/index.ts`: `export * from "./contract"; export * from "./parse"; export * from "./mapping"; export * from "./rows"; export * from "./export-format";`
- Create: `packages/modules/directory/test/csv-client-safe.test.ts`: reads every `src/csv/*.ts` and fails if one imports `../service`, `../views`, `../figures`, `../timeline`, `@orbit/db`, `pg` or the root `"@orbit/core"` (regex `/from\s+["'](@orbit\/db|pg|@orbit\/core|\.\.\/(service|views|figures|timeline))["']/`).

```ts
// packages/modules/directory/src/csv/contract.ts — shared by Lane B1 and Lane B2. Changes go through the orchestrator.
import { z } from "zod";
import { createCompanyInput, createPersonInput, domainSchema } from "../schemas";

export type ImportKind = "companies" | "people";

export const IMPORT_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024, // refused before reading
  maxRows: 10_000,               // data rows (header excluded); Q1 option A
  maxColumns: 50,
  chunkRows: 1_000,              // spec §9 "chunked (1k rows)"
  maxChunkBytes: 800_000,        // JSON bytes per server-action call (Next default body limit 1 MB)
  maxExportRows: 10_000,
} as const;

export const COMPANY_FIELDS = ["name", "domain", "website", "phone", "industry",
  "addressLine1", "addressLine2", "city", "region", "postalCode", "country"] as const;
export const PERSON_FIELDS = ["firstName", "lastName", "email", "phone", "jobTitle", "companyDomain"] as const;
export type CompanyField = (typeof COMPANY_FIELDS)[number];
export type PersonField = (typeof PERSON_FIELDS)[number];
export type ImportField = CompanyField | PersonField;
export const REQUIRED_FIELDS: Record<ImportKind, readonly ImportField[]> = { companies: ["name"], people: ["firstName"] };

/** One entry per CSV column index; null = "Don't import". */
export type ColumnMapping = (ImportField | null)[];

/** Header row + data rows as raw strings (no typing, no trimming). */
export type ParsedCsv = { headers: string[]; rows: string[][] };
export type ParseErrorCode = "empty" | "tooLarge" | "tooManyRows" | "tooManyColumns" | "malformed";
export type ParseOutcome = { ok: true; csv: ParsedCsv } | { ok: false; code: ParseErrorCode; row?: number };

/** One mapped data row. `row` = 1-based line in the file (header = 1, first data row = 2). Blank cells omitted. */
export type RawImportRow = { row: number; values: Partial<Record<ImportField, string>> };

const rowNo = z.number().int().min(2).max(IMPORT_LIMITS.maxRows + 1);
export const importCompanyRow = createCompanyInput.omit({ customFields: true }).extend({ row: rowNo });
export const importPersonRow = createPersonInput
  .omit({ customFields: true, companyId: true })
  .extend({ row: rowNo, companyDomain: domainSchema.optional() });
export type ImportCompanyRow = z.output<typeof importCompanyRow>;
export type ImportPersonRow = z.output<typeof importPersonRow>;
export type ImportRow = ImportCompanyRow | ImportPersonRow;

export const importCompaniesInput = z.object({ rows: z.array(importCompanyRow).min(1).max(IMPORT_LIMITS.chunkRows) });
export const importPeopleInput = z.object({ rows: z.array(importPersonRow).min(1).max(IMPORT_LIMITS.chunkRows) });

export type RowIssue = { row: number; field: ImportField; code: "required" | "invalid" };

/** What the server returns per chunk. Row numbers refer to `row` of the sent rows. */
export type ImportChunkResult = { created: number; duplicateRows: number[]; unlinkedRows: number[] };

/** Export input shapes (B2 maps service rows to these; B1 formats them). */
export type ExportCompany = {
  name: string; domain: string | null; website: string | null; phone: string | null; industry: string | null;
  address: { line1?: string; line2?: string; city?: string; region?: string; postalCode?: string; country?: string } | null;
  ownerName: string | null; createdAt: Date;
};
export type ExportPerson = {
  firstName: string; lastName: string | null; email: string | null; phone: string | null; jobTitle: string | null;
  companyName: string | null; ownerName: string | null; createdAt: Date;
};
```

- [x] Write `csv-client-safe.test.ts`. It passes on the placeholders.
- [x] Run `pnpm --filter @orbit/module-directory typecheck && pnpm vitest run --project unit packages/modules/directory`. Expected: PASS.
- [x] Commit `chore(directory): csv subpath, papaparse, import/export contract`. Merge to `develop` before dispatching B1 and B2.

**Definition of done (P0):** `@orbit/module-directory/csv` resolves from `apps/web`; the contract compiles; the guard test is green.

---

## Lane B1 (owner: Ashiq). Rules for this lane

- **No Docker, no database, no `next dev`, no `pnpm build`, no e2e.** Your commands are only:
  - `pnpm vitest run --project unit <path>`;
  - `pnpm --filter @orbit/module-directory typecheck`;
  - `pnpm --filter @orbit/web typecheck`;
  - `pnpm lint`.

  The orchestrator checks the screens visually in B2-2.
- Do not edit `contract.ts`, any `package.json`, `service.ts` or `schemas.ts`. If the contract is wrong, ask in the issue.
- Tests go in `packages/modules/directory/test/csv-*.test.ts` and import from `../src/csv/<file>`.
- Do not use `normalizeEmail` / `normalizeDomain` from PR #41. Import rows must match **how Directory stores values**, so validation uses `importCompanyRow` / `importPersonRow`. Those are built on Directory's `emailSchema` / `domainSchema`: `"https://www.Acme.com/x"` becomes `"acme.com"`, and emails are trimmed and lowercased. When #25 switches Directory to the core helpers, import follows automatically.

## Task B1-1: CSV parse wrapper + column mapping with auto-suggest — PR #96 (merged)

**Files:** `packages/modules/directory/src/csv/parse.ts`, `src/csv/mapping.ts`; tests `test/csv-parse.test.ts`, `test/csv-mapping.test.ts`.

**Interfaces:**
```ts
// parse.ts
import Papa from "papaparse";
/** Pure. Strips a leading "\uFEFF". Papa.parse<string[]>(text, { header: false, skipEmptyLines: "greedy",
 *  preview: IMPORT_LIMITS.maxRows + 2 }). Errors: no non-blank row -> "empty"; header only -> "empty";
 *  data rows > maxRows -> "tooManyRows"; header length > maxColumns -> "tooManyColumns";
 *  first error of type "Quotes" -> "malformed" with row = error.row + 1.
 *  ("FieldMismatch" errors are ignored: short rows are padded with "" and long rows are cut to header length.)
 *  Blank headers become "Column N" (1-based). */
export function parseCsvText(text: string): ParseOutcome;
/** Browser helper: size check first (file.size > maxFileBytes -> "tooLarge", no read), then await file.text(). */
export async function parseCsvFile(file: Blob): Promise<ParseOutcome>;

// mapping.ts
/** Lowercase, strip everything except a-z and 0-9: "E-mail Address" -> "emailaddress". */
export function normalizeHeader(h: string): string;
export const SYNONYMS: Record<ImportKind, Partial<Record<ImportField, readonly string[]>>>;
/** First matching column wins; a field is never suggested twice; unknown headers -> null. */
export function suggestMapping(kind: ImportKind, headers: string[]): ColumnMapping;
/** Fields that are required but unmapped, and fields mapped more than once. */
export function mappingProblems(kind: ImportKind, mapping: ColumnMapping): { missing: ImportField[]; duplicated: ImportField[] };
```

`SYNONYMS` (normalized values; copy exactly):
- `companies`:
  - `name`: `name`, `company`, `companyname`, `account`, `accountname`, `organization`, `organisation`
  - `domain`: `domain`, `companydomain`, `emaildomain`
  - `website`: `website`, `url`, `web`, `site`, `homepage`
  - `phone`: `phone`, `phonenumber`, `telephone`, `tel`
  - `industry`: `industry`, `sector`
  - `addressLine1`: `addressline1`, `address`, `address1`, `street`, `street1`
  - `addressLine2`: `addressline2`, `address2`, `street2`
  - `city`: `city`, `town`
  - `region`: `region`, `stateregion`, `state`, `province`, `county`
  - `postalCode`: `postalcode`, `postcode`, `zip`, `zipcode`
  - `country`: `country`, `countrycode`
- `people`:
  - `firstName`: `firstname`, `first`, `givenname`, `forename`
  - `lastName`: `lastname`, `last`, `surname`, `familyname`
  - `email`: `email`, `emailaddress`, `mail`, `workemail`
  - `phone`: `phone`, `phonenumber`, `mobile`, `telephone`, `tel`
  - `jobTitle`: `jobtitle`, `title`, `position`, `role`
  - `companyDomain`: `companydomain`, `domain`, `companywebsite`, `website`

- [x] **Step 1: Write the failing tests.**
  - `csv-parse.test.ts`:
    1. `parses quoted commas, doubled quotes and embedded newlines`: input `'Name,Note\r\n"Acme, Ltd","say ""hi""\nthere"\r\n'` gives headers `["Name","Note"]` and rows `[["Acme, Ltd",'say "hi"\nthere']]`.
    2. `strips BOM`: `"\uFEFFName\nA"` gives headers `["Name"]`.
    3. `detects semicolons`: `"Name;Domain\nA;a.com"` gives `[["A","a.com"]]`.
    4. `skips blank lines`: `"Name\n\n  \nA\n"` gives 1 row.
    5. `empty`: `""`, `"\n\n"` and `"Name\n"` all give `{ ok:false, code:"empty" }`.
    6. `tooManyRows`: a header plus 10,001 rows gives `"tooManyRows"`; 10,000 rows give `ok`.
    7. `tooManyColumns`: 51 headers give `"tooManyColumns"`.
    8. `malformed`: `'Name\n"unterminated'` gives `{ ok:false, code:"malformed", row: 2 }`.
    9. `pads short rows and cuts long rows`: `"A,B\n1\n1,2,3"` gives `[["1",""],["1","2"]]`.
    10. `blank header becomes Column N`: `"Name,,City\n..."` gives headers `["Name","Column 2","City"]`.
    11. `__proto__ header stays a plain string`: `"__proto__,Name\nx,y"` gives headers `["__proto__","Name"]`, and `({}).polluted` stays undefined.
    12. `parseCsvFile refuses > 5 MB without reading`: `new Blob([new Uint8Array(5*1024*1024+1)])` gives `"tooLarge"`.
  - `csv-mapping.test.ts`:
    1. `normalizeHeader("E-mail Address")` is `"emailaddress"`.
    2. `suggests company fields from export headers`: `["Name","Domain","Website","Phone","Industry","Address line 1","Address line 2","City","State / region","Postal code","Country","Owner","Created"]` gives `[...COMPANY_FIELDS, null, null]`. This is the round-trip with B1-3.
    3. `suggests people fields`: `["First Name","Surname","E-mail","Job Title","Company Domain"]` gives `["firstName","lastName","email","jobTitle","companyDomain"]`.
    4. `never suggests a field twice`: `["Email","Work email"]` gives `["email", null]`.
    5. `unknown headers are null`: `["Favourite colour"]` gives `[null]`.
    6. `mappingProblems` reports `missing:["name"]` for `[null]`, `duplicated:["domain"]` for `["name","domain","domain"]`, and both empty for a valid mapping.
- [x] **Step 2: Run** `pnpm vitest run --project unit packages/modules/directory/test/csv-parse packages/modules/directory/test/csv-mapping`. Expected: FAIL.
- [x] **Step 3: Implement.** Use `Papa.parse<string[]>(text, {...})`, which returns `ParseResult<string[]>` with `data`, `errors`, `meta` (`@types/papaparse` `index.d.ts`; options in https://www.papaparse.com/docs).
- [x] **Step 4: Run** the tests, `pnpm --filter @orbit/module-directory typecheck`, `pnpm lint`. Expected: PASS.
- [x] **Step 5: Commit** `feat(directory): CSV parse wrapper and column mapping with auto-suggest`.

**Definition of done (B1-1):**
- [x] All 18 tests pass.
- [x] `csv-client-safe.test.ts` still passes.
- [x] No `any` in your files.
- [x] Neither file imports anything except `papaparse`, `./contract` and `zod`.

## Task B1-2: Row building, validation, in-file dedupe, chunking — PR #109 (merged)

**Files:** `packages/modules/directory/src/csv/rows.ts`; test `test/csv-rows.test.ts`.

**Interfaces:**
```ts
/** Applies the mapping. Values are trimmed; blank cells are omitted. row = data index + 2. */
export function toRawRows(csv: ParsedCsv, mapping: ColumnMapping): RawImportRow[];
/** Builds the input object (address* fields -> address: { line1, line2, city, region, postalCode, country } only when one is present)
 *  and safeParses it with importCompanyRow / importPersonRow. Issues: one per failing field, path mapped back to the ImportField
 *  (["address","line1"] -> "addressLine1"); code "required" when the field is required and missing, else "invalid". */
export function validateRows(kind: "companies", raw: RawImportRow[]): { valid: ImportCompanyRow[]; issues: RowIssue[] };
export function validateRows(kind: "people", raw: RawImportRow[]): { valid: ImportPersonRow[]; issues: RowIssue[] };
/** Dedupe key: companies -> domain, people -> email (already normalized by the schema); null when absent. */
export function dedupeKey(kind: ImportKind, row: ImportRow): string | null;
/** Keeps the first row per key; rows with a null key are always kept. */
export function dropInFileDuplicates<T extends ImportRow>(kind: ImportKind, rows: T[]): { unique: T[]; duplicateRows: number[] };
/** Splits into chunks of <= chunkRows rows and <= maxChunkBytes UTF-8 bytes of JSON.stringify(chunk). Order kept. */
export function chunkRows<T>(rows: T[], limits?: { rows: number; bytes: number }): T[][];
```

- [x] **Step 1: Write the failing tests** (`csv-rows.test.ts`):
  1. `toRawRows trims and omits blanks`: header `["Name","Domain"]`, row `["  Acme ", ""]`, mapping `["name","domain"]` gives `[{ row: 2, values: { name: "Acme" } }]`.
  2. `ignored columns are not copied`: a `null` mapping drops the column.
  3. `validateRows companies normalizes domain and builds address`: `{ name:"Acme", domain:"https://www.Acme.com/x", city:"Leeds", country:"gb" }` gives `domain "acme.com"`, `address { city:"Leeds", country:"GB" }`.
  4. `missing required name is "required"`: `{ domain:"a.com" }` at row 5 gives `issues [{ row:5, field:"name", code:"required" }]`, and `valid` is empty.
  5. `bad email is "invalid" on email`: people `{ firstName:"Ann", email:"nope" }` gives `{ field:"email", code:"invalid" }`.
  6. `address issue maps back`: `country:"Germany"` gives `field "country"`.
  7. `people email is lowercased`: `" Ann@X.COM "` gives `"ann@x.com"`.
  8. `dropInFileDuplicates keeps the first`: companies with domains `a.com` (row 2), `b.com` (3), `a.com` (4) and no domain (5) give unique rows `[2,3,5]` and `duplicateRows [4]`.
  9. `people dedupe by email`: `ann@x.com` twice gives one duplicate.
  10. `chunkRows by count`: 2,500 small rows give chunk sizes `[1000,1000,500]`.
  11. `chunkRows by bytes`: 10 rows of ~200 KB JSON each with `bytes: 800_000` give every chunk ≤ 800,000 bytes (`new TextEncoder().encode(JSON.stringify(c)).length`) and the total order preserved.
  12. `a single row larger than the byte cap is its own chunk`: no infinite loop, and the server will reject it.
- [x] **Step 2: Run** `pnpm vitest run --project unit packages/modules/directory/test/csv-rows`. Expected: FAIL.
- [x] **Step 3: Implement.** Use `schema.safeParse` and read `error.issues[i].path` (zod 4).
- [x] **Step 4: Run** the tests, typecheck and lint. Expected: PASS.
- [x] **Step 5: Commit** `feat(directory): import row validation, in-file dedupe and chunking`.

**Definition of done (B1-2):** all 12 tests pass; `validateRows` uses only `importCompanyRow` / `importPersonRow` from the contract (no second schema).

## Task B1-3: CSV export formatting — PR #111 (merged)

**Files:** `packages/modules/directory/src/csv/export-format.ts`; test `test/csv-export.test.ts`.

**Interfaces:**
```ts
/** Cells starting with = + - @ TAB or CR get a leading "'" (OWASP CSV injection). Applies to multi-line values too. */
export const FORMULA_START: RegExp; // /^[=+\-@\t\r]/  (no "$" anchor: papaparse's default /^[=+\-@\t\r].*$/ misses "=a\nb")
/** RFC 4180 CSV: "\r\n" line ends, fields quoted when needed, quotes doubled, null/undefined -> "". No BOM (the route adds it). */
export function toCsv(headers: string[], rows: (string | null | undefined)[][]): string;
// Implementation: Papa.unparse({ fields: headers, data: rows }, { escapeFormulae: FORMULA_START, newline: "\r\n" })
export const COMPANY_EXPORT_HEADER_KEYS: readonly MessageKey[];
// ["directory.field.name","directory.field.domain","directory.field.website","directory.field.phone","directory.field.industry",
//  "directory.field.addressLine1","directory.field.addressLine2","directory.field.city","directory.field.region",
//  "directory.field.postalCode","directory.field.country","directory.field.owner","directory.field.created"]
export const PERSON_EXPORT_HEADER_KEYS: readonly MessageKey[];
// ["directory.field.firstName","directory.field.lastName","directory.field.email","directory.field.phone",
//  "directory.field.jobTitle","directory.field.company","directory.field.owner","directory.field.created"]
export function companyCsvRow(c: ExportCompany): (string | null)[]; // same order; createdAt -> ISO date "YYYY-MM-DD" (UTC)
export function personCsvRow(p: ExportPerson): (string | null)[];
```
(`MessageKey` comes from `@orbit/core/i18n`, a type-only import, so it is client-safe.)

- [x] **Step 1: Write the failing tests** (`csv-export.test.ts`):
  1. `plain`: `toCsv(["A","B"], [["x","y"]])` is `"A,B\r\nx,y"`.
  2. `quotes commas, quotes and newlines`: `[["a,b", 'say "hi"', "l1\nl2"]]` gives the row `"a,b","say ""hi""","l1\nl2"` (each value quoted).
  3. `null and undefined become empty`: `[[null, undefined, "z"]]` gives the row `,,z`.
  4. `formula guard`: each of `"=1+1"`, `"+44 20"`, `"-5"`, `"@SUM(A1)"`, `"\tx"`, `"\rx"` exports with a leading `'` (for example `'=1+1`).
  5. `formula guard on multi-line value`: `"=HYPERLINK(\"http://x\")\nok"` exports starting with `"'=HYPERLINK`.
  6. `safe text untouched`: `"Acme"` and `"a=b"` are exported unchanged.
  7. `companyCsvRow order and date`: the address and owner are in the right columns, and `createdAt new Date("2026-12-05T23:00:00Z")` gives `"2026-12-05"`.
  8. `round trip`: `parseCsvText(toCsv(headers, [companyCsvRow(c)]))` returns the same cells for a company whose name is `'Acme, "The" Ltd'`. The headers, rendered with `t()`, pass `suggestMapping("companies", …)` and give every field (links to B1-1 test 2).
- [x] **Step 2: Run** `pnpm vitest run --project unit packages/modules/directory/test/csv-export`. Expected: FAIL.
- [x] **Step 3: Implement.** **Step 4:** tests, typecheck and lint green. **Step 5: Commit** `feat(directory): CSV export formatting with formula-injection guard`.

**Definition of done (B1-3):** all 8 tests pass; `FORMULA_START` has no `$`.

## Task B1-4: Import wizard UI (client) + i18n keys — PR #130 (merged)

**Files (all new except en.ts):**
- `apps/web/src/components/directory/import/import-state.ts` + `import-state.test.ts` (pure reducer)
- `apps/web/src/components/directory/import/import-wizard.tsx` (`"use client"`, composes the steps, runs the chunks)
- `apps/web/src/components/directory/import/upload-step.tsx`, `map-step.tsx`, `preview-step.tsx`, `result-step.tsx` (`"use client"`)
- `apps/web/src/components/directory/import/steps.test.tsx` (`renderToStaticMarkup`)
- Modify: `packages/core/src/i18n/en.ts`: the B1 block below, at the B1 anchor.

**Allowed imports in these files:** `react`, `next/link`, `lucide-react`, `@orbit/ui`, `@orbit/core/i18n`, `@orbit/module-directory/csv`, `@/components/toaster`, `import type { ActionResult } from "@/lib/action-result"`. Nothing else.

**Interfaces (the contract with B2-2):**
```ts
// import-wizard.tsx
export type ImportWizardProps = {
  kind: ImportKind;
  /** Server action from B2-2. Receives <= 1000 validated rows; must be called sequentially. */
  importChunk: (rows: ImportRow[]) => Promise<ActionResult<ImportChunkResult>>;
  /** Where "Back to list" / "Cancel" go: "/directory/companies" or "/directory/people". */
  backHref: string;
};
export function ImportWizard(props: ImportWizardProps): JSX.Element;

// import-state.ts
export type Totals = { created: number; duplicates: number; inFileDuplicates: number; invalid: number; unlinked: number };
export type ImportState =
  | { step: "upload"; kind: ImportKind; error?: { code: ParseErrorCode; row?: number } }
  | { step: "map"; kind: ImportKind; csv: ParsedCsv; mapping: ColumnMapping }
  | { step: "preview"; kind: ImportKind; csv: ParsedCsv; mapping: ColumnMapping;
      valid: ImportRow[]; issues: RowIssue[]; inFileDuplicateRows: number[] }
  | { step: "importing"; kind: ImportKind; chunks: ImportRow[][]; done: number; totals: Totals }
  | { step: "done"; kind: ImportKind; totals: Totals; failure?: string /* toast text from ActionResult */ };
export type ImportAction =
  | { type: "parsed"; outcome: ParseOutcome }        // ok -> map with suggestMapping; !ok -> upload with error
  | { type: "setColumn"; index: number; field: ImportField | null }
  | { type: "toPreview" }                              // validateRows + dropInFileDuplicates; ignored when mappingProblems is non-empty
  | { type: "back" }                                   // preview -> map, map -> upload
  | { type: "start" }                                  // preview -> importing with chunkRows(valid unique rows)
  | { type: "chunkDone"; result: ImportChunkResult }   // adds to totals; after the last chunk -> done
  | { type: "chunkFailed"; message: string }           // -> done with failure; totals keep what was committed
  | { type: "reset" };
export const initialImportState: (kind: ImportKind) => ImportState;
export function importReducer(state: ImportState, action: ImportAction): ImportState;
```

**Screen behaviour.** One page; the step is shown as `h2`. The step counter "Step 2 of 4" is text, not only colour.

1. **Upload.**
   - Native `<input type="file" accept=".csv,text/csv">` via `@orbit/ui` `Input`, inside `FormField` with the label `directory.import.file` and the hint `directory.import.fileHint`.
   - On change, call `parseCsvFile`, then dispatch `parsed`.
   - Errors show in `FormField error` (keys `directory.import.error.<code>`).
2. **Map.**
   - A table with the columns: CSV column · Example (first non-empty value in the first 3 rows, truncated to 40 characters with CSS `truncate`) · Import as.
   - Import as is an `@orbit/ui` `Select` whose items are `__skip` ("Don't import"; Radix Select does not allow an empty value) plus every field of the kind. Labels come from `t(\`directory.field.${f}\`)`, except `companyDomain`, which uses `directory.import.field.companyDomain`.
   - Each Select has `aria-label={t("directory.import.importAs", { column: header })}`.
   - Problems are listed above the Next button in a `role="alert"` region. Next is disabled while there are problems.
3. **Preview.**
   - Three figures in a `dl`: `directory.import.ready` (valid unique count), `directory.import.withErrors`, `directory.import.inFileDuplicates`.
   - A table of the first 50 issues: Row · Field · Problem.
   - The first 10 valid rows in a plain `table` with the mapped fields as columns.
   - The **Import N rows** button is disabled when N = 0.
4. **Importing.**
   - A `role="status"` `aria-live="polite"` line `directory.import.progress` ("Imported {done} of {total} rows").
   - `@orbit/ui` has no progress component, so use a `div role="progressbar"` as Home's checklist does (`apps/web/src/app/(app)/page.tsx:112-124`).
   - Add a `beforeunload` listener while importing (`useEffect` add/remove).
   - Call `importChunk` for one chunk at a time (`for … of` with `await`, never `Promise.all`).
5. **Done.** Show the totals with plural keys and a "Back to list" `Button asChild` + `Link`. With `failure`, also show `directory.import.failedPartial` and the failure text in `role="alert"`.

**i18n block (append after `  "directory.newPerson": "New person",`):**
```ts
  "directory.import": "Import",
  "directory.import.companies.title": "Import companies",
  "directory.import.people.title": "Import people",
  "directory.import.stepOf": "Step {step} of {total}",
  "directory.import.upload": "Upload a file",
  "directory.import.file": "CSV file",
  "directory.import.fileHint": "UTF-8 CSV, up to 5 MB and 10,000 rows. The first row must be column names.",
  "directory.import.map": "Match columns",
  "directory.import.column": "CSV column",
  "directory.import.example": "Example",
  "directory.import.importAs": "Import {column} as",
  "directory.import.skip": "Don't import",
  "directory.import.field.companyDomain": "Company domain",
  "directory.import.missing": "Choose a column for: {fields}",
  "directory.import.duplicated": "Each field can be used once: {fields}",
  "directory.import.preview": "Check and import",
  "directory.import.ready": "Ready to import",
  "directory.import.withErrors": "Rows with errors (skipped)",
  "directory.import.inFileDuplicates": "Repeated in this file (skipped)",
  "directory.import.issues": "Problems",
  "directory.import.issue.row": "Row",
  "directory.import.issue.field": "Field",
  "directory.import.issue.problem": "Problem",
  "directory.import.issue.required": "Required",
  "directory.import.issue.invalid": "Not valid",
  "directory.import.sample": "First rows",
  "directory.import.start": { one: "Import {count} row", other: "Import {count} rows" },
  "directory.import.progress": "Imported {done} of {total} rows",
  "directory.import.progressLabel": "Import progress",
  "directory.import.done": "Import finished",
  "directory.import.created": { one: "{count} record created", other: "{count} records created" },
  "directory.import.duplicates": { one: "{count} already existed (skipped)", other: "{count} already existed (skipped)" },
  "directory.import.unlinked": { one: "{count} person not linked: company domain not found", other: "{count} people not linked: company domain not found" },
  "directory.import.failedPartial": "The import stopped. Rows before this point were saved.",
  "directory.import.back": "Back",
  "directory.import.next": "Next",
  "directory.import.backToList": "Back to list",
  "directory.import.leaveWarning": "Import in progress. Leave anyway?",
  "directory.import.error.empty": "The file has no data rows.",
  "directory.import.error.tooLarge": "The file is larger than 5 MB.",
  "directory.import.error.tooManyRows": "The file has more than 10,000 rows. Split it and import each part.",
  "directory.import.error.tooManyColumns": "The file has more than 50 columns.",
  "directory.import.error.malformed": "The file could not be read near row {row}. Check for a missing quote.",
  "directory.export": "Export",
  "directory.export.truncated": "Only the first 10,000 rows were exported.",
```

- [x] **Step 1: Write the failing tests.**
  - `import-state.test.ts`:
    1. `parsed ok -> map with suggested mapping`.
    2. `parsed !ok -> upload with error code`.
    3. `setColumn changes one index`.
    4. `toPreview is ignored while name is unmapped`.
    5. `toPreview splits valid / issues / in-file duplicates`: 4 rows, 1 invalid, 1 duplicate, giving `valid.length 2`.
    6. `start chunks 2500 valid rows into 3 chunks`.
    7. `chunkDone x3 -> done with summed totals`: `{created, duplicates}` are summed; `invalid` and `inFileDuplicates` are carried from the preview.
    8. `chunkFailed after 1 chunk -> done with failure and created from chunk 1 only`.
    9. `back from preview keeps the mapping`.
    10. `reset -> upload`.
  - `steps.test.tsx`:
    - the map step renders one Select label per CSV column (`Import Email as`);
    - the preview step shows "Ready to import" and the issue table caption;
    - the result step with failure contains `role="alert"`;
    - no step contains the substring `undefined`.
- [x] **Step 2: Run** `pnpm vitest run --project unit apps/web/src/components/directory/import`. Expected: FAIL.
- [x] **Step 3: Implement.** Add the i18n block first.
- [x] **Step 4: Run** the tests, `pnpm --filter @orbit/web typecheck`, `pnpm lint`. Expected: PASS.
- [x] **Step 5: Commit** `feat(web): Directory CSV import wizard (upload, map, preview, import)`.

**Definition of done (B1-4):**
- [x] All tests pass.
- [x] `grep -rn "@orbit/db\|module-directory/service\|@/lib/directory\|from \"@orbit/core\"" apps/web/src/components/directory/import` finds nothing.
- [x] Every Select and input has a label.
- [x] No string literal in JSX.
- [x] The en.ts diff is one block at the B1 anchor.

---

## Lane B2 (owner: orchestrator)

## Task B2-1: Import and export-audit mutations in the Directory service — PR #81 (merged)

**Lane B2 · engineer (opus) · security-reviewer · after P0 (uses B1-2 `dropInFileDuplicates` / `dedupeKey` once merged; until then, inline a 5-line equivalent and replace it at merge)**

**Files:**
- Modify: `packages/modules/directory/src/service.ts`: new section `// ---------- import / export ----------`. It lives here so it can reuse the file-private `resolveCustomFields`, `actor` and `visible`.
- Test: `packages/modules/directory/test/import.int.test.ts`

**Interfaces:**
```ts
export const importCompanies: (ctx, input: z.input<typeof importCompaniesInput>) => Promise<ImportChunkResult>; // directory.company.create
export const importPeople:    (ctx, input: z.input<typeof importPeopleInput>)    => Promise<ImportChunkResult>; // directory.person.create
export const recordCompanyExport: (ctx, input: { count: number; view: CompanyViewQuery }) => Promise<void>; // directory.company.read
export const recordPersonExport:  (ctx, input: { count: number; view: PersonViewQuery })  => Promise<void>; // directory.person.read
```

**Rules for one chunk (one transaction, all-or-nothing):**
1. zod validates the input (`importCompaniesInput` from `./csv/contract`). Any invalid row raises `ValidationError`.
2. Call `resolveCustomFields(tx, kind, {})` once. When the tenant has a required custom field, this raises `ValidationError` on `customFields` (Review Focus 4). Use its result as every row's `customFields`.
3. Run `dropInFileDuplicates`.
4. Database dedupe within **read scope** (Q6):
   - companies: `select domain from companies where domain = any($keys) and <visible(ctx, can(grants,"directory.company.read"), companies.ownerId)>`;
   - people: `lower(email) = any($keys)`, which matches `people_tenant_email_idx`.
   - No read grant means no matches.
5. People `companyDomain`: one query `select id, domain from companies where domain = any($domains) and archived_at is null and <company read visible> order by created_at, id`. The first id per domain wins. No match puts the row in `unlinkedRows` with `companyId: null`.
6. One multi-row `insert … returning`, with `ownerId = actor(ctx)` and `tenantId = ctx.tenantId`.
7. Per created row: `audit({ action: "company.created" | "person.created", entityType, entityId, after: row })` and `emit(DIRECTORY_*_CREATED, { tenantId, companyId | personId })`. These are the same records as a manual create, so timelines read "created this record".
8. Return `{ created, duplicateRows (in-file + database, sorted), unlinkedRows }`.

`recordCompanyExport` / `recordPersonExport` write only `audit({ action: "company.exported" | "person.exported", entityType: "tenant", entityId: ctx.tenantId, after: { count, view } })`.

- [x] **Step 1: Write the failing tests** (`import.int.test.ts`; copy the setup from `test/directory.int.test.ts`):
  1. `importCompanies creates rows owned by the caller with one audit row and one outbox event each` (3 rows).
  2. `domain already on a readable company is a duplicate, not created`.
  3. `domain only on a company the member cannot read is created (no existence oracle)`: Member with own scope, company owned by m2.
  4. `in-chunk duplicate domains: first created, later rows reported`.
  5. `1001 rows raise ValidationError on rows; nothing written`.
  6. `a tampered invalid row raises ValidationError; nothing written`: count companies before and after.
  7. `viewer raises ForbiddenError`.
  8. `required company custom field raises ValidationError on customFields; nothing written`.
  9. `importPeople dedupes by email case-insensitively`: the stored `ann@x.com` matches the row email `ANN@x.com`, which the schema lowercases.
  10. `importPeople links companyDomain to a readable active company; unknown or unreadable domain -> unlinkedRows, company_id null`.
  11. `cross-tenant: a domain in tenant B is never a duplicate or link in tenant A`.
  12. `recordCompanyExport writes one company.exported audit row with count`.
- [x] **Step 2: Run** `pnpm vitest run --project int packages/modules/directory/test/import`. Expected: FAIL.
- [x] **Step 3: Implement.** **Step 4:** the same command, plus `pnpm vitest run --project int packages/modules/directory`, `pnpm lint && pnpm typecheck`. Expected: PASS.
- [x] **Step 5: Commit** `feat(directory): chunked import mutations with scoped dedupe, export audit`. Request **security review**.

**Definition of done (B2-1):** 12 int tests pass; the Directory suite stays green; the security review is approved.

## Task B2-2: Import page, server actions, export route, list buttons — PRs #128, #130 (merged)

**Lane B2 · after B2-1 and B1-3 (B1-4 for the visual check)**

**Files:**
- Create: `apps/web/src/app/(app)/directory/import/[kind]/page.tsx`:
  - `kind` is `companies` | `people`; anything else calls `notFound()`;
  - `guardPage("directory.company.create" | "directory.person.create")`;
  - renders `<ImportWizard kind importChunk={…Action} backHref>`.
- Create: `apps/web/src/app/(app)/directory/import/[kind]/actions.ts` (`"use server"`):
  ```ts
  export async function importCompaniesChunkAction(rows: unknown): Promise<ActionResult<ImportChunkResult>>; // runAction(() => importCompanies(ctx, { rows }))
  export async function importPeopleChunkAction(rows: unknown): Promise<ActionResult<ImportChunkResult>>;
  ```
  `rows: unknown` is deliberate: the input is untrusted, and the service's zod schema is the gate.
- Create: `apps/web/src/app/(app)/directory/companies/export/route.ts` and `.../people/export/route.ts`:
  - `GET`: `getRequestContext()`; no read grant gives `403`;
  - `parseView(companyViewQuery, searchParams)`;
  - loop `listCompanies(ctx, { ...view, limit: 100, cursor })` until done or `maxExportRows`;
  - `loadMemberOptions` for owner names;
  - `"\uFEFF" + toCsv(headers.map(t), rows.map(companyCsvRow))`;
  - `recordCompanyExport`;
  - headers `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="companies-YYYY-MM-DD.csv"`, `Cache-Control: no-store`, and `X-Orbit-Export-Truncated: 1` when capped.
- Modify: `apps/web/src/app/(app)/directory/companies/companies-view.tsx` and `people/people-view.tsx`: `secondaryActions` gets **Import** (`Button variant="outline" asChild` → `Link` `/directory/import/companies`, only with `canCreate`) and **Export** (`asChild` → `<a href={\`/directory/companies/export?${toSearchParams(view, DEFAULT_VIEW)}\`} download>`). Lucide `Upload` / `Download` icons are `aria-hidden`.
- Modify: `packages/core/src/i18n/en.ts` at the B2 anchor:
  ```ts
  "activity.company.exported": "{actor} exported companies",
  "activity.person.exported": "{actor} exported people",
  ```
- [ ] Visually check B1-4's wizard (light/dark, 375px) and fix small UI issues on Ashiq's branch with him.
- [ ] Commit `feat(web): Directory import page, chunk actions, CSV export routes`.

**Definition of done (B2-2):**
- [ ] Import and Export appear on both lists.
- [ ] A Viewer sees Export but not Import, and `/directory/import/companies` returns 403 for them.
- [ ] The export opens in a spreadsheet with correct UTF-8 (BOM).

## Task B2-3: e2e `directory-import-export.spec.ts` + axe — PR #130 (merged)

**Files:** Create `apps/web/e2e/directory-import-export.spec.ts`.

1. `import companies: map, preview, import, list, a11y`:
   - Sign up. Add a company "Existing" with `existing.example.com` (copy `addCompany` from `directory-companies.spec.ts`).
   - Go to `/directory/companies` and click **Import**.
   - `setInputFiles({ name: "c.csv", mimeType: "text/csv", buffer: Buffer.from("Company,Website\nAcme,https://www.acme.example.com\nDup,existing.example.com\n,nobody.example.com\n=Evil,evil.example.com\n") })`.
   - The map step shows `Company` mapped to Name. Run axe.
   - Next. The preview shows Ready 3 and errors 1. Run axe.
   - Import. Done shows "2 records created" and "1 already existed".
   - Back to list: Acme and `=Evil` are listed.
2. `export companies guards formulas`:
   - `const download = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export" }).click()])`.
   - Read the file. Line 1 is the header line `Name,Domain,…`. A line starts with `'=Evil`. The content starts with the BOM.
3. `import people links company by domain`: CSV `First name,Email,Company domain\nAnn,ann@acme.example.com,acme.example.com\nBob,bob@x.example.com,unknown.example.com`. The result shows "1 person not linked". Ann's record shows company Acme.

- [ ] Run `pnpm e2e -- directory-import-export`. Expected: PASS. Commit `test(e2e): Directory CSV import/export`.

**Definition of done (B2-3):** the spec passes locally and in CI; axe is clean on all wizard steps.

---

## After each task (whoever finishes it)

Do these after tests are green:
- tick the plan checkboxes;
- the orchestrator updates `TASK_TRACKER.md`, `PROJECT_STATUS.md`, `CHANGELOG.md`, and `docs/ARCHITECTURE.md` (new `./csv` subpath, `/crm` page, import/export flow);
- once Q1–Q6 are answered, the orchestrator records the answers in `docs/DECISIONS.md`.

## Sources checked (2026-12-22)

- Worker: `apps/worker/package.json` (no pg-boss); `apps/worker/src/index.ts` (outbox only).
- Grants and DB: `packages/db/drizzle/0013_directory.sql:43,45,58`; `packages/core/src/tenancy/with-tenant.ts:8-13`.
- Next.js: `apps/web/node_modules/next/dist/docs/app/api-reference/config/next-config-js/serverActions.md:67-71`; `apps/web/node_modules/next/dist/docs/app/guides/backend-for-frontend.md:427`.
- papaparse 5.7.2 tarball:
  - `package.json` (MIT, no dependencies);
  - `papaparse.js:296-299` (the default `escapeFormulae` regex);
  - `papaparse.js:384-388` (where it is applied).
- `@types/papaparse` 5.5.3 `index.d.ts` (`preview`, `step`, `worker`, `skipEmptyLines`); https://www.papaparse.com/docs.
- Charts: no chart library in `apps/web/package.json` or `packages/ui`. `recharts` 3.11.3 supports React 19 but pulls `@reduxjs/toolkit`, `react-redux`, `immer` and `victory-vendor` (8.9 MB unpacked; `npm view recharts`). It is rejected because four small categorical widgets need no library. CSS bars render on the server with zero client JS, and the data tables are the accessible text alternative.
- `lucide-react` 1.92.0 `dist/lucide-react.d.ts`: `LayoutDashboard`, `Upload`, `Download` exist.
- PR #41 (`feature/core-contact-helpers`) is not merged and has open change requests, so it is not used.
