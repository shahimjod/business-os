import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { memberships, membershipRoles, rolePermissions, roles, tenantCurrencies, tenants } from "@orbit/db";
import { defaultRoleGrants, emitEvent, ValidationError, withTenant, writeAudit, type AppTx, type RequestContext } from "@orbit/core";
import { ORG_TENANT_CREATED, type OrgTenantCreated } from "./events";
import { createOrganizationInput, type CreateOrganizationInput } from "./schemas";

export { orgNameSchema, createOrganizationInput, currentZoneName, timeZones, type CreateOrganizationInput } from "./schemas";

const TRIAL_MS = 14 * 24 * 60 * 60 * 1000;
const SYSTEM_ROLES = [
  { key: "owner", name: "Owner" },
  { key: "admin", name: "Admin" },
  { key: "accountant", name: "Accountant" },
  { key: "member", name: "Member" },
  { key: "viewer", name: "Viewer" },
] as const;

/** Lowercase ASCII kebab-case: "Ünïcode Café" -> "unicode-cafe". */
export function slugify(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return s || "org";
}

async function freeSlug(tx: AppTx, base: string): Promise<string> {
  for (let i = 1; ; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const taken = await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, candidate)).limit(1);
    if (!taken.length) return candidate;
  }
}

const isSlugConflict = (e: unknown): boolean => {
  const c = (e as { cause?: { code?: string; constraint?: string } }).cause;
  return c?.code === "23505" && c.constraint === "tenants_slug_unique";
};

/**
 * Signup: new tenant + 5 system roles + owner membership + base currency, audited (via 'system').
 * One transaction: the tenants table is global (no RLS), so inserting it under the new tenant's context
 * keeps the whole organization atomic. Not a defineMutation: there is no caller context to check yet.
 */
export async function createOrganization(raw: CreateOrganizationInput): Promise<{ tenantId: string }> {
  const parsed = createOrganizationInput.safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.issues);
  const { userId, name, timeZone } = parsed.data;
  try {
    return await create(userId, name, timeZone, slugify(name));
  } catch (e) {
    // Concurrent signup took the same slug between check and insert: retry once with a random suffix.
    if (!isSlugConflict(e)) throw e;
    return create(userId, name, timeZone, `${slugify(name).slice(0, 43)}-${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`);
  }
}

async function create(userId: string, name: string, timeZone: string, baseSlug: string): Promise<{ tenantId: string }> {
  const tenantId = uuidv7();
  const ctx: RequestContext = { userId, tenantId, grants: [], teamUserIds: [], via: "system" };
  return withTenant(tenantId, async (tx) => {
    const slug = await freeSlug(tx, baseSlug);
    const [tenant] = await tx
      .insert(tenants)
      .values({ id: tenantId, name, slug, timeZone, status: "trial", trialEndsAt: new Date(Date.now() + TRIAL_MS) })
      .returning();

    const created = await tx
      .insert(roles)
      .values(SYSTEM_ROLES.map((r) => ({ tenantId, key: r.key, name: r.name, isSystem: true })))
      .returning();
    const grants = created.flatMap((r) =>
      defaultRoleGrants(r.key as (typeof SYSTEM_ROLES)[number]["key"]).map((g) => ({ tenantId, roleId: r.id, ...g })),
    );
    if (grants.length) await tx.insert(rolePermissions).values(grants);

    const [m] = await tx.insert(memberships).values({ tenantId, userId }).returning();
    const ownerRole = created.find((r) => r.key === "owner")!;
    await tx.insert(membershipRoles).values({ tenantId, membershipId: m!.id, roleId: ownerRole.id });
    await tx.insert(tenantCurrencies).values({ tenantId, code: tenant!.baseCurrency });

    const event: OrgTenantCreated = { tenantId, name, slug, ownerUserId: userId };
    await writeAudit(tx, ctx, { action: "tenant.created", entityType: "tenant", entityId: tenantId, after: tenant });
    await emitEvent(tx, ctx, ORG_TENANT_CREATED, event);
    return { tenantId };
  });
}

export * from "./members/service";
export * from "./settings/service";
