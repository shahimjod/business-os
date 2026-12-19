# Decisions Log

Newest first. Each entry: date · decision · why · who.

- 2026-12-17 · Root full-gate script is `check` (plan said `ci`) · `pnpm ci` is pnpm's built-in clean install and deletes node_modules · Claude
- 2026-12-17 · Production-mode e2e keeps Better Auth's default rate limit enforced; test helpers honour 429 `x-retry-after` (max 4 attempts) · no test-only auth override in the app · Claude

- 2026-12-17 · Invitations: max 50 per tenant per rolling 60 min (`INVITE_LIMIT`/`INVITE_WINDOW_MS`, per-tenant advisory lock), re-inviting an email revokes its pending invitation · self-serve signup makes Orbit's mail a phishing/mail-bomb vector (spec: rate limiting on auth/API) · Claude (security review; user may change the number)
- 2026-12-17 · Settings 403/not-found use Next `forbidden()`/`notFound()` (`experimental.authInterrupts`); HTTP status stays 200 under Cache Components streaming (views carry noindex, guard runs before data fetch). True status codes would need the check in Proxy — revisit if needed · no data leak; Proxy check is an architecture change · Claude

- 2026-12-17 · Email verification does not auto sign in; the link lands on login ("email verified, log in") · auto sign-in enables account pre-hijacking (attacker pre-registers the victim's email with their own password) · Claude (security review)
- 2026-12-17 · Theme preference persisted in localStorage (`orbit-theme`) with an inline pre-paint script, not a cookie as the plan said · the shared `ThemeToggle` already uses localStorage; no flash either way; a cookie (for SSR) needs a `ThemeToggle` storage option later · Claude
- 2026-12-17 · Web responses send `X-Frame-Options: DENY`, `CSP frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `nosniff`; full CSP later (theme script will need a hash/nonce) · invite/reset tokens live in URLs; clickjacking of accept/switch · Claude (security review)

- 2026-12-16 · Spec doc is the single PRD + technical architecture document (no separate copies) · avoid drift between duplicates · Claude
- 2026-12-16 · Phase 0A built subagent-driven; implementers run sequentially (one writer at a time), reviews per task · shared root files (package.json, schema) make parallel writers conflict · user + Claude
- 2026-12-16 · Phase 0 split into 0A (core) and 0B (billing, admin, API, 2FA, export, notifications) · plan size · Claude
- 2026-12-16 · Design approved (spec §5 items 1–6, §9 calls, builder-review calls) · — · user
- 2026-12-16 · Data residency: `tenants.region` from day one, one US region at launch · cheap now, painful later · user (default)
- 2026-12-16 · Pricing: paid seat per login member, free viewers, 14-day all-module trial, plan limits · — · user (default)
- 2026-12-16 · Phase 1 end = internal milestone; paid launch after Phase 2 · — · user (default)
- 2026-12-16 · Approach A: TypeScript modular monolith · — · user
- 2026-12-16 · Global, English-first · — · user
- 2026-12-16 · Commercial SaaS sold to other companies · — · user
- 2026-12-16 · Outbox dispatch uses LISTEN/NOTIFY + 2s poll in the worker (no pg-boss in 0A); pg-boss remains the planned job runner for scheduled/background jobs from Phase 0B, with its schema created by migration · pg-boss unused for dispatch and needs DDL rights the worker role must not have · Claude
- 2026-12-16 · Outbox retries use exponential backoff (`available_at`, max 1h, 10 attempts) · poison events must not burn all retries in seconds · Claude
- 2026-12-16 · Hybrid orchestration: main Claude orchestrates; roles architect-researcher / engineer / qa-engineer / security-reviewer / reviewer in `.claude/agents/`; parallel engineers only on disjoint file scopes, each in its own worktree + test DB; orchestrator owns shared files and merges · faster safe parallelism, independent security review · user
- 2026-12-16 · Org module split into `src/members/*` (Task 9) and `src/settings/*` (Task 10), `service.ts` re-exports only · lets Tasks 9 and 10 run in parallel without file conflicts · Claude
- 2026-12-16 · Duplicate signup returns Better Auth's generic success (no "user exists" error) · prevents account enumeration · Claude (pending user confirmation)
- 2026-12-17 · Team workflow: GitHub private repo `shahimjod/business-os` is the source of truth; `main` (released) ← `develop` (integration) ← `feature/<module>-<topic>` PRs; Technical Lead owns shared packages, migrations and merges; tool-neutral rules in `AGENTS.md` + `docs/team/` · four-person team using different AI coding tools · user
- 2026-12-17 · Branch protection not available on the current GitHub plan (private repo, free); "no direct push to main/develop" is a team rule plus CODEOWNERS review requests until the plan is upgraded · cost: a direct push is possible and must be reverted manually · Claude (user to confirm upgrade)
- 2026-12-18 · Repository stays private on the free plan; no GitHub Pro or organization upgrade for now (branch protection stays unavailable; the team rule and CODEOWNERS review apply) · Technical Lead
- 2026-12-18 · Free staging server until launch: Oracle Cloud Always Free VM running the Docker stack (Postgres+pgvector, web, worker, Caddy HTTPS), DuckDNS address, Brevo free SMTP, GitHub Actions deploy on merge to `develop`; all provider settings via env so moving to paid hosting is a config change; #3 and the deploy-relevant parts of #4 land first. Guide: `docs/deploy/STAGING_SETUP.md` · Technical Lead
- 2026-12-20 · UI direction "unslop" approved for Home and Directory (mockup `docs/design/orbit-ui-mockup-v2.html`, spec `docs/design/directory-screens.md`); calm-density tokens unchanged · user
- 2026-12-20 · App shell: one labeled 232px sidebar replaces the module rail + contextual sidebar; modules are sidebar groups (Home / Directory / Organization …), collapsible once more modules exist; drawer on mobile. Supersedes spec §6.8 shell line · user
- 2026-12-20 · Record activity timeline (from `audit_log`) is visible to anyone who can read the record (who, action, changed field names, when); old/new values only for Admin and Owner (#40) · user
- 2026-12-20 · Audit values gate is a new permission `org.audit.values` (not `.read`, not member-writable): Owner/Admin get it via `*`, Member/Viewer never by default, no backfill. `org.audit.read` cannot gate values because every member/viewer holds it. When custom roles ship, `org.audit.values` must be granted explicitly (not via `org.*` / `org.audit.*` wildcards) · Claude (Technical Lead ruling under the #40 decision)
- 2026-12-20 · Build order: Home + shell first, then the Directory screens; backend features (figures #39, timeline #40) in separate PRs · user
- 2026-12-20 · Module pages: keep the labeled sidebar; every module uses one Zoho-style list page (filter panel, sortable columns, column chooser, bulk actions max 100, saved views private by default and shared by Admin) and one record page (summary line, sections rail, related lists, activity timeline); Home becomes cards. Zoho structure only, no Zoho look. Spec `docs/superpowers/specs/2026-12-20-module-pages-design.md`, mockup `docs/design/orbit-ui-mockup-v3.html` · user (option A, then "Approve")
