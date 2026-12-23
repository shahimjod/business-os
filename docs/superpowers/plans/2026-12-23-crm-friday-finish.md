# CRM Friday Finish (Phase 1 demo, 2026-12-25) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Friday 2026-12-25, the Technical Lead shows their manager a CRM that works end to end on the local build. A user signs in, finds companies, people and deals, works the pipeline, logs notes and tasks, sees their tasks on a calendar and on Home, jumps to any record with ⌘K, and exports a list.

**Architecture:** This plan only orders work. It adds two small tasks (F1 ⌘K record search, F2 demo readiness) and reuses tasks from two existing plans without copying them. F1 adds no migration and no new tables: it reuses the existing list queries, which already enforce permission and read scope.

**Tech Stack:** Next.js 16 (App Router, Cache Components), React 19, `cmdk` ^1.1.1, Drizzle 0.45, Postgres 17 (forced RLS), Vitest, Playwright + axe.

**Spec:** `docs/specs/2026-12-16-business-os-design.md` (§5 CRM, §6.6, line 119 ⌘K). Requirement sources: `docs/team-reports/2026-12-23_DRIFT_REPORT.md` (Phase 1 gaps), `docs/superpowers/plans/2026-12-23-crm-tasks-notes.md` (Tasks/Notes), `docs/superpowers/plans/2026-12-22-crm-widgets-and-import.md` (import/export).

**Audience and decision (user, 2026-12-23):** the Friday audience is the Technical Lead's manager, so the plan focuses on finishing the CRM. Finance and ZATCA e-invoicing stay in Phase 2. `docs/ROADMAP.md:26` keeps e-invoicing mandates out of the launch.

## Friday scope

