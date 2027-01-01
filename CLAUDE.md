# Orbit Business OS — agent context

Commercial multi-tenant SaaS business OS (CRM, Finance, HR, Projects, Inventory, Support, Marketing, Comms, AI). TypeScript modular monolith.

## Start of every session (mandatory)

0. Read the shared checkpoint `.superpowers/CHECKPOINT.md` in the main folder (local, not in git; from a worktree it is in the main checkout, not in the worktree). It says what every session is doing now and how to find code with the shared graph.
1. Read `PROJECT_STATUS.md` (current phase, next step) and `TASK_TRACKER.md` (every task's status, lanes, open questions, rulings, deferred issues).
2. Run `git status`, `git branch --show-current`, `git log --oneline -15`, `git worktree list`.
3. If a plan is executing, read its ledger: `.superpowers/sdd/<plan-name>/progress.md` (git-ignored scratch; if missing, reconstruct from `git log` + `TASK_TRACKER.md`).
4. Read `docs/ARCHITECTURE.md`, then the spec sections relevant to the task, before changing code.

## Sources of truth

| What | Where |
|---|---|
| PRD + technical architecture (binding) | `docs/specs/2026-12-16-business-os-design.md` |
| Architecture as built | `docs/ARCHITECTURE.md` |
| Research, competitors, design direction | `docs/01-vision-research-recommendations.md` |
| Roadmap (phases) | `docs/ROADMAP.md` |
| Decisions log | `docs/DECISIONS.md` |
| Implementation plans + task checklists | `docs/superpowers/plans/` |
| Task status, rulings, deferred issues | `TASK_TRACKER.md` |
| Status summary | `PROJECT_STATUS.md` |
| Changes | `CHANGELOG.md` |
| Agent roles | `.claude/agents/` |

## Orchestration (approved 2026-12-16)

Main Claude is CTO, architect, project manager and orchestrator. Roles in `.claude/agents/`:

| Agent | Model | Writes | Used for |
|---|---|---|---|
| `architect-researcher` | opus | research notes / plan proposals only | requirements, spec gaps, library/API verification |
| `engineer` | sonnet (opus for complex tasks) | only its owned files | implementation, test-first; parallel instances allowed |
| `qa-engineer` | sonnet | only owned test files | regression after each wave, test quality, flakiness |
| `security-reviewer` | opus | review file only | auth, authorization, invitations, tenant isolation, DB roles, secrets; final review |
| `reviewer` | sonnet (haiku for small re-reviews) | review file only | per-task spec + quality gate; fix-round re-reviews |

Rules:
- Build the dependency graph before delegating. Run tasks in parallel only when their file scopes are disjoint; never spawn agents just to have more.
- Every engineer dispatch lists the files it owns. Only the orchestrator edits shared root files (`package.json`, `turbo.json`, `pnpm-workspace.yaml`, `.env.example`, `CLAUDE.md`, tracking docs, `docs/**`).
- Parallel engineers each work in their own git worktree and branch, with their own test database (`orbit_test_<lane>` via the worktree `.env`). The orchestrator merges lanes one at a time, re-runs `pnpm install` on lockfile conflicts, then runs the full suite.
- One lane per wave may add migrations.
- Every task gets an independent read-only review; security-sensitive tasks get `security-reviewer`. Fix loop: same engineer fixes, scoped re-review.
- Every progress update to the user includes a table: agent, task, model, state, last result.

## Rules

- No architectural change without user approval; record approved ones in `docs/DECISIONS.md` and the spec.
- Test-first; never skip tests. Integration tests run against real Postgres (Docker).
- **Checkpoint after every finished task:** update your own section of the shared checkpoint and the memory (state, decisions, next step; replace old facts, no diary), then the tracking documents below.
- **One shared code graph:** search `graphify-out/graph.json` in the main folder before broad text searches and before building anything new. It is rebuilt daily and after merges; sessions do not build their own.
- After each task: tests green → update `TASK_TRACKER.md`, `PROJECT_STATUS.md`, `CHANGELOG.md`, plan checkboxes, `docs/ARCHITECTURE.md` (if structure changed), `docs/ROADMAP.md` (on phase change), `docs/DECISIONS.md` (on decisions) → commit.
- Work on feature branches, never commit to `main` without explicit user consent.
- Windows dev machine: Node/pnpm scripts only, no bash-only scripts.
- **Reuse first.** Before building anything new, look for an existing list, form, permission, import, custom field or helper and use it (map: `docs/ARCHITECTURE.md`, "Reuse first"). New modules follow the same patterns as the CRM. Whoever builds something new instead of reusing it says why in the report.
- **Short instructions, one session per module.** Briefs name the goal, the owned files, the decisions and the checks, and point to files instead of repeating them. Each new module starts in a new session. Before switching, update `TASK_TRACKER.md`, `PROJECT_STATUS.md` and the memory, so the new session can continue without the old conversation.
