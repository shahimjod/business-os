# Phase 0A — Core Platform Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running multi-tenant app where a person signs up, gets their own organization, invites teammates, manages roles, teams, currencies and tax rates, inside the real app shell and design system, with every write permission-checked, audited, emitting an event, and isolated per tenant by Postgres RLS.

> **As-built notes (2026-12-17):** pg-boss was removed from the worker in Task 7 (outbox uses LISTEN/NOTIFY + 2s poll; pg-boss returns in 0B for scheduled jobs). Vitest uses `vitest.config.ts` projects (`unit`, `int`), not `vitest.workspace`. Root gate script is `pnpm check`. See `TASK_TRACKER.md` rulings.

**Architecture:** pnpm + Turborepo monorepo. `apps/web` (Next.js 16) and `apps/worker` (Node, pg-boss) both call services built on `packages/core`, which runs every mutation through one kernel: validate → permission → tenant transaction → write + audit + outbox. `packages/db` owns the Drizzle schema, migrations and an idempotent RLS script that covers every table with a `tenant_id` column.

**Tech Stack:** Node 26, pnpm, Turborepo, TypeScript (strict), Next.js 16 / React 19, PostgreSQL 17 + pgvector (Docker), Drizzle ORM + drizzle-kit, Better Auth, pg-boss, Zod, Tailwind CSS v4, shadcn/ui (Radix), cmdk, Motion, Vitest, Playwright + @axe-core/playwright, Mailpit, MinIO.

**Spec:** `docs/specs/2026-12-16-business-os-design.md` (companion: `docs/01-vision-research-recommendations.md`)

**Out of scope here (Phase 0B plan):** Stripe billing & seat enforcement, platform super-admin & impersonation, API keys + `/api/v1` + webhooks, data export / tenant deletion, OAuth (Google/Microsoft), magic link, TOTP 2FA, notifications center, files/S3, audit log viewer UI, custom-field definitions UI, FX rate fetch job, region routing beyond the `tenants.region` column.

## Global Constraints

- Project root: `D:\claude projects\business-os`. All scripts are Node/pnpm scripts — no bash-only scripts (Windows dev machine).
- TypeScript `strict: true`; no `any` in `packages/core` or `packages/modules/*` (eslint `@typescript-eslint/no-explicit-any: error` there).
- Money: `bigint` minor units + `char(3)` ISO 4217 code. Never `number`/float for money.
- Every tenant-owned table: `tenant_id uuid not null`, RLS enabled **and forced**, policy `tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`.
- App DB role `orbit_app`: `NOSUPERUSER NOBYPASSRLS`, not table owner. Migrations run as `orbit_owner`.
- Tenant context set only via `set_config('app.tenant_id', $1, true)` (transaction-local).
- Every mutation: audit row (`via` ∈ `ui|api|ai|workflow|system`) + outbox event in the same transaction.
- Primary keys: UUIDv7, generated app-side (`uuidv7` npm package).
- Permissions are strings `module.resource.action`; record scope ∈ `own|team|all`.
- `tenants.region text not null default 'us'`; `tenants.trial_ends_at` = signup + 14 days.
- All UI strings go through `t()` (English catalog); dates/numbers via `Intl`.
- UI: Geist Sans + Geist Mono, 4px spacing grid, radius 6px/8px, base text 14px, motion 120–200ms ease-out, `prefers-reduced-motion` honored, WCAG 2.2 AA.
- Module boundary (eslint `no-restricted-imports`): `packages/modules/*` may import only `@orbit/core`, `@orbit/db`, `@orbit/ui`, and other modules' `service`/`events` entry points.

## Review Focus

1. **Pooled connection leaks tenant context** — a query on a reused connection outside `withTenant` must see zero tenant rows, never the previous tenant's. Test in Task 3.
2. **Invitation token misuse** — expired, already-accepted, revoked, or accepted by a different email must all be rejected. Tests in Task 9.
3. **Last Owner lockout** — removing or demoting the only Owner of an org must be refused. Test in Task 9.
4. **Zero- and three-decimal currencies** — JPY (0) and KWD (3) amounts must parse, round and format correctly. Tests in Task 4.
5. **Duplicate signup by email case** — `Ana@x.com` and `ana@x.com` are the same user; second signup fails cleanly. Test in Task 8.

---

## File Structure

