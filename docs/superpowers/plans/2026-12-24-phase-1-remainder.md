# Phase 1 (CRM) remainder: plan

Status: approved by the Technical Lead on 2026-12-24, except item 4 (faster search) and migration 0023, which wait for a measurement and a separate decision. Written by the architect. Where a section says "NEEDS USER APPROVAL", section 9 has the outcome.

Code read at `29b80b9`. The tag `demo-2026-12-25` moved to `9817a22` while this was written; per the ledger that commit changes docs only. File references are to that code.

## 0. Read this first

**A. The planned index on `custom_fields` would not be used.** The web app reads as `orbit_app` under forced row-level security (RLS). Postgres applies the tenant policy before any user condition whose function is not `LEAKPROOF` [P1, P2]. The JSONB `@>` and full-text `@@` functions are not leakproof, so a GIN index on either cannot serve these queries.
- Our own probe on 2026-12-19 showed this for JSONB, full text and trigram: `docs/research/2026-12-20-engineering-best-practices.md:15-62`.
- Tom Lane says the same about `@@`, and that a combined `tenant_id` + text GIN index does not help [P3].
- This changes items 1 and 4. The "After Friday" table (`docs/superpowers/plans/2026-12-23-crm-friday-finish.md:27`) and spec line 114 assume the index works.

**B. Issues #36 and #37 are no longer waiting.** The brief says they are open and not started. The ledger (`progress.md`) records a Technical Lead decision of 2026-12-24 to build them now, as lanes CF-A (settings page) and CF-B (Directory screens). This plan starts after PD-A, PD-B, CF-A and CF-B are merged.

**C. Effect of the running lanes**

| Lane | Effect on this plan |
|---|---|
| PD-A | Moves shared helpers from `directory/src` and `crm/src` into `packages/core`, and changes `updateDeal` lock order. Items 1, 2 and 3 edit the same files, so they start from the merged result. Item 2 must follow the "membership first" lock order |
| PD-B | Changes the export route, the import wizard and how an export error is shown. Item 6 adds a new refusal to both, so it needs PD-B's error handling |
| CF-A | Item 3 adds a "Deals" tab to this page |
| CF-B | Item 3 reuses `CustomFieldInput` and `CustomFieldValue`. Item 1 edits the list views in the same folders |

**D. Small defect to fix in the first lane.** Custom field text has no NUL check (`packages/core/src/custom-fields/validate.ts:9`), and Postgres rejects NUL in `jsonb`. PD-A item 3 does not cover it. CF-B makes it reachable from a form.

---

## 1. Custom-field filters in saved views

**Today**
- Values are in `custom_fields jsonb` on companies, people and deals (`packages/db/src/schema/directory.ts:22`, `crm.ts:83`).
- List filters are `companyViewQuery` and `personViewQuery` (`packages/modules/directory/src/view-schema.ts:7-20`). List, export, saved views and the URL parser all use them.
- `listPage` accepts extra conditions (`packages/modules/directory/src/service.ts:113-146`).
- The filter panel has no custom fields (`apps/web/src/components/directory/filter-panel.tsx:27`).

**Smallest design**
- Add one key, `cf`: a list of at most 5 `key:value` strings, for example `cf=tier:gold,vip:true`. Field keys and option values are generated as lower snake case (`custom-fields/keys.ts:4-23`), so commas and colons cannot occur in them. `parseView` and `toSearchParams` already handle one comma-separated list, `columns` (`parse-view.ts:19,34`); `cf` joins that case.
- Saved views store it without a schema change. Five filters fit the 4,096-byte limit (`0018_saved_views.sql:13`). The export gets the filter too, because it uses the same query object.
- First version: equality on `select`, `multi_select` (contains), `boolean`, `date` and `number`. Left out: ranges, text search inside custom fields, money, datetime, sorting by a custom field.
- New `packages/core/src/custom-fields/filter.ts`: from the definitions and `cf`, build `custom_fields @> $1::jsonb`. A condition on an unknown, archived or unsupported field is ignored and not shown as active, as the people export already does for an unknown company (`apps/web/src/lib/directory-export.ts:97`).
- The condition is ANDed with the read scope, so it can only narrow the result.
- `cf` must be defined inside `view-schema.ts` with plain zod. The browser-safe CSV entry imports that file through `schemas.ts`, so it must not import `@orbit/core/custom-fields`, which loads the database package.
- First commit of this lane: move `resolveCustomFields` (`service.ts:213-230`) into `packages/core/src/custom-fields`, because item 3 needs it.

