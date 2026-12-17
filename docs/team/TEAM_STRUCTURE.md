# Team structure

Four developers. Source of truth for who is on the team and what they own today. Module ownership rules: `MODULE_OWNERSHIP.md`. Work items live in GitHub Issues (https://github.com/shahimjod/business-os/issues) and on the board (https://github.com/users/shahimjod/projects/1).

| | Developer 1 | Developer 2 | Developer 3 | Developer 4 |
|---|---|---|---|---|
| Name | Shahim (Technical Lead) | Hinan (Mohammad Hinan Nasir) | Ashiq | Razeen (Razin Hussain) |
| GitHub | @shahimjod | @hinancodes | @Ashik123-ash | @razrug |
| Level | Lead | Junior | Junior | Junior |
| Role | Architecture, integration, reviews, releases, CEO reporting; owns all security, auth, migrations and shared packages | Module developer | Module developer | Module developer |
| Assigned module | Core platform, `packages/core`, `packages/db`, `packages/ui`, `apps/web` shell and auth, CI | Proposed: Directory → CRM (see `MODULE_OWNERSHIP.md`) | Proposed: demo seed, then audit-log viewer + custom-field UI | Proposed: notifications (in-app) and files UI |
| Capacity | — | 5–7 h per working day | 5–7 h per working day | 5–7 h per working day |
| Coding tools | Claude Code | Varies (any; `AGENTS.md` applies) | Varies | Varies |
| Current tasks | see GitHub Issues assigned to @shahimjod | none yet | none yet | none yet |
| Current blockers | — | Repository invitation pending acceptance | Repository invitation pending acceptance | Repository invitation pending acceptance |

## Working rules for junior developers

- Every PR is reviewed by the Technical Lead before merge (`.github/CODEOWNERS` requests it automatically).
- Small PRs: one issue, ideally ≤ 1–2 days of work, ≤ ~400 changed lines.
- Build on existing patterns only (mutation kernel, `withTenant`, house UI components). New patterns, new dependencies, schema changes or anything in shared packages: ask first in the issue.
- Never assigned: auth, permissions/RBAC, RLS/tenancy, migrations, billing/payments, platform admin, secrets, CI, production.
- AI-generated code is the developer's responsibility: read every line, run `pnpm check` before asking for review.
- Stuck for more than ~1 hour: comment on the issue and tag @shahimjod.

## Responsibilities

**Technical Lead** — approves module allocation and architecture changes; designs schemas and writes migrations; owns shared packages and all security-sensitive work; reviews and merges every PR into `develop`; merges `develop` → `main`; reports to the CEO.

**Module developer** — works only from assigned issues inside their module folder, its `apps/web` routes and tests; opens PRs into `develop`; posts a daily update (`DAILY_REPORT_TEMPLATE.md`); raises blockers early.

Update this file whenever a person joins, leaves, changes module or capacity.
