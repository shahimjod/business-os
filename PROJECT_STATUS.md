# Project Status

_Last updated: 2026-12-16 (end of day)_

**Current phase:** 0A — Core platform skeleton
**Branch:** `phase-0a-core-platform`
**Plan:** `docs/superpowers/plans/2026-12-16-phase-0a-core-platform.md`
**Execution mode:** hybrid orchestration (see CLAUDE.md): parallel engineer lanes in worktrees, independent reviewers, security review for auth/tenancy.
**Detailed tracker:** `TASK_TRACKER.md` (lanes, rulings, deferred issues). **Architecture as built:** `docs/ARCHITECTURE.md`.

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
| 8 | Authentication and signup | done | 350e66f, eadc6b6 | Better Auth on hand-written tables, Argon2id, verified email; signup creates org in one tx; user_memberships SECURITY DEFINER; web env allow-list (no owner/worker creds); anti-enumeration on duplicate signup |
| 9 | Members, invitations, roles, teams, org switching | review | 5cd21a0 (branch phase-0a/t9, unmerged) | security review done: 0 Critical, 1 Important (I1), 5 Minor — fix round 1 pending |
| 10 | Org settings, currencies, tax rates | done | d057b63 | org profile (tz, fiscal month, base currency), currency enable/disable, tax rates CRUD + archive; all audited |
| 11 | Design system v1 | fixing | 8d6f2c4 (branch phase-0a/t11, unmerged) | review: 1 Critical (invisible focus ring) + 6 Important; fix round 1 running |
| 12 | App shell, auth pages, home, command palette | pending | | |
| 13 | Settings screens and e2e isolation | pending | | |
| 14 | CI and developer docs | pending | | |

## Blocked

- None.

## Next step

See **End-of-day checkpoint** below: finish Task 11 fix round and Task 9 security review, merge T9 then T11, migration 0009, then Task 12.

## Known risks / follow-ups

- OPEN PRODUCT QUESTION: Member and Viewer roles currently get `org.audit.read` (see full audit log incl. before/after values). Confirm or restrict to Admin/Owner.
- OPEN PRODUCT QUESTION: duplicate signup returns a generic success (anti-enumeration) instead of a "user exists" error. Confirm.
- Better Auth / Next.js 16 APIs verified from installed packages (context7 needs `/mcp` auth for live docs).

## End-of-day checkpoint — 2026-12-16

**State at stop:** Phase 0A, Wave A+B in flight. Tasks 1–8 and 10 done and merged on `phase-0a-core-platform` (HEAD `ff2f37c` before this checkpoint commit). No new tasks were started after the stop request.

### In-flight work (finished or recorded before resuming)

| Task | Branch / worktree | Commit | State at stop | Exact next step |
|---|---|---|---|---|
| 9 Members, invitations, roles, teams, switching | `phase-0a/t9` · `D:/claude projects/business-os-wt/t9` · test DB `orbit_test_b1` | `5cd21a0` (1 ahead of main) | implementation done (int 61/61); **security review DONE: 0 Critical, 1 Important** — I1: a second pending invitation lets a removed member rejoin within 7 days; plus M1 (no event on already_member accept), M3 (lock target membership) | fix round 1 in the t9 worktree (new engineer dispatch with task-9-review.md I1, M1, M3): revoke other pending invitations for the email on accept and on removeMember (+ test), emit event on already_member accept, FOR UPDATE on target membership; then scoped re-review; when clean → merge into `phase-0a-core-platform`, full suite, docs |
| 11 Design system v1 | `phase-0a/t11` · `D:/claude projects/business-os-wt/t11` · test DB `orbit_test` | `8d6f2c4` (1 ahead) + **uncommitted fix-round edits** (`packages/ui/src/tokens.css`, …) | **fix round 1 running** (sonnet): F1 invisible focus ring (Critical), F2–F7 contrast/combobox/table range/unused `geist` dep | if the engineer committed `fix(ui): …` → scoped re-review of `8d6f2c4..HEAD`; if the worktree still has uncommitted edits and no commit → inspect `git -C ../business-os-wt/t11 diff`, resume the fix round (do not discard) |
| 10 Org settings | `phase-0a/t10` | `d057b63` | **merged** (fast-forward) | remove worktree after the wave: `git worktree remove ../business-os-wt/t10` |

Merge order still to do: **T9, then T11** (T11 brings `pnpm-lock.yaml` changes → `pnpm install`, then full suite).

### Scheduled follow-ups (after T9 merges)

1. Migration `0009`: partial unique index `tax_rates (tenant_id, lower(name)) WHERE archived_at IS NULL` + unique index `teams (tenant_id, lower(name))`; map Postgres `23505` → `tax_rate_name_taken` / `team_name_taken` in the services; tests for both races.
2. Task 12 (app shell) dispatch must include: compile `packages/ui` `tailwind.css` (`@source`), load Geist / Geist Mono in `apps/web`, theme flash-prevention script.

### Important notes / errors seen today

- Migration `0008_invitation_by_token_hash` is **already applied to the dev DB `orbit`** but is only on branch `phase-0a/t9` until merged. Do not run `pnpm db:migrate` from a checkout without 0008 expecting it to add tables; after merging T9 it is a no-op on `orbit`.
- Task 8 implementer hit the 5-hour usage limit after finishing; nothing lost (resumed by message).
- `pnpm install` prints `ERR_PNPM_IGNORED_BUILDS` for esbuild — pre-existing, harmless (install completes).
- Open product questions (user): Member/Viewer `org.audit.read`; generic success on duplicate signup.

### Services required to resume

Docker Desktop running, then from `D:/claude projects/business-os`: `pnpm services:up` (`docker compose up -d --wait`):

| Container | Image | Ports (localhost only) | Needed for |
|---|---|---|---|
| `business-os-postgres-1` | `pgvector/pgvector:pg17` | 5432 | everything; DBs `orbit` (dev), `orbit_test` (main + t11), `orbit_test_b1` (t9), `orbit_test_b2` (t10) |
| `business-os-mailpit-1` | `axllent/mailpit` | 1025 SMTP, 8025 UI | auth emails (dev, Task 12 e2e) |
| `business-os-minio-1` | `chainguard/minio:latest` | 9000–9001 | not used yet (files, later phases) |

Lane DBs `orbit_test_b1` / `orbit_test_b2` live in the Postgres volume; they survive restarts. If the volume is ever recreated, re-create them with the same statements as `docker/postgres/init.sql` (`CREATE DATABASE … OWNER orbit_owner`, `CREATE EXTENSION vector`, grants, default privileges).

### Resume procedure

1. Start Docker Desktop; `pnpm services:up`.
2. Follow `CLAUDE.md` session start (PROJECT_STATUS, TASK_TRACKER, `git status`, `git worktree list`, ledger `.superpowers/sdd/2026-12-16-phase-0a-core-platform/progress.md`).
3. Check each worktree: `git -C ../business-os-wt/t9 status`, `git -C ../business-os-wt/t11 status` and the review/report files for Tasks 9 and 11.
4. Continue: finish T11 fix round + re-review; T9 security-review verdict (+ fix round); merge T9 then T11; follow-up migration 0009; QA regression run; then Task 12.
