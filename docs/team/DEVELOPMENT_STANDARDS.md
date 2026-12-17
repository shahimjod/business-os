# Development standards

Apply to all code, whether typed by hand or produced by an AI assistant. How the system is built is described in `docs/ARCHITECTURE.md`; this file lists the rules a change must follow.

## Must

1. **Tests first.** Unit tests for domain logic; integration tests against real Postgres for services (incl. tenant isolation); Playwright e2e for main user flows; axe check on new screens.
2. **Tenancy.** Every tenant-owned table has `tenant_id`, forced RLS (covered by `packages/db/src/rls.sql` + the generated isolation test), and a `tenant_id`-leading index. Runtime DB access goes through `withTenant` as the app role.
3. **Writes** go through `defineMutation` (validation → permission → tenant transaction → audit row + outbox event). No direct table writes from `apps/web`.
4. **Module boundaries.** Apps import modules only through `service`/`events`; modules never import other modules' internals or tables.
5. **Permissions** are `module.resource.action`, registered by the owning module, checked in the service — never only in the UI.
6. **Money** is `bigint` minor units + currency code; never floats. Tax via the shared tax functions.
7. **UI strings** via `t()`; dates/numbers/currency via `Intl`.
8. **Types**: strict TypeScript, no `any` in services.
9. **Secrets** never in code, commits, issues, PRs, logs or AI prompts. Only `.env` (git-ignored); new variables go into `.env.example` with a dummy value (Technical Lead change).
10. **Errors** returned to users are domain errors (`ValidationError`, `ForbiddenError`, `NotFoundError`, `ConflictError` with a code that has an `errors.<code>` i18n key) — never stack traces or SQL.

## Must not

- Change shared packages, migrations, auth, RLS or CI without Technical Lead review.
- Disable or skip tests, lint rules or type checks to get green.
- Merge your own PR into `develop` or `main`.
- Paste customer data, `.env` contents or tokens into any AI tool.

## AI-assisted code

Treat AI output like a junior colleague's draft: read every line, run the tests, check it against this file and the architecture. The PR template asks which tool was used. Point your assistant at `AGENTS.md` so it follows the same rules.