**The index**

| Option | Result | Verdict |
|---|---|---|
| A. No index | The query walks the tenant's sort index and stops when the page is full. Common values are fast. A rare value reads all of the tenant's rows | **Recommended now** |
| B. GIN index alone, as the spec says | Costs writes and disk; `orbit_app` cannot use it | Reject |
| C. GIN index read through a `SECURITY DEFINER` function | Works for rare values. For common values it returns a very large id list. Scope, sort and page would have to move into the function | Only if measured too slow. **NEEDS USER APPROVAL** |
| D. Mark `jsonb_contains` as `LEAKPROOF` | Needs a superuser [P1] and weakens isolation | Reject |

Option A departs from "Indexed via GIN" (spec:114 and spec:199), so the spec line must be amended: **NEEDS USER APPROVAL** (question 1). Before closing the item, measure one tenant with 500,000 people (the spec:199 target) in a scratch lane database.

- **Files:** `core/src/custom-fields/{filter,resolve,validate,index}.ts`; `directory/src/{view-schema,service,schemas}.ts`; web `components/directory/{filter-panel.tsx,parse-view.ts}`, the companies and people `page.tsx` and list views; `en.ts`; tests.
- **Migration:** none.
- **Tests:** unit: `cf` round trip through the URL, more than 5 rejected, each type builds the right JSON, NUL rejected in custom field text. Int: each type matches and excludes; own/team/all scope still applies; another tenant's definition is not used; archived field ignored; saved view stores and returns `cf`; export honours it; paging with a filter returns each row once. E2e: filter, save as view, reopen, axe.
- **Size:** M. **Risk:** medium; rare values on a very large tenant are slow until measured.
- **Depends on:** PD-A, CF-B. **Agent:** engineer (sonnet); reviewer (sonnet), with a scope check by security-reviewer (opus).

---

## 2. Find and merge duplicate companies and people

**Today**
- No detection or merge exists. Import only skips rows whose domain or email matches a record the caller can read (`directory/src/service.ts:581-593, 631-643`).
- Links to a company: `people.company_id` (`db/src/schema/directory.ts:59`), `deals.company_id` (`crm.ts:92`), notes and tasks in `activities` (`kernel.ts:57-58`). Links to a person: `deals.person_id`, `activities`.
- Records are archived, never deleted (`0013_directory.sql:57`).

### Rules proposed

| Topic | Rule |
|---|---|
| Finding | Companies: same domain (strong), same name (weak). People: same email (strong), same full name (weak). Active records only, at most 50 groups. No fuzzy matching |
| Starting a merge | From the duplicates page, or by selecting exactly two rows in the list. The second route covers "Acme" and "Acme Inc", which detection misses |
| Who | Only a caller with scope `all` on every permission the merge uses: `directory.<kind>.update` and `.archive`, `directory.person.update` (company merge), `crm.deal.update`, `crm.note.update`, `crm.task.update`. Today that is Owner and Admin (`core/src/rbac/default-roles.ts:7`). No new permission |
| Fields | The kept record wins. Its empty fields, custom fields included, are filled from the other. No field-by-field picker: the user can edit afterwards, and the other record keeps its values |
| Owner | The kept record's owner stays. Linked records keep their own owners |
| Linked records | All people, deals, notes and tasks move, archived ones included, whoever owns them |
| The other record | Archived and marked as merged. Its page shows "Merged into X" with a link. Normal restore refuses it and bulk restore skips it |
| Audit | `<kind>.merged` on both records, plus one row per moved record through `auditMany`, as `removeMember` does (`org/src/members/service.ts:436-455`) |
| Events | One `directory.<kind>.merged` event with both ids. No event per moved record, as in `removeMember` |
| Undo | Restores the other record, moves back only links that still point to the kept record, and reverts only filled fields that have not changed since. Refused while the kept record has itself been merged away. Same permissions, no time limit |

