import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, companies, type Db } from "@orbit/db";
import { defaultRoleGrants, ForbiddenError, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { archiveCompany, createCompany, createPerson, findDuplicateCompanies, findDuplicatePeople } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let n = 0;

const mk = (userId: string, tenantId: string): RequestContext => ({ userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" });
const withScope = (ctx: RequestContext, userId: string, scope: "own" | "team", teamUserIds: string[] = []): RequestContext => ({
  ...ctx,
  userId,
  teamUserIds,
  grants: [
    { permission: "directory.company.read", scope },
    { permission: "directory.person.read", scope },
  ],
});

/** A new empty organization per test: detection reads the whole tenant. */
async function org(): Promise<RequestContext> {
  const userId = `dup-${++n}`;
  await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [userId, `${userId}@x.com`]);
  return mk(userId, (await createOrganization({ userId, name: `Dup ${n}` })).tenantId);
}

const shape = (r: { groups: Array<{ match: string; count: number; records: Array<{ id: string }> }> }) =>
  r.groups.map((g) => [g.match, g.count, g.records.map((x) => x.id)]);

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of ["dup-a", "dup-b"]) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("findDuplicateCompanies", () => {
  it("groups by domain first, then by name in any case; oldest record first", async () => {
    const ctx = await org();
    const a = await createCompany(ctx, { name: "Zeta", domain: "zeta.com" });
    const b = await createCompany(ctx, { name: "Zeta Holding", domain: "zeta.com" });
    const c = await createCompany(ctx, { name: "Alpha" });
    const d = await createCompany(ctx, { name: "ALPHA", domain: "alpha.com" });
    await createCompany(ctx, { name: "Alone", domain: "alone.com" });
    const r = await findDuplicateCompanies(ctx, {});
    expect(shape(r)).toEqual([
      ["domain", 2, [a.id, b.id]],
      ["name", 2, [c.id, d.id]],
    ]);
    expect(r.truncated).toBe(false);
    expect(Object.keys(r.groups[0]!.records[0]!).sort()).toEqual(["createdAt", "domain", "id", "name", "ownerId"]);
  });

  it("shows records with the same domain and the same name once, but a third one of that name brings the name group back", async () => {
    const ctx = await org();
    const a = await createCompany(ctx, { name: "Acme", domain: "acme.com" });
    const b = await createCompany(ctx, { name: "Acme", domain: "acme.com" });
    expect(shape(await findDuplicateCompanies(ctx, {}))).toEqual([["domain", 2, [a.id, b.id]]]);
    const c = await createCompany(ctx, { name: "Acme" });
    expect(shape(await findDuplicateCompanies(ctx, {}))).toEqual([
      ["domain", 2, [a.id, b.id]],
      ["name", 3, [a.id, b.id, c.id]],
    ]);
  });

  it("leaves archived records and other organizations out", async () => {
    const ctx = await org();
    const other = await org();
    await createCompany(ctx, { name: "Acme", domain: "acme.com" });
    const gone = await createCompany(ctx, { name: "Acme", domain: "acme.com" });
    await archiveCompany(ctx, { id: gone.id });
    await createCompany(other, { name: "Acme", domain: "acme.com" });
    expect((await findDuplicateCompanies(ctx, {})).groups).toEqual([]);
  });

  it("counts and shows only records inside the caller's read scope", async () => {
    const ctx = await org();
    const a = { ...ctx, userId: "dup-a" };
    const b = { ...ctx, userId: "dup-b" };
    const a1 = await createCompany(a, { name: "Acme", domain: "acme.com" });
    const b1 = await createCompany(b, { name: "Acme", domain: "acme.com" });
    expect((await findDuplicateCompanies(withScope(ctx, "dup-a", "own"), {})).groups).toEqual([]);
    const a2 = await createCompany(a, { name: "Acme Two", domain: "acme.com" });
    expect(shape(await findDuplicateCompanies(withScope(ctx, "dup-a", "own"), {}))).toEqual([["domain", 2, [a1.id, a2.id]]]);
    expect(shape(await findDuplicateCompanies(withScope(ctx, "dup-a", "team", ["dup-b"]), {}))[0]).toEqual(["domain", 3, [a1.id, b1.id, a2.id]]);
    await expect(findDuplicateCompanies({ ...ctx, grants: [] }, {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns at most 50 groups, strong ones first, and at most 20 records of one group", async () => {
    const ctx = await org();
    await withTenant(ctx.tenantId, (tx) =>
      tx.insert(companies).values([
        ...Array.from({ length: 60 }, (_, i) => ({ tenantId: ctx.tenantId, ownerId: ctx.userId!, name: `Weak ${i % 30}` })),
        ...Array.from({ length: 60 }, (_, i) => ({ tenantId: ctx.tenantId, ownerId: ctx.userId!, name: `Strong ${i}`, domain: `d${i % 30}.com` })),
        ...Array.from({ length: 25 }, (_, i) => ({ tenantId: ctx.tenantId, ownerId: ctx.userId!, name: `Many ${i}`, domain: "a-many.com" })),
      ]),
    );
    const r = await findDuplicateCompanies(ctx, {});
    expect(r.groups).toHaveLength(50);
    expect(r.truncated).toBe(true);
    expect(r.groups.map((g) => g.match)).toEqual([...Array(31).fill("domain"), ...Array(19).fill("name")]);
    expect(r.groups[0]).toMatchObject({ count: 25 });
    expect(r.groups[0]!.records).toHaveLength(20);
  });
});

describe("findDuplicatePeople", () => {
  it("groups by email, then by full name", async () => {
    const ctx = await org();
    const co = await createCompany(ctx, { name: "Acme" });
    const a = await createPerson(ctx, { firstName: "Ann", lastName: "Lee", email: "ann@acme.com", companyId: co.id });
    const b = await createPerson(ctx, { firstName: "A.", lastName: "Lee", email: "ANN@acme.com" });
    const c = await createPerson(ctx, { firstName: "ann", lastName: "lee" });
    await createPerson(ctx, { firstName: "Ann", lastName: "Leeds" });
    const r = await findDuplicatePeople(ctx, {});
    expect(shape(r)).toEqual([
      ["email", 2, [a.id, b.id]],
      ["name", 2, [a.id, c.id]],
    ]);
    expect(r.groups[0]!.records[0]).toEqual({
      id: a.id,
      firstName: "Ann",
      lastName: "Lee",
      email: "ann@acme.com",
      companyName: "Acme",
      ownerId: ctx.userId,
      createdAt: a.createdAt,
    });
  });

  it("does not name a company that the caller may not read", async () => {
    const ctx = await org();
    const co = await createCompany({ ...ctx, userId: "dup-b" }, { name: "Secret" });
    for (const firstName of ["X", "Y"]) await createPerson({ ...ctx, userId: "dup-a" }, { firstName, email: "x@y.com", companyId: null }).then(() => undefined);
    await withTenant(ctx.tenantId, (tx) => tx.execute(`update people set company_id = '${co.id}'`));
    const r = await findDuplicatePeople(withScope(ctx, "dup-a", "own"), {});
    expect(r.groups[0]!.records.map((p) => p.companyName)).toEqual([null, null]);
  });
});
