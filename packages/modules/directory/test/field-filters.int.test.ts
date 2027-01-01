import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, memberships, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCompany, createPerson, listCompanies, listPeople } from "../src/service";
import { createView, listViews } from "../src/views";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let member: RequestContext;
let other: RequestContext;

const mk = (userId: string, tenantId: string): RequestContext => ({ userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" });
/** Reads all people, and companies in the given scope only (none: no company permission). */
const limited = (ctx: RequestContext, companyScope?: "own"): RequestContext => ({
  ...ctx,
  grants: [
    { permission: "directory.person.read", scope: "all" },
    { permission: "directory.company.create", scope: "own" },
    ...(companyScope ? [{ permission: "directory.company.read", scope: companyScope }] : []),
  ],
});
const companies = async (ctx: RequestContext, ...f: string[]) => (await listCompanies(ctx, { f })).items.map((c) => c.name).sort();
const people = async (ctx: RequestContext, ...f: string[]) => (await listPeople(ctx, { f })).items.map((p) => p.firstName).sort();

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of ["f-filter-a", "f-filter-b", "f-filter-c"]) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  admin = mk("f-filter-a", (await createOrganization({ userId: "f-filter-a", name: "Filter A" })).tenantId);
  other = mk("f-filter-b", (await createOrganization({ userId: "f-filter-b", name: "Filter B" })).tenantId);
  await withTenant(admin.tenantId, (tx) => tx.insert(memberships).values({ tenantId: admin.tenantId, userId: "f-filter-c" }));
  member = limited(mk("f-filter-c", admin.tenantId), "own");

  const acme = await createCompany(admin, { name: "Acme 100%", domain: "acme.com", website: "https://acme.com", phone: "+91 80", address: { city: "Bengaluru", region: "Karnataka", country: "IN" } });
  await createCompany(admin, { name: "O'Neil_Co", address: { city: "New Delhi", country: "IN" } });
  await createCompany(admin, { name: "Back\\slash", address: { city: "Riyadh", country: "SA" } });
  const plain = await createCompany(member, { name: "Plain" });
  await createCompany(other, { name: "Foreign", address: { city: "Bengaluru", country: "IN" } });
  await createPerson(admin, { firstName: "Asha", lastName: "Rao", email: "asha@acme.com", phone: "123", jobTitle: "Head of Sales", companyId: acme.id });
  await createPerson(admin, { firstName: "Bilal", companyId: plain.id });
  await createPerson(admin, { firstName: "Chen" });
}, 60_000);

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

const ALL = ["Acme 100%", "Back\\slash", "O'Neil_Co", "Plain"];
describe("company field filters", () => {
  it.each([
    ["city:contains:GALU", ["Acme 100%"]],
    ["city:not_contains:galu", ["Back\\slash", "O'Neil_Co", "Plain"]],
    ["city:is:new delhi", ["O'Neil_Co"]],
    ["city:is:new", []],
    ["city:starts:new", ["O'Neil_Co"]],
    ["city:starts:delhi", []],
    ["city:empty", ["Plain"]],
    ["city:not_empty", ["Acme 100%", "Back\\slash", "O'Neil_Co"]],
    ["domain:is:ACME.com", ["Acme 100%"]],
    ["website:contains:acme", ["Acme 100%"]],
    ["phone:starts:+91", ["Acme 100%"]],
    ["region:is:karnataka", ["Acme 100%"]],
    // LIKE wildcards and quotes are plain text.
    ["name:contains:%", ["Acme 100%"]],
    ["name:contains:_", ["O'Neil_Co"]],
    ["name:is:%", []],
    ["name:is:back\\slash", ["Back\\slash"]],
    ["name:contains:o'n", ["O'Neil_Co"]],
    ["name:contains:' or true --", []],
    // Country: a code or a name; codes are stored.
    ["country:is:india", ["Acme 100%", "O'Neil_Co"]],
    ["country:is:in", ["Acme 100%", "O'Neil_Co"]],
    ["country:contains:arabia", ["Back\\slash"]],
    ["country:starts:saudi", ["Back\\slash"]],
    ["country:is:nowhere", []],
    ["country:not_contains:india", ["Back\\slash", "Plain"]],
    ["country:not_contains:nowhere", ALL],
    ["country:empty", ["Plain"]],
    ["country:not_empty", ["Acme 100%", "Back\\slash", "O'Neil_Co"]],
  ])("%s", async (entry, expected) => {
    expect(await companies(admin, entry)).toEqual([...expected].sort());
  });
  it("combines with AND, ignores unreadable entries", async () => {
    expect(await companies(admin, "country:is:IN", "city:contains:delhi")).toEqual(["O'Neil_Co"]);
    expect(await companies(admin, "nope:is:x", "city:contains:delhi")).toEqual(["O'Neil_Co"]);
  });
  it("stays within the organization and the own scope, also for negative conditions", async () => {
    expect(await companies(other, "city:contains:galu")).toEqual(["Foreign"]);
    expect(await companies(member, "city:contains:galu")).toEqual([]);
    expect(await companies(member, "city:not_contains:zzz")).toEqual(["Plain"]);
  });
  it("is part of a saved view", async () => {
    const f = ["city:contains:a,b:c", "phone:empty"];
    const view = await createView(admin, { module: "directory.company", name: "Field filters", query: { f } });
    expect((await listViews(admin, { module: "directory.company" })).find((v) => v.id === view.id)?.query.f).toEqual(f);
  });
});

describe("people field filters", () => {
  it.each([
    ["firstName:is:asha", ["Asha"]],
    ["lastName:empty", ["Bilal", "Chen"]],
    ["email:contains:@ACME", ["Asha"]],
    ["phone:not_empty", ["Asha"]],
    ["jobTitle:starts:head", ["Asha"]],
    ["company:contains:acme", ["Asha"]],
    ["company:not_contains:acme", ["Bilal", "Chen"]],
    ["company:empty", ["Chen"]],
  ])("%s", async (entry, expected) => {
    expect(await people(admin, entry)).toEqual(expected);
  });
  it("treats a company the user may not see as no company", async () => {
    expect(await people(member, "company:contains:acme")).toEqual([]);
    expect(await people(member, "company:not_contains:acme")).toEqual(["Asha", "Bilal", "Chen"]);
    expect(await people(member, "company:empty")).toEqual(["Asha", "Chen"]);
    expect(await people(member, "company:is:plain")).toEqual(["Bilal"]);
    const none = limited(admin);
    expect(await people(none, "company:not_empty")).toEqual([]);
    expect(await people(none, "company:empty")).toEqual(["Asha", "Bilal", "Chen"]);
  });
});
