import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type RequestContext } from "@orbit/core";
import { archiveFieldDefinition, createFieldDefinition } from "@orbit/core/custom-fields";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCompany, createPerson, listCompanies, listPeople, recordCompanyExport } from "../src/service";
import { createView, listViews } from "../src/views";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let other: RequestContext;

const mk = (userId: string, tenantId: string): RequestContext => ({ userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" });
const names = async (ctx: RequestContext, cf: string[], extra: object = {}) =>
  (await listCompanies(ctx, { cf, ...extra })).items.map((c) => c.name).sort();

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of ["cf-filter-a", "cf-filter-b", "cf-filter-c"]) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  admin = mk("cf-filter-a", (await createOrganization({ userId: "cf-filter-a", name: "Filter A" })).tenantId);
  other = mk("cf-filter-b", (await createOrganization({ userId: "cf-filter-b", name: "Filter B" })).tenantId);
  const field = (ctx: RequestContext, label: string, type: string, extra: object = {}, objectType = "company") =>
    createFieldDefinition(ctx, { objectType, label, type, ...extra });
  const options = { options: { options: [{ label: "Gold" }, { label: "Silver" }] } };
  await field(admin, "Tier", "select", options);
  await field(admin, "Tags", "multi_select", options);
  await field(admin, "VIP", "boolean");
  await field(admin, "Renewal", "date");
  await field(admin, "Seats", "number");
  await field(admin, "Budget", "money");
  const legacy = await field(admin, "Legacy", "boolean");
  await field(admin, "VIP", "boolean", {}, "person");
  await field(other, "Region", "boolean");

  await createCompany(admin, {
    name: "Alpha",
    customFields: { tier: "gold", tags: ["gold", "silver"], vip: true, renewal: "2027-03-01", seats: 25, budget: { amount: "12500", currency: "USD" }, legacy: true },
  });
  await createCompany(admin, { name: "Beta", customFields: { tier: "silver", tags: ["silver"], vip: false, seats: 2.5 } });
  await createCompany(admin, { name: "Gamma" });
  await archiveFieldDefinition(admin, { id: legacy.id });
  await createCompany(other, { name: "Delta", customFields: { region: false } });
  await createPerson(admin, { firstName: "Vera", customFields: { vip: true } });
  await createPerson(admin, { firstName: "Nobody" });
}, 60_000); // two organizations and their fields: over 10 s when the machine is busy

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("list filters on custom fields", () => {
  it.each([
    ["tier:gold", ["Alpha"]],
    ["tags:silver", ["Alpha", "Beta"]],
    ["tags:gold", ["Alpha"]],
    ["vip:false", ["Beta"]],
    ["renewal:2027-03-01", ["Alpha"]],
    ["seats:25", ["Alpha"]],
    ["seats:2.50", ["Beta"]],
    ["budget:USD:12500", ["Alpha"]],
    ["budget:EUR:12500", []],
  ])("%s", async (entry, expected) => {
    expect(await names(admin, [entry])).toEqual(expected);
  });

  it("requires every entry to match", async () => {
    expect(await names(admin, ["tags:silver", "vip:true"])).toEqual(["Alpha"]);
    expect(await names(admin, ["tags:gold", "vip:false"])).toEqual([]);
  });

  it("ignores archived, unknown and other-tenant fields, and hostile values", async () => {
    for (const entry of ["legacy:true", "region:true", "nope:1", "tier:x' or '1'='1", `tier:"}`, "seats:NaN"]) {
      expect(await names(admin, [entry])).toEqual(["Alpha", "Beta", "Gamma"]);
    }
    // The other tenant's field works there, and its list never holds rows of this one.
    expect(await names(other, ["region:true"])).toEqual([]);
    expect(await names(other, ["tier:gold"])).toEqual(["Delta"]);
  });

  it("keeps the matching records inside an own or team scope, and no others", async () => {
    const scoped = (scope: "own" | "team", teamUserIds: string[] = []): RequestContext => ({
      ...admin, userId: "cf-filter-c", teamUserIds, grants: [{ permission: "directory.*", scope }],
    });
    // One matching and one other record of the caller's own; "Alpha" matches too but belongs to a colleague.
    const colleague = scoped("own");
    const create = { ...admin, userId: "cf-filter-c" };
    await createCompany(create, { name: "Own gold", customFields: { tier: "gold" } });
    await createCompany(create, { name: "Own silver", customFields: { tier: "silver" } });
    expect(await names(colleague, ["tier:gold"])).toEqual(["Own gold"]);
    expect(await names(scoped("team"), ["tier:gold"])).toEqual(["Own gold"]);
    expect(await names(scoped("team", ["cf-filter-a"]), ["tier:gold"])).toEqual(["Alpha", "Own gold"]);
    expect(await names(scoped("team", ["cf-filter-a"]), ["tier:silver"])).toEqual(["Beta", "Own silver"]);
  });

  it("only narrows the read scope", async () => {
    const stranger: RequestContext = { ...admin, userId: "cf-filter-b", grants: [{ permission: "directory.*", scope: "own" }] };
    expect(await names(stranger, ["tier:gold"])).toEqual([]);
    expect(await names(stranger, ["nope:1"])).toEqual([]);
  });

  it("filters people by their own definitions", async () => {
    expect((await listPeople(admin, { cf: ["vip:true"] })).items.map((p) => p.firstName)).toEqual(["Vera"]);
  });

  it("returns each row once across pages", async () => {
    const first = await listCompanies(admin, { cf: ["tags:silver"], limit: 1 });
    const second = await listCompanies(admin, { cf: ["tags:silver"], limit: 1, cursor: first.nextCursor! });
    expect([...first.items, ...second.items].map((c) => c.name)).toEqual(["Alpha", "Beta"]);
    expect(second.nextCursor).toBeNull();
  });

  it("is stored with a saved view and accepted by the export record", async () => {
    const cf = ["tier:gold", "budget:USD:12500"];
    const view = await createView(admin, { module: "directory.company", name: "Gold", query: { cf } });
    expect((await listViews(admin, { module: "directory.company" })).find((v) => v.id === view.id)?.query).toMatchObject({ cf });
    await recordCompanyExport(admin, { count: 1, view: { owner: "any", created: "any", archived: false, sort: "name", dir: "asc", cf } });
  });
});
