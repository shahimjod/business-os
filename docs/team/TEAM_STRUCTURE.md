# Team structure

Four developers. Source of truth for who is on the team and what they own today. Module ownership rules: `MODULE_OWNERSHIP.md`. Work items live in GitHub Issues (https://github.com/shahimjod/business-os/issues).

Fields marked **TBD** are not known yet — the Technical Lead fills them in; nothing here is assumed.

| | Developer 1 | Developer 2 | Developer 3 | Developer 4 |
|---|---|---|---|---|
| Name | Shahim (Technical Lead) | Mohammad Hinan Nasir | TBD | Razin Hussain |
| GitHub | @shahimjod | @hinancodes | @Ashik123-ash | @razrug |
| Role | Technical Lead: architecture, integration, reviews, releases, CEO reporting | Module developer | Module developer | Module developer |
| Assigned module | Core platform, `packages/core`, `packages/db`, `packages/ui`, `apps/web` shell, CI | TBD (proposal in `MODULE_OWNERSHIP.md`) | TBD | TBD |
| Skills | TBD | TBD | TBD | TBD |
| Capacity (hours/week) | TBD | TBD | TBD | TBD |
| Coding tools | Claude Code | TBD | TBD | TBD |
| Current tasks | see GitHub Issues assigned to @shahimjod | — | — | — |
| Current blockers | — | Repository invitation pending acceptance | Repository invitation pending acceptance | Repository invitation pending acceptance |

## Responsibilities

**Technical Lead** — approves module allocation and architecture changes; owns shared packages and migrations ordering; reviews PRs that touch shared files (see `.github/CODEOWNERS`); merges to `develop` and `main`; reports to the CEO.

**Module developer** — owns one module folder (`packages/modules/<name>`) plus its UI routes and tests; works from assigned issues; opens PRs into `develop`; posts a daily update (`DAILY_REPORT_TEMPLATE.md`); raises blockers early.

Update this file whenever a person joins, leaves, changes module or capacity.
