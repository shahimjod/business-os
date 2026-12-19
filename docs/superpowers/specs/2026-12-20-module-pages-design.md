# Module pages: Zoho-style structure, Orbit look (design)

Status: **approved** by the Technical Lead (2026-12-20).
Builds on: `docs/design/directory-screens.md` (Directory spec, H1–H3), `docs/research/2026-12-20-competitor-reviews.md` (§4, §7.3), `docs/research/2026-12-20-engineering-best-practices.md` (gaps G-list).

## 1. Intent

The Technical Lead wants Orbit to work like Zoho CRM, a full business workspace, while looking like its own product. The research says why this is worth doing and where the line is:

- Users choose Zoho for its structure and depth: a left sidebar of modules, several views per module, a record page with related lists and a timeline, layouts the admin can shape.
- Users leave Zoho because of its UX: features buried in menus, dense dated screens, slow pages, a steep first week, and each app in the suite behaving differently.

So Orbit takes Zoho's **structure** and leaves its **look and its sprawl**. Every module (Directory now; Deals, Tasks, Invoices later) gets the **same list page and the same record page**, so a user who learns one module knows them all.

## 2. Goals, non-goals, anti-goals

Goals:
1. One reusable **module list page**: filter panel, sortable columns, column chooser, bulk select with bulk actions, saved views, view switcher.
2. One reusable **module record page**: summary header, a related-sections rail, details and related lists, activity timeline.
3. **Home as a dashboard** of cards: figures strip, setup checklist, recent activity, and later "my open tasks".
4. Directory (companies, people) is the first module built on these patterns. Later modules reuse them without new layout code.
5. Stay fast at scale: lists keep using keyset paging on indexed sort keys (engineering gap: list paging).

Non-goals (this round):
- Board (Kanban) view: the view switcher ships with **List** only; Board arrives with Deals (stages give it a meaning).
- Admin-designed layouts (Zoho Canvas): later, on top of these patterns.
- Settings pages and login/signup pages: unchanged.
- Mobile app.

Anti-goals (a failure even if it works):
- Any Zoho logo, icon set, colour, screenshot copy or trade dress. Orbit tokens, Inter, lucide icons only.
- Settings or actions hidden more than one click deep.
- A module that invents its own list or record layout.
- A page that gets slower as the user pages down.

## 3. Constraints

- Design system: `packages/ui/src/tokens.css`, `@orbit/ui` components, the "calm density" rules in `directory-screens.md` §7 (tokens only, 14px base, focus ring, `orbit-transition`, `t()` strings, axe check on every page). These still apply.
- The labeled 232px sidebar from PR #45 stays.
- Server enforces every permission; the UI only hides what the user cannot use.
- Tenant isolation (RLS) unchanged. New tables follow the same tenant pattern.
- Text search under RLS scans per tenant (engineering finding §0). Accepted for now; filters must use btree-indexable columns, not JSONB, until search is redesigned.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Keep the left sidebar; rebuild list, record and Home pages on Zoho's structure | Least rework; matches Zoho's own 2024 move to a left sidebar; Hinan's table work carries over | **Chosen by the Technical Lead (2026-12-20)** |
| B | Zoho's older top row of module tabs | Rebuilds the merged shell; Zoho itself moved away from it | Rejected |
| C | Admin-customisable layouts (Canvas-like) now | Large; needs a layout engine before modules exist | Deferred; can sit on top of A |

## 5. The design

### 5.1 Module list page

```
Companies                                              [Import] [+ New company]
[ All companies ▾ ]  [☰ List]                   [Search companies…]  [Columns]
┌ Filters ──────────┐┌──────────────────────────────────────────────────────┐
│ Owner             ││ ☐  Name ▲          Domain       Industry   Created     │
│ ○ Anyone          ││ ☐  (AC) Acme Ltd   acme.com     Manuf.     12 Dec 2026 │
│ ○ Me              ││ ☐  (NW) Northwind  northwind.io Logistics  3 Dec 2026  │
│ ○ My team         ││                                                        │
│ Created           ││                                                        │
│ [Any time ▾]      ││                                                        │
│ Industry          ││                                                        │
│ [            ]    ││                                                        │
│ ☐ Show archived   ││ Showing 50 companies                     [Load more]  │
│ [Clear filters]   │└──────────────────────────────────────────────────────┘
└───────────────────┘
With rows selected the toolbar row becomes:  3 selected  [Archive] [Change owner] [Clear]
```

