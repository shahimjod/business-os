# Home figures and record timeline (backend) — plan

Issues: #39 (Home figures and sidebar counts), #40 (record activity timeline). Owner: Technical Lead, engineer lane.
Spec: `docs/specs/2026-12-16-business-os-design.md`; design decisions `docs/DECISIONS.md` 2026-12-20 ("unslop", timeline visibility); UI spec `docs/design/directory-screens.md` §4.

Delivery: **two separate PRs** (user condition: backend features in separate PRs, no merge without review). Task 1 on `feature/home-figures`; Task 2 on `feature/record-timeline`, branched from `develop` after Task 1 merges. Backend only, no UI in either.

## Global Constraints

- Every read goes through the kernel `defineQuery` and runs as `orbit_app` under RLS (`withTenant`). Never `withoutTenant`, never `orbit_owner`.
- Scope: use `can(ctx.grants, perm)` and `scopeFilter(ctx, scope, ownerColumn)` exactly as `packages/modules/directory/src/service.ts` does for `listCompanies`/`listPeople`. A caller without the read permission gets `null` for that figure (figures) or `NotFoundError` (timeline), never an error that reveals existence.
- No per-row queries. Each figure is at most one SQL query.
- Integration tests (`*.int.test.ts`) against real Postgres cover: scope `own` vs `all`, tenant isolation (a second tenant's rows never counted or shown), and the permission gate.
- Test-first. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:int` green before reporting.
- One migration lane per wave: only Task 2 adds a migration (`0016`).

## Task 1 — Home figures and sidebar counts (#39)

Files owned: `packages/modules/directory/src/figures.ts` (new), `packages/modules/directory/test/figures.int.test.ts` (new), `packages/modules/directory/package.json` (add export `"./figures": "./src/figures.ts"`), `packages/modules/org/src/members/figures.ts` (new), `packages/modules/org/test/member-figures.int.test.ts` (new), `packages/modules/org/package.json` (add export `"./member-figures": "./src/members/figures.ts"`).

1. `getDirectoryFigures` (directory module), a `defineQuery` with no input, returns
   `{ companies: Figure | null; people: Figure | null }` where `type Figure = { now: number; weekAgo: number }`.
   - `null` when the caller lacks `directory.company.read` / `directory.person.read`.
   - One query per table with conditional aggregates, scoped by `scopeFilter` on `owner_id`:
     - `now` = rows with `archived_at IS NULL`
     - `weekAgo` = rows with `created_at <= now() - interval '7 days'` AND (`archived_at IS NULL` OR `archived_at > now() - interval '7 days'`)
   - Use the database clock (`now()`), not the app clock.
2. `getMemberFigures` (org module), a `defineQuery` with no input, returns `Figure | null`.
   - `null` without `org.member.read`.
   - `now` = memberships with `status = 'active'`; `weekAgo` = active memberships with `created_at <= now() - interval '7 days'`.
   - Memberships have no removal timestamp, so members removed during the last 7 days are missing from `weekAgo`. Mark this in code: `// shortcut: no removed_at on memberships, so weekAgo misses members removed this week; add removed_at when member history matters.`
3. Tests (int): scope `own` counts only own records; `all` counts all; archived excluded from `now`; a record created 8 days ago (set `created_at` directly in the test setup) counts in `weekAgo`, one created today does not; a record archived 3 days ago counts in `weekAgo` but not `now`; second tenant never counted; caller without the permission gets `null`.

Done when: both queries exported, tests green, no UI changes.

## Task 2 — Record activity timeline (#40)

Files owned: `packages/db/drizzle/0016_audit_entity_index.sql` (new, plus the drizzle journal/snapshot it generates), `packages/db/src/schema/kernel.ts` (index only), `packages/core/src/rbac/permissions.ts` (one permission), `packages/modules/directory/src/timeline.ts` (new), `packages/modules/directory/test/timeline.int.test.ts` (new), `packages/modules/directory/package.json` (add export `"./timeline": "./src/timeline.ts"`).

1. Migration `0016`: index `audit_log_tenant_entity_created_idx` on `audit_log (tenant_id, entity_type, entity_id, created_at desc, id desc)`. Declare it in `kernel.ts` and generate the migration with the repo's drizzle-kit script.
2. Permission `org.audit.values` registered in the `org` group of `permissions.ts`. It is **not** a `.read` permission and **not** member-writable, so `defaultRoleGrants` gives it only to Owner and Admin (who hold `*`). No backfill: existing Member and Viewer grant lists never contain it, and Owner/Admin already match `*`. Add a unit test proving member/viewer default grants do not include it and owner/admin `can()` it.
3. `getRecordTimeline`, a `defineQuery` with input `{ entityType: "company" | "person"; entityId: string (uuid); cursor?: string }`:
   - First checks the caller can read the record: reuse the existing scoped `getCompany` / `getPerson` lookup (or its scope condition). Not readable or not found → `NotFoundError`.
   - Selects `audit_log` rows where `entity_type` and `entity_id` match, newest first (`created_at desc, id desc`), 20 per page, left-joined to `user` for `actorName` (same join as `apps/web/src/lib/home.ts`).
   - Returns `{ items: TimelineItem[]; nextCursor: string | null }`; `TimelineItem = { id; action; actorName: string | null; via; createdAt; changedFields: string[]; before?: unknown; after?: unknown }`.
   - `changedFields` = sorted top-level keys whose JSON value differs between `before` and `after` (for create: keys of `after`; for archive/restore/owner change: the keys that differ). Always exclude `updatedAt`, `tenantId`, `id`. For `customFields`, report `customFields.<key>` for each changed key.
   - `before`/`after` are included **only** when `can(ctx.grants, "org.audit.values")`; otherwise the properties are absent (not `null`).
   - `ip` and `userAgent` are never returned.
   - Cursor: opaque base64url of `createdAt` ISO + `id`; invalid cursor → `ValidationError`.
4. Tests (int): reader with scope `own` cannot read another owner's company timeline (NotFound); member sees field names but no `before`/`after`; admin sees values; second tenant's entity id → NotFound; paging returns 20 then the rest with stable order when timestamps tie; `customFields.<key>` reported; `ip`/`userAgent` absent.

Done when: migration applies on a fresh DB and on the dev DB, tests green, security review approved (audit data exposure).
