# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions start at first public release; until then entries go under **Unreleased**.

## [Unreleased]

### Added
- Product vision, competitor research, design direction (`docs/01-vision-research-recommendations.md`).
- Approved design spec / PRD (`docs/specs/2026-12-16-business-os-design.md`).
- Phase 0A implementation plan (`docs/superpowers/plans/2026-12-16-phase-0a-core-platform.md`).
- Project tracking: `CLAUDE.md`, `PROJECT_STATUS.md`, `CHANGELOG.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`.
- Monorepo scaffold: pnpm + Turborepo workspace, strict TypeScript, ESLint with module-boundary rule, Vitest unit/int projects, Next.js 16 app shell, Docker Compose (Postgres 17 + pgvector, Mailpit, MinIO) bound to localhost, DB roles `orbit_owner` / `orbit_app` (no RLS bypass) / `orbit_worker`. (Task 1)
