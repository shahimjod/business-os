# Integration guidelines

How parallel work lands without breaking `develop`.

## Database migrations

1. Only schema changes the issue calls for; label the issue and PR `type:migration`. Technical Lead approves before merge.
2. One migration per PR. Generate with the project's drizzle setup (`packages/db`), keep `drizzle/meta/_journal.json` and the snapshot consistent.
3. **Numbering clash** (two PRs both add `00NN`): whoever merges second rebases on `develop`, deletes their generated migration + snapshot, regenerates, re-runs tests.
4. New tenant tables: `tenant_id uuid not null`, index leading with `tenant_id`, nothing else needed for RLS (the generated test fails if coverage is missing).
5. Destructive changes (drop/rename column, data rewrite) need a written plan in the issue first.

## Shared files

| File / area | Rule |
|---|---|
| `packages/core/src/i18n/en.ts` | Add keys only under your module's prefix; append; never reorder |
| `apps/web/src/components/shell/nav-registry.ts` | One entry per module, added in the module's first UI PR |
| `packages/core/**`, `packages/ui/**` | Open an issue first; Technical Lead implements or approves |
| `pnpm-lock.yaml` | Conflicts: take `develop`'s, run `pnpm install`, commit |
| Root config, `.env.example`, CI | Technical Lead only |

## Cross-module dependencies

- Need something from another module? Use its `service`/`events`. If the function you need does not exist, open an issue for that module's owner — do not reach into its tables.
- Record the dependency in both issues ("Depends on #N" / "Blocks #M").

## Integration cadence

- PRs merge into `develop` continuously once green and reviewed.
- Technical Lead runs `pnpm check` on `develop` after each merge batch and merges `develop` → `main` at milestone ends (tagged, e.g. `v0.2.0-phase0b`).
- Production deployment: not set up yet; requires explicit Technical Lead authorization when it is.
