# Team workflow

## Branches

```
main        released, reviewed code only (Technical Lead merges from develop)
 └─ develop integration branch (created when Phase 0A merges to main)
     ├─ feature/<module>-<topic>   e.g. feature/directory-companies
     ├─ fix/<module>-<topic>
     ├─ chore/<topic>, docs/<topic>
```

- `develop` is the GitHub default branch, so new PRs target it automatically. Phase 0A is on `main` as `v0.1.0-phase0a`.
- Never push directly to `main` or `develop`. GitHub does not enforce this, so it is a team rule; a direct push is reverted.
- One issue → one branch → one PR. Keep PRs small (≤ ~400 changed lines excluding generated files) where possible.

## Public repository

The repository is public since 2026-12-31. Everybody can read the code, the history, issues, pull requests and the logs of the checks.

- No passwords, keys or tokens, no real customer data, and no private details in code, commit messages, issues, pull requests, logs or screenshots. Use invented test data.
- Names: first names or GitHub names only. No phone numbers, no email addresses.
- Found a security problem? Tell the Technical Lead directly, never in an issue or a pull request.
- Pushed something secret by mistake? Tell the Technical Lead at once. Deleting it is not enough, it must be replaced.
- Push branches to the main repository, not to a fork: the checks do not run for the old private copies.

## Daily loop

1. `git switch develop && git pull`, then rebase your branch: `git rebase develop` (or merge `develop` in if you prefer; never force-push shared branches).
2. Work test-first; commit with conventional messages:
   `feat(crm): company list`, `fix(finance): invoice rounding`, `test(hr): leave approvals`, `docs(core): auth notes`, `chore(ci): …`.
3. Push your branch daily, even unfinished (open the PR as **Draft**).
4. Post a daily update before end of day (`DAILY_REPORT_TEMPLATE.md`) as a comment on your issue or in `docs/team-reports/` via the Technical Lead.

## Pull requests

1. Open against `develop` with the template filled in; link the issue.
2. CI must be green. Fix failures before asking for review.
3. Review: module owner + Technical Lead for shared files (auto-requested by CODEOWNERS). Security-relevant changes (auth, permissions, tenancy, invitations, migrations, secrets) always get Technical Lead review.
4. Address comments with new commits (no force-push during review). Reviewer resolves threads.
5. Technical Lead merges (squash for feature PRs). Delete the branch after merge.

## Merge conflicts

1. `git fetch && git rebase origin/develop`.
2. Resolve file by file. For `pnpm-lock.yaml` conflicts: take `develop`'s version, then `pnpm install`.
3. Migration number clash: see `INTEGRATION_GUIDELINES.md`.
4. Run `pnpm check` before pushing the resolved branch.

## Done means

An issue is done only when its acceptance criteria hold, the PR is reviewed and merged, and CI is green on `develop`. A commit or an open PR is not "done". Status vocabulary used in reports: **in progress → submitted (PR open) → reviewed → merged → accepted**.
