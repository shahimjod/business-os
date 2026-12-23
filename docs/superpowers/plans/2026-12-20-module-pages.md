# Module Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One reusable list page and one reusable record page for every module, a card-grid Home, and the Directory backend (filters, sort, bulk actions, saved views) they need.

**Architecture:** Layout components live in `apps/web/src/components/module/` and take data and slots as props; they hold no module knowledge. Directory list queries grow `filters` and `sort` inputs with a versioned keyset cursor over stored generated sort keys. Saved views are a new tenant table validated against a per-module zod schema.

**Tech Stack:** Next.js 16 App Router (`cacheComponents`), React 19, `@orbit/ui`, Tailwind tokens, Drizzle + Postgres 17 (forced RLS), zod 4, Vitest (unit + `*.int.test.ts`), Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-20-module-pages-design.md` (approved 2026-12-20). Read §5, §6, §10. Rules that still apply: `docs/design/directory-screens.md` §1, §3, §5, §6, §7.

## Global Constraints

- Tokens only (`packages/ui/src/tokens.css`), `@orbit/ui` components, lucide icons, 14px base, nothing under 12px, `tabular-nums` for numbers and dates, `focusRing` on every control, motion only via `orbit-transition`.
- Every visible string through `t()`; keys in `packages/core/src/i18n/en.ts`.
- Widths: filter panel 240px; sections rail 176px; activity column 320px. Breakpoints: filter panel and rail collapse below 1024px; activity column sits right only from 1280px, below the main column between 1024 and 1279px.
- Bulk actions: max 100 ids; partial success `{ changed: string[]; skipped: number }`; skipped reasons are never returned.
- Owner filter never widens the read scope (spec §10.3).
- Sort keys: companies `name_key = lower(name)`; people `name_key = lower(coalesce(last_name, '') || ' ' || first_name)`; stored generated columns; indexes `(tenant_id, name_key, id)` and `(tenant_id, created_at, id)`.
- Cursor: base64url JSON `[sort, dir, keyValue, id]`; mismatched sort or dir, or malformed, throws `ValidationError` on path `cursor`.
- Saved views: private by default; `shared = true` requires permission `views.view.share` (Owner/Admin via `*`; not member-writable, so no grants backfill).
- One PR per group (A, B, D below). Migrations only in group B (0017) and group D (0018); never in the same wave.
- Test-first. Integration tests run against real Postgres. Every new page gets `expectNoSeriousA11yViolations`.

## Review Focus

1. A Member with scope `own` sends `owner=team` or `owner=all` in the URL: list still returns only their own rows (test in Task 4).
2. A bulk request mixes a hidden record id, an archived id and a changeable id: only the changeable one changes, `skipped` is 2, and the hidden id leaves no audit row (test in Task 5).
3. A cursor from `sort=name` reused with `sort=created`, or a hand-edited cursor: `ValidationError` on `cursor`, never a 500 or wrong page (test in Task 4).
4. A saved view whose stored query has a key the module no longer allows: the key is dropped on read and the view still opens (test in Task 7).
5. Selecting past 100 loaded rows: the 101st checkbox is disabled and the bulk call never sends more than 100 (test in Task 2).

---

## Group A: layouts (frontend only, PR "Module page layouts")

### Task 1: `ModuleRecordPage` layout and Home grid

**Files:**
- Create: `apps/web/src/components/module/record-page.tsx`
- Create: `apps/web/src/components/module/record-page.test.tsx`
- Modify: `apps/web/src/app/(app)/page.tsx` (cards grid)
- Modify: `packages/core/src/i18n/en.ts` (keys `module.sections`, `module.viewAll`, `module.add`)
- Test: `apps/web/e2e/shell.spec.ts` (Home still passes axe)

**Interfaces:**
- Produces:
  ```ts
  type RecordSection = { id: string; label: string; count?: number | null; content: React.ReactNode };
  function ModuleRecordPage(props: {
    breadcrumb: { label: string; href: string };
    title: string; avatar: React.ReactNode; badge?: React.ReactNode;
    summary: string[];            // up to 3 values, rendered with spacing, no separators
    actions: React.ReactNode;     // caller passes one primary + secondaries
    sections: RecordSection[];    // first is Overview
    activity?: React.ReactNode;   // omitted -> no activity column
  }): JSX.Element
  ```
- Section anchors: `id={section.id}`; the rail links are `href="#<id>"`.

- [x] **Step 1: Write the failing tests** in `record-page.test.tsx`:
  - `renders a rail link per section with its count`: the rail has `<nav aria-label="Sections">` with the links "Overview" and "People 3", and `href="#people"`.
  - `hides the count when null`: the link text is exactly "People".
  - `omits the activity column when activity is undefined`: no `aria-labelledby` region named "Activity".
  - `breadcrumb marks the current page`: the title has `aria-current="page"`.
- [x] **Step 2: Run** `pnpm --filter @orbit/web test record-page`. Expected: FAIL (module not found).
- [x] **Step 3: Implement `ModuleRecordPage`.** Grid classes: `lg:grid-cols-[176px_minmax(0,1fr)] xl:grid-cols-[176px_minmax(0,1fr)_320px]`. Activity is `lg:col-start-2 xl:col-start-3 xl:row-start-1`. Below `lg` the rail is a wrapping row of links under the header.
- [x] **Step 4: Home grid.** In `page.tsx`, wrap the existing figures strip (full width), checklist card and activity card in `grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]`. The figures strip spans both columns. Behaviour and data stay unchanged.
- [x] **Step 5: Run** `pnpm --filter @orbit/web test` and `pnpm --filter @orbit/web typecheck`. Expected: PASS.
- [x] **Step 6: Commit** `feat(web): ModuleRecordPage layout and Home card grid`.

### Task 2: `ModuleListPage` layout with selection

**Files:**
- Create: `apps/web/src/components/module/list-page.tsx`
- Create: `apps/web/src/components/module/use-selection.ts`
- Create: `apps/web/src/components/module/list-page.test.tsx`
- Create: `apps/web/src/components/module/use-selection.test.ts`
- Modify: `packages/core/src/i18n/en.ts` (keys `module.filters`, `module.clearFilters`, `module.columns`, `module.selected` (plural), `module.selectLimit`, `module.clearSelection`)

**Interfaces:**
- Produces:
  ```ts
  const SELECT_MAX = 100;
  function useSelection(ids: string[]): {
    selected: ReadonlySet<string>; toggle(id: string): void; toggleAll(): void; clear(): void;
    isDisabled(id: string): boolean;   // true when SELECT_MAX reached and id not selected
  };
  function ModuleListPage(props: {
    title: string;
    primaryAction?: React.ReactNode; secondaryActions?: React.ReactNode;
    viewsMenu?: React.ReactNode;       // Group D fills this
    search: React.ReactNode;
    columnsMenu?: React.ReactNode;
    filters?: React.ReactNode;         // panel body; panel hidden when undefined
    activeFilterCount: number;         // badge on the small-screen Filters button
    selection?: { count: number; actions: React.ReactNode; onClear(): void };  // count > 0 swaps the view row
    children: React.ReactNode;         // the DataTable
  }): JSX.Element
  ```

- [x] **Step 1: Write the failing tests:**
  - `use-selection.test.ts`:
    - `toggleAll selects at most 100`: with 150 ids, `toggleAll()` leaves `selected.size === 100` and `isDisabled(ids[120]) === true`.
    - `clear empties`.
    - `toggleAll again when all loaded selected clears`.
  - `list-page.test.tsx`:
    - `shows the selection bar instead of the view row when count > 0`: the text "2 selected" is visible and the views menu is not.
    - `hides the filter panel when filters is undefined`.
    - `small-screen Filters button shows the active count`: `activeFilterCount={2}` renders a badge with "2".
- [x] **Step 2: Run** `pnpm --filter @orbit/web test list-page use-selection`. Expected: FAIL.
- [x] **Step 3: Implement.** Filter panel: `aside aria-label={t("module.filters")}` with class `hidden lg:block w-60`. Below `lg`: a **Filters** button that opens the `Sheet` from `@orbit/ui` with the same `filters` node. The selection bar has `role="region" aria-label` and an `aria-live="polite"` count. Show `module.selectLimit` ("You can select up to 100 at a time") when the limit is reached.
- [x] **Step 4: Run tests and typecheck.** Expected: PASS.
- [x] **Step 5: Open the PR** for Group A (Tasks 1–2) after review. Commit message for Task 2: `feat(web): ModuleListPage layout and selection`.

---

## Group B: Directory backend (PR "Directory filters, sort and bulk actions")

### Task 3: Sort-key migration

**Files:**
- Modify: `packages/db/src/schema/directory.ts`
- Create: `packages/db/drizzle/0017_directory_sort_keys.sql` (via `pnpm --filter @orbit/db db:generate`, then hand-check)
- Test: `packages/modules/directory/test/directory.int.test.ts` (an existing ordering test must still pass)

**Interfaces:**
- Produces: columns `companies.nameKey`, `people.nameKey` (`text`, generated always as stored); indexes `companies_tenant_name_key_idx (tenant_id, name_key, id)`, `companies_tenant_created_idx (tenant_id, created_at, id)`, and the same two for `people`. Drop `companies_tenant_name_idx` and `people_tenant_name_idx`.

- [x] **Step 1: Write the failing test** `name_key is generated`: insert a company "ÄCME Ltd" and expect `nameKey === "äcme ltd"`. Insert a person with lastName null, firstName "Zed", and expect `nameKey === " zed"`.
- [x] **Step 2: Run** `pnpm --filter @orbit/module-directory test:int directory`. Expected: FAIL (column missing).
- [x] **Step 3: Add the columns** with drizzle `.generatedAlwaysAs(sql\`lower(...)\`)` using the exact expressions from Global Constraints. Then add the indexes, generate 0017, and run `pnpm db:migrate`.
- [x] **Step 4: Run the int test.** Expected: PASS.
- [x] **Step 5: Commit** `feat(db): stored sort keys and keyset indexes for companies and people (0017)`.

### Task 4: List filters, sort and cursor v2

**Files:**
- Modify: `packages/modules/directory/src/schemas.ts`
- Modify: `packages/modules/directory/src/service.ts` (`listCompanies`, `listPeople`, cursor helpers)
- Create: `packages/modules/directory/src/view-schema.ts`
- Test: `packages/modules/directory/test/list.int.test.ts` (new)

**Interfaces:**
- Consumes: `nameKey` columns (Task 3).
- Produces:
  ```ts
  // view-schema.ts — the allowed keys, reused by saved views (Task 7) and the URL parser (Group C)
  export const companyViewQuery = z.object({
    q: z.string().trim().max(200).optional(),
    owner: z.enum(["any", "me", "team"]).default("any"),
    created: z.enum(["any", "7d", "30d", "year"]).default("any"),
    industry: z.string().trim().max(100).optional(),
    archived: z.boolean().default(false),
    sort: z.enum(["name", "created"]).default("name"),
    dir: z.enum(["asc", "desc"]).default("asc"),
    columns: z.array(z.enum(["domain", "industry", "owner", "created"])).optional(),
  });
  export const personViewQuery = companyViewQuery.omit({ industry: true, columns: true }).extend({
    company: z.uuid().optional(),
    columns: z.array(z.enum(["email", "jobTitle", "company", "owner", "created"])).optional(),
  });
  export type CompanyViewQuery = z.infer<typeof companyViewQuery>;
  export type PersonViewQuery = z.infer<typeof personViewQuery>;
  ```
  - `listCompaniesInput = companyViewQuery.omit({ columns: true }).extend({ cursor, limit })` (the same `cursor`/`limit` rules as today). `listPeopleInput` is the same over `personViewQuery`.
  - Return rows carry `canChange: boolean`: the caller holds `directory.<kind>.update`, and the scope allows this owner (the same rule as `directory-screens.md` §6).
  - `listIndustries(ctx): Promise<string[]>`: distinct non-null industries of visible companies, sorted, at most 200.

- [x] **Step 1: Write the failing tests** in `list.int.test.ts`, using the existing tenant/user seed helpers from `directory.int.test.ts`:
  - `owner=me returns only my rows`.
  - `owner filter cannot widen own scope`: a Member with scope `own` sends `owner: "team"` and gets only their own rows. (Review Focus 1.)
  - `created=7d excludes older rows`: seed `created_at` with `now() - interval '8 days'`.
  - `industry is exact match`: "Logistics" matches; "logistics" does not.
  - `sort=created desc pages without gaps or repeats`: 7 rows, limit 3, 3 pages, the union equals all ids in order.
  - `sort=name keyset seeks`: the `EXPLAIN` of the generated SQL as `orbit_app` contains `Index Scan` or `Index Only Scan` on `companies_tenant_name_key_idx`. Skip when the plan uses a Seq Scan due to a tiny table; seed 2,000 rows for this test.
  - `cursor from another sort is rejected`: `ValidationError` with path `cursor`. (Review Focus 3.)
  - `canChange reflects scope`: a Member sees `canChange` true on their own row and false on others.
  - `listIndustries returns distinct sorted values`.
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Implement.**
  - Owner: `me` becomes `eq(ownerId, ctx.userId)`; `team` becomes `inArray(ownerId, ctx.teamUserIds ∪ {ctx.userId})`. Always AND with `visible(...)`.
  - Created: compute the lower bound in SQL (`now() - interval`, `date_trunc('year', now())`).
  - Keyset: compare `(sortCol, id)` with `>` for asc or `<` for desc, where `sortCol` is `nameKey` or `createdAt`. Encode `createdAt` in the cursor as its ISO string with microseconds (reuse the approach in `timeline.ts`).
  - Remove the old `personSortKeys` comment and `shortcut:`.
- [x] **Step 4: Run** `pnpm --filter @orbit/module-directory test:int`. Expected: PASS, including the existing tests, which are updated only where the input shape changed.
- [x] **Step 5: Commit** `feat(directory): list filters, sort, canChange and industries`.

### Task 5: Bulk mutations

**Files:**
- Modify: `packages/modules/directory/src/schemas.ts`, `packages/modules/directory/src/service.ts`
- Test: `packages/modules/directory/test/bulk.int.test.ts` (new)

**Interfaces:**
- Produces:
  ```ts
  export const bulkIdsInput = z.object({ ids: z.array(z.uuid()).min(1).max(100) });
  export const bulkSetOwnerInput = bulkIdsInput.extend({ ownerId: z.string().min(1) });
  type BulkResult = { changed: string[]; skipped: number };
  export const bulkArchiveCompanies, bulkRestoreCompanies, bulkSetCompanyOwner,
               bulkArchivePeople,    bulkRestorePeople,    bulkSetPersonOwner; // defineMutation, -> BulkResult
  ```
  - Permissions: the same as the single-record versions (`directory.<kind>.archive` / `.update`).

- [x] **Step 1: Write the failing tests:**
  - `mixed batch changes only allowed rows`: ids are [own active, other member's (hidden under own scope), own archived]. `bulkArchiveCompanies` returns `{ changed: [own active], skipped: 2 }`. Exactly one `company.archived` audit row is written, and none references the hidden id. (Review Focus 2.)
  - `101 ids is a ValidationError`.
  - `duplicate ids count once`.
  - `bulkSetCompanyOwner applies the setOwner rule per row`: team scope, new owner outside the team, so the row is skipped.
  - `one event per changed row`.
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Implement.** Dedupe the ids. Load the visible rows with `FOR UPDATE` in one query. Filter by target state. Write each row through the existing `company.write` / `person.write`, calling `audit` and `emit` per row, so single and bulk share code. `skipped = uniqueIds.length - changed.length`.
- [x] **Step 4: Run** `pnpm --filter @orbit/module-directory test:int`. Expected: PASS.
- [x] **Step 5: Commit** `feat(directory): bulk archive, restore and owner change (max 100)`. Request **security review** for Tasks 4–5 before opening the Group B PR.

---

## Group C: Directory screens on the layouts (Hinan, issues #31–#33, #37)

**Done 2026-12-21 by the orchestrator** (user: "dont wait for hinan you build them"): lanes C0 shared pieces, C1 companies list, C2 company page, C3 people list, C4 person page; all criteria below met, 4 e2e with axe green. Issues #31–#33 remain assigned to Hinan until the user decides.

Original note: Not executed from this plan. Orchestrator step: update issues #31–#33 with the acceptance criteria below, after Groups A and B merge. Hinan keeps his table columns, dialog and details work.

- The companies and people lists render inside `ModuleListPage`:
  - URL state is parsed with `companyViewQuery` / `personViewQuery` (invalid params fall back to defaults);
  - the filter panel matches spec §5.1 (owner options limited by scope; Industry is a `Select` fed by `listIndustries`);
  - sortable Name and Created headers set `sort`/`dir`;
  - a checkbox column uses `useSelection`;
  - the **Columns** menu toggles optional columns, saved in `localStorage` key `orbit.columns.<module>` until saved views ship;
  - the selection bar has **Archive**, plus **Change owner** only when every selected row has `canChange`;
  - one Undo toast calls the bulk restore with `changed`.
- Company and person pages render inside `ModuleRecordPage`:
  - summary is [domain, owner name, industry] for a company and [job title, company, owner name] for a person;
  - sections are Overview and People (with `peopleCount`);
  - the People card shows up to 5 rows, **Add**, and **View all** linking to `/directory/people?company=<id>`;
  - `activity` comes from `getRecordTimeline`.
- Each page gets an e2e test with axe.

---

## Group D: saved views (PR "Saved views")

### Task 6: `saved_views` table and permission

**Files:**
- Create: `packages/db/src/schema/views.ts` (export from the schema index)
- Create: `packages/db/drizzle/0018_saved_views.sql`
- Modify: `packages/core/src/rbac/permissions.ts` (register `"views"`, `["views.view.share"]`)
- Test: `packages/db/test/saved-views-rls.int.test.ts` (new; follow the existing RLS test pattern)

**Interfaces:**
- Produces table `saved_views`:
  - `id uuid pk`
  - `tenant_id` (composite FK to tenants, as the directory tables)
  - `owner_id text not null`
  - `module text not null`, check `module in ('directory.company','directory.person')`
  - `name text not null`, check `length 1..80`
  - `query jsonb not null`, check `pg_column_size(query) <= 4096`
  - `shared boolean not null default false`
  - `created_at`, `updated_at`
  - unique `(tenant_id, owner_id, module, lower(name))`
  - index `(tenant_id, module, owner_id)`

  RLS comes from `rls.sql`. Revoke INSERT/UPDATE/DELETE from `orbit_worker`.

- [ ] **Step 1: Write the failing test** `saved_views is tenant isolated`: tenant A's view is invisible to tenant B as `orbit_app`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the schema, generate 0018 and migrate.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): saved_views table (0018) and views.view.share permission`.

### Task 7: Saved views service

**Files:**
- Create: `packages/modules/directory/src/views.ts` (export `./views`)
- Test: `packages/modules/directory/test/views.int.test.ts`

**Interfaces:**
- Consumes: `companyViewQuery`, `personViewQuery` (Task 4).
- Produces:
  ```ts
  type ViewModule = "directory.company" | "directory.person";
  type SavedView = { id: string; name: string; shared: boolean; mine: boolean; query: CompanyViewQuery | PersonViewQuery };
  listViews(ctx, { module }): Promise<SavedView[]>                          // mine + shared, by name
  createView(ctx, { module, name, query, shared? }): Promise<SavedView>     // shared needs views.view.share
  renameView(ctx, { id, name }), deleteView(ctx, { id }), setViewShared(ctx, { id, shared })
  ```
  - Only the owner renames or deletes; sharing needs `views.view.share` and ownership.
  - Duplicate name → `ConflictError("view_name_taken")`. A user may own at most 50 views per module.
  - Mutations write audit rows (`view.created` / `renamed` / `deleted` / `shared`).

- [ ] **Step 1: Write the failing tests:**
  - `member cannot create a shared view` → ForbiddenError.
  - `member sees admin's shared view, cannot delete it` → NotFoundError on delete.
  - `query is parsed on read; unknown keys dropped`: insert raw `{ sort: "name", evil: 1 }`; `listViews` returns a query without `evil`. (Review Focus 4.)
  - `invalid query on create is a ValidationError` (`sort: "domain"`).
  - `51st view is a ConflictError`.
  - `duplicate name (case-insensitive) is ConflictError("view_name_taken")`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with `defineQuery` / `defineMutation`. Parse the query with the module's schema on write. On read use `safeParse` and fall back to defaults on failure.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(directory): saved views service`.

### Task 8: Views menu

**Files:**
- Create: `apps/web/src/components/module/views-menu.tsx`, `views-menu.test.tsx`
- Modify: the Directory list pages from Group C (pass `viewsMenu`), and `apps/web/src/app/(app)/directory/actions.ts` (server actions wrapping Task 7)
- Modify: `packages/core/src/i18n/en.ts` (keys `views.*`)
- Test: `apps/web/e2e/directory-views.spec.ts`

**Interfaces:**
- Produces: `ViewsMenu(props: { builtIns: { label: string; query: string }[]; views: SavedView[]; currentQuery: string; canShare: boolean; onSave(name: string, shared: boolean): Promise<ActionResult>; ... })`. Built-ins:
  - "All companies" → `""`;
  - "My companies" → `"owner=me"`;
  - "Archived" → `"archived=1"`.

  People has the same three. Selecting a view navigates to `?<query>`.

- [ ] **Step 1: Write the failing tests:**
  - unit: `lists built-ins, a divider, then saved views by name`;
  - unit: `Share toggle hidden without canShare`;
  - e2e: save "London clients" with `industry=Logistics`, reload, open the menu, choose it, and the URL and the filter panel show Industry = Logistics. Axe passes.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with `DropdownMenu` and a small `Dialog` for name plus share. Rename and delete live in the row's submenu. The last-used view is stored in `localStorage` key `orbit.view.<module>`.
- [ ] **Step 4: Run** unit, typecheck and e2e (CI if port 3000 is busy). Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): saved views menu`. Request **security review** for Tasks 6–8 before the Group D PR.

---

After each group: update `TASK_TRACKER.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md` (new `components/module/`, `saved_views`), plan checkboxes, and the ledger.
