---
name: orbit-qa
description: Autonomous QA run for Orbit Business OS. Explores the local app as the demo test accounts, finds and reproduces bugs, writes structured bug reports with evidence, saves journeys as Playwright regression tests and re-runs them, keeps QA memory in qa/. Use for "/orbit-qa", "QA the app", "test module X like a user", "run the QA journeys", "fix BUG-NNN".
---

# Orbit QA

One run = one pass, start to finish, in this session. Arguments: a module (`directory`, `settings`, `crm`, `auth`, ...), `all`, `journeys` (replay only, no exploring), or `fix BUG-NNN`. No argument: the top item in `qa/memory/backlog.md`.

## Hard rules (never break)

- Target only what `pnpm qa:preflight` accepts: localhost, or an allow-listed test host. Never production.
- Test accounts only (`qaAccounts` in `qa/lib/guard.ts`). Read the password from `.env` into the login field; never echo it in chat, files, commit messages or evidence.
- No real email, payment or invite: invites and signups go to `*@orbit.local` / `*@example.com` and Mailpit only.
- Stay inside the tenants you log into. Cross-tenant checks only read, by URL.
- Evidence goes through `pnpm qa:bug` (it redacts). Never save traces or cookies as evidence.
- Do not edit app code during exploration. Fixes happen only in step 7, only when asked.
- Never merge a PR.

## Token budget

- Read `qa/memory/coverage.json` and `backlog.md` first; skip anything marked `journey` unless its files changed (`git log --since=<last run> -- <paths>`).
- Read pages with `get_page_text` / `read_page` / `find`. Screenshots only for evidence or when text is ambiguous.
- Batch browser steps with `browser_batch`. One module per run unless the argument is `all`.

## Steps

1. **Preflight.** `pnpm qa:preflight`. First time on a machine: follow "Setup" in `qa/README.md`. If the app is not running on `QA_PORT` (3100), start it from the repo root: `pnpm --filter @orbit/web dev --port 3100` (background), with `BETTER_AUTH_URL=http://localhost:3100` in `.env`.
2. **Plan.** From coverage + backlog, list the routes and actions for this scope (list, search, filters, create with validation, read, update, archive/restore, bulk, each role, cross-tenant). Keep it in the task list, not chat.
3. **Explore** with the built-in browser (`mcp__Claude_Browser__*`) at `http://localhost:3100`. On each page: read console errors and failed requests (`read_console_messages onlyErrors`, `read_network_requests`). Try edge cases: empty and invalid input, long text, double submit, back button, a role without the permission, another tenant's record URL.
4. **Reproduce** every finding before reporting it: write it as a known-bug check in `apps/web/e2e/journeys/known-bugs.journey.ts` (assert the correct behaviour, `test.fail(true, "qa/bugs/BUG-NNN.md")`, title tag `@known-bug`, `page.screenshot({ path: testInfo.outputPath("screenshot.png") })`). Run it: `pnpm qa:journeys known-bugs`. A finding that does not reproduce is `suspected` at most.
5. **Report.** Write the input JSON (fields: `BugInput` in `qa/lib/bug.ts`) to the scratchpad, then `pnpm qa:bug <input.json> <evidence dir>` where the evidence dir is the test's folder under `apps/web/test-results/qa/` or a folder with copied screenshots. Classification: `confirmed` (reproduced, wrong), `suspected` (seen once or unclear), `enhancement` (works, could be better), `expected` (looks odd, is by design). Severity: `critical` data loss / leak / security, `high` blocked main flow, `medium` workaround exists, `low` cosmetic.
6. **Save journeys** for every flow that works: `apps/web/e2e/journeys/<area>.journey.ts`, importing `test`, `expect`, `openCompany` from `./fixtures` (it fails on uncaught page errors and 5xx, and has `loginAs(role)`). Tag journeys that need Mailpit or the demo seed `@local-only`. Then re-run everything: `pnpm qa:journeys`. All must pass (known-bug checks count as passed while the bug is open).
7. **Fix (only when asked: `fix BUG-NNN`).** Use `superpowers:using-git-worktrees` for a branch `fix/qa-bug-NNN` off `develop`. Remove `test.fail` from the bug's check first (it must fail), fix the root cause, run the check (now passes) plus the area's unit/int tests, update the bug file (`Status: fixed in #PR`), open a PR into `develop`. Never merge. Code owned by another active lane: report, do not fix.
8. **Update memory.** `qa/memory/routes.json` (status per route), `coverage.json` (journey / explored / todo), `backlog.md` (next items, open questions, one run-log row). Commit QA files on a `qa/*` or feature branch, never on `main`.
9. **Report back** in a short table: area, checks, result, bug IDs; then the bug list by severity.

## Files

| Path | What |
|---|---|
| `qa/lib/guard.ts` | target guard, base URL, test accounts |
| `qa/lib/redact.ts`, `qa/lib/bug.ts` | evidence redaction, bug numbering and rendering |
| `qa/scripts/preflight.ts`, `new-bug.ts` | `pnpm qa:preflight`, `pnpm qa:bug` |
| `apps/web/playwright.qa.config.ts` | journeys config (port, guard, seed, tags) |
| `apps/web/e2e/journeys/` | saved journeys, fixtures, known-bug checks, visual baselines |
| `qa/bugs/` | `BUG-NNN.md` + `evidence/` |
| `qa/memory/` | routes, coverage, backlog |
