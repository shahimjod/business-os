import { fileURLToPath } from "node:url";
import { eq, inArray, isNotNull, sql } from "drizzle-orm";
import { account, appDb, auditLog, companies, memberships, ownerDb, people, tenants, user, type Db } from "@orbit/db";
import { withTenant } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ARCHIVED_COMPANIES, ARCHIVED_PEOPLE, COMPANIES, DEMO_ORG, DEMO_USERS, PEOPLE_COUNT } from "./data";
import { assertDevOnly, seedDemo } from "./seed-demo";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: Db;
let app: Db;
const PW = "demo-password-1234";

const demoTenant = async () =>
  (await owner.select().from(tenants).where(eq(tenants.name, DEMO_ORG)))[0];

beforeAll(() => {
  owner = ownerDb(process.env.DATABASE_URL_TEST_OWNER);
  app = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(app);
});
afterAll(async () => {
  setAppDb(undefined);
  await app.$client.end();
  await owner.$client.end();
});

describe("demo seed", () => {
  it("creates the tenant, 4 role-correct members, directory data, and audit rows", async () => {
    const r = await seedDemo(owner, { password: PW });
    expect(r.created).toBe(true);
    const t = (await demoTenant())!;
    expect(t.baseCurrency).toBe("USD");

    const rows = (
      await owner.execute<{ email: string; role: string; verified: boolean }>(sql`
        select u.email, r.key as role, u.email_verified as verified from memberships m
        join "user" u on u.id = m.user_id
        join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id
        where m.tenant_id = ${t.id}`)
    ).rows;
    expect(Object.fromEntries(rows.map((x) => [x.email, x.role]))).toEqual({
      "demo-owner@orbit.local": "owner",
      "demo-admin@orbit.local": "admin",
      "demo-member@orbit.local": "member",
      "demo-viewer@orbit.local": "viewer",
    });
    expect(rows.every((x) => x.verified)).toBe(true);
    const [acc] = await owner.select().from(account).innerJoin(user, eq(user.id, account.userId)).where(eq(user.email, "demo-viewer@orbit.local"));
    expect(acc!.account.password).toMatch(/^\$argon2id\$/);

    await withTenant(t.id, async (tx) => {
      expect(await tx.select().from(companies)).toHaveLength(COMPANIES.length);
      expect(await tx.select().from(companies).where(isNotNull(companies.archivedAt))).toHaveLength(ARCHIVED_COMPANIES.length);
      const ppl = await tx.select().from(people);
      expect(ppl).toHaveLength(PEOPLE_COUNT);
      expect(ppl.filter((p) => !p.companyId).length).toBeGreaterThan(0);
      expect(await tx.select().from(people).where(isNotNull(people.archivedAt))).toHaveLength(ARCHIVED_PEOPLE.length);
      expect(new Set(ppl.map((p) => p.ownerId)).size).toBeGreaterThan(1);
      expect((await tx.select().from(auditLog).where(eq(auditLog.entityType, "company"))).length).toBeGreaterThanOrEqual(COMPANIES.length);
      const teams = (await tx.execute<{ name: string }>(sql`select name from teams order by name`)).rows.map((x) => x.name);
      expect(teams).toEqual(["Sales", "Support"]);
      const cur = (await tx.execute<{ code: string }>(sql`select code from tenant_currencies where enabled order by code`)).rows.map((x) => x.code);
      expect(cur).toEqual(["EUR", "GBP", "USD"]);
      expect((await tx.execute(sql`select 1 from tax_rates`)).rows).toHaveLength(2);
    });
  });

  it("is a no-op the second time", async () => {
    const before = (await demoTenant())!;
    const r = await seedDemo(owner, { password: PW });
    expect(r.created).toBe(false);
    expect(await owner.select().from(tenants).where(eq(tenants.name, DEMO_ORG))).toHaveLength(1);
    expect((await demoTenant())!.id).toBe(before.id);
  });

  it("--reset recreates the demo tenant and leaves other tenants alone", async () => {
    const [other] = await owner
      .insert(user)
      .values({ id: `other-${Date.now()}`, name: "Other", email: `other-${Date.now()}@x.com` })
      .returning();
    const { tenantId: otherTenant } = await createOrganization({ userId: other!.id, name: "Unrelated Inc" });
    const old = (await demoTenant())!;

    const r = await seedDemo(owner, { password: PW, reset: true });
    expect(r.created).toBe(true);
    const fresh = (await demoTenant())!;
    expect(fresh.id).not.toBe(old.id);
    expect(await owner.select().from(tenants).where(eq(tenants.id, old.id))).toHaveLength(0);
    expect(await owner.select().from(tenants).where(eq(tenants.id, otherTenant))).toHaveLength(1);
    expect(await owner.select().from(memberships).where(eq(memberships.tenantId, otherTenant))).toHaveLength(1);
    expect(await owner.select().from(user).where(inArray(user.email, DEMO_USERS.map((u) => u.email)))).toHaveLength(4);
  });

  it("refuses production and non-local databases", () => {
    expect(() => assertDevOnly([], "production")).toThrow();
    expect(() => assertDevOnly(["postgres://u:p@db.example.com:5432/x"], "development")).toThrow();
    expect(() => assertDevOnly(["postgres://u:p@127.0.0.1:5432/x", "postgres://u:p@localhost/x"], "development")).not.toThrow();
  });
});