- **Header:** title, then one primary button (**New <record>**) and secondary actions (Import, when it exists). No subtitle on list pages (the sidebar already names the module).
- **View row:** a views menu (`All companies ▾`) listing built-in views ("All", "My companies", "Archived") and the user's saved views; a view switcher showing **List** only for now; search on the right; a **Columns** button.
- **Filter panel (left, 240px, collapsible):** one section per filter. Directory filters: Owner (Anyone / Me / My team), Created (Any time / Last 7 days / Last 30 days / This year), Industry (text, exact match) for companies; Company and Owner for people; Show archived. **Clear filters** at the bottom. Below 1024px the panel becomes a sheet opened by a **Filters** button with a count badge.
- **Filters and sort live in the URL** (`?owner=me&created=30d&sort=name`), so links, reloads and the back button keep them. A saved view stores exactly this query.
- **Columns:** sortable headers (click to toggle ascending/descending; `aria-sort`). Sortable keys only where an index exists: name, created. The **Columns** menu shows and hides optional columns; choice saved per user per module (local storage this round, then in the saved view).
- **Bulk select:** a checkbox column; header checkbox selects the loaded rows. With a selection the view row is replaced by a selection bar: count, **Archive**, **Change owner** (only when the user can change all selected rows), **Clear**. Bulk archive shows one Undo toast for the batch. Max 100 rows per action.
- **Rows:** as in `directory-screens.md` §2 (name link is the target, row menu, hover and focus states, empty and loading states).
- **Saved views:** **Save view** in the views menu stores the current filters, sort and columns under a name, private to the user. **Shared views** (visible to the whole organization) need Admin. Rename and delete from the same menu.

### 5.2 Module record page

```
Companies / Acme Ltd
(AC) Acme Ltd  Archived                               [Archive] [Edit]
     acme.com · Owner Sam Lee · Manufacturing         (summary line: 3 key fields)
┌ Sections ─────┐┌ Overview ────────────────────────────┐┌ Activity ─────────┐
│ Overview      ││ Domain     acme.com                   ││ ● Sam Lee edited  │
│ People    3   ││ Website    https://acme.com           ││   Phone           │
│ Notes         ││ Phone      +44 20 7946 0000           ││   12 Dec, 14:05   │
│ Files         ││ …custom fields…                       ││ ○ Jane Doe created│
│               │├ People 3 ──────────────── [+ Add] ───┤│                   │
│               ││ Jane Doe              jane@acme.com   ││                   │
└───────────────┘└───────────────────────────────────────┘└───────────────────┘
```

