import { allPermissions, memberWritablePermissions, type Grant } from "./permissions";

export function defaultRoleGrants(
  roleKey: "owner" | "admin" | "accountant" | "member" | "viewer",
  permissions: string[] = allPermissions(),
): Grant[] {
  if (roleKey === "owner" || roleKey === "admin") return [{ permission: "*", scope: "all" }];
  const reads: Grant[] = permissions.filter((p) => p.endsWith(".read")).map((permission) => ({ permission, scope: "all" }));
  if (roleKey === "viewer") return reads;
  const writable = new Set(memberWritablePermissions());
  const own: Grant[] = permissions
    .filter((p) => writable.has(p) && !p.endsWith(".read"))
    .map((permission) => ({ permission, scope: "own" }));
  const member = [...reads, ...own];
  if (roleKey === "member") return member;
  return [...member, { permission: "finance.*", scope: "all" }, { permission: "org.tax.manage", scope: "all" }];
}