```
business-os/
  package.json  pnpm-workspace.yaml  turbo.json  tsconfig.base.json  eslint.config.mjs
  docker-compose.yml  .env.example  .gitignore  vitest.workspace.ts
  .github/workflows/ci.yml
  docker/postgres/init.sql                      roles orbit_owner/orbit_app, databases orbit + orbit_test, pgvector
  packages/db/
    src/schema/{tenancy,auth,rbac,kernel,settings}.ts   tables by concern
    src/schema/index.ts
    src/client.ts                                pools: ownerDb (migrations/tests), appDb (web), workerDb (worker)
    src/rls.sql                                  idempotent DO-block applying RLS to every tenant_id table
    src/migrate.ts                               runs drizzle migrations then rls.sql (as owner)
    src/seed.ts                                  currencies seed (ISO 4217 + exponent)
    test/global-setup.ts                         reset orbit_test, migrate
  packages/core/
    src/tenancy/with-tenant.ts
    src/money/{money.ts,currencies.ts}  src/tax/compute.ts
    src/rbac/{permissions.ts,can.ts,scope.ts,default-roles.ts}
    src/kernel/{context.ts,mutation.ts,audit.ts,outbox.ts,errors.ts}
    src/i18n/{t.ts,en.ts}
    src/index.ts
  packages/modules/org/                          org settings, members, invites, teams, tax rates, currencies
    src/{service.ts,events.ts,schemas.ts}  test/*.test.ts
  packages/ui/
    src/tokens.css  src/tailwind.css  src/components/*  src/lib/cn.ts
    scripts/check-contrast.ts
  apps/worker/src/{index.ts,outbox-dispatcher.ts,handlers.ts}
  apps/web/
    src/lib/{auth.ts,auth-client.ts,request-context.ts,mailer.ts}
    src/app/(auth)/{signup,login,verify,reset,invite/[token]}/page.tsx
    src/app/(app)/layout.tsx  (app)/page.tsx  (app)/settings/{organization,members,teams,tax-rates,currencies}/page.tsx
    src/components/shell/{app-shell.tsx,module-rail.tsx,sidebar.tsx,command-palette.tsx,org-switcher.tsx}
    e2e/{signup.spec.ts,members.spec.ts,isolation.spec.ts,helpers/mailpit.ts}  playwright.config.ts
```

---

### Task 1: Monorepo, toolchain, local services

**Files:**
- Create: root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.gitignore`, `.env.example`, `docker-compose.yml`, `docker/postgres/init.sql`, `vitest.workspace.ts`; package skeletons (`package.json` + `src/index.ts` + `tsconfig.json`) for `packages/{db,core,ui,modules/org}`, `apps/worker`; `apps/web` via `create-next-app` (TS, App Router, Tailwind, `src/` dir).
- Test: `packages/core/src/index.test.ts` (sanity).

**Interfaces:**
- Produces: package names `@orbit/db`, `@orbit/core`, `@orbit/ui`, `@orbit/module-org`, `@orbit/web`, `@orbit/worker`. Root scripts: `dev`, `build`, `lint`, `typecheck`, `test` (unit), `test:int` (integration, needs DB), `e2e`, `db:migrate`, `db:seed`, `services:up` (`docker compose up -d --wait`).
- `.env.example` keys: `DATABASE_URL_OWNER`, `DATABASE_URL_APP`, `DATABASE_URL_WORKER`, `DATABASE_URL_TEST_OWNER`, `DATABASE_URL_TEST_APP`, `DATABASE_URL_TEST_WORKER`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:3000`, `SMTP_HOST=localhost`, `SMTP_PORT=1025`, `MAILPIT_API=http://localhost:8025`, `S3_ENDPOINT=http://localhost:9000`.

