import { fileURLToPath } from "node:url";
import { appDb, roles, taxRates, type Db } from "@orbit/db";
import { withTenant, type Grant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import {
  archiveTaxRate,
  createOrganization,
  createTaxRate,
  inviteMember,
  revokeInvitation,
  updateOrganization,
} from "@orbit/module-org/service";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getHomeData } from "./home";

// Users and sessions are written with the app role, as Better Auth does.
process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;

beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

async function orgCtx(grants: Grant[]): Promise<RequestContext> {
  const id = `home-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, "Home Owner", `${id}@x.com`]);
  const { tenantId } = await createOrganization({ userId: id, name: `Org ${id}` });
  return { userId: id, tenantId, grants, teamUserIds: [], via: "ui" };
}

describe("getHomeData", () => {
  it("includes the activity feed with org.audit.read", async () => {
    const data = await getHomeData(await orgCtx([{ permission: "org.audit.read", scope: "all" }]));
    expect(data.activity?.map((a) => a.action)).toEqual(["tenant.created"]);
    expect(data.done).toEqual({ profile: false, invite: false, taxRate: false });
  });

  it("omits the feed without org.audit.read but still computes the checklist", async () => {
    const data = await getHomeData(await orgCtx([{ permission: "org.settings.read", scope: "all" }]));
    expect(data.activity).toBeNull();
    expect(data.done).toEqual({ profile: false, invite: false, taxRate: false });
    expect(data.org.name).toMatch(/^Org home-/);
  });

  it("ticks each step after its action, keeps it after revoke and archive, and ignores other tenants", async () => {
    const ctx = await orgCtx([
      { permission: "org.settings.update", scope: "all" },
      { permission: "org.member.invite", scope: "all" },
      { permission: "org.tax.manage", scope: "all" },
    ]);
    const other = await orgCtx([]);
    // Home needs none of the permissions above.
    const done = async (c: RequestContext) => (await getHomeData({ ...c, grants: [] })).done;

    await updateOrganization(ctx, { name: "Renamed" });
    expect(await done(ctx)).toEqual({ profile: true, invite: false, taxRate: false });

    const [role] = await withTenant(ctx.tenantId, (tx) => tx.select({ id: roles.id }).from(roles).where(eq(roles.key, "member")));
    const { invitationId } = await inviteMember(ctx, { email: `invitee-${ctx.userId}@x.com`, roleId: role!.id });
    expect(await done(ctx)).toEqual({ profile: true, invite: true, taxRate: false });

    const rate = await createTaxRate(ctx, { name: "VAT", rateBps: 500, inclusive: false, compound: false, reverseCharge: false });
    expect(await done(ctx)).toEqual({ profile: true, invite: true, taxRate: true });

    await revokeInvitation(ctx, { invitationId });
    await archiveTaxRate(ctx, { id: rate.id });
    expect(await done(ctx)).toEqual({ profile: true, invite: true, taxRate: true });
    expect(await done(other)).toEqual({ profile: false, invite: false, taxRate: false });
  });

  it("reads the tax rate step from the table, not from the audit log", async () => {
    const ctx = await orgCtx([]);
    await withTenant(ctx.tenantId, (tx) => tx.insert(taxRates).values({ tenantId: ctx.tenantId, name: "Scripted", rateBps: 1 }));
    expect((await getHomeData(ctx)).done.taxRate).toBe(true);
  });
});
