# Decisions Log

Newest first. Each entry: date · decision · why · who.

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
