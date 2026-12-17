# Daily update template

Each developer, once per working day — as a comment on their main issue, or sent to the Technical Lead. Copy, fill, keep it short. Link issues/PRs by number.

```markdown
**Developer:** @handle
**Date:** YYYY-MM-DD

**Completed** (acceptance criteria met + PR merged):
-
**In progress** (with PR link if open):
-
**Not completed / carried over** (and why):
-
**Blockers** (what, waiting on whom):
-
**PRs created / updated:**
-
**Issues updated:**
-
**Testing performed** (commands, results):
-
**Tomorrow:**
-
**Help needed:**
-
```

# Daily engineering report (Technical Lead → CEO)

Generated into `docs/team-reports/YYYY-MM-DD.md` from GitHub (issues, PRs, CI) plus the developer updates above. Missing updates are marked **missing**, never guessed.

```markdown
# Business OS — Daily engineering report — YYYY-MM-DD

## 1. Executive summary
## 2. Developer-wise report
| Developer | Assigned | Completed | In progress | Blocked | PRs | Tomorrow |
## 3. Module-wise progress
| Module | Status | Delivered | Pending | Depends on |
## 4. GitHub activity
Commits · PRs opened / reviewed / merged · CI failures
## 5. Risks and blockers
## 6. Next day's task allocation (proposal)
| Developer | Task (issue) | Priority | Expected outcome | Dependencies |
## 7. Technical Lead action items
Decisions · Reviews · Blockers to clear
```

Status words are exact: **in progress / submitted (PR open) / reviewed / merged / accepted**. No percentages unless they are counts of issues.
