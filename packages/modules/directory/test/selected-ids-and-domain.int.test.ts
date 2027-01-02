import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, memberships, type Db } from "@orbit/db";
import { defaultRoleGrants, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCompany, createPerson, listCompanies, listPeople, updateCompany } from "../src/service";
import { createView } from "../src/views";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let member: RequestContext;
let other: RequestContext;

const mk = (userId: string, tenantId: string): RequestContext => ({ userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" });

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of ["f-ids-a", "f-ids-b", "f-ids-c"]) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  admin = mk("f-ids-a", (await createOrganization({ userId: "f-ids-a", name: "Ids A" })).tenantId);
  other = mk("f-ids-b", (await createOrganization({ userId: "f-ids-b", name: "Ids B" })).tenantId);
  await withTenant(admin.tenantId, (tx) => tx.insert(memberships).values({ tenantId: admin.tenantId, userId: "f-ids-c" }));
  member = {
    ...mk("f-ids-c", admin.tenantId),
    grants: ["company", "person"].flatMap((k) => ["read", "create"].map((a) => ({ permission: `directory.${k}.${a}`, scope: "own" as const }))),
  };
}, 60_000);

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("a list narrowed to chosen ids", () => {
  it("returns only those the caller may read: own scope and tenant still hold", async () => {
    const mine = await createCompany(member, { name: "Mine" });
    const theirs = await createCompany(admin, { name: "Theirs" });
    const foreign = await createCompany(other, { name: "Foreign" });
    const ids = [mine.id, theirs.id, foreign.id];
    const names = async (ctx: RequestContext) => (await listCompanies(ctx, { ids })).items.map((c) => c.name);
    expect(await names(admin)).toEqual(["Mine", "Theirs"]);
    expect(await names(member)).toEqual(["Mine"]);
    expect(await names(other)).toEqual(["Foreign"]);

    const ann = await createPerson(member, { firstName: "Ann" });
    const bob = await createPerson(admin, { firstName: "Bob" });
    const eve = await createPerson(other, { firstName: "Eve" });
    const people = async (ctx: RequestContext) => (await listPeople(ctx, { ids: [ann.id, bob.id, eve.id] })).items.map((p) => p.firstName);
    expect(await people(admin)).toEqual(["Ann", "Bob"]);
    expect(await people(member)).toEqual(["Ann"]);
    expect(await people(other)).toEqual(["Eve"]);
  });

  it("finds nothing for unreadable ids instead of everything", async () => {
    expect((await listCompanies(admin, { ids: [] })).items).toEqual([]);
    expect((await listCompanies(admin, { ids: ["nope"] })).items).toEqual([]);
  });

  it("is refused in a saved view", async () => {
    await expect(createView(admin, { module: "directory.company", name: "Picked", query: { ids: ["00000000-0000-4000-8000-000000000000"] }, shared: false })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("a new company without a domain", () => {
  it("takes it from the website, and keeps a typed or later cleared one", async () => {
    const derived = await createCompany(admin, { name: "Derived", domain: "", website: "www.derived.com/about" });
    expect(derived.domain).toBe("derived.com");
    expect((await createCompany(admin, { name: "Typed", domain: "typed.com", website: "https://other.com" })).domain).toBe("typed.com");
    expect((await createCompany(admin, { name: "Shared", website: "https://facebook.com/shared" })).domain).toBeNull();
    expect((await updateCompany(admin, { id: derived.id, domain: "" })).domain).toBeNull();
  });
});
