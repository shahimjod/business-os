# Project Status

_Last updated: 2026-12-16_

**Current phase:** 0A — Core platform skeleton
**Branch:** `phase-0a-core-platform`
**Plan:** `docs/superpowers/plans/2026-12-16-phase-0a-core-platform.md`
**Execution mode:** subagent-driven (implementer + reviewer per task, final whole-branch review)

## Phase 0A tasks

| # | Task | Status | Commits | Notes |
|---|---|---|---|---|
| 1 | Monorepo, toolchain, local services | done | 9b086f5, 11ce209 | MinIO image chainguard/minio (minio/minio gone); vitest.config.ts projects unit/int |
| 2 | Core schema and migrations | done | aad03a1, bef73ec | Better Auth tables hand-written (text ids); audit_log append-only + currencies read-only via REVOKE; test reset uses superuser only for CREATE EXTENSION vector |
| 3 | RLS and tenant transactions | done | b3de877, 225687a | forced RLS on all tenant_id tables; per-table isolation tests; test DB override only via `@orbit/core/testing` (NODE_ENV=test guard) |
| 4 | Money and tax | done | ee88dcc | bigint money, half-even rounding, per-line/per-document tax, inclusive + compound; exponent table tested against seed |
| 5 | RBAC | done | a83ab38 | permission registry, prefix wildcards, widest-scope merge, scopeFilter, defaultRoleGrants |
| 6 | Mutation kernel (audit + outbox) | done | a04ba34 | defineMutation/defineQuery; atomic audit + outbox; bigint-safe jsonb serializer |
| 7 | Worker and outbox dispatcher | done | 5ec797f, 1d199dc | LISTEN/NOTIFY + 2s poll, SKIP LOCKED claim per event, 30s handler timeout, exponential backoff (available_at), clean shutdown; pg-boss deferred to 0B |
| 8 | Authentication and signup | pending | | |
| 9 | Members, invitations, roles, teams, org switching | pending | | |
| 10 | Org settings, currencies, tax rates | pending | | |
| 11 | Design system v1 | pending | | |
| 12 | App shell, auth pages, home, command palette | pending | | |
| 13 | Settings screens and e2e isolation | pending | | |
| 14 | CI and developer docs | pending | | |

## Blocked

- None.

## Next step

Dispatch Task 8 (auth and signup).

## Known risks / follow-ups

- OPEN PRODUCT QUESTION: Member and Viewer roles currently get `org.audit.read` (see full audit log incl. before/after values). Confirm or restrict to Admin/Owner.
- Better Auth / Next.js 16 APIs written without current docs (context7 needs `/mcp` auth); adjust in Task 8 if APIs differ.