### Where the code lives (NEEDS USER APPROVAL)

Directory cannot import CRM, because CRM depends on Directory. Options:
1. **Recommended.** CRM owns `mergeCompanies`, `mergePeople` and `undoMerge` and opens the transaction. It calls a new transaction-aware Directory helper that locks, fills, moves people, archives and stores the merge, then moves deals and activities itself. This extends decision A2 (2026-12-21), which allows read helpers only, to write helpers. Cost: merging needs the CRM module, which matters once plans can exclude it.
2. Directory writes CRM tables directly, a second boundary exception like `removeMember`. Shorter, but weakens the rule.

### Concurrency
- Lock both records `FOR UPDATE` in id order, then people, deals, activities: the order `removeMember` uses.
- A deal or person being linked to the old record at the same moment takes a `FOR KEY SHARE` lock through its foreign key, which conflicts with `FOR UPDATE` [P4]. If it comes first, the merge waits and moves it. If it comes second, it would link to the merged record. So `assertReadable` (`service.ts:198`) must take that lock itself, then check in a second statement that the record is not merged.
- Notes and tasks have no foreign key on their subject. `assertSubject` in write mode (`crm/src/subjects.ts:33`) must use the same check.
- `updatePerson` locks the person before the company, the reverse of the merge. A rare deadlock would abort one side without damage. Test it and accept it, as was done for `removeMember`.

### Migration: yes, `0022_record_merges`
- New tenant table `record_merges`: kind, kept record id, merged record id, ids of moved records (JSON), filled fields with old and new values (JSON), who, when, undone when.
- One active merge per merged record (partial unique index); forced RLS; the app may not delete; the worker reads only.
- Replace the people index on `(tenant_id, lower(email))` with `(tenant_id, email)`. `lower()` is not leakproof, so the import duplicate check cannot use the current index under RLS (inferred from the probe, not measured). Every service write already stores lower case (`directory/src/schemas.ts:15`). The import query changes to the plain column.
- A separate table, not columns on the record: `getCompany` returns the whole row (`service.ts:426`), which would expose ids of deals the reader may not see.

- **Files, backend:** the migration; `db/src/schema/directory.ts`; new `directory/src/merge.ts`; `directory/src/{service,events}.ts`; new `crm/src/merge.ts`; `crm/src/{service,subjects}.ts`; a factory in `core/test/rls.int.test.ts`; module tests.
- **Files, screens:** new `directory/companies/duplicates/` and `directory/people/duplicates/`, a merge dialog, both list views, both record pages, `en.ts`, new e2e file.
- **Tests:** int: fill rules; every link type moves, archived included; owners unchanged; Member and Viewer refused; other tenant's id looks missing; same id twice refused; already merged refused; restore and bulk restore refuse; audit rows and event; rollback leaves nothing changed; undo in full, after a link moved elsewhere, after a field was edited, after a second merge; races with new deal, new note, `removeMember` and a second merge; detection respects scope. E2e: find, merge, see the deal on the kept record, undo, axe.
- **Size:** L (backend M to L, screens M). **Risk:** high; it changes many records at once.
- **Known limits:** a saved people view filtered on the merged company shows no rows; "not a duplicate" cannot be remembered; an import row with the merged record's domain is skipped as a duplicate.
- **Depends on:** PD-A, CF-B; lanes A and C below. **Agent:** engineer (opus) for the backend, engineer (sonnet) for the screens, security-reviewer (opus) for both.

---

## 3. Custom fields on deals

**Today**
- The column exists (`db/src/schema/crm.ts:83`), but nothing reads or validates it. `FIELD_OBJECT_TYPES` is company and person (`core/src/custom-fields/types.ts:3`).
- `field_definitions.object_type` is plain text without a check constraint (`settings.ts:11`), so "deal" needs no migration.
- The read permission is built as `directory.<type>.read` (`definitions.ts:157`), which is wrong for deals.