| In for Friday | Source | Why |
|---|---|---|
| Tasks and Notes: T2/T2b (#114), T3, T4, W1, W2, T9, W3, T8 | Tasks/Notes plan | The drift report's top Phase 1 gap; Report 1's "activity on a deal" criterion |
| F1 ⌘K record search (companies, people, deals) | this plan | Drift gap; strongest "feels finished" moment, small change |
| Directory CSV export (B2-2 export half), then import page (B2-2 rest) and B2-3 e2e | Widgets/import plan | Depends on Ashiq: export needs #111 merged, import needs #79 merged |
| F2 demo readiness: QA gate, demo script, roadmap/status | this plan | Lets the demo run without surprises |
| Hinan #75 (`/crm` e2e), Razeen #17 → #36 | issues | Junior tasks stay with their owners. They are welcome by Friday but not blocking |

| After Friday (Phase 1 remainder, in this order) | Why not now |
|---|---|
| Custom-field filters in views + GIN index on `custom_fields` | Needs a migration and filter-panel work; no custom-field UI exists yet to demo |
| Duplicate detection and merge (people, companies) | Security-sensitive merge of owned records; needs its own plan and security review |
| Custom fields on deals (`FIELD_OBJECT_TYPES` + deal service) | The app shows no custom fields anywhere yet (custom-field UI is Phase 0B), so nothing to see |
| ⌘K Postgres full-text index (spec:119) | F1 ships the search on `ilike` (shortcut, see F1); FTS swaps in behind the same function |
| BUG-004 (cross-tenant URL answers HTTP 200, page shows Not found) | Low severity; isolation already holds |
| Public REST API + webhooks | Depends on Phase 0B API keys |

## Schedule

The orchestrator merges one lane at a time. Each lane gets a review before merge. Security-sensitive lanes (T3, T4, F1) get `security-reviewer`.

| When | Lanes (parallel only where files are disjoint) | Gate |
|---|---|---|
| Wed 23 (now) | T3 (opus) ∥ T4 (opus) running; #114 (T2/T2b) in review; **F1** (sonnet) starts | T3 and T4 security reviews |
| Thu 24 morning | W1 (record Notes/Tasks sections) ∥ W2 (calendar + Home card) ∥ T9 (seed). F1 review and merge. B2-2 export half if #111 merged | T3+T4 merged before W1/W2 start |
| Thu 24 afternoon | W3 (My tasks list); B2-2 import page if #79 merged; T8 e2e after W1–W3 | — |
| Thu 24 evening | **F2** steps 1–3: full regression + QA run on the demo journey | Bugs triaged: P1 fixed Friday morning, rest deferred |
| Fri 25 by 12:00 | P1 fixes; B2-3 if import landed; F2 steps 4–6 (demo script, docs). **Code freeze 12:00**; develop is the demo build | Demo dry run from a fresh `pnpm db:seed:demo -- --reset` |

If a lane slips, cut in this order: B2-3 first, then the import page, then W3. Never cut T8 or F2's regression run.

## Global Constraints

- Forced RLS: every read runs in `withTenant` via `defineQuery`; nothing bypasses `orbit_app`.
- Read scope (`own` / `team` / `all`) comes from the grant. A search result must never show a record that the matching list page would hide.
- No new migration in this plan. Migration 0020 (T1) is the wave's only migration lane.
- `en.ts`: append each block at its own anchor; never reorder or rename existing keys.
- Text: aria-label contains the visible text (WCAG 2.5.3); axe clean on every new surface.
- Windows dev machine: Node/pnpm scripts only. Never run `pnpm ci`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; PRs target `develop`; nothing goes to `main`.
- Junior-owned issues (#75, #17, #36, #79, #109, #111) are not reassigned.

## Review Focus

1. Search text with `%`, `_` or `\` (for example `50%`) must match literally, not as wildcards. F1 test `escapes like wildcards`.
2. A member with `own` scope types a colleague's company name. No hit may appear. F1 test `respects read scope`.
3. Fast typing returns responses out of order. The list must show results for the latest text only. F1 unit test `drops stale responses`.
4. A viewer has no `crm.deal.read`, or a role lacks one module. That group is left out and the search does not error. F1 test `skips kinds without read permission`.
5. Archived records never show in ⌘K. Deals of every status (open, won, lost) do show. F1 test `excludes archived, includes won and lost deals`.

---

## Referenced tasks (do not copy; execute from their plans)

- Tasks/Notes plan `2026-12-23-crm-tasks-notes.md`:
  - Task 2 + 2b: PR #114.
  - Task 3: branch `feature/crm-notes-tasks-service`, running.
  - Task 4: branch `feature/record-timeline-activities`, running.
  - Then W1, W2, T9, W3, T8.
- Widgets/import plan `2026-12-22-crm-widgets-and-import.md`, B2-2 and B2-3:
  - The export routes, Export buttons and the two `activity.*.exported` keys depend only on B1-3 (#111).
  - The import page and its actions depend on B1-4 (#79).
  - When #79 is late, B2-2 may ship as two PRs (export first). Nothing else in B2-2 changes.

---

### Task F1: ⌘K record search

**Owner:** engineer (sonnet), own worktree, test DB `orbit_test_search`. Review: `security-reviewer`, because results cross read scope.

**Files:**
- Create: `packages/modules/crm/src/search.ts`
- Modify: `packages/modules/crm/package.json` (add `"./search": "./src/search.ts"` to `exports`)
- Test: `packages/modules/crm/test/search.int.test.ts`
- Create: `apps/web/src/components/shell/record-search-action.ts` (`"use server"`)
- Create: `apps/web/src/components/shell/use-record-search.ts` (client hook)
- Test: `apps/web/src/components/shell/use-record-search.test.ts`
- Modify: `apps/web/src/components/shell/command-palette.tsx`
- Modify: `packages/core/src/i18n/en.ts` (new block after the `palette.*` keys)
- Test: `apps/web/e2e/record-search.spec.ts`

**Interfaces:**
- Consumes: `listCompanies`, `listPeople` (`@orbit/module-directory/service`); `listDeals` (`./deals`); `can` (`@orbit/core`); `RequestContext.grants`.
- Produces:
  ```ts
  // packages/modules/crm/src/search.ts
  export type SearchHit = { kind: "company" | "person" | "deal"; id: string; label: string; detail: string | null; href: string };
  export const searchRecordsInput: z.ZodType<{ q: string }>; // z.object({ q: z.string().trim().min(2).max(100) })
  export function searchRecords(ctx: RequestContext, input: { q: string }): Promise<SearchHit[]>;
  // apps/web/src/components/shell/record-search-action.ts
  export async function searchRecordsAction(q: string): Promise<SearchHit[]>; // getRequestContext(); invalid q returns []
  // apps/web/src/components/shell/use-record-search.ts
  export function useRecordSearch(query: string): { hits: SearchHit[]; loading: boolean };
  ```
- Values:
  - At most 5 hits per kind, in the order companies, people, deals.
  - Company: label `name`, detail `domain`, href `/directory/companies/<id>`.
  - Person: label `first last` (trimmed), detail `email`, href `/directory/people/<id>`.
  - Deal: label `name`, detail `stageName`, href `/crm/deals/<id>`.
  - The list calls use `{ q, limit: 5 }`. Deals also use `status: "any"`. `archived` stays at its default (false).
- `// shortcut: ilike via the list queries, not Postgres full-text (spec:119); swap to an FTS index after Friday, same signature.`

- [ ] **Step 1: Write the failing int tests** in `packages/modules/crm/test/search.int.test.ts`. Use `startEnv`, `mk`, `addMember` and `asTenant` from `./helpers`. Seed through the services (`createCompany`, `createPerson`, `createDeal`).
  - `finds companies, people and deals by name`: seed company "Acme Corp", person "Ada Acme", deal "Acme renewal". `searchRecords(owner, { q: "acme" })` returns kinds `["company","person","deal"]` in that order. The company hit has `href === "/directory/companies/" + id`.
  - `escapes like wildcards`: seed companies "50% Off" and "500 Labs". `q: "50%"` returns exactly one hit, label `"50% Off"`.
  - `respects read scope`:
    - A member with `own` scope (`mk(memberId, tenant, "member")`) searches for a company the owner created. The result is `[]`.
    - The member's own company is found.
  - `skips kinds without read permission`:
    - Use a context whose grants lack `crm.deal.read`, with grants edited on the `mk` result.
    - Only company and person hits come back, and nothing throws.
  - `excludes archived, includes won and lost deals`:
    - An archived company "Acme Old" is absent.
    - A won deal "Acme won" and a lost deal "Acme lost" are present.
  - `caps five per kind`: seed 7 companies "Acme 1".."Acme 7". The search returns exactly 5 company hits.
- [ ] **Step 2: Run** `pnpm vitest run --project int packages/modules/crm/test/search.int.test.ts`. Expected: FAIL (`Cannot find module '../src/search'`).
- [ ] **Step 3: Implement `searchRecords`** in `search.ts`.
  - Parse with `searchRecordsInput`.
  - For each kind, skip the call when `can(ctx.grants, "<module>.<kind>.read")` is null. The permissions are `directory.company.read`, `directory.person.read` and `crm.deal.read`.
  - Run the three list queries with `Promise.all` and map them to `SearchHit`.
  - Add the `exports` entry.
- [ ] **Step 4: Run** the int test again. Expected: PASS (6 tests).
- [ ] **Step 5: Write the failing unit test** `use-record-search.test.ts`, with `searchRecordsAction` mocked via `vi.mock`.
  - `does not search under 2 characters`: `"a"` makes no call.
  - `debounces 200 ms`: typing `"ac"` then `"acm"` within 200 ms makes 1 call, with `"acm"`.
  - `drops stale responses`: the response for `"ac"` resolves after the one for `"acme"`. `hits` equal the `"acme"` response.
  Run `pnpm vitest run --project unit apps/web/src/components/shell/use-record-search.test.ts`. Expected: FAIL.
- [ ] **Step 6: Implement `searchRecordsAction` and `useRecordSearch`.**
  - The action returns `[]` when `searchRecordsInput.safeParse` fails.
  - The hook uses a 200 ms debounce. A request counter in a `useRef` ignores responses that are not the latest.
  - Run the unit test. Expected: PASS.
- [ ] **Step 7: Wire the palette.**
  - In `command-palette.tsx`, keep the `Cmdk.Input` value in state and pass it to `useRecordSearch`.
  - Under the commands, render one `Cmdk.Group` per kind with hits. The headings are `palette.group.companies`, `palette.group.people` and `palette.group.deals`.
  - Each `Cmdk.Item` gets `value={"record:" + hit.id}` and `forceMount`, because cmdk must not filter server results. `onSelect` closes the palette and calls `router.push(hit.href)`.
  - Show `hit.detail` muted, on the right.
  - While `loading` and no hits, show one `Cmdk.Loading` with `palette.searching`.
  - Change `palette.empty` to show only when there are no commands and no hits.
  - Append to `en.ts` after `palette.toggleTheme`:
    ```ts
    "palette.group.companies": "Companies",
    "palette.group.people": "People",
    "palette.group.deals": "Deals",
    "palette.searching": "Searching…",
    ```
  - Change `palette.label` from "Search commands" to "Search commands and records". Then grep e2e and unit specs for the old label and update them.
- [ ] **Step 8: Write the e2e** `apps/web/e2e/record-search.spec.ts`. Copy the sign-up and `addCompany` helpers from `directory-companies.spec.ts`.
  - `⌘K finds a company and opens it`:
    1. Add company "Zephyr Labs" and press `Control+K`.
    2. Type "zeph". `getByRole("option", { name: /Zephyr Labs/ })` becomes visible.
    3. Run axe on the dialog: no violations.
    4. Press Enter. The URL matches `/directory/companies/`, and the heading shows "Zephyr Labs".
  - `⌘K with one character shows commands only`:
    1. Type "z".
    2. No `option` whose name contains "Zephyr" is visible.
  Run `pnpm e2e -- record-search`. Expected: PASS.
- [ ] **Step 9: Full checks.** Run `pnpm vitest run --project unit`, `pnpm vitest run --project int`, `pnpm lint` and `pnpm typecheck`. Expected: all pass, 0 errors.
- [ ] **Step 10: Commit and push** branch `feature/crm-record-search`:
  ```bash
  git add packages/modules/crm/src/search.ts packages/modules/crm/package.json packages/modules/crm/test/search.int.test.ts apps/web/src/components/shell/record-search-action.ts apps/web/src/components/shell/use-record-search.ts apps/web/src/components/shell/use-record-search.test.ts apps/web/src/components/shell/command-palette.tsx packages/core/src/i18n/en.ts apps/web/e2e/record-search.spec.ts
  git commit -m "feat(crm): ⌘K record search across companies, people and deals"
  ```

**Definition of done (F1):**
- In a fresh demo seed (Northwind Traders), ⌘K → "acme" shows Acme Logistics and its people and deals. Enter opens the record.
- A viewer sees no deal group when the viewer grant has no deal read.
- All 9 F1 tests pass, and CI is green.

---

### Task F2: Demo readiness (QA gate, demo script, docs)

**Owner:** orchestrator, plus `qa-engineer` (sonnet) for steps 1–3. Runs Thursday evening and finishes Friday by 12:00.

**Files:**
- Create: `docs/team-reports/2026-12-25-demo-script.md`
- Modify: `docs/ROADMAP.md` (Phase 1 status line), `PROJECT_STATUS.md`, `TASK_TRACKER.md`, `CHANGELOG.md`
- QA output: `qa/` (git-ignored run artifacts; never committed)

- [ ] **Step 1: Full regression on `develop`.** Run `pnpm vitest run --project unit`, `pnpm vitest run --project int`, `pnpm build`, and `pnpm e2e`. Expected: all pass. Any failure becomes a bug row in `TASK_TRACKER.md` with its owner.
- [ ] **Step 2: Fresh-seed check.** Run `pnpm db:migrate`, then `pnpm db:seed:demo -- --reset` (recreates the Northwind Traders demo tenant).
  - Expected: the demo tenant has the 23 deals plus the notes and tasks from T9.
  - Home shows open deals and "My open tasks".
  - The seed prints the demo sign-in. Never copy credentials into any doc or report.
- [ ] **Step 3: QA journey run.** Run the `orbit-qa` skill on this journey: sign in → Home → `/crm` Overview → companies list (saved view, filter) → company record (add note) → deals board (move a deal) → deal record (add task, complete it) → `/crm/tasks` calendar → My tasks → ⌘K jump → Export companies CSV → `/settings/pipelines`.
  - Severity P1: the demo journey breaks, or wrong data shows. P1 bugs are fixed Friday morning by the lane that owns the code.
  - Everything else goes to the tracker's deferred list.
- [ ] **Step 4: Write the demo script** `docs/team-reports/2026-12-25-demo-script.md` in plain English for the manager's meeting:
  - (a) setup: Docker up, `pnpm dev`, `pnpm db:seed:demo -- --reset`;
  - (b) the journey of step 3 as numbered clicks, each with one line on what it proves (tenant isolation, roles, pipeline, activity, search, export);
  - (c) "what is next": the After-Friday table and Phase 2 Finance;
  - (d) fallbacks: if a step fails, skip to the next numbered step; reseed takes about 1 minute.
- [ ] **Step 5: Update docs.**
  - `ROADMAP.md`, Phase 1 row: "in progress (Directory, saved views, deals, pipeline settings, dashboard, tasks/notes, ⌘K search done; import, dedupe/merge, custom-field filters remain)". Adjust it to what actually merged.
  - Update `PROJECT_STATUS.md` (checkpoint), `TASK_TRACKER.md` (Friday wave rows, deferred items), and `CHANGELOG.md`.
- [ ] **Step 6: Dry run and freeze.**
  1. Run the demo script once from a fresh seed.
  2. Tag nothing and merge nothing after 12:00 Friday.
  3. Commit the docs: `git add -- docs/team-reports/2026-12-25-demo-script.md docs/ROADMAP.md PROJECT_STATUS.md TASK_TRACKER.md CHANGELOG.md` then `git commit -m "docs: Friday demo script and Phase 1 status"`.

**Definition of done (F2):**
- The dry run completes with no P1 open.
- The demo script and status docs are merged to `develop` before 12:00 Friday.
