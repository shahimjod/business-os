# Directory (companies and people) — implementation plan

Issue: #13 · Spec: §9 "Companies & People live in `core`" (shared Directory used by CRM, Finance, Support, Marketing, Projects), §6.6 shared kernel, §7 Phase 1 objects. Status: plan written by the Technical Lead 2026-12-19.

## Goal

Tenants can create, list, search, view, edit, archive and restore **companies** and **people** (contacts), with record ownership and Own/Team/All scopes. CRM (deals, pipelines) builds on these tables later. Out of scope here: custom-field UI (#12), CSV import, dedupe/merge, activity timeline UI, saved views, ⌘K search (all later, Phase 1).

## Split

| Part | Owner | Why |
|---|---|---|
| D1 schema + migration + RLS | Technical Lead (AI engineer lane) | migrations and RLS are TL-only |
| D2 permissions + backfill | Technical Lead | security-sensitive |
| D3 service layer (`@orbit/module-directory`) | Technical Lead | scope enforcement is security-sensitive |
| H1–H3 screens | Hinan | UI on top of a finished, tested service; small steps with exact files |

D1–D3 land in one PR first. H1–H3 are separate issues, one PR each, created after D merges.

## D1 — Schema (`packages/db/src/schema/directory.ts`, migration `00NN_directory.sql`)

Shared columns: `id` (uuidv7), `created_at`, `updated_at` (set by service), `tenant_id` (FK tenants, cascade), `owner_id text not null` (FK `user.id`; used by `scopeFilter`), `custom_fields jsonb not null default '{}'`, `archived_at timestamptz null`.

`companies`: `name text not null`, `domain text null` (lower-case, no scheme), `website text null`, `phone text null`, `industry text null`, `address jsonb null` (`{line1,line2,city,region,postalCode,country}`; country = ISO 3166-1 alpha-2).
Indexes: `(tenant_id, lower(name))`, `(tenant_id, domain)`, `(tenant_id, owner_id)`. No unique constraints (duplicates are allowed; dedupe comes later).

`people`: `first_name text not null`, `last_name text null`, `email text null` (stored lower-case, trimmed), `phone text null`, `job_title text null`, `company_id uuid null` FK companies `on delete set null`.
Indexes: `(tenant_id, lower(email))`, `(tenant_id, company_id)`, `(tenant_id, lower(last_name), lower(first_name))`, `(tenant_id, owner_id)`.

RLS: enable + force with the standard tenant policy on both tables. Grants: `orbit_app` SELECT/INSERT/UPDATE (no DELETE: archive only); `orbit_worker` SELECT. Tests: isolation test per table (copy the pattern in `packages/db/test`), grants test (app cannot DELETE).

Cross-tenant FK guard: `people.company_id` must belong to the same tenant — enforced in the service (D3) by selecting the company under RLS before insert/update; plus a test that a foreign company id is rejected.

## D2 — Permissions

Register in `packages/core/src/rbac/permissions.ts` (Directory is core, so permissions exist before any signup):

`directory.company.read|create|update|archive`, `directory.person.read|create|update|archive`; member-writable: create, update, archive (Member gets them with scope `own`; reads get `all` per `defaultRoleGrants`).

Existing tenants already have stored role grants, so a migration backfills `role_permissions` for the system roles `member` (create/update/archive → own, read → all) and `viewer` (read → all). Owner/Admin already hold `*`. Test: a tenant created before the migration can use Directory as Member.

## D3 — Service (`packages/modules/directory`, exports `./service`, `./events`)

Queries (`defineQuery`): `listCompanies({ q?, includeArchived?, cursor?, limit≤100 })` → `{ items, nextCursor }` ordered by `lower(name), id`; `q` matches name/domain (ILIKE, escaped). `getCompany({ id })` (with people count). Same for people: `listPeople({ q?, companyId?, ... })` matches name/email; `getPerson({ id })` (with company name).
Every list/get applies `scopeFilter(ctx, scope, table.ownerId)`; out-of-scope get → NotFound (not Forbidden, to avoid existence leaks).

Mutations (`defineMutation`, audited + event): `createCompany`, `updateCompany`, `archiveCompany`, `restoreCompany`, `setCompanyOwner`; same for people. Owner defaults to the caller; changing owner requires `update` with scope `all` (or team when the new owner shares a team). Events: `directory.company.created|updated|archived|restored`, `directory.person.*`.
Validation (zod): trimmed non-empty names ≤ 200, email format, domain normalised, country code, `custom_fields` passes through untouched for now (custom-field validation comes with #12).

Tests (int, real Postgres): CRUD happy path, audit + outbox rows written, Member own-scope (cannot see or edit another member's record), Viewer cannot write, cross-tenant isolation, cross-tenant company_id rejected, pagination stable, search escaping (`%`, `_`).

## H1–H3 — Screens (Hinan, after D merges)

Design spec: `docs/design/directory-screens.md` (mockup `docs/design/directory-mockup.html`). It wins over this section where they differ.

Each is one issue and one PR into `develop`; exact files and tests are listed in the issue. All strings via `t()`, keyboard and axe clean, design system components only (`@orbit/ui`), server actions follow `apps/web/src/app/(app)/settings/tax-rates/actions.ts`.

- **H1 Companies list** — `apps/web/src/app/(app)/directory/companies/page.tsx` + `actions.ts`: table (name, domain, owner, created), search box, "Show archived" toggle, "Load more" pagination, "New company" dialog. e2e: create, search, archive/restore. (The Technical Lead adds the navigation entry in the shared shell.)
- **H2 Company record page** — `.../companies/[id]/page.tsx`: details, edit form, archive/restore, people at this company. e2e: edit + validation error shown.
- **H3 People list + record page** — `.../directory/people/...`: same pattern, company picker (combobox) on the form. e2e: create a person linked to a company, then see them on the company page.

## Done when

D: `pnpm check` green, security review clean, migration applied on dev. H1–H3: e2e green, TL review, visible on staging once it exists.
