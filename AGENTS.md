# Instructions for coding assistants

Read this first, whichever assistant you are (Cursor, OpenCode, Codex, Copilot, ChatGPT, Claude Code, …).

Orbit Business OS: multi-tenant SaaS business OS, TypeScript modular monolith (pnpm + Turborepo, Next.js 16, PostgreSQL 17 with forced row-level security, Drizzle, Better Auth).

## Before changing code

1. Read `docs/ARCHITECTURE.md` (as built) and `docs/team/DEVELOPMENT_STANDARDS.md` (rules).
2. Work only on the GitHub issue you were given, on its own branch (`docs/team/TEAM_WORKFLOW.md`).
3. Stay inside the module the developer owns (`docs/team/MODULE_OWNERSHIP.md`). Shared areas — `packages/core`, `packages/db`, `packages/ui`, `apps/web` shell and auth, root config, CI — need Technical Lead review: propose, don't change silently.

## Hard rules

- Tests first; run `pnpm check` before declaring done. Never run `pnpm ci` (pnpm built-in: deletes `node_modules`).
- Every write through `defineMutation` (audit + outbox). Every tenant table has `tenant_id` + RLS. Apps import modules only via `service`/`events`.
- Money in `bigint` minor units. UI strings via `t()`.
- Never read, print or commit `.env` values or any secret. Never weaken auth, RLS, permissions or tests to make something pass.
- One migration per PR, only if the issue asks for it.
- Do not push to `main` or `develop`; open a PR.

## Project docs

Spec (binding): `docs/specs/2026-12-16-business-os-design.md` · Decisions: `docs/DECISIONS.md` · Roadmap: `docs/ROADMAP.md` · Status: `PROJECT_STATUS.md` · Rulings and deferred issues: `TASK_TRACKER.md`.
