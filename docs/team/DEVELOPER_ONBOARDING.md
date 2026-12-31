# Developer onboarding

Works with any editor or coding assistant (Cursor, OpenCode, VS Code, ChatGPT, Claude Code, …). The repository, these docs, GitHub Issues and Pull Requests are the source of truth — not any tool's chat history.

## 1. Access

1. Accept the GitHub invitation to `shahimjod/business-os` (check https://github.com/notifications or your email).
2. Tell the Technical Lead your skills, weekly capacity and coding tools (for `TEAM_STRUCTURE.md`).

## 2. Get the code running

Follow `README.md` (prerequisites, `pnpm services:up`, `.env`, migrations, `pnpm dev`, Mailpit, tests). In short:

```powershell
git clone https://github.com/shahimjod/business-os.git
cd business-os
pnpm install
pnpm services:up
copy .env.example .env
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- `.env` is local only — never commit it, never paste its values into an AI tool, issue or PR. Values in `.env.example` are dev-only placeholders.
- `pnpm check` runs the full gate (lint, typecheck, unit, integration, build, e2e). Never run `pnpm ci` — that is pnpm's built-in clean install and deletes `node_modules`.

The repository is public: read "Public repository" in `docs/team/TEAM_WORKFLOW.md` before your first push.

## 3. Read before writing code

1. `docs/ARCHITECTURE.md` — how the code is built (tenancy, mutation kernel, RBAC, events).
2. `docs/team/DEVELOPMENT_STANDARDS.md` — rules every change follows.
3. `docs/team/TEAM_WORKFLOW.md` — branches, PRs, reviews, daily updates.
4. `docs/team/MODULE_OWNERSHIP.md` — what you own, what you must not touch alone.
5. Your module's section of the spec `docs/specs/2026-12-16-business-os-design.md`.

If you use an AI assistant, point it at `AGENTS.md` first.

## 4. Your first day

1. Pick up your first assigned issue.
2. Branch from `develop`: `git switch develop && git pull && git switch -c feature/<module>-<topic>`.
3. Write the failing test, make it pass, run `pnpm check`.
4. Push and open a PR into `develop` using the template. Link the issue (`Closes #N`).
5. Post your daily update (`docs/team/DAILY_REPORT_TEMPLATE.md`).