**Smallest design**
- Add `"deal"`; replace the built permission name with a small map (`deal` uses `crm.deal.read`).
- `createDeal` and `updateDeal` accept `customFields` and call the shared `resolveCustomFields` from item 1. The deal row is already locked during an update (`crm/src/deals.ts:338`).
- Add `cf` to `dealViewQuery` and one condition in `listDeals`, so deals filter in the same way.
- Settings page: a third tab. Deal page and New deal dialog: the CF-B components. The dialog must show required fields, otherwise one required field blocks every new deal.
- The timeline shows "Unknown field" for custom fields (`TASK_TRACKER.md:225`). Pass the definitions' labels to the shared activity component for all three kinds.

- **Files:** `core/src/custom-fields/{types,definitions}.ts`; `crm/src/{deal-schemas,deals,view-schema}.ts`; CF-A's settings view; web `crm/deals/**`; `components/module/record-activity*` and its callers on the record pages; `en.ts`; tests.
- **Migration:** none.
- **Tests:** int: valid value saved; unknown key, wrong type, archived field and missing required field rejected on the right path; changed keys merge and `null` clears; definitions readable with `crm.deal.read` and not without; tenant isolation; filter. E2e: define a deal field, create a deal with it, edit it, axe.
- **Size:** M. **Risk:** low.
- **Depends on:** item 1, PD-A, CF-A, CF-B. **Agent:** engineer (sonnet), reviewer (sonnet).
- **Open point:** spec:162 says "custom fields on all", a list that also names Tasks and Notes. `activities` has no such column. I recommend leaving them out (question 5).

---

## 4. Full-text search behind ⌘K

**Today:** `searchRecords` runs the three list queries with `ILIKE`, 5 results each (`crm/src/search.ts:13-24`). It is correct on scope, matches inside words, and is debounced by 200 ms (`use-record-search.ts:9`). It reads the tenant's rows in sort order until it has 5 matches. No timing exists for a large tenant.

**Design if it is needed (NEEDS USER APPROVAL: database functions and policies)**
- A generated text-search column on companies, people and deals, with a GIN index. Use the `simple` configuration, because names are not English prose. Split emails and domains into words. Drizzle 0.45.4 supports `index().using("gin", …)` [D1].
- One `SECURITY DEFINER` function per table, because of finding A. Each takes the tenant from `app.tenant_id`, never from an argument; takes the allowed owner ids and a limit; and returns ids only.
- The caller loads those ids through the normal tenant and scope filters, so a mistake in a function cannot show a foreign record.
- Same pattern as `0006_user_memberships_fn.sql`, with a pinned `search_path` and `EXECUTE` for `orbit_app` only [P1]. The schema owner needs a read policy on the three tables, and the allow-list test (`core/test/rls.int.test.ts:92-104`) must be extended.
- Side effect: later data migrations on these tables see every tenant and must filter by tenant themselves.
- Behaviour change: full text matches the start of words. "acm" finds Acme, "cme" no longer does. Only `to_tsquery` supports prefixes [P5], so user input must be split and quoted before it is passed on.
- The signature of `searchRecords` stays the same.

**Recommendation:** measure first. Seed one tenant with 500,000 people and 100,000 companies in a lane database and time common, rare and missing words. Build only if a search takes longer than 300 ms. Until then the current search is simpler, safer and finds more.

- **Files:** migration; `db/src/schema/{directory,crm}.ts`; new `directory/src/search.ts`; `crm/src/search.ts`; `rls.int.test.ts`; `search.int.test.ts`.
- **Migration:** only if built: `0023_record_search`, with the columns, indexes, functions, policies and grants above. Drizzle runs migrations in one transaction, so the indexes cannot be built `CONCURRENTLY`. That is fine before launch.
- **Tests:** all current search tests; own/team/all scope; tenant isolation when the function is called directly; no tenant set returns nothing; quotes, operators and NUL in the input; archived excluded; a plan check that the index is used.
- **Size:** S to measure, M to build. **Risk:** high if built (it reads past RLS), none if only measured.
- **Depends on:** question 2. **Agent:** qa-engineer (sonnet) to measure; engineer (opus) and security-reviewer (opus) to build.

---

## 5. Home checklist query

**Today:** Home looks for three action names across the tenant's whole audit log on every visit (`apps/web/src/lib/home.ts:45-48`). No index covers `action` (`kernel.ts:23-24`). Measured at 93 to 178 ms with 200,000 rows (`TASK_TRACKER.md:200`).

