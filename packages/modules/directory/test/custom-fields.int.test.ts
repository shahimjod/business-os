import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq } from "drizzle-orm";
import { appDb, companies, type Db } from "@orbit/db";
import { defaultRoleGrants, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { archiveFieldDefinition, createFieldDefinition } from "@orbit/core/custom-fields";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCompany, createPerson, getCompany, getPerson, listCompanies, updateCompany, updatePerson } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let other: RequestContext;

const mk = (userId: string, tenantId: string): RequestContext => ({ userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" });

/** Paths of the ValidationError the promise rejects with. */
const errPaths = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  return (e as ValidationError).issues.map((i) => i.path.join("."));
};

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of ["cf-dir-a", "cf-dir-b"]) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  admin = mk("cf-dir-a", (await createOrganization({ userId: "cf-dir-a", name: "CF A" })).tenantId);
  other = mk("cf-dir-b", (await createOrganization({ userId: "cf-dir-b", name: "CF B" })).tenantId);
  const field = (objectType: "company" | "person", label: string, type: string, extra: object = {}) =>
    createFieldDefinition(admin, { objectType, label, type, ...extra });
  await field("company", "Tier", "select", { options: { options: [{ label: "Gold" }, { label: "Silver" }] } });
  await field("company", "Contract end", "date", { required: true });
  await field("company", "ARR", "money");
  await field("company", "Notes A", "long_text");
  await field("company", "Notes B", "long_text");
  const legacy = await field("company", "Legacy", "text");
  await field("person", "Nickname", "text");
  await field("person", "VIP", "boolean", { required: true });
  // Tenant B defines a key A does not have; it must never apply to A.
  await createFieldDefinition(other, { objectType: "company", label: "Region", type: "text" });
  // Seed a value for the archived field before archiving it.
  await createCompany(admin, { name: "Legacy Co", customFields: { contract_end: "2030-01-01", legacy: "old" } });
  await archiveFieldDefinition(admin, { id: legacy.id });
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("custom fields on companies and people", () => {
  it("saves valid values and returns them unchanged", async () => {
    const c = await createCompany(admin, {
      name: "Acme",
      customFields: { tier: "gold", contract_end: "2031-06-30", arr: { amount: "0012500", currency: "USD" } },
    });
    expect(c.customFields).toEqual({ tier: "gold", contract_end: "2031-06-30", arr: { amount: "12500", currency: "USD" } });
    expect((await getCompany(admin, { id: c.id })).customFields).toEqual(c.customFields);
    const p = await createPerson(admin, { firstName: "Ann", customFields: { nickname: "Annie", vip: false } });
    expect((await getPerson(admin, { id: p.id })).customFields).toEqual({ nickname: "Annie", vip: false });
  });

  it("rejects a NUL character in a value before it reaches jsonb", async () => {
    expect(await errPaths(createCompany(admin, { name: "X", customFields: { contract_end: "2030-01-01", notes_a: "a\u0000b" } }))).toEqual(["customFields.notes_a"]);
  });

  it("rejects unknown keys, wrong types, disabled currencies and missing required fields on the customFields path", async () => {
    expect(await errPaths(createCompany(admin, { name: "X", customFields: { contract_end: "2030-01-01", nope: 1 } }))).toEqual(["customFields.nope"]);
    expect(await errPaths(createCompany(admin, { name: "X", customFields: { contract_end: "tomorrow" } }))).toEqual(["customFields.contract_end"]);
    expect(await errPaths(createCompany(admin, { name: "X", customFields: { contract_end: "2030-01-01", tier: "bronze" } }))).toEqual(["customFields.tier"]);
    expect(
      await errPaths(createCompany(admin, { name: "X", customFields: { contract_end: "2030-01-01", arr: { amount: "1", currency: "EUR" } } })),
    ).toEqual(["customFields.arr.currency"]);
    expect(await errPaths(createCompany(admin, { name: "X" }))).toEqual(["customFields.contract_end"]);
    expect(await errPaths(createPerson(admin, { firstName: "X", customFields: { nickname: "x" } }))).toEqual(["customFields.vip"]);
  });

  it("update merges sent keys, null clears, required only when sent", async () => {
    const c = await createCompany(admin, { name: "Merge", customFields: { contract_end: "2030-01-01", tier: "gold" } });
    const u = await updateCompany(admin, { id: c.id, customFields: { tier: "silver" } });
    expect(u.customFields).toEqual({ contract_end: "2030-01-01", tier: "silver" });
    expect((await updateCompany(admin, { id: c.id, customFields: { tier: null } })).customFields).toEqual({ contract_end: "2030-01-01" });
    expect(await errPaths(updateCompany(admin, { id: c.id, customFields: { contract_end: null } }))).toEqual(["customFields.contract_end"]);
    expect((await updateCompany(admin, { id: c.id, name: "Merged" })).customFields).toEqual({ contract_end: "2030-01-01" });
    const p = await createPerson(admin, { firstName: "Bo", customFields: { vip: true } });
    expect((await updatePerson(admin, { id: p.id, customFields: { nickname: "B" } })).customFields).toEqual({ vip: true, nickname: "B" });
    expect(await errPaths(updatePerson(admin, { id: p.id, customFields: { vip: "yes" } }))).toEqual(["customFields.vip"]);
  });

  it("archived fields keep their stored value but reject new values", async () => {
    const [legacy] = (await listCompanies(admin, { q: "Legacy Co" })).items;
    expect(legacy!.customFields).toEqual({ contract_end: "2030-01-01", legacy: "old" });
    expect(await errPaths(updateCompany(admin, { id: legacy!.id, customFields: { legacy: "new" } }))).toEqual(["customFields.legacy"]);
    expect(await errPaths(createCompany(admin, { name: "Y", customFields: { contract_end: "2030-01-01", legacy: "x" } }))).toEqual(["customFields.legacy"]);
    // resending the stored value (a full-form round trip) is accepted and keeps it
    const u = await updateCompany(admin, { id: legacy!.id, customFields: { legacy: "old", tier: "gold" } });
    expect(u.customFields).toEqual({ contract_end: "2030-01-01", legacy: "old", tier: "gold" });
  });

  it("caps the merged object at 16 KiB even when each update is small", async () => {
    const c = await createCompany(admin, { name: "Grow", customFields: { contract_end: "2030-01-01", notes_a: "a".repeat(9_000) } });
    expect(await errPaths(updateCompany(admin, { id: c.id, customFields: { notes_b: "b".repeat(9_000) } }))).toEqual(["customFields"]);
    expect((await getCompany(admin, { id: c.id })).customFields).toEqual({ contract_end: "2030-01-01", notes_a: "a".repeat(9_000) });
  });

  it("drops stored keys that have no definition when merging", async () => {
    const c = await createCompany(admin, { name: "Stale", customFields: { contract_end: "2030-01-01" } });
    await withTenant(admin.tenantId, (tx) =>
      tx.update(companies).set({ customFields: { contract_end: "2030-01-01", stale: "x".repeat(100) } }).where(eq(companies.id, c.id)),
    );
    expect((await updateCompany(admin, { id: c.id, customFields: { tier: "gold" } })).customFields).toEqual({ contract_end: "2030-01-01", tier: "gold" });
  });

  it("rejects __proto__ / constructor keys without polluting anything", async () => {
    const raw = JSON.parse('{"contract_end": "2030-01-01", "__proto__": {"polluted": 1}}');
    expect((await createCompany(admin, { name: "Proto", customFields: raw })).customFields).toEqual({ contract_end: "2030-01-01" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(await errPaths(createCompany(admin, { name: "Ctor", customFields: { contract_end: "2030-01-01", constructor: "x" } }))).toEqual([
      "customFields.constructor",
    ]);
  });

  it("another tenant's definitions never apply", async () => {
    expect(await errPaths(createCompany(admin, { name: "Z", customFields: { contract_end: "2030-01-01", region: "EU" } }))).toEqual(["customFields.region"]);
    // B has no required contract_end and no tier field
    expect((await createCompany(other, { name: "B Co", customFields: { region: "EU" } })).customFields).toEqual({ region: "EU" });
    expect(await errPaths(createCompany(other, { name: "B Co", customFields: { tier: "gold" } }))).toEqual(["customFields.tier"]);
  });

  it("concurrent updates of different custom fields keep both values", async () => {
    const c = await createCompany(admin, { name: "Race", customFields: { contract_end: "2030-01-01" } });
    const p = await createPerson(admin, { firstName: "Race", customFields: { vip: false } });
    for (let i = 0; i < 10; i++) {
      await Promise.all([
        updateCompany(admin, { id: c.id, customFields: { notes_a: `a${i}` } }),
        updateCompany(admin, { id: c.id, customFields: { notes_b: `b${i}` } }),
      ]);
      expect((await getCompany(admin, { id: c.id })).customFields).toMatchObject({ notes_a: `a${i}`, notes_b: `b${i}` });
      const vip = i % 2 === 0;
      await Promise.all([
        updatePerson(admin, { id: p.id, customFields: { nickname: `n${i}` } }),
        updatePerson(admin, { id: p.id, customFields: { vip } }),
      ]);
      expect((await getPerson(admin, { id: p.id })).customFields).toEqual({ nickname: `n${i}`, vip });
    }
  });
});
