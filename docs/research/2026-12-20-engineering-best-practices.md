# Engineering best practices vs. Orbit as built

_Research note, 2026-12-19 (file dated for the 2026-12-20 planning cycle). Author: architect-researcher. Read-only on code._

Scope: system design, security, data modeling and performance practices from official docs and primary sources, compared with the repo at `feature/home-figures-strip` (HEAD `21b004d`).

Versions checked in `node_modules/.pnpm`: next 16.5.1, react 19.3.1, better-auth 1.7.30, drizzle-orm 0.45.4, pg 8.23.1, zod 4.6.7. Local Postgres: 17 (pgvector image), extension `vector` 1.0.0. Local DB settings: `max_connections = 100`, `statement_timeout = 0`, `idle_in_transaction_session_timeout = 0`.

Status keys: **done**, **partial**, **missing**, **n/a yet** (the feature does not exist yet).

Items marked **NEEDS USER APPROVAL** change architecture (tenancy, DB roles, module boundaries, kernel contract, stack). They are proposals, not decisions.

---

## 0. New finding, verified locally: RLS blocks most non-btree indexes for `orbit_app`

This finding drives several of the top actions, so it comes first.

**Rule (PostgreSQL 17 docs).** Policy expressions are "evaluated for each row prior to any conditions or functions coming from the user's query. (The only exceptions to this rule are `leakproof` functions…; the optimizer may choose to apply such functions ahead of the row-security check.)" (https://www.postgresql.org/docs/17/ddl-rowsecurity.html). In practice: a user `WHERE` condition becomes an **index condition** only if every function in it is `LEAKPROOF`. Otherwise it runs as a plain `Filter` on rows that the policy (and its index) already returned.

**Leakproof flags in our local DB** (`select proname, proleakproof from pg_proc`):

| Function | Used for | Leakproof |
|---|---|---|
| `texteq`, `text_lt`, `text_gt`, `uuid_eq`, `uuid_gt`, `int8eq`, `timestamptz_lt` | btree equality and ranges | yes |
| `lower` | `companies_tenant_name_idx`, `people_*` sort keys, keyset cursor | **no** |
| `textlike`, `texticlike` (`LIKE` / `ILIKE`) | Directory `q` search | **no** |
| `gtrgm_consistent`, `similarity_op`, `word_similarity_op` (pg_trgm) | fuzzy search | **no** |
| `ts_match_vq` (`@@`) | full-text search | **no** |
| `jsonb_contains` (`@>`), `jsonb_exists` (`?`), `jsonb_object_field_text` (`->>`) | custom field filters | **no** |
| pgvector `cosine_distance`, `l2_distance` | semantic search | no, but used in `ORDER BY`, not `WHERE` |

**EXPLAIN probes.** These ran as `SET ROLE orbit_app` on 100k–200k-row scratch tables with the same `FORCE RLS` policy, inside `BEGIN … ROLLBACK`. Nothing was persisted.

1. Keyset `WHERE (lower(name), id) > (…) ORDER BY lower(name), id`, with index `(tenant_id, lower(name))`:
   - `Index Cond: (tenant_id = …)`.
   - `Filter: (ROW(lower(name), id) > …)`.
   - The cursor does **not** seek. Page N reads every earlier row of the tenant.
2. The same query on a **stored generated column** `name_key = lower(name)`, with index `(tenant_id, name_key, id)`:
   - `Index Cond: ((tenant_id = (InitPlan 1).col1) AND (ROW(name_key, id) > ROW(…)))`.
   - This is a true seek.
3. `name ILIKE '%5555%'` with a `gin_trgm_ops` index: the plan is a Bitmap scan on the tenant btree, with `Filter: (name ~~* …)`. **The trigram index is not used.**
4. `search @@ to_tsquery(…)` with a GIN index on a `tsvector` column: `Filter`. **The FTS index is not used.**
5. `cf @> '{"tier":7}'` with GIN `jsonb_path_ops`: Seq Scan plus Filter. **The JSONB index is not used.**
6. `ORDER BY embedding <=> $q LIMIT 10` with HNSW: `Index Scan … Order By … Filter: tenant_id = …`.
   - The HNSW index **is** used, but the tenant becomes a post-filter.
   - pgvector's iterative index scans (on by default in pgvector 1.0) keep it returning enough rows (https://github.com/pgvector/pgvector).

**Consequence.** Under forced RLS with a NOBYPASSRLS role, the only indexes that help are btree indexes on plain columns with leakproof operators. The tenant-leading btree still bounds every query to one tenant's rows, so small tenants are fine. Large tenants will see search, custom-field filters and deep pagination grow with tenant size.

**Spec impact.** The spec says "Search: Postgres full-text across modules for ⌘K". As things stand, that FTS index would not be used.

**Options for search and JSONB filters** (pick one before building ⌘K search):

| Option | Cost | Risk |
|---|---|---|
| A. Accept per-tenant scans. Keep `tenant_id`-leading btree indexes. Cap result sizes. Measure. | None now | Slow for tenants with more than about 50–100k rows per object (estimate; measure with `EXPLAIN (ANALYZE, BUFFERS)`) |
| B. A `SECURITY DEFINER` search function that takes the tenant from `current_setting('app.tenant_id')` (never from an argument), filters `tenant_id` explicitly, and reads as a role not subject to the policy, so GIN indexes are usable. Same pattern as `user_memberships()`. | M | **NEEDS USER APPROVAL** (DB roles / definer functions; the definer-function allow-list test changes). Security-sensitive. |
| C. Mark the operators `LEAKPROOF` (`ALTER FUNCTION … LEAKPROOF`). | S | Not recommended. It needs a superuser, and these functions can raise errors that leak values. |
| D. An external search index fed by the outbox worker (later). | L | **NEEDS USER APPROVAL** (stack change) |

**Recommendation.** Choose A now (it is free). Raise B as an approval question when ⌘K search is planned. Re-run this probe on any PG major upgrade.

---

## 1. Summary: top 10 actions (ranked by impact × risk)

| # | Action | Why | Size | Migration | Security |
|---|---|---|---|---|---|
| 1 | Take the audit `ip` from `TRUSTED_IP_HEADER`, not `X-Forwarded-For` | `apps/web/src/lib/request-context.ts` sets `ip: h.get("x-forwarded-for")…`. Clients can forge that header, and it contradicts ARCHITECTURE ("X-Forwarded-For is never read"). Audit rows record a spoofable IP (OWASP: log verified context). | S | n | **y** |
| 2 | Decide the search and custom-field-filter strategy under RLS (§0) before ⌘K search or custom-field filters are built | GIN (trgm, FTS, JSONB) indexes are unusable for `orbit_app` | M (decision) / L (build) | y | y (option B) |
| 3 | Seekable keyset pagination: stored generated sort-key columns (e.g. `name_key text generated always as (lower(name)) stored`), index `(tenant_id, name_key, id)`, cursor on them | The current cursor degrades to O(offset) under RLS (§0 probe 1). `people` sorts on `coalesce(lower(last_name),'')`, which does not even match its index expression. | M | y | n |
| 4 | Pool and session safety: `statement_timeout`, `idle_in_transaction_session_timeout`, `lock_timeout`, `connectionTimeoutMillis`, `application_name` on the `pg.Pool` configs; size pools against `max_connections` (100) | One runaway query or one stuck transaction holds a connection forever (DB timeouts are 0). The pool `max` defaults to 10 per process. | S | n | y (DoS) |
| 5 | Wrap the policy expression: `tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid)` | The planner caches the value as an InitPlan, evaluated once instead of per row on non-index paths. Supabase measured 179→9 ms up to 178,000→12 ms. Verified locally: the plan shows `(InitPlan 1).col1`. | S | y (`rls.sql` re-applies) | **y** |
| 6 | Home checklist query: `selectDistinct(action) … where action in (…)` scans the whole tenant `audit_log` on every Home render | Grows with audit volume. Use `EXISTS` per action with an index `(tenant_id, action)`, or store onboarding flags. | S | y | n |
| 7 | CSP: the nonce-based CSP planned in ARCHITECTURE is **incompatible** with Partial Prerendering / Cache Components static shells (Next docs). Spike experimental SRI (`experimental.sri`, hash-based), or keep `'unsafe-inline'` and record the trade-off | Avoids a dead-end task | M | n | **y** |
| 8 | Set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` before running more than one web instance or rolling deploys | Without it, actions fail across instances and builds (Next data-security guide) | S | n | y |
| 9 | Observability: `instrumentation.ts` with OpenTelemetry (`@vercel/otel`), `pg_stat_statements`, structured logs carrying `tenantId` and `requestId`, and worker spans | Nothing exists today. Needed before load tests and launch readiness. | M | n (extension: y) | n |
| 10 | Supply chain in CI: `pnpm audit --prod` or OSV-Scanner, Dependabot/Renovate, explicit `minimumReleaseAge` and `trustPolicy: no-downgrade` in `pnpm-workspace.yaml` | OWASP Top 10:2025 A03 "Software Supply Chain Failures" is new. CI has no dependency check today. | S | n | **y** |

Next tier: rate limits per tenant and user on expensive server actions; `import "server-only"` in web server modules; tamper-evident audit and an `audit_log` partition plan; PITR backups; a file-upload design before the files feature; partial indexes `WHERE archived_at IS NULL`.

---

## 2. Performance

### 2.1 Query patterns and indexes for RLS

| Practice | Source | Repo status |
|---|---|---|
| Index the columns the policy uses (tenant_id); Supabase measured >100× | https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv | **done**: tenant-leading composite indexes (`0002`, `0013`, `0016`; `packages/db/src/schema/*.ts`) |
| Wrap function calls in the policy with `(select …)` so the planner uses an InitPlan | Supabase (same URL). PG: STABLE functions are "safe … in an index scan condition" and evaluated once there (https://www.postgresql.org/docs/17/xfunc-volatility.html) | **missing**: `packages/db/src/rls.sql` and the policies in `0013_directory.sql`. `current_setting` is STABLE (verified `provolatile = 's'`), so index paths already evaluate it once. The wrap helps seq-scan and join paths. Cheap. |
| Add explicit filters in addition to RLS | Supabase (same URL) | **partial**: queries rely on RLS for tenant. Low priority. |
| Policy uses only the row's own columns (the best-performing case) | https://www.postgresql.org/docs/17/ddl-rowsecurity.html | **done** |
| Composite FKs `(tenant_id, x_id)`; FK checks bypass RLS ("covert channel") | PG RLS docs | **done**: `people_tenant_company_fk`, documented as the pattern |
| Leakproof-operator constraint (§0) | PG RLS docs; local EXPLAIN | **new risk**: `lower()`, `ILIKE`, trgm, FTS, JSONB |
| `EXPLAIN (ANALYZE, BUFFERS)` and `pg_stat_statements` | https://www.postgresql.org/docs/17/using-explain.html, https://www.postgresql.org/docs/17/pgstatstatements.html | **missing**: no extension and no perf test. Add a seeded-volume test (e.g. 200k companies per tenant) that asserts `Index Cond` on list queries. |
| Home checklist query over all tenant audit rows | — | **gap**: `apps/web/src/lib/home.ts` (`seen`) |
| Figures: `count(*) filter …` per object, sequential | — | **ok now**: `packages/modules/directory/src/figures.ts`. Two transactions run one after the other; `Promise.all` would halve latency. Exact counts grow with tenant size; consider cached counts later. |

### 2.2 Pagination (keyset)

- **Practice.** Seek pagination with a row-value comparison on an index that matches `ORDER BY`. Row comparison semantics: https://www.postgresql.org/docs/17/functions-comparisons.html#ROW-WISE-COMPARISON. Index ordering: https://www.postgresql.org/docs/17/indexes-ordering.html.
- **Repo: partial.**
  - `packages/modules/directory/src/service.ts` already uses keyset with an opaque base64url cursor and `limit + 1`. That is the right shape.
  - Defect 1: under RLS the `lower()` comparison is not an index condition (§0 probe 1).
  - Defect 2: `personSortKeys` uses `coalesce(lower(last_name), '')`. That does not match `people_tenant_name_idx (tenant_id, lower(last_name), lower(first_name))`, so the index cannot provide the order. Inferred from the expression mismatch; not probed.
- **Fix** (module-internal; approval not needed): add stored generated sort keys plus `(tenant_id, key…, id)` indexes, and cursor on them. Probe 2 shows a true seek. Settings lists (members, teams, tax rates) are small and can stay unpaginated.

### 2.3 N+1 queries

- **Practice.** Batch related reads with joins or `IN` lists instead of loops. Drizzle relational queries: https://orm.drizzle.team/docs/rqb.
- **Repo: done for now.** No per-row `await` loops in `packages/modules/*/src` or `packages/core/src`. The loops found iterate fixed small sets (revoking pending invitations, reordering field definitions). `getRequestContext` uses about 4 round trips per request (session, memberships, grants, teams). It is memoized per request with React `cache()`.
- **Optional.** Better Auth `session.cookieCache` would drop the session query. The cost is a revocation delay up to `maxAge` (Better Auth session docs). Not recommended for a B2B admin tool unless latency forces it.

### 2.4 Connection pooling

- **node-postgres.** Pool `max` defaults to 10, `idleTimeoutMillis` to 10000, `connectionTimeoutMillis` to 0 (no timeout) (https://node-postgres.com/apis/pool). Client options `statement_timeout`, `query_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout` and `application_name` are verified in `@types/pg@8.23.1/index.d.ts`.
- **Repo: partial.** `packages/db/src/client.ts` passes only `connectionString` and `max`. There are no timeouts, so a saturated pool waits forever.
- **PgBouncer later.** Transaction pooling does not support `SET/RESET`, `LISTEN`, session advisory locks or SQL `PREPARE` (https://www.pgbouncer.org/features.html). The repo is compatible:
  - `withTenant` uses `set_config(…, true)`.
  - Advisory locks are `pg_advisory_xact_lock`.
  - The worker's `LISTEN` client (`apps/worker/src/index.ts`) must connect **directly** to Postgres, not through a pooler.
- **Drizzle prepared statements** (`.prepare()`, `sql.placeholder`) reduce parse cost (https://orm.drizzle.team/docs/perf-queries). Use them only for hot paths later.

### 2.5 Next.js caching and streaming (Next 16.5.1, `cacheComponents: true`)

- **`"use cache"` scope.** `"use cache"` cannot read `cookies()` or `headers()`. `"use cache: private"` can, but in production it does **not** store results across requests; it only dedupes within a request and sets the client router's stale time (https://nextjs.org/docs/app/api-reference/directives/use-cache-private, v16.0.0+). OWASP: any shared cache must key by tenant (https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html).
- **Repo: done (correctly conservative).** No `"use cache"` anywhere; tenant data is dynamic. `(app)/layout.tsx` streams the shell inside `<Suspense>`.
- **Recommendation.**
  - Do not add cross-request `"use cache"` for tenant data. If ever added, the cache key must include `tenantId` and the user's scope, and authorization must run before the cached read.
  - `"use cache"` candidates: tenant-independent data only (the currency list, i18n).
  - Use one `<Suspense>` per data region on record pages (timeline, related lists), so slow panels do not block the header.

### 2.6 Bundle size

- `lucide-react` is optimized by default in `optimizePackageImports` (https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports). **done.**
- Keep heavy client libraries (charts, rich text, grid) behind `next/dynamic`. Keep pages as Server Components, with `"use client"` only on leaves.
- Add a bundle-size check to CI when the CRM grid lands: **missing, low priority**.
- Core Web Vitals targets, at p75 for mobile and desktop: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 (https://web.dev/articles/vitals). INP is the metric dense grids fail.

### 2.7 List virtualization

- TanStack Virtual (`useVirtualizer({ count, getScrollElement, estimateSize })`) renders only visible rows (https://tanstack.com/virtual/latest/docs/introduction).
- **Repo: n/a yet.** `@tanstack/react-table` 8.21 is installed; `@tanstack/react-virtual` is not.
- **Recommendation.** Combine server keyset pages (§2.2) with row virtualization once a list renders more than about 100–200 rows. Infinite scroll uses the existing `nextCursor`.

### 2.8 Search (pg_trgm vs FTS)

- pg_trgm GIN/GiST indexes support unanchored `LIKE`/`ILIKE` and regex. "A pattern with no extractable trigrams will degenerate to a full-index scan." `<<->` ordering is efficient only with GiST (https://www.postgresql.org/docs/17/pgtrgm.html). FTS: https://www.postgresql.org/docs/17/textsearch-indexes.html.
- **Repo: partial.** Directory search is `ILIKE '%q%'` on name/domain (`likePattern` in `service.ts`) and is correctly escaped. No trgm or FTS index exists, and per §0 neither would be used for `orbit_app`.
- **Recommendation.** Option A now; decide B or D before ⌘K (§0).
- **pgvector (Phase 3).** HNSW works under RLS as an ordered scan with the tenant as post-filter. Rely on iterative scans (pgvector 1.0 default), or partition by tenant group. Build HNSW with enough `maintenance_work_mem` (https://github.com/pgvector/pgvector). The local probe hit "graph no longer fits into maintenance_work_mem" at about 90k rows.

---

## 3. Security

### 3.1 Tenant isolation

OWASP Multi-Tenant cheat sheet (https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html):

| Practice | Repo status |
|---|---|
| Tenant from verified session and membership, never from client input; fail closed | **done**: `getRequestContext` validates `activeTenantId` against `user_memberships()` |
| RLS with a non-superuser, non-BYPASSRLS request role; tenant set per transaction | **done**: `orbit_app` NOBYPASSRLS, FORCE RLS, `set_config(…, true)` |
| Discover RLS tables from the schema in tests; assert the role lacks bypass | **done**: `packages/core/test/rls.int.test.ts`, `packages/db/test/tenant-grants.int.test.ts` |
| Test that pooled connections do not leak tenant context | **partial**: transaction-local by construction. Add a test: two tenants on one pooled connection (`max: 1`), then assert `current_setting('app.tenant_id', true)` is empty after commit. |
| Jobs carry tenant from the producer; consumer re-establishes it | **partial**: outbox rows carry `tenant_id`, but handlers run as `orbit_worker` (BYPASSRLS). Each handler that touches tenant data must use `withTenant` semantics or explicit `tenant_id` filters. Write this into the handler contract before the first real handler. |
| Tenant-aware rate limits | **partial**: Better Auth limits per IP and path; invitations limited to 50 per tenant per hour. Other server actions have none. |
| Audit with verified tenant and actor; append-only; tamper-evident | **partial**: append-only by grants (`0001`). The IP is spoofable (#1). No hash chain. |

### 3.2 AuthZ on every server action and route

- **Next.js** (https://nextjs.org/docs/app/guides/data-security, updated 2026-11-11):
  - Actions are reachable by direct POST, so verify auth and authz inside each one.
  - Use a server-only DAL that returns minimal DTOs.
  - Return only what the UI needs.
  - Consider `import 'server-only'` and `experimental.taint`.
- **Repo:**
  - **done**: all 15 exported actions call `getRequestContext()`, except `acceptInviteAction`, which checks the session itself.
    - Services enforce permission plus scope in `defineMutation`/`defineQuery` (`packages/core/src/kernel/mutation.ts`).
    - Out-of-scope rows return NotFound (IDOR-safe).
  - **missing**: `import "server-only"` in `apps/web/src/lib/{auth,request-context,home,invite,mailer}.ts`. Packages keep relying on their `exports` boundary, because `server-only` would break Vitest.
  - **rule to keep**: actions return `ActionResult`, not raw rows. Services return full rows (e.g. `createCompany`). Add "no raw rows to the client" to the reviewer checklist.

### 3.3 CSRF

- **Next.js server actions.** POST only. The `Origin` host is compared with `x-forwarded-host` or `host`. "Requests without an `Origin` header bypass this comparison." Default body limit 1 MB (https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions).
- **Better Auth.** Origin check against `trustedOrigins`; Fetch Metadata blocks cross-site login CSRF; cookies are `SameSite=Lax` and `HttpOnly`, and `Secure` on https. "Direct `auth.api` calls skip these checks" (https://www.better-auth.com/docs/reference/security).
- **Repo: done.**
  - `trustedOrigins` is the `BETTER_AUTH_URL` origin only.
  - `auth.api` is used only for `getSession`.
  - Caddy must forward the public host so the Next origin check matches. Add a server-action POST to the deploy smoke test.

### 3.4 Session settings

- **Better Auth defaults** (types: `@better-auth/core/dist/types/init-options.d.mts`; docs: https://www.better-auth.com/docs/concepts/session-management):
  - `expiresIn` 7 days, sliding;
  - `updateAge` 1 day;
  - `freshAge` 1 day;
  - `cookieCache` off.
- **OWASP** (https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html):
  - Idle timeout 15–30 min for low-risk apps, 2–5 min for high-value apps.
  - Absolute timeout 4–8 h as an example.
  - Renew the session ID after a privilege change.
  - Prefer the `__Host-` prefix.
- **Repo: partial.**
  - Better Auth defaults are used (`apps/web/src/lib/auth.ts`).
  - Grants are re-read every request, so role changes apply immediately. **done**
  - Password reset revokes sessions. **done**
  - Gaps:
    - No lifetime tuned for a finance/HR product. Proposal: `expiresIn` 12 h, `updateAge` 1 h.
    - No `freshAge` gate on sensitive operations (role grants, API keys, billing).
    - No "sign out other sessions" UI (`revokeOtherSessions` exists).
    - `__Host-` cookie prefix: not verified in Better Auth 1.7. Open question.

### 3.5 Rate limits

- **Better Auth.** Defaults are 100 requests per 10 s; `/sign-in/email` is 3 per 10 s. `customRules` per path; `storage: "database"` supported (https://www.better-auth.com/docs/concepts/rate-limit).
- **Repo: partial.** Database storage and a trusted IP header are **done**. Missing:
  - `customRules` for mail-sending paths (`/sign-up/email`, `/request-password-reset`, `/send-verification-email`).
  - Per-user and per-tenant limits on expensive server actions (imports, exports, AI later), per OWASP multi-tenant §4 and the Next data-security guide.

### 3.6 Secrets

- **Next.** Only the DAL should read `process.env`; never prefix secrets with `NEXT_PUBLIC_`. Set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (a 16/24/32-byte base64 AES key) when self-hosting multiple instances (data-security guide).
- **Repo:**
  - **done**: allow-listed env loaders (`apps/web/src/lib/web-env.ts`, `apps/worker/src/env.ts`); prod refuses a weak `BETTER_AUTH_SECRET`; per-role DB credentials.
  - **missing**: `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (not referenced anywhere); a secret rotation procedure in `docs/deploy/RUNBOOK.md`.

### 3.7 Audit

- **Repo: partial.**
  - Same-transaction audit for every mutation. **done**
  - Append-only by grants. **done**
  - Values gated by `org.audit.values`. **done**
  - The IP is spoofable (#1).
- **Later.**
  - Tamper evidence: a per-tenant hash chain or a signed periodic digest (OWASP multi-tenant §7).
  - Partition `audit_log` by month once it exceeds RAM. Detach and drop partitions for retention without a bulk DELETE (https://www.postgresql.org/docs/17/ddl-partitioning.html).
  - Partitioning needs a PK that includes the partition key. **NEEDS USER APPROVAL** if it changes the kernel audit contract.

### 3.8 File uploads (n/a yet; the spec plans S3, signed URLs, tenant-prefixed keys)

OWASP File Upload (https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html):
- allow-list extensions;
- do not trust `Content-Type`; check magic bytes;
- use server-generated names;
- set size limits, including decompressed size;
- store off the app host;
- scan with antivirus;
- apply CDR for office/PDF files;
- authorize every access.

OWASP multi-tenant §5 adds: tenant-prefixed keys, and authorize every signed URL against tenant + object.

Design notes for the files task:
- Upload via an S3 presigned POST with `content-length-range`, so the 1 MB action body limit never applies.
- Serve downloads with `Content-Disposition: attachment` from a separate origin.
- Keep a `files` row (tenant_id, owner, key, sha256, sniffed mime, size, scan_status).

### 3.9 Dependency and supply-chain checks

- **OWASP Top 10:2025** adds A03 "Software Supply Chain Failures" (https://owasp.org/Top10/2025/0x00_2025-Introduction/).
- **pnpm** (https://pnpm.io/settings/dependency-resolution):
  - `minimumReleaseAge` (documented default 1440 min);
  - `trustPolicy: no-downgrade` (default off);
  - `blockExoticSubdeps` (default true).
- **Repo: partial.**
  - CI uses `--frozen-lockfile`. **done**
  - The staging Postgres image is digest-pinned. **done**
  - `allowBuilds` blocks install scripts for esbuild, sharp and unrs-resolver. **done**
  - Missing:
    - Explicit `minimumReleaseAge` / `trustPolicy` in `pnpm-workspace.yaml`. Whether the documented default applies to `pnpm@12.29.0` is unverified, so set it explicitly.
    - A vulnerability scan in CI.
    - Dependabot or Renovate.
    - SHA-pinned GitHub Actions (check the workflows).
    - The dev `docker-compose.yml` uses unpinned `:latest` images (low risk).

### 3.10 Headers and CSP

- **Next CSP guide** (https://nextjs.org/docs/app/guides/content-security-policy, updated 2026-11-16):
  - A nonce CSP requires every page to render dynamically, and "**Partial Prerendering (PPR) is incompatible** with nonce-based CSP".
  - Experimental `experimental.sri` (hash-based; Turbopack support since v16.2.0) keeps static generation with `script-src 'self'`.
- **Repo: partial.** `apps/web/next.config.ts` sets XFO DENY, CSP (with `'unsafe-inline'` scripts and styles), `frame-ancestors 'none'`, `no-referrer`, `nosniff`, and HSTS in prod.
- The interim plan "nonce-based CSP" (ARCHITECTURE) conflicts with `cacheComponents` and `partialPrefetching`. **Proposal:** run an SRI spike. The inline theme script then needs a `'sha256-…'` source. Also add `upgrade-insecure-requests` and a `Permissions-Policy` header.

---

## 4. Data structures and modeling

| Topic | Practice and source | Repo status |
|---|---|---|
| Custom fields | Typed JSONB plus a definitions table, validated server-side; no EAV (a join per field, no types). GIN `jsonb_path_ops` is smaller and faster for `@>` (https://www.postgresql.org/docs/17/datatype-json.html), **but not usable under RLS for `orbit_app` (§0)**. | **done**: `custom_fields jsonb` + `packages/core/src/custom-fields` (definitions, zod, 100/500 caps, 16 KB cap). For filter/sort on a hot custom field, `->>` is not leakproof either. Promote hot fields to stored generated columns with btree, or use option B (§0). |
| Money | Integer minor units plus ISO currency; never float | **done**: `bigint` + `char(3)`, basis-point tax, bigint-safe JSON (`packages/core/src/money`, `kernel/audit.ts`) |
| Soft delete / archive | Archive timestamp; partial indexes for active rows (https://www.postgresql.org/docs/17/indexes-partial.html) | **done**: `archived_at` plus `REVOKE DELETE` (`0013`). **missing**: `WHERE archived_at IS NULL` partial indexes. `IS NULL` involves no function, so it is safe under RLS. Add them with #3. |
| Audit and outbox | Same-transaction outbox; `FOR UPDATE SKIP LOCKED`; idempotent handlers | **done**: `packages/core/src/kernel/outbox.ts`, `apps/worker/src/outbox-dispatcher.ts`, partial pending index. **Later**: retention for processed outbox rows, and a dead-letter view after 10 attempts. |
| Search indexes | §0 / §2.8 | decision needed |
| IDs | UUIDv7, time-ordered for btree locality. PG 18 adds native `uuidv7()` and `uuid_extract_timestamp()`; PG 17 has neither (https://www.postgresql.org/docs/18/functions-uuid.html) | **done**: app-side `uuidv7` (`packages/db/src/schema/_helpers.ts`). Anyone holding a v7 ID can extract its creation time. Never use one as a secret (invite tokens are separate hashes; done). |
| Timestamps / time zones | `timestamptz` everywhere; tenant time zone for display; `date` for calendar dates | **done**: `withTimezone: true`; `tenants.time_zone` default UTC. **Later**: invoice and due dates as `date`, computed in the tenant's time zone. |

---

## 5. System design for growth

- **Module boundaries: done.** `exports` maps plus ESLint `no-restricted-imports`; one shared kernel (vision doc §4.1). Keep cross-module calls to `./service` and events.
- **Background jobs: partial.** The outbox worker exists; pg-boss is planned for schedules (spec). Before the first real handler, fix these rules:
  - tenant context per job (OWASP multi-tenant §6);
  - idempotency keys scoped by tenant;
  - DB timeouts on the worker pool;
  - the LISTEN connection bypasses any pooler.
- **Caching layers: done for now.**
  - Request-level `cache()` only.
  - Add Redis or `"use cache: remote"` only after measurement, with tenant-prefixed keys (OWASP multi-tenant §3).
  - Better Auth `secondaryStorage` would move sessions and rate limits off Postgres if needed.
  - Redis is a stack addition: **NEEDS USER APPROVAL**.
- **Read replicas: n/a yet.**
  - Better Auth `session.deferSessionRefresh` supports read-replica setups (session docs).
  - Drizzle read replicas: https://orm.drizzle.team/docs/read-replicas (not verified against 0.45.4).
  - RLS behaves the same on replicas, because `set_config` is per transaction.
  - Infrastructure change: **NEEDS USER APPROVAL**.
- **Observability: missing.**
  - Next instruments itself with OpenTelemetry. Add `instrumentation.ts` with `registerOTel({ serviceName })` from `@vercel/otel`; `NEXT_OTEL_VERBOSE=1` adds spans (https://nextjs.org/docs/app/guides/open-telemetry).
  - Worker: OTel `NodeSDK` plus `pg` instrumentation.
  - Logs carry `tenantId`, `userId`, `requestId`, never tokens.
  - Enable `pg_stat_statements`.
  - Choosing a hosted telemetry backend is **NEEDS USER APPROVAL**; the libraries alone are routine dependencies.
- **Backups: partial.**
  - Staging runs a daily `pg_dump` with 14-day retention (`docs/deploy/RUNBOOK.md`).
  - PITR needs a base backup plus continuous WAL archiving. "pg_dump … cannot be used as part of a continuous-archiving solution" (https://www.postgresql.org/docs/17/continuous-archiving.html).
  - Before paid launch: a managed DB with PITR (or pgBackRest / WAL-G), plus a quarterly restore drill. This belongs to the existing "Launch readiness" track (DECISIONS).

---

## 6. Gap table

| # | Practice | Source | Repo status | File(s) | Size | Migration | Security |
|---|---|---|---|---|---|---|---|
| G1 | Audit IP from the trusted proxy header only | OWASP multi-tenant §7; Better Auth security (IP headers) | missing (reads XFF) | `apps/web/src/lib/request-context.ts` | S | n | y |
| G2 | Search / JSONB-filter strategy under RLS (leakproof) | PG 17 RLS docs; local EXPLAIN | missing (decision) | spec search section; future search package | M–L | y | y (option B) |
| G3 | Seekable keyset: generated sort keys + `(tenant_id, key, id)`; fix `people` coalesce mismatch | PG index ordering; local EXPLAIN | partial | `packages/modules/directory/src/service.ts`, `packages/db/src/schema/directory.ts` | M | y | n |
| G4 | Pool timeouts, `connectionTimeoutMillis`, `application_name`, pool sizing | node-postgres; `@types/pg` | missing | `packages/db/src/client.ts` | S | n | y |
| G5 | Wrap `current_setting` in `(select …)` in the policy | Supabase RLS perf; PG volatility | missing | `packages/db/src/rls.sql` | S | y | y |
| G6 | Home checklist scans the tenant audit log | PG EXPLAIN | gap | `apps/web/src/lib/home.ts`, `packages/db/src/schema/kernel.ts` | S | y | n |
| G7 | CSP without `'unsafe-inline'` that works with PPR (SRI spike) | Next CSP guide | partial | `apps/web/next.config.ts`, `apps/web/src/app/layout.tsx` | M | n | y |
| G8 | `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Next data-security | missing | `.env.example`, `docker/prod/*`, `apps/web/src/lib/web-env.ts` | S | n | y |
| G9 | OpenTelemetry + `pg_stat_statements` + structured logs | Next OTel guide; PG docs | missing | `apps/web/src/instrumentation.ts` (new), `apps/worker/src/index.ts` | M | n (ext y) | n |
| G10 | Dependency scan, Dependabot/Renovate, explicit `minimumReleaseAge`/`trustPolicy`, SHA-pinned actions | OWASP Top 10:2025 A03; pnpm docs | partial | `.github/workflows/ci.yml`, `pnpm-workspace.yaml`, `.github/dependabot.yml` (new) | S | n | y |
| G11 | Better Auth `customRules` on mail-sending auth paths | Better Auth rate-limit | missing | `apps/web/src/lib/auth.ts` | S | n | y |
| G12 | Per-user/tenant limits on expensive actions | OWASP multi-tenant §4; Next data-security | partial (invites only) | `packages/core` limiter + actions | M | y | y |
| G13 | Session lifetime, `freshAge` gate, sign-out-others UI | OWASP session; Better Auth session | partial | `apps/web/src/lib/auth.ts`, settings | S–M | n | y |
| G14 | `import "server-only"` in web server modules; optional `experimental.taint` | Next data-security | missing | `apps/web/src/lib/*.ts` (server files) | S | n | y |
| G15 | Pooled-connection tenant-leak test | OWASP multi-tenant §8 | partial | `packages/core/test/rls.int.test.ts` | S | n | y |
| G16 | Worker handler contract (tenant ctx, idempotency, timeouts) | OWASP multi-tenant §6 | partial | `apps/worker/src/handlers.ts`, `outbox-dispatcher.ts` | S | n | y |
| G17 | Partial indexes `WHERE archived_at IS NULL` | PG partial indexes | missing | directory schema | S | y | n |
| G18 | Outbox retention + dead-letter view | PG partitioning / maintenance | missing | worker, kernel schema | S | y | n |
| G19 | Audit tamper evidence + partition plan | OWASP multi-tenant §7; PG partitioning | missing | `packages/core/src/kernel/audit.ts`, schema | M–L | y | y (approval if kernel contract changes) |
| G20 | PITR backups + restore drill | PG continuous archiving | partial (`pg_dump`) | `docs/deploy/RUNBOOK.md` | M | n | y |
| G21 | File upload design | OWASP file upload; OWASP multi-tenant §5 | n/a yet | future files module | L | y | y |
| G22 | Row virtualization for large lists | TanStack Virtual | n/a yet | `packages/ui` grid | M | n | n |
| G23 | Run figures queries in parallel | — | partial | `packages/modules/directory/src/figures.ts` | S | n | n |
| G24 | Seeded-volume perf test asserting `Index Cond` | PG EXPLAIN | missing | `packages/modules/directory/test/` | M | n | n |
| G25 | pgvector: HNSW + iterative scan, build memory, tenant post-filter | pgvector README | n/a yet (Phase 3) | — | M | y | n |

---

## 7. Sources

Accessed 2026-12-19.

- PostgreSQL 17:
  - Row Security Policies: https://www.postgresql.org/docs/17/ddl-rowsecurity.html
  - Function Volatility: https://www.postgresql.org/docs/17/xfunc-volatility.html
  - pg_trgm: https://www.postgresql.org/docs/17/pgtrgm.html
  - JSON types / jsonb indexing: https://www.postgresql.org/docs/17/datatype-json.html
  - Table Partitioning: https://www.postgresql.org/docs/17/ddl-partitioning.html
  - Continuous Archiving and PITR: https://www.postgresql.org/docs/17/continuous-archiving.html
  - Using EXPLAIN: https://www.postgresql.org/docs/17/using-explain.html
  - pg_stat_statements: https://www.postgresql.org/docs/17/pgstatstatements.html
  - Row-wise comparison: https://www.postgresql.org/docs/17/functions-comparisons.html#ROW-WISE-COMPARISON
  - Indexes and ORDER BY: https://www.postgresql.org/docs/17/indexes-ordering.html
  - Partial indexes: https://www.postgresql.org/docs/17/indexes-partial.html
  - FTS indexes: https://www.postgresql.org/docs/17/textsearch-indexes.html
- PostgreSQL 18, UUID functions: https://www.postgresql.org/docs/18/functions-uuid.html
- Supabase RLS performance: https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv
- PgBouncer features: https://www.pgbouncer.org/features.html
- node-postgres Pool: https://node-postgres.com/apis/pool (client options verified in `node_modules/.pnpm/@types+pg@8.23.1/node_modules/@types/pg/index.d.ts`)
- pgvector: https://github.com/pgvector/pgvector
- Next.js:
  - Data security (2026-11-11): https://nextjs.org/docs/app/guides/data-security
  - CSP (2026-11-16): https://nextjs.org/docs/app/guides/content-security-policy
  - `serverActions` config: https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions (types in `next@16.5.1/dist/server/config-shared.d.ts`: `bodySizeLimit`, `allowedOrigins`)
  - `"use cache: private"`: https://nextjs.org/docs/app/api-reference/directives/use-cache-private
  - OpenTelemetry (2026-12-04): https://nextjs.org/docs/app/guides/open-telemetry
  - `optimizePackageImports`: https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports
- Better Auth (options verified in `@better-auth/core@1.7.30/dist/types/init-options.d.mts`):
  - Security: https://www.better-auth.com/docs/reference/security
  - Session management: https://www.better-auth.com/docs/concepts/session-management
  - Rate limit: https://www.better-auth.com/docs/concepts/rate-limit
- Drizzle:
  - Performance: https://orm.drizzle.team/docs/perf-queries
  - Relational queries: https://orm.drizzle.team/docs/rqb
  - Read replicas: https://orm.drizzle.team/docs/read-replicas
- OWASP:
  - Multi-Tenant Security: https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html
  - Session Management: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
  - File Upload: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
  - Top 10:2025: https://owasp.org/Top10/2025/0x00_2025-Introduction/
- pnpm dependency resolution: https://pnpm.io/settings/dependency-resolution
- web.dev Core Web Vitals: https://web.dev/articles/vitals
- TanStack Virtual: https://tanstack.com/virtual/latest/docs/introduction

Not covered in depth: OWASP ASVS 5.0 chapter mapping, Turborepo remote-cache security, React 19 docs (settings forms already use `useActionState`/`useTransition`).
