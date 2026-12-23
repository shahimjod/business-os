import { createOrganization } from "@orbit/module-org/service";
import { archiveCompany, createCompany, createPerson } from "@orbit/module-directory/service";
import type { RequestContext } from "@orbit/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { searchRecords } from "../src/search";
import { createDeal, listPipelines } from "../src/service";
import { addMember, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
const OWNER = "crm-s-owner";
const MEMBER = "crm-s-member";
let n = 0;

async function fresh(members: string[] = []): Promise<{ tenantId: string; owner: RequestContext }> {
  const { tenantId } = await createOrganization({ userId: OWNER, name: `Search ${++n}` });
  for (const m of members) await addMember(env.owner, tenantId, m);
  return { tenantId, owner: mk(OWNER, tenantId, "owner") };
}

beforeAll(async () => {
  env = await startEnv([OWNER, MEMBER]);
});
afterAll(() => stopEnv(env));

describe("searchRecords", () => {
  it("finds companies, people and deals by name", async () => {
    const { owner } = await fresh();
    const co = await createCompany(owner, { name: "Acme Corp" });
    await createPerson(owner, { firstName: "Ada", lastName: "Acme" });
    await createDeal(owner, { name: "Acme renewal" });
    const hits = await searchRecords(owner, { q: "acme" });
    expect(hits.map((h) => h.kind)).toEqual(["company", "person", "deal"]);
    expect(hits[0]).toMatchObject({ label: "Acme Corp", href: "/directory/companies/" + co.id });
    expect(hits[1]!.label).toBe("Ada Acme");
  });

  it("escapes like wildcards", async () => {
    const { owner } = await fresh();
    await createCompany(owner, { name: "50% Off" });
    await createCompany(owner, { name: "500 Labs" });
    const hits = await searchRecords(owner, { q: "50%" });
    expect(hits.map((h) => h.label)).toEqual(["50% Off"]);
  });

  it("respects read scope", async () => {
    const { tenantId, owner } = await fresh([MEMBER]);
    const base = mk(MEMBER, tenantId, "member");
    // Default member reads at scope all; narrow to own like the deals tests do.
    const member = { ...base, grants: base.grants.map((g) => (g.permission.endsWith(".read") ? { ...g, scope: "own" as const } : g)) };
    await createCompany(owner, { name: "Owner Secret Co" });
    await createCompany(member, { name: "Member Own Co" });
    expect(await searchRecords(member, { q: "secret" })).toEqual([]);
    expect((await searchRecords(member, { q: "member own" })).map((h) => h.label)).toEqual(["Member Own Co"]);
  });

  it("skips kinds without read permission", async () => {
    const { owner } = await fresh();
    await createCompany(owner, { name: "Acme Corp" });
    await createPerson(owner, { firstName: "Ada", lastName: "Acme" });
    await createDeal(owner, { name: "Acme renewal" });
    const noDeals = { ...owner, grants: [{ permission: "directory.*", scope: "all" as const }] };
    const hits = await searchRecords(noDeals, { q: "acme" });
    expect(hits.map((h) => h.kind)).toEqual(["company", "person"]);
  });

  it("excludes archived, includes won and lost deals", async () => {
    const { owner } = await fresh();
    const old = await createCompany(owner, { name: "Acme Old" });
    await archiveCompany(owner, { id: old.id });
    const stages = (await listPipelines(owner, {}))[0]!.stages;
    await createDeal(owner, { name: "Acme won", stageId: stages.find((s) => s.kind === "won")!.id });
    await createDeal(owner, { name: "Acme lost", stageId: stages.find((s) => s.kind === "lost")!.id });
    const hits = await searchRecords(owner, { q: "acme" });
    expect(hits.filter((h) => h.kind === "company")).toEqual([]);
    expect(hits.map((h) => h.label).sort()).toEqual(["Acme lost", "Acme won"]);
  });

  it("caps five per kind", async () => {
    const { owner } = await fresh();
    for (let i = 1; i <= 7; i++) await createCompany(owner, { name: `Acme ${i}` });
    expect(await searchRecords(owner, { q: "acme" })).toHaveLength(5);
  });
});
