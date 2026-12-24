# Orbit Business OS

Multi-tenant SaaS business OS (TypeScript modular monolith). Architecture: `docs/ARCHITECTURE.md`. Agent/dev rules: `CLAUDE.md`.

## Prerequisites

- Node 26 and pnpm (version pinned by `packageManager` in `package.json`; use Corepack: `corepack enable`)
- Docker Desktop (Postgres 17 + pgvector, Mailpit, MinIO)

## Setup

```sh
pnpm install
pnpm services:up                 # Postgres :5432, Mailpit :1025/:8025, MinIO :9000
cp .env.example .env             # PowerShell: Copy-Item .env.example .env
pnpm db:migrate && pnpm db:seed
pnpm dev                         # web on http://localhost:3000
```

Verification and invite emails land in Mailpit: http://localhost:8025. The background worker (outbox dispatcher) is separate: `pnpm --filter @orbit/worker start`.

## Tests

| Command | What |
|---|---|
| `pnpm test` | unit (no DB) |
| `pnpm test:int` | integration against real Postgres (`orbit_test`, **reset on every run**) |
| `pnpm e2e` | Playwright against `next dev`; starts the server itself, migrates and seeds the dev DB `orbit` |
| `pnpm build` then `E2E_PROD=1 pnpm e2e` | Playwright against `next start` (what CI runs). PowerShell: `$env:E2E_PROD=1; pnpm e2e` |
| `pnpm check` | lint, typecheck, unit, int, build, e2e (dev mode) |

First time only: `pnpm --filter @orbit/web exec playwright install chromium`.

The production build rate-limits Better Auth (sign-up/sign-in: 3 requests per 10 s per client). The e2e helpers wait out a 429 and retry; the limit is never disabled.

## Database roles

| Role | Used by | Notes |
|---|---|---|
| `orbit_owner` | migrations, seed, test setup | owns tables; never given to the web app or worker |
| `orbit_app` | web app (`DATABASE_URL_APP`) | `NOBYPASSRLS`; all tenant data goes through `withTenant` |
| `orbit_worker` | worker (`DATABASE_URL_WORKER`) | `BYPASSRLS`, DML only; cross-tenant system jobs |

The web process loads only an allow-list of env keys (`apps/web/src/lib/web-env.ts`), so owner/worker credentials are never in its environment. Roles and databases come from `docker/postgres/init.sql` (run automatically by `pnpm services:up` on a fresh volume; reset with `docker compose down -v`).

## Test database notes

- Integration tests use `DATABASE_URL_TEST_*` (database `orbit_test`); e2e uses the dev database `orbit`.
- `vector` is not a trusted extension, so test setup creates it as a superuser. It defaults to `postgres`/`postgres` on the test DB host (the docker-compose credentials). Against any other Postgres set `DATABASE_URL_TEST_SUPERUSER=postgres://user:pass@host:5432/orbit_test` in `.env`.
- Parallel worktree lanes: give each its own `.env` with a distinct test database (for example `orbit_test_<lane>`; create it like `orbit_test` in `init.sql`). Never share one test DB between lanes: the int suite drops the schema.

## Deployment (staging)

Free staging server, auto-deployed from `develop`: account setup in `docs/deploy/STAGING_SETUP.md`, operations in `docs/deploy/RUNBOOK.md`. Production config is checked at `next start` (https `BETTER_AUTH_URL`, strong `BETTER_AUTH_SECRET`).

**Proxy requirement:** the web app reads the client IP (login rate limiting and the audit log) only from the header named by `TRUSTED_IP_HEADER` (default `x-real-ip`). The reverse proxy must overwrite that header with the TCP peer address (Caddy: `header_up X-Real-IP {remote_host}`), and the app port must never be reachable except through the proxy. Without the header every client shares one rate-limit bucket.
