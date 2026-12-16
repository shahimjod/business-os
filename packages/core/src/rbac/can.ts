import type { Grant, Scope } from "./permissions";

const rank: Record<Scope, number> = { own: 1, team: 2, all: 3 };

const matches = (grant: string, permission: string): boolean =>
  grant === "*" || grant === permission || (grant.endsWith(".*") && permission.startsWith(grant.slice(0, -1)));

export function can(grants: Grant[], permission: string): Scope | null {
  let best: Scope | null = null;
  for (const g of grants) {
    if (matches(g.permission, permission) && (best === null || rank[g.scope] > rank[best])) best = g.scope;
  }
  return best;
}
