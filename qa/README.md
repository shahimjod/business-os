# Orbit QA agent

An AI QA tester for Orbit, built as a Claude Code skill (`.claude/skills/orbit-qa/SKILL.md`) on the tools we already have: Playwright, the Claude Code built-in browser and the demo seed. No new dependencies, nothing paid.

How it works ("explore once, replay for free"):

- **Exploring costs tokens, so it runs rarely.** `/orbit-qa <module>` in Claude Code logs in as the demo test accounts, uses the app like a person, reproduces each bug, writes a report with evidence and saves what works as a Playwright journey.
- **Replaying costs nothing.** The saved journeys are plain Playwright tests. They run in CI on every PR and on a schedule against staging, with no model.

| When | Command | Tokens |
|---|---|---|
| Every PR / push | CI runs `pnpm qa:journeys` | 0 |
| A module is finished | `/orbit-qa <module>` | one session |
| Before a release or demo | `/orbit-qa all` | one larger session |
| A bug needs fixing | `/orbit-qa fix BUG-NNN` (worktree branch, PR, never merged by the agent) | only when asked |

## Setup (once per machine, PowerShell)

QA uses its own database `orbit_qa` so it never touches your dev data, and port 3100 (3000 may be taken).

```powershell
pnpm services:up
Get-Content qa/scripts/create-qa-db.sql | docker exec -i business-os-postgres-1 psql -U postgres -v ON_ERROR_STOP=1
```

In the root `.env` (git-ignored) point the three runtime URLs at `orbit_qa`, set the auth URL to the QA port and choose a demo password:

```
DATABASE_URL_OWNER=postgres://orbit_owner:orbit_owner@localhost:5432/orbit_qa
DATABASE_URL_APP=postgres://orbit_app:orbit_app@localhost:5432/orbit_qa
DATABASE_URL_WORKER=postgres://orbit_worker:orbit_worker@localhost:5432/orbit_qa
BETTER_AUTH_URL=http://localhost:3100
DEMO_PASSWORD=<choose one, 8+ characters>
```

Tip: do this in a separate worktree so your normal dev `.env` stays on `orbit` and port 3000.

Then:

```powershell
pnpm qa:journeys
```

This migrates, seeds currencies and the demo tenant (idempotent), starts the app on 3100 if it is not running, and replays every journey. `pnpm qa:preflight` checks the target, credentials and app without running anything.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `QA_BASE_URL` | `http://localhost:${QA_PORT}` | target app |
| `QA_PORT` | `3100` | local port |
| `QA_PASSWORD` | `DEMO_PASSWORD` | password of the test accounts |
| `QA_EMAIL_OWNER` / `_ADMIN` / `_MEMBER` / `_VIEWER` | `demo-<role>@orbit.local` | test accounts (override for staging) |
| `QA_ALLOWED_HOSTS` | empty | comma list of hosted test hosts; the first DNS label must be `staging`, `dev`, `test`, `qa`, `preview` or `sandbox` |

The guard (`qa/lib/guard.ts`) refuses `NODE_ENV=production` and any host that is not local or allow-listed.

Keep the QA port separate from your dev server: if `QA_BASE_URL` points at an already running local server, the journeys reuse it, and the migrate/seed setup runs against whatever database the root `.env` names.
Hosted runs keep no traces or screenshots, because those record typed values (the test-account password).

## Journeys

`apps/web/e2e/journeys/*.journey.ts`, config `apps/web/playwright.qa.config.ts`. The normal e2e suite does not pick them up.

- The `fixtures.ts` test fails a journey on any uncaught page error or 5xx response, and attaches console errors as evidence.
- `@local-only`: needs Mailpit or the demo seed; skipped against hosted targets.
- `@known-bug`: asserts the correct behaviour of an open bug and is expected to fail (`test.fail`). Skipped in CI. When the fix lands Playwright reports "expected to fail but passed": remove `test.fail` and close the bug.
- Visual: `visual.journey.ts` uses Playwright's `toHaveScreenshot`. Baselines are per platform in `__screenshots__/`; CI skips until a linux baseline is committed. Update with `pnpm qa:journeys visual --update-snapshots`.

Run one file: `pnpm qa:journeys auth`. HTML report in CI when the QA journeys step fails: artifact `qa-playwright-report`.

## Bugs and memory

- `qa/bugs/BUG-NNN.md`: severity, classification (confirmed / suspected / enhancement / expected), steps, expected, actual, console errors, failed requests, evidence (`qa/bugs/evidence/BUG-NNN/`), linked journey. Created with `pnpm qa:bug <input.json> [evidenceDir]`, which redacts passwords, tokens, cookies and non-test emails.
- `qa/memory/routes.json`, `coverage.json`, `backlog.md`: what was explored, what has a journey, what is next. The skill reads these first to avoid repeating work.

## CI and staging

- `.github/workflows/ci.yml` step "QA journeys" seeds the demo tenant with a random per-run password and replays the journeys (known bugs excluded) on every PR.
- `.github/workflows/qa-staging.yml` replays them against staging every 6 hours and on demand. It is off until the repository variable `QA_STAGING_URL` is set (plus `QA_ALLOWED_HOSTS`, secret `QA_STAGING_PASSWORD`, and `QA_EMAIL_*` variables for staging test accounts). `@local-only` journeys never run there, so no real email is sent.

## Tests for the QA tooling

`qa/lib/*.test.ts` run in the normal unit suite (`pnpm test`).

## First run (2026-12-21)

Explored auth, Home, Directory companies (full CRUD), viewer role, tenant isolation, Deals nav, Settings landing. Result: 4 bugs (`qa/bugs/BUG-001..004`), 6 journeys, all green on re-run. Next: `qa/memory/backlog.md`.