- [x] **Step 1:** `npm i -g pnpm@latest` (git repo, branch `phase-0a-core-platform` and `.gitignore` already exist — extend `.gitignore`, don't replace it). Verify: `pnpm -v` prints a version.
- [x] **Step 2:** Write workspace + turbo + tsconfig + eslint config (boundary rule and `no-explicit-any` per Global Constraints).
- [x] **Step 3:** `docker-compose.yml`: `pgvector/pgvector:pg17` on 5432 with `init.sql` mounted to `/docker-entrypoint-initdb.d`, healthcheck `pg_isready`; `axllent/mailpit` (1025/8025); `minio/minio` (9000/9001). `init.sql` creates roles `orbit_owner` (LOGIN), `orbit_app` (LOGIN NOSUPERUSER NOBYPASSRLS) and `orbit_worker` (LOGIN NOSUPERUSER BYPASSRLS — cross-tenant system process, DML only, never table owner), databases `orbit` and `orbit_test` owned by `orbit_owner`, `CREATE EXTENSION vector` in both, grants `orbit_app` and `orbit_worker` CONNECT + USAGE on schema `public` + default privileges SELECT/INSERT/UPDATE/DELETE on tables and USAGE on sequences created by `orbit_owner`. The web app never holds owner or worker credentials at runtime.
- [x] **Step 4:** Sanity test `expect(1 + 1).toBe(2)` in `packages/core/src/index.test.ts`.
- [x] **Step 5:** Run `pnpm install && pnpm services:up && pnpm typecheck && pnpm lint && pnpm test`. Expected: all pass; `docker compose ps` shows 3 services running, postgres healthy.
- [x] **Step 6:** Commit `chore: monorepo scaffold, toolchain, local services`.

---

### Task 2: Core schema and migrations

**Files:**
- Create: `packages/db/src/schema/{tenancy,auth,rbac,kernel,settings,index}.ts`, `src/client.ts`, `src/migrate.ts`, `src/seed.ts`, `drizzle.config.ts`, `test/global-setup.ts`, `test/schema.int.test.ts`.

**Interfaces:**
- Produces tables (all `id uuid pk`, `created_at timestamptz default now()`; tenant tables also `tenant_id uuid not null references tenants(id) on delete cascade`):
  - `tenants`: `name text`, `slug text unique`, `region text not null default 'us'`, `base_currency char(3) not null default 'USD'`, `time_zone text not null default 'UTC'`, `fiscal_year_start_month smallint not null default 1`, `trial_ends_at timestamptz`, `status text not null default 'trial'` (`trial|active|read_only`).
  - Better Auth tables `user`, `session`, `account`, `verification` (generate with `@better-auth/cli generate` for the Drizzle adapter; add `session.active_tenant_id uuid null`). `user.email` stored lowercase, unique.
  - `memberships` (tenant): `user_id`, `status` (`active|removed`), unique `(tenant_id, user_id)`.
  - `roles` (tenant): `name`, `key text` (`owner|admin|member|viewer|custom`), `is_system bool`.
  - `role_permissions` (tenant): `role_id`, `permission text`, `scope text` (`own|team|all`), unique `(role_id, permission)`.
  - `membership_roles` (tenant): `membership_id`, `role_id`.
  - `teams` (tenant): `name`; `team_members` (tenant): `team_id`, `user_id`, unique pair.
  - `invitations` (tenant): `email` (lowercase), `role_id`, `token_hash text unique`, `invited_by`, `expires_at`, `accepted_at null`, `revoked_at null`.
  - `audit_log` (tenant): `actor_user_id null`, `via text`, `action text`, `entity_type text`, `entity_id uuid`, `before jsonb null`, `after jsonb null`, `ip text null`, `user_agent text null`. Index `(tenant_id, created_at desc)`.
  - `outbox_events` (tenant): `type text`, `payload jsonb`, `processed_at null`, `attempts int default 0`, `last_error text null`. Partial index `where processed_at is null`.
  - `activities` (tenant): `subject_type text`, `subject_id uuid`, `kind text`, `body jsonb`, `actor_user_id null`. Index `(tenant_id, subject_type, subject_id, created_at desc)`.
  - `field_definitions` (tenant): `object_type`, `key`, `label`, `type` (simple types listed in spec "Calls from the builder review"), `options jsonb`, `required bool`, unique `(tenant_id, object_type, key)`.
  - `currencies` (global): `code char(3) pk`, `name`, `exponent smallint`. `tenant_currencies` (tenant): `code`, `enabled bool`, unique `(tenant_id, code)`.
  - `tax_rates` (tenant): `name`, `rate_bps int` (basis points, 2000 = 20%), `inclusive bool`, `compound bool`, `region_tag text null`, `reverse_charge bool`, `archived_at null`.
- `client.ts`: `ownerDb(url?: string)`, `appDb(url?: string, opts?: { max?: number })`, `workerDb(url?: string)` → Drizzle instances on `pg` Pools.
- `migrate.ts`: `migrate(opts: { url: string }): Promise<void>` — drizzle migrations, then executes `src/rls.sql`. Create `src/rls.sql` in this task containing only a comment; Task 3 fills it.
- `seed.ts`: `seedCurrencies(db)` upserts the ISO 4217 list with exponents (must include USD 2, EUR 2, GBP 2, JPY 0, KWD 3, INR 2, AED 2).

- [x] **Step 1: Failing test** `schema.int.test.ts`: after global setup migrates `orbit_test`, `select table_name from information_schema.columns where column_name='tenant_id'` contains every tenant table above; `currencies` row `JPY` has `exponent = 0`.
- [x] **Step 2:** Run `pnpm --filter @orbit/db test:int` → FAIL (tables missing).
- [x] **Step 3:** Implement schema, generate migration (`drizzle-kit generate`), `migrate.ts`, `seed.ts`, global setup (drop+recreate `public` schema in `orbit_test` as owner, re-grant, migrate, seed).
- [x] **Step 4:** Run test → PASS. Also `pnpm db:migrate && pnpm db:seed` against `orbit` → no errors.
- [x] **Step 5:** Commit `feat(db): core schema, migrations, currency seed`.

---

### Task 3: RLS and tenant transactions

**Files:**
- Create: `packages/db/src/rls.sql`, `packages/core/src/tenancy/with-tenant.ts`, `packages/core/test/rls.int.test.ts`.

**Interfaces:**
- Consumes: `appDb`, `ownerDb`, `migrate` (Task 2).
- Produces: `withTenant<T>(tenantId: string, fn: (tx: AppTx) => Promise<T>): Promise<T>` — transaction on `appDb`, first statement `select set_config('app.tenant_id', $1, true)`, then `fn`. `type AppTx` = the Drizzle transaction type. `withoutTenant<T>(fn: (tx: AppTx) => Promise<T>)` for global/auth tables only.
- `rls.sql`: `DO $$ … $$` block that, for every `public` table with a `tenant_id` column, runs `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, `DROP POLICY IF EXISTS tenant_isolation`, and `CREATE POLICY tenant_isolation USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (same)`. Idempotent.

- [x] **Step 1: Failing tests** in `rls.int.test.ts`, generated per table from `information_schema` so future tables are covered automatically:
  - `it.each(tenantTables)('%s: tenant B cannot read tenant A rows')` — owner inserts a minimal row for tenant A via a per-table fixture factory map (the test fails loudly if a tenant table has no factory); `withTenant(B, …count(*))` → `0`; `withTenant(A, …)` → `1`.
  - `it.each(tenantTables)('%s: cannot insert row for another tenant')` — inside `withTenant(B)`, insert with `tenant_id = A` rejects with `new row violates row-level security policy`.
  - `'reused pooled connection outside withTenant sees no rows'` — `appDb(url, { max: 1 })`; run `withTenant(A, …)`; then bare `select count(*) from memberships` on the same pool → `0`.
  - `'every tenant table has RLS forced'` — `select relname from pg_class where relrowsecurity and relforcerowsecurity` ⊇ tenantTables.
- [x] **Step 2:** Run `pnpm --filter @orbit/core test:int` → FAIL.
- [x] **Step 3:** Implement `rls.sql` (wired into `migrate`) and `with-tenant.ts`.
- [x] **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(core): forced RLS tenant isolation and withTenant`.

---

### Task 4: Money and tax

**Files:**
- Create: `packages/core/src/money/{money.ts,currencies.ts}`, `packages/core/src/tax/compute.ts`, tests `packages/core/src/money/money.test.ts`, `packages/core/src/tax/compute.test.ts`.

**Interfaces:**
- Produces:
  - `type Money = { amount: bigint; currency: string }`; `type Ratio = { num: bigint; den: bigint }`
  - `currencyExponent(code: string): number` (static table mirroring the seed; throws `UnknownCurrencyError`)
  - `parseMoney(input: string, currency: string): Money` (decimal string → minor units; rejects more decimals than the exponent)
  - `formatMoney(m: Money, locale = 'en-US'): string` via `Intl.NumberFormat`
  - `addMoney(a: Money, b: Money): Money`, `multiplyMoney(m: Money, factor: Ratio, rounding?: 'half_even' | 'half_up'): Money` — throw `CurrencyMismatchError` on mixed currencies.
  - `type TaxRate = { id: string; rateBps: number; inclusive: boolean; compound: boolean }`
  - `computeLine(input: { unitPrice: Money; quantity: Ratio; taxes: TaxRate[] }): Totals` where `Totals = { net: Money; tax: Money; gross: Money; taxByRate: Record<string, Money> }`
  - `computeDocument(lines: Array<Parameters<typeof computeLine>[0]>, mode: 'per_line' | 'per_document'): Totals`
  - Default rounding `half_even`. Compound taxes apply to net + preceding non-compound taxes, in array order.

- [x] **Step 1: Failing tests** (exact values):
  - `parseMoney('19.99','USD').amount` → `1999n`; `parseMoney('1500','JPY').amount` → `1500n`; `parseMoney('1.5','JPY')` throws; `parseMoney('2.125','KWD').amount` → `2125n`.
  - `formatMoney({amount: 2125n, currency:'KWD'})` contains `2.125`; `formatMoney({amount:1500n, currency:'JPY'})` contains `1,500` and no `.`.
  - `addMoney(usd, eur)` throws `CurrencyMismatchError`.
  - Exclusive 20%: unit 10.00 USD × 3 → net `3000n`, tax `600n`, gross `3600n`.
  - Inclusive 20%: unit 12.00 USD × 1 → gross `1200n`, net `1000n`, tax `200n`.
  - Compound: 10% then compound 5% on 100.00 USD → taxByRate `1000n` and `550n`, tax `1550n`.
  - Rounding: 3 lines of 0.10 USD at 7.5% — `per_line` tax `3n`; `per_document` tax `2n`.
- [x] **Step 2:** Run `pnpm --filter @orbit/core test` → FAIL.
- [x] **Step 3:** Implement with `bigint` arithmetic only; helper `roundDiv(num: bigint, den: bigint, mode): bigint`.
- [x] **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(core): bigint money and tax computation`.

---

### Task 5: RBAC

**Files:**
- Create: `packages/core/src/rbac/{permissions.ts,can.ts,scope.ts,default-roles.ts}`, test `packages/core/src/rbac/rbac.test.ts`.

**Interfaces:**
- Produces:
  - `type Scope = 'own' | 'team' | 'all'`; `type Grant = { permission: string; scope: Scope }`
  - `registerPermissions(module: string, perms: readonly string[]): void`; `allPermissions(): string[]`
  - Org permissions registered: `org.settings.read`, `org.settings.update`, `org.member.read`, `org.member.invite`, `org.member.update`, `org.member.remove`, `org.team.manage`, `org.tax.manage`, `org.currency.manage`, `org.audit.read`.
  - `can(grants: Grant[], permission: string): Scope | null` — widest scope wins (`all` > `team` > `own`); wildcards `org.*` and `*`.
  - `scopeFilter(ctx: { userId: string; teamUserIds: string[] }, scope: Scope, ownerColumn: AnyPgColumn): SQL | undefined` — `own` → `owner = userId`; `team` → `owner in (userId, ...teamUserIds)`; `all` → `undefined`.
  - `registerPermissions` takes an optional third arg `memberWritable?: readonly string[]` (perms a Member gets at `own` scope; org module passes none).
  - `defaultRoleGrants(roleKey: 'owner'|'admin'|'member'|'viewer', permissions: string[] = allPermissions()): Grant[]` — expands to concrete permission strings at role-creation time (no suffix wildcards). owner and admin: `[{permission:'*', scope:'all'}]` (they differ only by role key, which Task 9's last-owner rule reads); member: every registered `*.read` permission at `all` + every `memberWritable` permission at `own`; viewer: every `*.read` permission at `all`.

- [x] **Step 1: Failing tests:** `can([{permission:'org.*',scope:'all'}],'org.member.invite')` → `'all'`; `own`+`team` grants → `'team'`; unknown permission → `null`; `scopeFilter` for `own`/`team`/`all` renders the expected SQL (via `new PgDialect().sqlToQuery`); `defaultRoleGrants('viewer')` contains nothing matching `/\.(create|update|invite|remove|manage)$/`; `defaultRoleGrants('member')` contains `org.member.read` and not `org.member.invite`.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(core): permissions, scopes, default roles`.

---

### Task 6: Mutation kernel (audit + outbox)

**Files:**
- Create: `packages/core/src/kernel/{context.ts,errors.ts,audit.ts,outbox.ts,mutation.ts}`, test `packages/core/test/kernel.int.test.ts`.

**Interfaces:**
- Consumes: `withTenant` (T3), `can` (T5).
- Produces:
  - `type RequestContext = { userId: string | null; tenantId: string; grants: Grant[]; teamUserIds: string[]; via: 'ui'|'api'|'ai'|'workflow'|'system'; ip?: string; userAgent?: string }`
  - Errors: `ForbiddenError`, `NotFoundError`, `ValidationError` (carries Zod issues), `ConflictError` — each has a `code: string`.
  - `defineMutation<I, O>(def: { name: string; permission: string; input: ZodType<I>; run: (args: { tx: AppTx; ctx: RequestContext; input: I; scope: Scope; emit: (type: string, payload: unknown) => void; audit: (e: { action: string; entityType: string; entityId: string; before?: unknown; after?: unknown }) => void }) => Promise<O> }): (ctx: RequestContext, rawInput: unknown) => Promise<O>`
  - Order: parse (→ `ValidationError`) → `can` (→ `ForbiddenError`) → `withTenant(ctx.tenantId)` → `run` → insert queued audit rows + outbox events in the same tx → commit. Any throw rolls back everything.
  - `defineQuery<I, O>(def: { name: string; permission: string; input: ZodType<I>; run: (args: { tx: AppTx; ctx: RequestContext; input: I; scope: Scope }) => Promise<O> })` — same flow without audit/emit.
  - Low-level helpers for system flows that cannot use `defineMutation` (e.g. creating a tenant before it exists): `writeAudit(tx: AppTx, ctx: RequestContext, e: AuditEntry): Promise<void>` and `emitEvent(tx: AppTx, ctx: RequestContext, type: string, payload: unknown): Promise<void>`; `defineMutation` uses them internally.

- [x] **Step 1: Failing tests:** a test mutation inserting a `teams` row, auditing and emitting `org.team.created` → afterwards 1 team, 1 `audit_log` row (`via` from ctx, `after.name` set), 1 `outbox_events` row (`type='org.team.created'`); a variant that throws after emitting → 0 teams, 0 audit, 0 outbox; ctx without the grant → `ForbiddenError`, nothing written; bad input → `ValidationError` whose issues include the field path.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(core): mutation kernel with atomic audit and outbox`.

---

### Task 7: Worker and outbox dispatcher

**Files:**
- Create: `apps/worker/src/{index.ts,outbox-dispatcher.ts,handlers.ts}`, test `apps/worker/test/dispatcher.int.test.ts`; migration adding trigger `outbox_notify` (`AFTER INSERT ON outbox_events … pg_notify('outbox', NEW.id::text)`).

**Interfaces:**
- Consumes: `outbox_events`, `workerDb` (dispatcher is a cross-tenant system process; role `orbit_worker` bypasses RLS).
- Produces:
  - `registerHandler(type: string, handler: (event: { id: string; tenantId: string; type: string; payload: unknown }) => Promise<void>): void` (`type` may be `'*'`).
  - `dispatchBatch(opts?: { limit?: number }): Promise<{ processed: number; failed: number }>` — selects unprocessed events with `attempts < 10` `FOR UPDATE SKIP LOCKED` ordered by `id`, runs matching handlers, sets `processed_at` on success; on failure increments `attempts`, stores `last_error`, leaves it unprocessed.
  - `index.ts`: starts pg-boss, schedules a dispatch job every 2s, and `LISTEN outbox` triggers an immediate dispatch.
  - Handlers must be idempotent; the stable event `id` is passed.

- [x] **Step 1: Failing tests:** two events + succeeding handler → `{processed: 2}`, both `processed_at` set; failing handler → `attempts=1`, `last_error` set, `processed_at` null; two concurrent `dispatchBatch` calls → handler call count equals event count; event with `attempts=10` is not picked.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(worker): outbox dispatcher with retries and skip-locked`.

---

### Task 8: Authentication and signup

**Files:**
- Create: `apps/web/src/lib/{auth.ts,auth-client.ts,request-context.ts,mailer.ts}`, `apps/web/src/app/api/auth/[...all]/route.ts`, `packages/modules/org/src/{service.ts,events.ts,schemas.ts}` (signup part), test `packages/modules/org/test/signup.int.test.ts`.

**Interfaces:**
- Consumes: kernel (T6), `defaultRoleGrants` (T5), schema (T2).
- Produces:
  - Better Auth with Drizzle adapter, `emailAndPassword: { enabled: true, requireEmailVerification: true }`, argon2id hashing (`@node-rs/argon2`), verification + reset emails through nodemailer → Mailpit in dev. Emails normalized with `trim().toLowerCase()` before create/lookup.
  - Cross-tenant identity lookups never use owner credentials. Add a migration with `SECURITY DEFINER` functions owned by `orbit_owner`, `EXECUTE` granted to `orbit_app`, `search_path` pinned: `user_memberships(p_user_id uuid)` → `(tenant_id, tenant_name, status, role_keys text[])` for active memberships. Add their names to the RLS test's allow-list of non-table objects.
  - `createOrganization(input: { userId: string; name: string }): Promise<{ tenantId: string }>` (org service, `via:'system'`, not a `defineMutation`): generates the tenant id app-side, inserts the `tenants` row (global table) via `withoutTenant`, then `withTenant(newId)` for the rest, using `writeAudit`/`emitEvent` (Task 6). Creates tenant (`trial_ends_at = now + 14 days`, `status='trial'`, unique slug from name), the 4 system roles from `defaultRoleGrants`, membership + `owner` role for the user, enables the base currency, audit + event `org.tenant.created`. Called from Better Auth `databaseHooks.user.create.after` with the org name entered at signup.
  - `getRequestContext(): Promise<RequestContext>` — reads session and `active_tenant_id` (falls back to the first active membership and persists it), loads grants from membership roles and team user ids; redirects to `/login` without a session.

- [x] **Step 1: Failing tests:** `createOrganization` → tenant with `trial_ends_at` within 1 minute of now+14d, 4 system roles, owner membership with role key `owner`, 1 audit row, 1 `org.tenant.created` event; signing up `Ana@X.com` then `ana@x.com` → second fails with a user-exists error and exactly 1 user exists.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(auth): email signup with verification creates organization`.

---

### Task 9: Members, invitations, roles, teams, org switching

**Files:**
- Modify: `packages/modules/org/src/{service.ts,events.ts,schemas.ts}`.
- Test: `packages/modules/org/test/members.int.test.ts`, `packages/modules/org/test/teams.int.test.ts`.

**Interfaces:**
- Consumes: `defineMutation`/`defineQuery` (T6).
- Produces (all `(ctx, input)`):
  - `inviteMember({ email, roleId })` → `{ invitationId, token }` — token 32 random bytes base64url, stored as sha256 hash, expires in 7 days, event `org.member.invited` (payload never contains the token). The service does not send email; it returns the token and the caller (web server action, Task 13) emails the `/invite/<token>` link after commit. Email already an active member → `ConflictError('already_member')`.
  - `acceptInvitation({ token })` — needs only `ctx.userId`; looks up by hash through a new `SECURITY DEFINER` function `invitation_by_token_hash(p_hash text)` → `(id, tenant_id, email, role_id, expires_at, accepted_at, revoked_at)` (same pattern as Task 8's `user_memberships`), then does the writes inside `withTenant(tenant_id)`. Rejects expired, accepted, revoked, or session email ≠ invitation email (`ForbiddenError('invitation_invalid')`). Creates membership + role, sets `accepted_at`, event `org.member.joined`, returns `{ tenantId }`.
  - `revokeInvitation({ invitationId })`.
  - `listMembers()` → `{ userId: string; name: string; email: string; roles: string[]; teams: string[] }[]`; `listInvitations()` (pending only).
  - `changeMemberRole({ userId, roleId })`, `removeMember({ userId, reassignToUserId })` — both refuse to leave zero active Owners (`ConflictError('last_owner')`). `removeMember` sets membership `removed` and emits `org.member.removed` with `reassignToUserId` (modules subscribe later, per spec "Record scope").
  - `createTeam({ name })`, `renameTeam({ teamId, name })`, `deleteTeam({ teamId })`, `setTeamMembers({ teamId, userIds })`.
  - `listMyOrganizations()` (by `ctx.userId`, via `user_memberships`) and `switchOrganization({ tenantId })` — verifies active membership, updates `session.active_tenant_id`.

- [x] **Step 1: Failing tests:** invite + accept happy path; expired token rejected; reused token rejected; revoked rejected; wrong-email acceptance rejected; inviting an existing member → `already_member`; demoting the sole owner → `last_owner`; removing the sole owner → `last_owner`; with two owners, demotion succeeds; member role (no `org.member.invite`) → `ForbiddenError`; `switchOrganization` to a tenant without membership → `ForbiddenError`; team create/rename/delete each write an audit row.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(org): members, invitations, roles, teams, org switching`.

---

### Task 10: Org settings, currencies, tax rates

**Files:**
- Modify: `packages/modules/org/src/{service.ts,schemas.ts,events.ts}`.
- Test: `packages/modules/org/test/settings.int.test.ts`.

**Interfaces:**
- Produces:
  - `getOrganization()`, `updateOrganization({ name?, baseCurrency?, timeZone?, fiscalYearStartMonth? })` — `timeZone` ∈ `Intl.supportedValuesOf('timeZone')` or `UTC`; `baseCurrency` must exist in `currencies` and is auto-enabled; month 1–12.
  - `listCurrencies()` (all with `enabled` flag), `setCurrencyEnabled({ code, enabled })` — disabling the base currency → `ConflictError('base_currency')`.
  - `listTaxRates({ includeArchived?: boolean })`, `createTaxRate({ name, rateBps: 0..100000, inclusive, compound, regionTag?, reverseCharge })`, `updateTaxRate({ id, ...partial })`, `archiveTaxRate({ id })`, `restoreTaxRate({ id })`.

- [x] **Step 1: Failing tests:** invalid time zone → `ValidationError`; unknown currency → `ValidationError`; disabling base currency → `base_currency`; tax rate create/update/archive each audited with before/after; archived excluded unless `includeArchived`.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(org): organization profile, currencies, tax rates`.

---

### Task 11: Design system v1

**Files:**
- Create: `packages/ui/src/tokens.css`, `src/tailwind.css`, `src/lib/cn.ts`, `src/components/{button,input,label,select,combobox,dialog,sheet,popover,dropdown-menu,tabs,toast,badge,avatar,skeleton,empty-state,data-table,form-field,theme-toggle}.tsx`, `scripts/check-contrast.ts`, test `packages/ui/test/contrast.test.ts`.

**Interfaces:**
- Produces CSS variables for `:root` and `[data-theme="dark"]`: `--bg`, `--surface-1`, `--surface-2`, `--border`, `--text`, `--text-muted`, `--accent`, `--accent-fg`, `--success`, `--warning`, `--danger`, `--info`, `--focus-ring`, `--radius-sm: 6px`, `--radius-md: 8px`, `--space-1: 4px` … `--space-12: 48px`, `--font-sans` (Geist), `--font-mono` (Geist Mono), `--text-base: 14px`, `--ease-out`, `--dur-fast: 120ms`, `--dur-base: 200ms`; Tailwind v4 `@theme` maps them. Neutrals warm gray; accent in the indigo family (exact values are the builder's call, contrast-checked).
- Components: shadcn/Radix adapted to tokens. `DataTable` on TanStack Table with props `{ columns, rows, total, page, pageSize, onPageChange, sort, onSortChange, loading }` (server-side pagination).
- `check-contrast.ts`: `contrastRatio(fg: string, bg: string): number` (WCAG formula) and `readTokens(theme: 'light'|'dark'): Record<string, string>` parsed from `tokens.css`.

- [x] **Step 1: Failing test:** for both themes, `text/bg`, `text/surface-1`, `text-muted/bg`, `accent-fg/accent`, `danger/bg` ≥ 4.5; `focus-ring/bg` ≥ 3.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement tokens + components; all motion inside `@media (prefers-reduced-motion: no-preference)`. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(ui): design tokens, themes, core components`.

---

### Task 12: App shell, auth pages, home, command palette

**Files:**
- Create: `apps/web/src/app/(auth)/{signup,login,verify,reset,invite/[token]}/page.tsx`, `src/app/(app)/layout.tsx`, `src/app/(app)/page.tsx`, `src/components/shell/*`, `packages/core/src/i18n/{t.ts,en.ts}`, `apps/web/playwright.config.ts`, `apps/web/e2e/signup.spec.ts`, `apps/web/e2e/helpers/mailpit.ts`.

**Interfaces:**
- Consumes: `getRequestContext` (T8), org service (T9, T10), UI (T11).
- Produces:
  - Shell: left module rail (Home, Settings now; module slots from a `navRegistry` array, filtered by permission now and by entitlement in 0B), contextual sidebar, main canvas, right panel slot; below 768px the rail becomes a drawer. Org switcher (`listMyOrganizations` / `switchOrganization`). Theme toggle persisted in a cookie.
  - Command palette (cmdk), opened with `Ctrl+K` / `⌘K`: navigate to each settings page, "Invite member", "Create team", "Switch organization: <name>", toggle theme. `registerCommand({ id: string; label: string; keywords?: string[]; permission?: string; perform: () => void })`; commands needing a permission the user lacks are hidden.
  - Home: activity feed of the latest 20 `audit_log` rows for the tenant, rendered via `t()`; getting-started checklist computed from real data (org profile updated, teammate invited, tax rate created); trial banner with days left from `trial_ends_at`.
  - `t(key: keyof typeof en, vars?: Record<string, string | number>): string`.
  - `latestEmailTo(address: string): Promise<{ subject: string; html: string; links: string[] }>` via the Mailpit REST API.

- [x] **Step 1: Failing E2E** `signup.spec.ts`: sign up with a fresh email + org name → "check your email" screen → open verification link from Mailpit → Home shows the org name and "14 days left" → press `Control+K`, type `tax`, Enter → URL `/settings/tax-rates`; axe scan of Home and Signup has 0 serious/critical violations; at 375×812 the rail is hidden and the drawer toggle is visible.
- [x] **Step 2:** Run `pnpm --filter @orbit/web e2e` → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(web): app shell, auth pages, home, command palette`.

---

### Task 13: Settings screens and end-to-end isolation

**Files:**
- Create: `apps/web/src/app/(app)/settings/{layout.tsx,organization,members,teams,tax-rates,currencies}/page.tsx` + a server-actions file per page, `apps/web/e2e/{members.spec.ts,isolation.spec.ts}`.

**Interfaces:**
- Consumes: org service (T9, T10). Server actions call services with `getRequestContext()` and map `ValidationError` → inline field errors, `ForbiddenError` → toast, `ConflictError` → toast with `t('errors.<code>')`.
- Produces pages:
  - Organization: name, base currency combobox, time zone combobox, fiscal year start month.
  - Members: data table; invite dialog; inline role select with optimistic update + undo toast; remove dialog with reassign-to select; pending invitations with revoke.
  - Teams: list; create/rename/delete; member multi-select.
  - Tax rates: table; create/edit sheet (rate entered as percent, stored as bps); archive with undo toast.
  - Currencies: searchable list with enable toggles; base currency locked.
  - Pages the user lacks permission for are hidden from nav and render a 403 view when visited.

- [x] **Step 1: Failing E2E:**
  - `members.spec.ts`: owner invites `b@…` as Member → B signs up via the invite link from Mailpit → B sees the org in the switcher and on Home → B has no "Invite member" button and no such palette command → owner (sole owner) tries to demote self → error toast containing "at least one owner".
  - `isolation.spec.ts`: two separate signups (org A, org B); A creates tax rate "VAT A 20%"; B's tax-rates page does not contain "VAT A"; B opening A's tax rate edit URL by id → not-found view.
- [x] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [x] **Step 5:** Commit `feat(web): settings screens with e2e isolation tests`.

---

### Task 14: CI and developer docs

**Files:**
- Create: `.github/workflows/ci.yml`, `README.md`; root script `ci` = `lint && typecheck && test && test:int && build && e2e`.

**Interfaces:**
- CI: Ubuntu, Node 26, pnpm, Postgres service `pgvector/pgvector:pg17` initialized with `docker/postgres/init.sql`, Mailpit service; steps install → lint → typecheck → test → test:int → `playwright install --with-deps chromium` → build → e2e (web via `next start`, worker in background). Upload the Playwright report on failure.
- README: prerequisites (Node 26, pnpm, Docker Desktop), `pnpm services:up`, copy `.env.example` → `.env`, `pnpm db:migrate && pnpm db:seed`, `pnpm dev`, Mailpit at http://localhost:8025, test commands.

- [x] **Step 1:** Run `pnpm ci` locally on a clean `orbit_test` → all green.
- [x] **Step 2:** Commit `chore: CI workflow and README`.

---

## Self-review notes

- Spec §7 Phase 0 items not listed under "Out of scope (Phase 0B)" map to Tasks 1–14. Companies/People Directory in core is Phase 1 (CRM plan).
- Names defined once and reused with the same signatures: `withTenant`, `AppTx`, `RequestContext`, `Grant`, `Scope`, `defineMutation`, `defineQuery`, `can`, `scopeFilter`, `createOrganization`, `getRequestContext`, `registerCommand`, `t`.
- Tax test arithmetic checked: 0.10 × 7.5% = 0.75¢ → 1¢ per line (3¢ total); 0.30 × 7.5% = 2.25¢ → 2¢ per document.
