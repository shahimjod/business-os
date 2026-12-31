# Task allocation

## Policy (current)

- **Manual, proposal-based.** The coordinator proposes assignments; the Technical Lead approves; issues are assigned only after approval.
- Automatic assignment is **off**. It may be enabled later for routine issues only, after the Technical Lead approves the roster, ownership and rules below.
- Never automatically assigned, ever: security, architecture, migrations, auth, CI, production.
- No silent reassignment: every reassignment is a comment on the issue with the reason.
- An empty issue list does not mean a developer is free — capacity comes from `TEAM_STRUCTURE.md` and daily updates.

## How a recommendation is made

1. Issue is ready: acceptance criteria present, dependencies merged, not `status:blocked` / `status:needs-design` / `status:needs-decision`.
2. Owner of the issue's `module:*` label is the default assignee (`MODULE_OWNERSHIP.md`).
3. Check owner capacity vs open assigned issues (sizes S=1, M=2.5, L=5 days).
4. No two in-progress issues for different developers may touch the same shared file or both add a migration.
5. Prefer finishing in-review work over starting new work.
6. Since 2026-12-31: tasks for CRM and Sales come before all other modules.

## Current proposals

See the latest report in `docs/team-reports/` (section "Next day's task allocation").
