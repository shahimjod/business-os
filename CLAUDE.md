# Orbit Business OS — agent context

Commercial multi-tenant SaaS business OS (CRM, Finance, HR, Projects, Inventory, Support, Marketing, Comms, AI). TypeScript modular monolith.

## Start of every session (mandatory)

1. Read `PROJECT_STATUS.md` (current phase, done / in progress / blocked, next step).
2. Run `git status`, `git branch --show-current`, `git log --oneline -15`.
3. If a plan is executing, read its ledger: `.superpowers/sdd/<plan-name>/progress.md` (git-ignored; if missing, reconstruct from `git log` + `PROJECT_STATUS.md`).
4. Re-read the spec sections relevant to the task before changing code.

## Sources of truth

| What | Where |
|---|---|
| PRD + technical architecture (binding) | `docs/specs/2026-12-16-business-os-design.md` |
| Research, competitors, design direction | `docs/01-vision-research-recommendations.md` |
| Roadmap (phases) | `docs/ROADMAP.md` |
| Decisions log | `docs/DECISIONS.md` |
| Implementation plans + task checklists | `docs/superpowers/plans/` |
| Status | `PROJECT_STATUS.md` |
| Changes | `CHANGELOG.md` |

## Rules

- No architectural change without user approval; record approved ones in `docs/DECISIONS.md` and the spec.
- Test-first; never skip tests. Integration tests run against real Postgres (Docker).
- After each task: tests green → update `PROJECT_STATUS.md`, `CHANGELOG.md`, plan checkboxes → commit.
- Work on feature branches, never commit to `main` without explicit user consent.
- Windows dev machine: Node/pnpm scripts only, no bash-only scripts.
