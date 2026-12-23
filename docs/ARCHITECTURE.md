# Architecture (as built)

_Last updated: 2026-12-22 (CRM Deals T1–T8, QA agent, CSV contract)._

This describes what exists in the code today. The binding design is `docs/specs/2026-12-16-business-os-design.md`; decisions and their reasons are in `docs/DECISIONS.md`. When the code and this file disagree, fix this file in the same commit.

## Layout

| Path | Role |
|---|---|
| `apps/web` | Next.js 16 App Router (React 19). Route groups `(auth)` (signup, login, verify, reset, invite) and `(app)` (shell + Home + settings + `directory/companies`, `directory/people` lists and `[id]` record pages); `src/components/directory` (URL view parsing `parseView`, Columns menu with `localStorage`, filter panel, owner select, client-safe `members.ts`; server-only member loading stays in `src/lib/directory.ts`, never imported by client components); `src/components/shell` (one labeled 232px sidebar from `nav-registry` groups with `visibleNav` permission filtering and optional counts, drawer below 1024px, org switcher, cmdk palette with `registerCommand`); `src/components/module` (`ModuleListPage`, `ModuleRecordPage`, `useSelection`: the shared list and record layouts every module reuses); `src/lib` (auth, request context, `safe-next`, home data, invite accept). Playwright e2e in `e2e/` against dev DB `orbit` + Mailpit. Runs as DB role `orbit_app` only. |
| `apps/worker` | Node process: outbox dispatcher. Runs as DB role `orbit_worker`. |
| `packages/db` | Drizzle schema, SQL migrations (`drizzle/`), `rls.sql`, clients `appDb` / `workerDb` / `ownerDb`, currency seed. |
| `packages/core` | Platform kernel: tenancy (`withTenant`), mutation kernel, RBAC, money and tax. Test-only DB override in `@orbit/core/testing`. |
| `packages/modules/org` | Organization module: tenant creation, members/invitations/teams/org switching (`src/members`), settings/currencies/tax rates (`src/settings`). Public surface only via `./service` and `./events`. |
| `packages/modules/directory` | Core Directory (spec §9): companies and people (migrations 0013/0014). Every list/get/write applies `scopeFilter` on `owner_id`; out-of-scope → NotFound; owner changes need `update` scope team/all; people→company links must be within the caller's company-read scope; derived fields (`peopleCount`, `companyName`) respect the caller's scopes; record activity timeline (`./timeline`, reads `audit_log` by entity after the record-read check; values only with `org.audit.values`) and Home figures (`./figures`); lists use stored `name_key` columns with `(tenant_id, name_key, id)` / `(tenant_id, created_at, id)` keyset indexes (0017) and a `[sort, dir, key, id]` cursor; owner filters only narrow `visible()`; bulk archive/restore/owner (≤100 ids, `{changed, skipped}` count only, so no existence oracle); `customFields` validated against field definitions (only defined keys survive a merge; merged object ≤ 16 KB). `./csv` is a client-safe subpath using papaparse for the import/export corpus contract (P0). CSV import runs in client chunks: `importCompanies` / `importPeople` take up to 1,000 rows per call in one transaction, dedupe only against records the caller can read and skip duplicates (never update); `recordCompanyExport` / `recordPersonExport` write one audit row per export (read permission is enough; 10k row cap). Cross-table tenant FKs are composite `(tenant_id, x_id) → (tenant_id, id)` (pattern for all future modules: FK checks bypass RLS). |
| `packages/modules/crm` | CRM Deals (Phase 1, migration 0019): `pipelines`, `pipeline_stages` and `deals` with forced RLS and composite tenant FKs. `./service` exposes deals (list, get, create, update, stage move with optimistic `expectedStageId`, won/lost, archive/restore) and pipeline management, plus the board query with per-currency totals and lazy default "Sales" pipeline; `./timeline` reads deal audit history through the kernel `audit-timeline` reader; `./figures` feeds the Home "Open deals" figure; `getCrmDashboard` (via `./service`) feeds the CRM Overview widgets (deals per stage, won/lost, per owner, activity) per currency and within the caller's scope. Permissions `crm.deal.*` and `crm.pipeline.manage` are registered in core (A4); deals use the Directory `visible()` scope and tx-aware Directory link checks (A2). Public surface only via `./service`, `./events`, `./figures` and `./timeline`; the deals web UI imports the client-safe `@orbit/core/money` subpath (`./money` export on `@orbit/core` from Deals Task 1: `currencyExponent`, `formatMoney`, `parseMoney`). |
| `packages/core/src/custom-fields` | Custom field definitions per object type (migration 0015): definitions service (`org.field.manage`; immutable key and type; archive not delete; ≤ 100 active / 500 total per object type, serialized by an advisory lock), `buildCustomFieldsSchema` (pure zod validator used by modules inside their write transaction), `toFieldKey`. |
| `packages/core/src/contact` | Pure contact helpers (PR #41): `normalizeEmail`, `normalizeDomain`, `normalizeWebsite`, `normalizePhone`, `COUNTRIES` / `isCountryCode`, `personDisplayName`, `initials`; exported from the `@orbit/core` root (server-side; client files need a subpath before using them). |
| `packages/ui` | Design system: tokens (`tokens.css`, light/dark, contrast-tested), Tailwind entry `tailwind.css`, core React components. |

Module boundaries: each module's `package.json` `exports` map exposes only `./service` and `./events`, so apps (and other modules) cannot import anything else. ESLint (`eslint.config.mjs`, `no-restricted-imports`, applied to `packages/modules/**` only) additionally stops modules importing apps, other modules' non-entry paths, or relative paths into another module.

## Database and tenancy

- PostgreSQL 17 (+ pgvector), shared schema, `tenant_id uuid` on every tenant-owned table.
- Row-level security is **enabled and forced** on every table with `tenant_id`, policy `tenant_isolation`: `tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`. Applied idempotently by `packages/db/src/rls.sql` after migrations. A test fails if any tenant table lacks it.
- `withTenant(tenantId, fn)` opens a transaction and sets `app.tenant_id` with `set_config(..., true)` (transaction-local, safe with pooling). `withoutTenant(fn)` is for global tables only.
- Roles:
  - `orbit_owner`: owns schema, runs migrations. Never used by web or worker at runtime.
  - `orbit_app`: NOBYPASSRLS, DML only. The web process's only DB credential (`apps/web/src/lib/web-env.ts` allow-list loads only `DATABASE_URL_APP` and app settings from `.env`).
  - `orbit_worker`: BYPASSRLS, DML only. Used by the worker to read all tenants' outbox.
- Cross-tenant identity lookups use `SECURITY DEFINER` functions (owned by `orbit_owner`, `search_path` pinned, `EXECUTE` to `orbit_app` only): `user_memberships(p_user_id text)` and `invitation_by_token_hash(p_hash text)` (exact hash match, returns no token material). Narrow `identity_lookup` SELECT policies for `orbit_owner` on memberships/membership_roles/roles/invitations let the function read through forced RLS. A test fails on any other definer function or policy.
- Append-only/read-only enforced by grants: `audit_log` (no UPDATE/DELETE), `currencies` (no writes from app/worker).
- Ids: UUIDv7 generated app-side for tenant data; Better Auth tables use text ids (UUIDv7 strings). User references are `text`.
- Money: `bigint` minor units + `char(3)` currency; tax rates in basis points.

Migrations so far: `0000` base schema · `0001` audit append-only · `0002` tenant indexes · `0003` currencies read-only · `0004` outbox NOTIFY trigger · `0005` outbox `available_at` (backoff) · `0006` `user_memberships` · `0007` trimmed lowercase email CHECK · `0008` `invitation_by_token_hash` + trimmed invitation email CHECK · `0009` unique `tax_rates (tenant_id, lower(name))` where active and `teams (tenant_id, lower(name))`.

## Write path (mutation kernel)

`defineMutation({ input: zod, permission, run })` → validate (Zod → `ValidationError`) → permission check with `can(grants, permission)` (→ `ForbiddenError`, before any transaction) → `withTenant(ctx.tenantId)` transaction → `run({ tx, ctx, input, scope, audit, emit })` (`defineQuery`: `run({ tx, ctx, input, scope })`) → queued audit rows and outbox events written in the same transaction, in order. All-or-nothing. JSON payloads are bigint-safe (bigint → decimal string). `defineQuery` is the read counterpart. Services must not call one mutation inside another (each opens its own transaction); inside one transaction use `writeAudit`/`emitEvent` directly.

## RBAC

Permissions are `module.resource.action`. Core module permissions (Directory, CRM) are registered in `packages/core/src/rbac/permissions.ts` so signup grants include them (DECISIONS 2026-12-21 A4). Grants carry a scope `own | team | all`; `can()` returns the widest matching scope; wildcards are trailing `.*` prefixes and `*`. `scopeFilter(ctx, scope, ownerColumn)` turns a scope into a SQL condition. `defaultRoleGrants(roleKey)` expands the four system roles (owner, admin, member, viewer) into concrete permissions at tenant creation.

## Events and worker

Every mutation writes `outbox_events` rows. Trigger `pg_notify('outbox', …)` wakes the worker; a 2 s poll is the fallback. The dispatcher claims one event per short transaction (`FOR UPDATE SKIP LOCKED`, `available_at <= now()`), runs all handlers for the type (30 s timeout each), marks processed, or on failure increments `attempts`, stores `last_error`, and backs off exponentially (max 1 h, 10 attempts). Handlers must be idempotent. pg-boss is not used in 0A (planned for scheduled jobs from 0B). The worker loads an allow-listed env (`apps/worker/src/env.ts`: `DATABASE_URL_WORKER` only; a `.env` file is optional) and has no grants on the Better Auth tables (migration 0012; `authSchema` in `@orbit/db` lists them and a test checks every one is revoked — each new auth-table migration must `REVOKE ALL … FROM orbit_worker`).

## Authentication

Better Auth (Drizzle adapter on hand-written tables, no Better Auth migrations), email + password with required verification, Argon2id (`@node-rs/argon2`). Emails normalized `trim().toLowerCase()` in a before-hook, with a DB CHECK backstop. `BETTER_AUTH_URL` is required in production (links are never built from the Host header); `trustedOrigins` is that origin only. Signup carries `orgName`; `databaseHooks.user.create.after` calls `createOrganization` (one transaction: tenant in trial for 14 days, 4 system roles, owner membership, base currency, audit + `org.tenant.created`). If that fails, the user is deleted and the original error is returned. Duplicate signup returns a generic success (no account enumeration). `getRequestContext()` resolves session → active tenant (validated against `user_memberships`) → grants and team members.

Mail: nodemailer over SMTP (Mailpit in dev).

Email verification does not sign the user in: the link lands on `/login?verified=1`. Post-auth redirect targets (`?next=`) pass through `safeNext()` (same-origin path only; control chars, backslashes and protocol-relative results rejected) and must be used verbatim. Invite accept needs only a session (no active tenant) and then switches to the joined org. All responses carry `X-Frame-Options: DENY`, a full CSP (`default-src 'self'`; `script-src`/`style-src` allow `'unsafe-inline'` as an interim until a nonce-based CSP; `'unsafe-eval'` only in dev; `frame-ancestors 'none'`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and in production HSTS (`next.config.ts`).

Rate limiting: Better Auth's limiter with `storage: "database"` (table `rate_limit`, migration 0011), so the count is shared by all web processes; production only. Client IP comes only from `TRUSTED_IP_HEADER` (default `x-real-ip`), which the reverse proxy overwrites; X-Forwarded-For is never read. Limits are per IP and path (Better Auth defaults). Startup check: `assertProductionConfig` (`web-env.ts`) runs at `next start` (phase `PHASE_PRODUCTION_SERVER`) and refuses a non-https `BETTER_AUTH_URL` or a weak/example secret; escape hatch only `E2E_PROD=1` with a loopback URL.

## Web UI

Shell strings via `t()` (`@orbit/core/i18n`, client-safe subpath). Tailwind v4 compiles `@orbit/ui/tailwind.css` with `@source` over `packages/ui/src`; Geist / Geist Mono via next/font. Theme in localStorage `orbit-theme`, applied by an inline pre-paint script. Palette commands and nav items are filtered by the user's permissions client-side for display only; every action is authorized in the service layer. Home's activity feed shows action, actor and time only (no before/after), and only with `org.audit.read`.

Settings (`(app)/settings/*`): each page calls `guardPage(permission)` server-side (`forbidden()` → `forbidden.tsx`; `experimental.authInterrupts`), each page has an `actions.ts`; `action-result.ts` maps `ValidationError` → field errors, Forbidden/Conflict/NotFound → toast `t("errors.<code>")`, rethrows anything else. Reads go through module queries only (`listMembers` with `roleIds`, `listRoles`, `listTeams`, `listTaxRates`, …). Invite emails are sent by the web action after the service commits, to the stored email, link from `BETTER_AUTH_URL`. Invitations: 50 per tenant per 60 min (advisory lock), re-invite revokes the pending one. Dialogs opened from state restore focus via `use-return-focus`. 403/not-found under streaming return HTTP 200 with noindex (see DECISIONS).

## Testing

Vitest projects: `unit` (`*.test.ts`) and `int` (`*.int.test.ts`, real Postgres `orbit_test`, reset + migrate in global setup, `fileParallelism: false`). Parallel lanes use separate test databases via their worktree `.env`. Playwright e2e (`pnpm e2e`): Chromium, `next dev` on :3000, dev DB `orbit` migrated/seeded in global setup (owner creds stay in the Playwright process), fresh email per run, Mailpit REST helper, axe scans. `E2E_PROD=1` runs against `next start` (never reuses a dev server); signup helpers retry on Better Auth 429 using `x-retry-after`.

CI: `.github/workflows/ci.yml` (ubuntu, Node 26, pnpm from `packageManager`; Postgres pgvector + Mailpit services; `init.sql` via psql; worker in background during e2e; Playwright report uploaded on failure). Local full gate: `pnpm check`.

## Deployment

One Docker image (`docker/prod/Dockerfile`, app files root-owned, runs as `node`) used in three roles: `migrate` (one-shot, `orbit_owner`), `web` (`next start`, `orbit_app`), `worker` (`orbit_worker`). Staging (`docker/prod/compose.staging.yml`): Postgres + pgvector (roles created by `init-roles.sh`, not published), Caddy (automatic HTTPS, sets `X-Real-IP`, no access log so URL tokens are not logged). GitHub Actions (`deploy-staging.yml`) builds linux/arm64, pushes to GHCR and, on `develop` only, pipes a bundle (`.env` from secrets + compose/Caddy/init files) over SSH to a forced-command `deploy.sh` that validates, migrates and restarts. All endpoints and credentials are env, so moving to paid hosting or managed Postgres is a config change. Known limits (free private plan: any repo writer can deploy) in `docs/deploy/RUNBOOK.md`.