**Smallest design:** read the answer where it already is, with three `limit 1` lookups on existing indexes.

| Step | New source | Why it is equivalent |
|---|---|---|
| Invite | any row in `invitations` | Only `inviteMember` inserts them; no service code deletes them |
| Tax rate | any row in `tax_rates`, archived included | Only `createTaxRate` inserts them; rates are archived, not deleted |
| Profile | `audit_log` with entity type `tenant`, the tenant's own id and action `tenant.updated` | Uses `audit_log_tenant_entity_created_idx` (migration 0016). Only the few rows about the organization itself are read |

- **Files:** `apps/web/src/lib/home.ts`, `home.int.test.ts`.
- **Migration:** none. The alternative, a partial index on `audit_log`, needs one and slows every audit write a little.
- **Tests:** each step turns on after its action; stays on after the invitation is revoked and the tax rate archived; another tenant's rows do not count.
- **Size:** S. **Risk:** low. Rows inserted by a script without an audit entry would now count as done, which is more correct.
- **Depends on:** nothing. **Agent:** engineer (sonnet), reviewer (haiku).

---

## 6. Limits for CSV import and export

**Today:** no limits. Import sends up to 1,000 rows per call and 10,000 per file (`directory/src/csv/contract.ts:7-14`). Each export reads up to 10,000 rows in pages of 100 (`directory-export.ts:36-45`). Only the auth routes are limited.

**Where the counter lives: a small Postgres table of our own, `usage_counters`**

| Place | Verdict |
|---|---|
| Own table with tenant, user, action, window start, amount used | **Recommended.** Shared by all web processes, survives a restart, protected by RLS, no new service |
| Process memory | Wrong with more than one process, and lost on restart |
| Redis | New infrastructure; the stack has none |
| The existing `rate_limit` table | Better Auth deletes rows older than its longest window [B1], so an hourly counter would vanish early |
| Counting audit rows | No migration, but an export is audited only after its work is done, so parallel or cancelled exports would not count |

**Smallest design**
- `consumeUsage(tx, ctx, action, amount, limit)` in the core kernel: one `INSERT … ON CONFLICT DO UPDATE`, atomic under concurrency [P6]. The window is one fixed hour. Over the limit, it throws and the transaction rolls back.
- **Import:** called inside `importCompanies` and `importPeople` with the number of rows, so a future API is covered too.
- **Concurrent imports:** at the start of each chunk, `pg_try_advisory_xact_lock` on tenant and user. It returns at once instead of waiting [P7], so blocked calls do not hold database connections, and it is released when the transaction ends [P4]. Result: one running chunk per user. The wizard stops at the first failed chunk (`import-state.ts:121-124`), so it must retry a "busy" answer a few times before giving up.
- **Export:** called in `admit()` (`directory-export.ts:52`) before any reading, in its own short transaction. Over the limit: status 429 with `Retry-After`, shown through PD-B's error handling.
- Proposed limits per user and hour: 50,000 imported rows (five full files) and 20 exports (question 4).

- **Files:** migration; new `db/src/schema/usage.ts` and its export; new `core/src/kernel/usage.ts` and its export; `directory/src/service.ts` (the two import functions); web `import/[kind]/actions.ts`, `components/directory/import/import-state.ts`, `lib/directory-export.ts`; `en.ts`; `rls.int.test.ts`.
- **Migration:** yes, `0021_usage_counters`: the table, one row per tenant, user and action; forced RLS; no delete for the app; no access for the worker.
- **Tests:** int: allowed up to the limit, refused above it, allowed after the window; two users and two tenants are independent; parallel calls cannot pass the limit together; a second chunk at the same time is refused as busy; a failed chunk uses nothing; export refused before any row is read; HEAD uses nothing. Unit: the wizard retries busy, then stops with a message.
- **Size:** M. **Risk:** low to medium; a limit that is too low blocks a real migration of customer data.
- **Depends on:** PD-B. **Agent:** engineer (sonnet), security-reviewer (opus).

---

## 7. Wave plan

Start: after PD-A, PD-B, CF-A and CF-B are merged. Each lane has its own worktree and test database. Only one lane per wave has a migration.

