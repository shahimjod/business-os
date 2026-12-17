export type Scope = "own" | "team" | "all";
export type Grant = { permission: string; scope: Scope };

const SHAPE = /^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*$/;
const registry = new Set<string>();
const memberWritableSet = new Set<string>();

/** Idempotent: re-registering the same permissions is a no-op; different ones accumulate. */
export function registerPermissions(
  module: string,
  perms: readonly string[],
  memberWritable: readonly string[] = [],
): void {
  for (const p of [...perms, ...memberWritable]) {
    if (!SHAPE.test(p)) throw new Error(`Malformed permission "${p}" (expected module.resource.action)`);
    if (!p.startsWith(`${module}.`)) throw new Error(`Permission "${p}" must start with "${module}."`);
  }
  for (const p of perms) registry.add(p);
  for (const p of memberWritable) {
    registry.add(p);
    memberWritableSet.add(p);
  }
}

export const allPermissions = (): string[] => [...registry];
export const memberWritablePermissions = (): string[] => [...memberWritableSet];

registerPermissions("org", [
  "org.settings.read",
  "org.settings.update",
  "org.member.read",
  "org.member.invite",
  "org.member.update",
  "org.member.remove",
  "org.team.manage",
  "org.tax.manage",
  "org.currency.manage",
  "org.audit.read",
]);