- **Header:** avatar, name (`h1`), status badge, and a **summary line** of up to three key fields chosen per module (Directory company: domain, owner, industry; person: job title, company, owner). Actions: one primary (**Edit**) and secondaries; more than two secondaries go into a `⋯` menu.
- **Sections rail (left, 176px):** links to the page's sections with counts (Overview, then each related list). Clicking scrolls to the section and updates the hash (`#people`). Sections a module does not have yet are not shown (Notes and Files appear only when those features exist). Below 1024px the rail becomes a horizontal row of links under the header.
- **Main column:** **Overview** (the details grid and custom fields, in-place edit as today), then one card per related list (People for a company; later Deals, Tasks, Invoices), each with its count and an **Add** action when allowed, showing up to 5 rows plus **View all** (opens the list page pre-filtered).
- **Activity (right, 320px, from 1280px wide):** the record timeline (PR #48 backend), unchanged from `directory-screens.md` §4. Between 1024 and 1279px it sits below the main column so the details keep their width.
- This replaces `directory-screens.md` §4's two-column layout; details, edit behaviour, permissions and not-found rules stay as written there.

### 5.3 Home

Cards in a two-column grid at ≥1024px (one column below):
1. Figures strip (PR #50), full width.
2. **Set up Orbit** checklist (hidden when done).
3. **Recent activity** across the organization (existing rows).
4. **My open tasks**: appears when Tasks ships; not shown before.

No charts this round.

### 5.4 What carries over from `directory-screens.md`

§1 routes, §3 new-record dialog, §5 company picker, §6 edit/archive visibility, §7 rules all stay. §2 is extended by 5.1; §4 is replaced by 5.2. `directory-screens.md` gets a note pointing here.

## 6. Data and backend changes

| Change | Why | Migration | Security-sensitive |
|---|---|---|---|
| `listCompanies` / `listPeople` accept `filters` (owner scope, created range, industry or company, archived) and `sort` (`name`/`created`, asc/desc) | filter panel, sortable columns | no | no (filters narrow an already-scoped query) |
| Sort keys as stored generated columns with tenant-leading indexes (`name_key`), people sort fixed to match its index | keyset paging that seeks instead of scanning (engineering gap 3) | **yes** | no |
| `bulkArchive` / `bulkRestore` / `bulkSetOwner` mutations, max 100 ids, each id checked with the same scope rules, one audit row per record | bulk actions | no | **yes** (authorization per row) |
| `saved_views` table: tenant, owner user, module key, name, query (validated JSON of allowed keys only), shared flag; RLS like other tenant tables | saved views | **yes** | **yes** (shared views, Admin-only) |
| Permission `views.share` (Admin/Owner via `*`) | shared views | no | yes |

## 7. Order of work (one piece at a time)

1. **Patterns in `apps/web`**: `ModuleListPage` (filter panel slot, view row, selection bar, columns menu) and `ModuleRecordPage` (header, sections rail, main, activity) as layout components; Home grid. Frontend only. Technical Lead.
2. **Directory backend**: filters + sort + sort-key migration + bulk mutations. Technical Lead (migration and authorization).
3. **Directory screens** on the patterns: Hinan's H1–H3 move onto `ModuleListPage` / `ModuleRecordPage`. His table, dialog and record-detail work carries over.
4. **Saved views** (table, permission, views menu). Technical Lead, security review.
5. Board view arrives with Deals, in the CRM plan.

## 8. Left to the builder

- Exact component props and file names, as long as every module reuses the two layouts.
- Exact column widths within the stated panel and rail widths.
- Filter control types per field, within §5.1.
- How the selection bar animates (within `orbit-transition`).

## 9. Builder's calls (Technical Lead's decision, not asked)

- Saved views are private by default; sharing needs Admin.
- Bulk actions cap at 100 rows.
- Column choice is stored locally until saved views ship.
- Board view waits for Deals.
- Industry filter is exact match (indexable), not text search.

## 10. Builder check answers (Technical Lead's calls, 2026-12-20)

1. **Bulk actions are partial-success.** One transaction; each id is checked with the record's scope rules. Rows the user cannot see or change, and rows already in the target state, are skipped. The result is `{ changed: id[], skipped: number }`. The count of skipped rows does not say why, so hidden rows are not revealed. One audit row per changed record. The Undo toast restores exactly `changed`. List rows carry a server-computed `canChange` flag (the `canChangeRecord` helper from `directory-screens.md` §6). **Change owner** shows only when every selected row has it; the server re-checks.
2. **Selection limit 100.** The header checkbox selects loaded rows up to 100. Past that, the remaining checkboxes are disabled with the note "You can select up to 100 at a time". There is no "select all matching" across pages this round.
3. **Owner filter never widens scope.** Options follow the read scope:
   - `own` hides the Owner section;
   - `team` shows Anyone (meaning within scope), Me and My team;
   - `all` shows all three.

   "My team" means everyone on any team the user belongs to (the existing `teamUserIds`). The server intersects the filter with the scope.
4. **Sort keys.**
   - Companies: `name_key = lower(name)`.
   - People: `name_key = lower(coalesce(last_name, '') || ' ' || first_name)`.
   - Both are stored generated columns. No `unaccent`, because it is not immutable.
   - Indexes: `(tenant_id, name_key, id)` and `(tenant_id, created_at, id)`.
   - Cursor: base64url of `[sort, direction, keyValue, id]`. A cursor whose sort or direction does not match the request is rejected as invalid. Filters are part of the query, not the cursor.
   - Today the people sort uses `coalesce(lower(last_name),'')` and its index does not match that expression (engineering report gap 3).
5. **Set up Orbit checklist** already exists (`CHECKLIST` in `apps/web/src/lib`, merged in PR #45). Its items, completion source and hide rule stay as they are; it only moves into a card.
6. **Related lists.**
   - Counts exclude archived records, the same as the existing `peopleCount`.
   - **View all** opens `/directory/people?company=<id>`.
   - The people filter panel's Company filter reuses the company picker from `directory-screens.md` §5 (first 100 companies, same `shortcut:`).
7. **View schemas live in each module.** Each module exports a zod schema of its allowed filter, sort and column keys next to its list query. `saved_views.query` is validated against it on write and again on read; unknown keys are dropped. Built-in views are presets in code, not rows. There is no per-user default view this round; the last-used view is remembered in local storage.
8. **Industry filter** is a select of the tenant's distinct industry values (one query, at most 200 values). Matching is exact on the chosen value.
9. **Sequencing.** Hinan's H1–H3 are not merged and have no PR yet. Step 1 builds the layouts against the Directory queries that already work (`listCompanies`, `getCompany`, `getRecordTimeline`), not stubs. The filter panel is wired when step 2 lands. After approval, Hinan keeps his table, dialog and details work and moves it into the new layouts.