| Wave | Lane | Item | Owns (short form) | Migration |
|---|---|---|---|---|
| 1 | A | 1 filters | `core/custom-fields/**`, `directory/src/{service,view-schema,schemas}.ts`, web Directory list pages, filter panel, `parse-view` | none |
| 1 | B | 5 Home | `apps/web/src/lib/home*` | none |
| 2 | C | 6 limits | `db/schema/usage.ts`, `core/src/kernel/usage.ts`, `directory/src/service.ts`, web import and export files | **0021** |
| 2 | D | 3 deals | `core/custom-fields/{types,definitions}.ts`, `crm/src/{deals,deal-schemas,view-schema}.ts`, web `crm/deals/**`, settings custom-fields view, `record-activity*` and the record pages that call it | none |
| 3 | E1 | 2 merge, backend | `db/schema/directory.ts`, `directory/src/**`, `crm/src/{merge,service,subjects}.ts` | **0022** |
| 3 | F | 4 measurement (and item 1 at size) | its own scratch database and a report | none |
| 4 | E2 | 2 merge, screens | web `directory/**`, new e2e file | none |
| 4 | G | 4 search, only if approved | `db/schema/{directory,crm}.ts`, `directory/src/search.ts`, `crm/src/search.ts` | **0023** |

- Shared files: `en.ts` gets one block per lane at its own place. The `index.ts` export lines and the `rls.int.test.ts` factory belong to the lane with the migration.
- After each wave: full suite, then merge the lanes one at a time. qa-engineer runs a regression after waves 2 and 4.
- If a public server is planned earlier, move lane C to wave 1 and lane A to wave 2.

## 8. Phase 1 points in the spec that are outside this brief

Listed so that "remainder" is not read as "complete". I did not plan them.
- Saved views exist for companies and people only; the database check allows no deals module (`0018_saved_views.sql:11`, spec:163).
- Public API and webhooks (spec:170) wait for API keys in Phase 0B. Files on records (spec:164) wait for Phase 0B.
- Pipeline totals in the base currency (spec:165) wait for exchange rates.
- The custom field type "user" (spec:198) was left out of the custom fields plan.

## 9. Decisions (Technical Lead, 2026-12-24)

| # | Decision | Outcome |
|---|---|---|
| 1 | Custom-field filters ship without a database index, and the spec line is corrected | approved |
| 2 | Database functions that read past the tenant protection for faster ⌘K search | **not decided**; measure first (wave 3, lane F), then ask |
| 3 | CRM owns the merge and calls a Directory function that writes Directory records in the same transaction | approved |
| 4 | Limits per user and hour: 50,000 imported rows and 20 exports | approved |
| 5 | Custom fields on companies, people and deals only, not on tasks and notes | approved |
| 6 | Migrations 0021 (limits) and 0022 (merges, and the new people email index) | approved; 0023 depends on decision 2 |
| 7 | Only Owners and Admins can merge records | approved |

## 10. Sources and limits of this proposal

- [P1] LEAKPROOF and safe definer functions: https://www.postgresql.org/docs/17/sql-createfunction.html
- [P2] Policy evaluated before user conditions: https://www.postgresql.org/docs/17/ddl-rowsecurity.html
- [P3] Tom Lane, bug #18941: https://www.postgresql.org/message-id/2692148.1748637435@sss.pgh.pa.us
- [P4] Row and advisory locks: https://www.postgresql.org/docs/17/explicit-locking.html
- [P5] Prefix search: https://www.postgresql.org/docs/17/textsearch-controls.html
- [P6] `ON CONFLICT DO UPDATE`: https://www.postgresql.org/docs/17/sql-insert.html
- [P7] `pg_try_advisory_xact_lock`: https://www.postgresql.org/docs/17/functions-admin.html
- [D1] Installed drizzle-orm 0.45.4: `pg-core/indexes.d.ts:55` (`using`), `pg-core/columns/common.d.ts:103` (`op`), `pg-core/dialect.js:60` (one transaction)
- [B1] Installed better-auth 1.7.30: `dist/api/rate-limiter/index.mjs`, `deleteExpiredRows`

Not done: no query was run or timed for this proposal. Index behaviour comes from the 2026-12-19 probe and the sources above. The work of the four running lanes was planned from their briefs, not from their code.
