import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq, sql } from "drizzle-orm";
import { appDb, auditLog, memberships, membershipRoles, outboxEvents, roles, tenantCurrencies, tenants, type Db } from "@orbit/db";
import { withTenant } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrganization, timeZones } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
const insertUser = (id: string, email: string) =>
  owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2)`, [id, email]);

beforeAll(() => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("user email CHECK", () => {
  it("rejects untrimmed or mixed-case emails", async () => {
    await expect(insertUser("bad-1", " pad@x.com")).rejects.toThrow(/user_email_lowercase/);
    await expect(insertUser("bad-2", "Up@x.com")).rejects.toThrow(/user_email_lowercase/);
  });
});

describe("createOrganization", () => {
  it.each([
    ["Asia/Riyadh", "Asia/Riyadh"],
    ["Asia/Kolkata", "Asia/Kolkata"], // browsers differ: Kolkata or Calcutta
    ["Asia/Calcutta", "Asia/Kolkata"],
    ["Mars/Base", "UTC"],
    ["+05:30", "UTC"],
    ["", "UTC"],
    ["a\u0000b", "UTC"],
    [{ zone: "Asia/Riyadh" }, "UTC"],
    [undefined, "UTC"],
  ])("time zone %j is stored as %s", async (timeZone, stored) => {
    const id = `org-zone-${crypto.randomUUID()}`;
    await insertUser(id, `${id}@x.com`);
    const { tenantId } = await createOrganization({ userId: id, name: "Zone Co", timeZone });
    const [org] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    expect(org!.timeZone).toBe(stored);
    expect(timeZones).toContain(org!.timeZone); // one the settings page can show
    await expect(db.execute(sql`select now() at time zone ${tenants.timeZone} from tenants where id = ${tenantId}`)).resolves.toBeDefined();
  });

  it("creates a trial tenant with system roles, owner membership, base currency, audit and event", async () => {
    await insertUser("org-user-1", "org1@x.com");
    const { tenantId } = await createOrganization({ userId: "org-user-1", name: "Acme Trading Ltd" });

    const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    expect(t).toMatchObject({ name: "Acme Trading Ltd", slug: "acme-trading-ltd", status: "trial" });
    expect(Math.abs(t!.trialEndsAt!.getTime() - (Date.now() + 14 * 864e5))).toBeLessThan(60_000);

    await withTenant(tenantId, async (tx) => {
      const rs = await tx.select().from(roles);
      expect(rs.map((r) => r.key).sort()).toEqual(["accountant", "admin", "member", "owner", "viewer"]);
      expect(rs.every((r) => r.isSystem)).toBe(true);

      const ms = await tx
        .select({ userId: memberships.userId, status: memberships.status, key: roles.key })
        .from(memberships)
        .innerJoin(membershipRoles, eq(membershipRoles.membershipId, memberships.id))
        .innerJoin(roles, eq(roles.id, membershipRoles.roleId));
      expect(ms).toEqual([{ userId: "org-user-1", status: "active", key: "owner" }]);

      expect((await tx.select().from(tenantCurrencies)).map((c) => c.code)).toEqual(["USD"]);
      const audits = await tx.select().from(auditLog);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ via: "system", actorUserId: "org-user-1", entityId: tenantId });
      const events = await tx.select().from(outboxEvents);
      expect(events.map((e) => e.type)).toEqual(["org.tenant.created"]);
    });
  });

  it("de-duplicates slugs with -2, -3", async () => {
    await insertUser("org-user-2", "org2@x.com");
    await insertUser("org-user-3", "org3@x.com");
    const a = await createOrganization({ userId: "org-user-2", name: "Acme Trading Ltd" });
    const b = await createOrganization({ userId: "org-user-3", name: "Acme Trading Ltd" });
    const slugs = await db.select({ id: tenants.id, slug: tenants.slug }).from(tenants);
    const bySlug = (id: string) => slugs.find((s) => s.id === id)!.slug;
    expect([bySlug(a.tenantId), bySlug(b.tenantId)]).toEqual(["acme-trading-ltd-2", "acme-trading-ltd-3"]);
  });

  it("user_memberships() returns active memberships with role keys to orbit_app", async () => {
    await insertUser("org-user-4", "org4@x.com");
    const { tenantId } = await createOrganization({ userId: "org-user-4", name: "Ünïcode Café" });
    const r = await db.execute(sql`select * from user_memberships(${"org-user-4"})`);
    expect(r.rows).toEqual([{ tenant_id: tenantId, tenant_name: "Ünïcode Café", status: "active", role_keys: ["owner"] }]);
    const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    expect(t!.slug).toBe("unicode-cafe");
  });
});
