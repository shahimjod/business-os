# Architecture (as built)

_Last updated: 2026-12-27 (custom fields on deals; "Reuse first")._

This describes what exists in the code today. The binding design is `docs/specs/2026-12-16-business-os-design.md`; decisions and their reasons are in `docs/DECISIONS.md`. When the code and this file disagree, fix this file in the same commit.

## Layout

| Path | Role |
|---|---|
| `apps/web` | Next.js 16 App Router (React 19). Route groups `(auth)` (signup, login, verify, reset, invite) and `(app)` (shell + Home + settings + `directory/companies`, `directory/people` lists and `[id]` record pages); `src/components/directory` (URL view parsing `parseView`, Columns menu with `localStorage`, filter panel, owner select, client-safe `members.ts`; server-only member loading stays in `src/lib/directory.ts`, never imported by client components); `src/components/shell` (one labeled 232px sidebar from `nav-registry` groups with `visibleNav` permission filtering and optional counts, drawer below 1024px, org switcher, cmdk palette with `registerCommand`); `src/components/module` (`ModuleListPage`, `ModuleRecordPage`, `useSelection`: the shared list and record layouts every module reuses); list views keep their state in the URL, and `use-list-view.ts` shows the requested view with `useOptimistic` only while its navigation runs, so filter panel, list and Export link cannot disagree; `src/lib` (auth, request context, `safe-next`, home data, invite accept). Playwright e2e in `e2e/` against dev DB `orbit` + Mailpit. Runs as DB role `orbit_app` only. |
| `apps/worker` | Node process: outbox dispatcher. Runs as DB role `orbit_worker`. |
| `packages/db` | Drizzle schema, SQL migrations (`drizzle/`), `rls.sql`, clients `appDb` / `workerDb` / `ownerDb`, currency seed. |
| `packages/core` | Platform kernel: tenancy (`withTenant`), mutation kernel, RBAC, money and tax. Test-only DB override in `@orbit/core/testing`. |
| `packages/modules/org` | Organization module: tenant creation, members/invitations/teams/org switching (`src/members`), settings/currencies/tax rates (`src/settings`). Public surface only via `./service` and `./events`. |
| `packages/modules/directory` | Core Directory (spec §9): companies and people (migrations 0013/0014). Every list/get/write applies `scopeFilter` on `owner_id`; out-of-scope → NotFound; owner changes need `update` scope team/all; people→company links must be within the caller's company-read scope; derived fields (`peopleCount`, `companyName`) respect the caller's scopes; record activity timeline (`./timeline`, reads `audit_log` by entity after the record-read check; values only with `org.audit.values`) and Home figures (`./figures`); lists use stored `name_key` columns with `(tenant_id, name_key, id)` / `(tenant_id, created_at, id)` keyset indexes (0017) and a `[sort, dir, key, id]` cursor; owner filters only narrow `visible()`; bulk archive/restore/owner (≤100 ids, `{changed, skipped}` count only, so no existence oracle); `customFields` validated against field definitions (only defined keys survive a merge; merged object ≤ 16 KB). `./csv` is a client-safe subpath using papaparse for the import/export corpus contract (P0). CSV import runs in client chunks: `importCompanies` / `importPeople` take up to 1,000 rows per call in one transaction, dedupe only against records the caller can read and skip duplicates (never update); `recordCompanyExport` / `recordPersonExport` write one audit row per export (read permission is enough; 10k row cap). The web pages are `directory/import/[kind]` (the wizard sends chunks one at a time; each chunk is refused if the session's organization changed) and the routes `directory/companies/export` and `directory/people/export`. Single-row company and person updates lock the row (`FOR NO KEY UPDATE`) before merging custom fields. Cross-table tenant FKs are composite `(tenant_id, x_id) → (tenant_id, id)` (pattern for all future modules: FK checks bypass RLS). |
| `packages/modules/crm` | CRM Deals (Phase 1, migration 0019): `pipelines`, `pipeline_stages` and `deals` with forced RLS and composite tenant FKs. `./service` exposes deals (list, get, create, update, stage move with optimistic `expectedStageId`, won/lost, archive/restore) and pipeline management, plus the board query with per-currency totals and lazy default "Sales" pipeline; `./timeline` reads deal audit history through the kernel `audit-timeline` reader; `./figures` feeds the Home "Open deals" figure; `getCrmDashboard` (via `./service`) feeds the CRM Overview widgets (deals per stage, won/lost, per owner, activity) per currency and within the caller's scope. Permissions `crm.deal.*` and `crm.pipeline.manage` are registered in core (A4); deals use the Directory `visible()` scope and tx-aware Directory link checks (A2). Public surface only via `./service`, `./events`, `./figures` and `./timeline`; the deals web UI imports the client-safe `@orbit/core/money` subpath (`./money` export on `@orbit/core` from Deals Task 1: `currencyExponent`, `formatMoney`, `parseMoney`). |
| `packages/modules/finance` | Finance (Phase 2, migration 0024): setup of the books, accounts, journal, number series. `./service` for apps and other modules; posting, reversing and numbering are internal |
| `packages/core/src/custom-fields` | Custom field definitions per object type (migration 0015): definitions service (`org.field.manage`; immutable key and type; archive not delete; ≤ 100 active / 500 total per object type, serialized by an advisory lock), `buildCustomFieldsSchema` (pure zod validator used by modules inside their write transaction), `resolveCustomFields` (merge and validate sent values inside a write), `toFieldKey`. `filter.ts` turns the `cf` list filter (at most five `key:value` conditions) into `custom_fields @>` conditions that are added to the read scope, so they can only narrow it. There is no database index for it: under forced RLS Postgres does not use a GIN index for `@>`. |
| `packages/core/src/contact` | Pure contact helpers (PR #41): `normalizeEmail`, `normalizeDomain`, `normalizeWebsite`, `normalizePhone`, `COUNTRIES` / `isCountryCode`, `personDisplayName`, `initials`; pure, browser-safe code, but only exported from the `@orbit/core` root, which client files may not import; a `./contact` subpath is needed before the first client use. |
| `packages/ui` | Design system: tokens (`tokens.css`, light/dark, contrast-tested), Tailwind entry `tailwind.css`, core React components. `DataTable` requires `getRowId`, so rows, open menus and focus stay with their record when the list changes. It calls the `cell` and `header` functions and does not mount them as components: no hooks inside them. |

Module boundaries: each module's `package.json` `exports` map exposes only `./service` and `./events`, so apps (and other modules) cannot import anything else. ESLint (`eslint.config.mjs`, `no-restricted-imports`, applied to `packages/modules/**` only) additionally stops modules importing apps, other modules' non-entry paths, or relative paths into another module.

## Database and tenancy

- PostgreSQL 17 (+ pgvector), shared schema, `tenant_id uuid` on every tenant-owned table.
- Row-level security is **enabled and forced** on every table with `tenant_id`, policy `tenant_isolation`: `tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`. Applied idempotently by `packages/db/src/rls.sql` after migrations. A test fails if any tenant table lacks it.
- `withTenant(tenantId, fn)` opens a transaction and sets `app.tenant_id` with `set_config(..., true)` (transaction-local, safe with pooling). `withoutTenant(fn)` is for global tables only.
- `rls.sql` runs inside the migration transaction (`packages/db/src/migrate.ts` calls three exported drizzle functions instead of `migrate()`, check this at drizzle upgrades), so a new tenant table is committed only together with its forced RLS. It changes only tables whose RLS or `tenant_isolation` policy is wrong, so a normal deploy locks no table for it. Extra policies are kept and not reported.
- Roles:
  - `orbit_owner`: owns schema, runs migrations. Never used by web or worker at runtime.
  - `orbit_app`: NOBYPASSRLS, DML only. The web process's only DB credential (`apps/web/src/lib/web-env.ts` allow-list loads only `DATABASE_URL_APP` and app settings from `.env`).
  - `orbit_worker`: BYPASSRLS, DML only. Used by the worker to read all tenants' outbox.
- Cross-tenant identity lookups use `SECURITY DEFINER` functions (owned by `orbit_owner`, `search_path` pinned, `EXECUTE` to `orbit_app` only): `user_memberships(p_user_id text)` and `invitation_by_token_hash(p_hash text)` (exact hash match, returns no token material). Narrow `identity_lookup` SELECT policies for `orbit_owner` on memberships/membership_roles/roles/invitations let the function read through forced RLS. A test fails on any other definer function or policy.
- Append-only/read-only enforced by grants: `audit_log` (no UPDATE/DELETE), `currencies` (no writes from app/worker).
- Ids: UUIDv7 generated app-side for tenant data; Better Auth tables use text ids (UUIDv7 strings). User references are `text`.
- Money: `bigint` minor units + `char(3)` currency; tax rates in basis points.

- Ctrl+K record search uses three `SECURITY DEFINER` functions (migration `0023`, `EXECUTE` to `orbit_app` only): `search_people_ids`, `search_company_ids`, `search_deal_ids`. They read trigram indexes (`pg_trgm`) for the tenant in `app.tenant_id` and return ids, or NULL above 25,000 matches or without three letters or digits in a row; then the plain query runs. RLS, scope, archived and the text match stay in the caller's query, so a wrong result can hide a record but never show a foreign one. Only `searchRecords` may use them; lists, pickers and export do not.
- **`orbit_owner` reads `people`, `companies` and `deals` of every tenant** (SELECT-only policies `record_search`, needed by these functions). Owner queries on the three tables, in migrations and tests too, must filter by `tenant_id` themselves. Back up only with a role that bypasses RLS: the owner sees all rows of these tables, but not of the others.
- **Organization check:** a server action that writes takes the organization the page shows as its first argument and runs in `inShownOrg(shownOrg, run)` (`apps/web/src/lib/shown-org.ts`); the browser calls it through `useOrgAction(action)` (`components/shell/shown-org.ts`). If the user has switched organization in another tab, nothing is saved. Settings pages whose writes name no record are wrapped in `BuiltFor` (same file), which remounts the page for another organization and refuses with its own text. `shown-org.test.ts` fails for an unclassified action. Reads are not checked.

Migrations so far: `0000` base schema · `0001` audit append-only · `0002` tenant indexes · `0003` currencies read-only · `0004` outbox NOTIFY trigger · `0005` outbox `available_at` (backoff) · `0006` `user_memberships` · `0007` trimmed lowercase email CHECK · `0008` `invitation_by_token_hash` + trimmed invitation email CHECK · `0009` unique `tax_rates (tenant_id, lower(name))` where active and `teams (tenant_id, lower(name))`.

Usage limits: `usage_counters` (migration `0021`, forced RLS, no worker access) counts per tenant, user and action in a fixed one-hour window by the database clock. `packages/core/src/kernel/usage.ts` increases the counter in the same transaction as the write it pays for, so a failed import chunk uses nothing. Two limits use it: 50,000 imported rows and 20 exports per user and hour. A fixed window lets almost twice the limit through around its end. RLS separates tenants; separation between users of one tenant is in code. The CSV import uses the same table as a repeat guard: `countImport` in the Directory service counts each part of a file once per user under a key with the SHA-256 of its mapped rows, in the transaction that saves them. A second send within the window saves nothing and reports the rows as duplicates. Limit: a refused row stays skipped for up to an hour if the unchanged part is sent again.

## Write path (mutation kernel)

`defineMutation({ input: zod, permission, run })` → validate (Zod → `ValidationError`) → permission check with `can(grants, permission)` (→ `ForbiddenError`, before any transaction) → `withTenant(ctx.tenantId)` transaction → `run({ tx, ctx, input, scope, audit, emit })` (`defineQuery`: `run({ tx, ctx, input, scope })`) → queued audit rows and outbox events written in the same transaction, in order. All-or-nothing. JSON payloads are bigint-safe (bigint → decimal string). `defineQuery` is the read counterpart. Services must not call one mutation inside another (each opens its own transaction); inside one transaction use `writeAudit`/`emitEvent` directly.

## RBAC

Permissions are `module.resource.action`. Core module permissions (Directory, CRM) are registered in `packages/core/src/rbac/permissions.ts` so signup grants include them (DECISIONS 2026-12-21 A4). Grants carry a scope `own | team | all`; `can()` returns the widest matching scope; wildcards are trailing `.*` prefixes and `*`. `scopeFilter(ctx, scope, ownerColumn)` turns a scope into a SQL condition. `defaultRoleGrants(roleKey)` expands the five system roles (owner, admin, accountant, member, viewer) into concrete permissions at tenant creation.

Finance read permissions end in `.view`, because every `.read` goes to Members and Viewers. The Accountant has the Member grants plus `finance.*` and `org.tax.manage`. A migration that gives Members a new grant must give it to `accountant` too.

## Finance books (migration 0024)

Tables `finance_settings`, `ledger_accounts`, `journal_entries`, `journal_lines`, `number_series` (`packages/db/src/schema/finance.ts`). A deferred constraint trigger checks every journal entry at commit: the lines add up to 0, and their number and total match the entry. `orbit_app` can only insert into the journal, never change or delete, and has `UPDATE` on single columns of the other tables. `orbit_worker` can only read. Amounts are signed: positive is debit, negative is credit.

An organization that the old version creates after 0024 has run gets no Accountant role. Running the last block of 0024 again adds it, and changes nothing for all others.

### Finance service (`packages/modules/finance`)

- Every function in `./service` uses `financeMutation` or `financeQuery` (`src/internal.ts`), which refuse a Finance grant with a scope other than `all`.
- `postEntry` and `reverseEntry` (`src/posting.ts`) are the only way into the journal. They always use the base currency and read the settings `FOR SHARE`, so a new lock date and a running posting wait for each other. They write an audit row but no event: the document that posts emits its own.
- `nextNumber` (`src/numbers.ts`) keeps the counter row locked until the transaction ends, so a rollback leaves no gap. Checks that depend on the order of numbers come after it. `updated_at = created_at` means that a series has not given a number yet: no other code may change `updated_at` there. Document numbers end at 999999 (`series_full`); the journal has no limit.
- Country rules: the core asks for no country itself. What differs is in `countries/{in,sa,other}.ts` of the Finance module, behind `countryRules(country)`. The web app imports the GSTIN check and the list of States from `@orbit/module-finance/gstin`, which has no server code. The country cannot change to or from India after setup, GSTIN and State are fixed after the first issued document.
- Opening balances (`opening-balances.ts`): journal entries with source type `opening_balance`. The first one of an account has the account as its source, each later one the entry before it, so the unique source rule holds and no table is needed. The row of account 3900 is locked first, so these changes run one after the other per organization.
- Documents and payments (migration 0025): `sales_documents` holds invoices, credit notes, debit notes and quotes, with `sales_document_lines` and `sales_document_taxes`; `payments` with `payment_allocations`; `customer_billing_profiles`. Triggers freeze issued documents with their lines and tax rows, only `balance_due` and `updated_at` may change. What the services must check themselves is listed in the plan under FIN-5c and FIN-6.
- Screens are in `apps/web/src/app/(app)/finance` and `components/finance`. Pages use `guardFinance` (scope `all`), and `shellPermissions` shows a `finance.*` menu entry only with scope `all`. Edit forms send only changed fields (`components/finance/changed-fields.ts`), so an old page cannot undo a newer lock date.
- `listAccounts` includes archived accounts, because balances add up to 0 only with them. Screens must mark them.
- `ensureTaxRate` and `ensureStandardCategory` in the org `./service` work inside a transaction of the caller and need `org.tax.manage`.

## Events and worker

Every mutation writes `outbox_events` rows. Trigger `pg_notify('outbox', …)` wakes the worker; a 2 s poll is the fallback. The dispatcher claims one event per short transaction (`FOR UPDATE SKIP LOCKED`, `available_at <= now()`), runs all handlers for the type (30 s timeout each), marks processed, or on failure increments `attempts`, stores `last_error`, and backs off exponentially (max 1 h, 10 attempts). Handlers must be idempotent. pg-boss is not used in 0A (planned for scheduled jobs from 0B). The worker loads an allow-listed env (`apps/worker/src/env.ts`: `DATABASE_URL_WORKER` only; a `.env` file is optional) and has no grants on the Better Auth tables (migration 0012; `authSchema` in `@orbit/db` lists them and a test checks every one is revoked — each new auth-table migration must `REVOKE ALL … FROM orbit_worker`).

## Authentication

Better Auth (Drizzle adapter on hand-written tables, no Better Auth migrations), email + password with required verification, Argon2id (`@node-rs/argon2`). Emails normalized `trim().toLowerCase()` in a before-hook, with a DB CHECK backstop. `BETTER_AUTH_URL` is required in production (links are never built from the Host header); `trustedOrigins` is that origin only. Signup carries `orgName`; `databaseHooks.user.create.after` calls `createOrganization` (one transaction: tenant in trial for 14 days, 5 system roles, owner membership, base currency, audit + `org.tenant.created`). If that fails, the user is deleted and the original error is returned. Duplicate signup returns a generic success (no account enumeration). `getRequestContext()` resolves session → active tenant (validated against `user_memberships`) → grants and team members.

Mail: nodemailer over SMTP (Mailpit in dev).

Email verification does not sign the user in: the link lands on `/login?verified=1`. Post-auth redirect targets (`?next=`) pass through `safeNext()` (same-origin path only; control chars, backslashes and protocol-relative results rejected) and must be used verbatim. Invite accept needs only a session (no active tenant) and then switches to the joined org. All responses carry `X-Frame-Options: DENY`, a full CSP (`default-src 'self'`; `script-src`/`style-src` allow `'unsafe-inline'` as an interim until a nonce-based CSP; `'unsafe-eval'` only in dev; `frame-ancestors 'none'`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and in production HSTS (`next.config.ts`).

Rate limiting: Better Auth's limiter with `storage: "database"` (table `rate_limit`, migration 0011), so the count is shared by all web processes; production only. Client IP comes only from `TRUSTED_IP_HEADER` (default `x-real-ip`), which the reverse proxy overwrites; X-Forwarded-For is never read. The audit log takes its IP from the same header; a value that is not one valid address is stored as no IP. Limits are per IP and path (Better Auth defaults). Startup check: `assertProductionConfig` (`web-env.ts`) runs at `next start` (phase `PHASE_PRODUCTION_SERVER`) and refuses a non-https `BETTER_AUTH_URL` or a weak/example secret; escape hatch only `E2E_PROD=1` with a loopback URL.

## Web UI

Shell strings via `t()` (`@orbit/core/i18n`, client-safe subpath). Tailwind v4 compiles `@orbit/ui/tailwind.css` with `@source` over `packages/ui/src`; Geist / Geist Mono via next/font. Theme in localStorage `orbit-theme`, applied by an inline pre-paint script; `useTheme` (`packages/ui/src/lib/theme.ts`) reads and changes it. Palette commands and nav items are filtered by the user's permissions client-side for display only; every action is authorized in the service layer. Home's activity feed shows action, actor and time only (no before/after), and only with `org.audit.read`.

Settings (`(app)/settings/*`): each page calls `guardPage(permission)` server-side (`forbidden()` → `forbidden.tsx`; `experimental.authInterrupts`), each page has an `actions.ts`; `action-result.ts` maps `ValidationError` → field errors, Forbidden/Conflict/NotFound → toast `t("errors.<code>")`, rethrows anything else. Reads go through module queries only (`listMembers` with `roleIds`, `listRoles`, `listTeams`, `listTaxRates`, …). Invite emails are sent by the web action after the service commits, to the stored email, link from `BETTER_AUTH_URL`. Invitations: 50 per tenant per 60 min (advisory lock), re-invite revokes the pending one. Dialogs opened from state restore focus via `use-return-focus`. 403/not-found under streaming return HTTP 200 with noindex (see DECISIONS).

## Reuse first

Look here before building something new. A new module follows the same patterns; the CRM is the model.

| Need | Use |
|---|---|
| Service function that writes or reads | `defineMutation` / `defineQuery` (`packages/core/src/kernel`): input check, permission, tenant, audit and outbox |
| Permission and read scope | permission registry and `scopeFilter` (`packages/core/src/rbac`), `guardPage` for pages (`apps/web/src/lib/settings-guard.ts`) |
| Money and tax | `packages/core/src/money`, `packages/core/src/tax`; input and display: `apps/web/src/components/crm/money.ts` |
| Currencies, tax rates, organization settings | `packages/modules/org` |
| Customers and contacts | `packages/modules/directory` (companies and people belong to the Directory, not to the CRM) |
| Custom fields | `packages/core/src/custom-fields`, `apps/web/src/components/custom-fields` (inputs, values, filters, loading) |
| List page | `ModuleListPage`, `DataTable`, `useListView`, `parseView`, `FilterPanel`, columns and saved views (`components/module`, `components/directory`) |
| Record page | `ModuleRecordPage`, `RecordActivity` (`components/module`), notes and tasks (`components/crm`) |
| Forms | `FormField`, `Combobox` and other parts of `packages/ui`; `runAction` for server actions (`apps/web/src/lib/action-result.ts`) |
| CSV import and export | `packages/modules/directory/src/csv`, `components/directory/import`, `apps/web/src/lib/directory-export.ts` |
| Menu entry | one page in `components/shell/nav-registry.ts`; sidebar, phone menu and palette follow |
| Chart | `components/home` (`ChartCard`, `plots.tsx` is the only file that loads Recharts), colors `--chart-*` in `packages/ui/src/tokens.css`; always with a table |
| Task form and actions | `NewTask` (`app/(app)/crm/tasks/new-task.tsx`, asks for the record), `TaskMenu` (`components/crm/task-menu.tsx`) |
| Activity of the organization | `readAuditFeed` (`packages/core/src/kernel/audit-timeline.ts`), everybody's actions with `org.audit.values` (Owners and Admins), the own ones with `org.audit.read` |
| Print | `PrintButton` and `PrintedRows` (`components/module/print.tsx`), print rules in `app/globals.css`; the shared list and record page have them already |
| The signed-in person | `getMe`, `listDevices` (`apps/web/src/lib/account.ts`), `AccountMenu` in the top bar, `/settings/account`; name, password and sessions are changed by Better Auth from the browser, so its limit on attempts counts |
| Hourly limits | `lockUsage` and `consumeUsage` (`packages/core/src/kernel/usage.ts`, migration 0021) |

Some shared parts still live in a CRM or Directory folder. A second module that needs one moves it to a shared place instead of copying it.

## Testing

Vitest projects: `unit` (`*.test.ts`) and `int` (`*.int.test.ts`, real Postgres `orbit_test`, reset + migrate in global setup, `fileParallelism: false`). Parallel lanes use separate test databases via their worktree `.env`. Playwright e2e (`pnpm e2e`): Chromium, `next dev` on :3000, dev DB `orbit` migrated/seeded in global setup (owner creds stay in the Playwright process), fresh email per run, Mailpit REST helper, axe scans. `E2E_PROD=1` runs against `next start` (never reuses a dev server); signup helpers retry on Better Auth 429 using `x-retry-after`.

CI: `.github/workflows/ci.yml` (ubuntu, Node 26, pnpm from `packageManager`; Postgres pgvector + Mailpit services; `init.sql` via psql; worker in background during e2e; Playwright report uploaded on failure). Local full gate: `pnpm check`.

## Deployment

One Docker image (`docker/prod/Dockerfile`, app files root-owned, runs as `node`) used in three roles: `migrate` (one-shot, `orbit_owner`), `web` (`next start`, `orbit_app`), `worker` (`orbit_worker`). Staging (`docker/prod/compose.staging.yml`): Postgres + pgvector (roles created by `init-roles.sh`, not published), Caddy (automatic HTTPS, sets `X-Real-IP`, no access log so URL tokens are not logged). GitHub Actions (`deploy-staging.yml`) builds linux/arm64, pushes to GHCR and, on `develop` only, pipes a bundle (`.env` from secrets + compose/Caddy/init files) over SSH to a forced-command `deploy.sh` that validates, migrates and restarts. All endpoints and credentials are env, so moving to paid hosting or managed Postgres is a config change. Known limits (free private plan: any repo writer can deploy) in `docs/deploy/RUNBOOK.md`.
