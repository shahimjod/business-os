## What and why

Closes #<!-- issue number — every PR traces to an issue -->

<!-- One or two sentences: what changes, and why. -->

## Checklist

- [ ] Branch is `feature/…`, `fix/…`, `chore/…` or `docs/…`, based on the latest target branch
- [ ] Tests written first for new behaviour; `pnpm check` passes locally (lint, typecheck, unit, int, build, e2e)
- [ ] No secrets, `.env` files or real customer data in the diff
- [ ] Module boundary respected (apps → modules only via `service`/`events`; modules never import other modules' internals)
- [ ] Every new write goes through `defineMutation` (audit row + outbox event)
- [ ] New UI strings go through `t()`; new screens pass the axe check in e2e
- [ ] **Migration?** One per PR, numbered after the latest on the target branch, labelled `type:migration`, Technical Lead approved
- [ ] **Shared files touched?** (`packages/core`, `packages/db`, `packages/ui`, `apps/web` shell, root config) — Technical Lead review requested
- [ ] Docs updated if behaviour or structure changed (`docs/ARCHITECTURE.md`, `CHANGELOG.md`)

## How it was tested

<!-- Commands run and results. Screenshots for UI changes. -->

## AI assistance

<!-- Which coding assistant (if any) produced parts of this PR. AI-generated code is reviewed to the same standard. -->
