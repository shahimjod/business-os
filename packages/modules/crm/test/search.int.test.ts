import { createOrganization } from "@orbit/module-org/service";
import { archiveCompany, createCompany, createPerson, listCompanies, listPeople } from "@orbit/module-directory/service";
import type { RequestContext } from "@orbit/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { searchRecords } from "../src/search";
import { archiveDeal, createDeal, listDeals, listPipelines, mergeCompanies, undoMerge } from "../src/service";
import { addMember, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
const OWNER = "crm-s-owner";
const MEMBER = "crm-s-member";
const OTHER = "crm-s-other";
const FUNCTIONS = ["search_company_ids", "search_deal_ids", "search_people_ids"].map((f) => `public.${f}(text, text[], integer)`).join(", ");
let n = 0;

async function fresh(members: string[] = []): Promise<{ tenantId: string; owner: RequestContext }> {
  const { tenantId } = await createOrganization({ userId: OWNER, name: `Search ${++n}` });
  for (const m of members) await addMember(env.owner, tenantId, m);
  return { tenantId, owner: mk(OWNER, tenantId, "owner") };
}

beforeAll(async () => {
  env = await startEnv([OWNER, MEMBER, OTHER]);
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

  it("matches inside a word, in an email part and across first and last name", async () => {
    const { owner } = await fresh();
    await createCompany(owner, { name: "Northwind Traders", domain: "nwt.example" });
    await createPerson(owner, { firstName: "Grace", lastName: "Hopper", email: "gh@compiler.example" });
    await createDeal(owner, { name: "Northwind renewal" });
    const labels = async (q: string) => (await searchRecords(owner, { q })).map((h) => h.label);
    expect(await labels("RTHWI")).toEqual(["Northwind Traders", "Northwind renewal"]);
    expect(await labels("nwt.ex")).toEqual(["Northwind Traders"]);
    expect(await labels("compil")).toEqual(["Grace Hopper"]);
    expect(await labels("ace hop")).toEqual(["Grace Hopper"]);
  });

  it("finds what the list queries find, in the same order, for all, team and own scope", async () => {
    const { tenantId, owner } = await fresh([MEMBER, OTHER]);
    const at = (userId: string, scope: "all" | "team" | "own", team: string[] = []): RequestContext => {
      const c = mk(userId, tenantId, "member", team);
      return { ...c, grants: c.grants.map((g) => (g.permission.endsWith(".read") ? { ...g, scope } : g)) };
    };
    for (const [i, c] of [owner, at(MEMBER, "all"), at(OTHER, "all")].entries()) {
      for (const name of [`Vortex ${9 - i}`, `Vortex ${i}`]) {
        await createCompany(c, { name });
        await createPerson(c, { firstName: "Vortex", lastName: name });
        await createDeal(c, { name });
      }
    }
    const nobody: RequestContext = { ...at(MEMBER, "own"), userId: null };
    for (const [ctx, perKind] of [[at(MEMBER, "all"), 5], [at(MEMBER, "team", [OTHER]), 4], [at(MEMBER, "own"), 2], [nobody, 0]] as const) {
      // "vo" is too short for the functions, so it takes the unaided query.
      for (const q of ["vortex", "vo"]) {
        const lists = await Promise.all([listCompanies(ctx, { q, limit: 5 }), listPeople(ctx, { q, limit: 5 }), listDeals(ctx, { q, limit: 5 })]);
        const hits = await searchRecords(ctx, { q });
        expect(hits.map((h) => h.id)).toEqual(lists.flatMap((l) => l.items.map((r) => r.id)));
        expect(hits).toHaveLength(perKind * 3);
      }
    }
  });

  it("leaves out archived and merged records, and finds a merged one again after undo", async () => {
    const { owner } = await fresh();
    const deal = await createDeal(owner, { name: "Quillon deal" });
    await archiveDeal(owner, { id: deal.id });
    const kept = await createCompany(owner, { name: "Kept Co" });
    const merged = await createCompany(owner, { name: "Quillon Ltd" });
    const pair = { keptId: kept.id, mergedId: merged.id };
    await mergeCompanies(owner, pair);
    expect(await searchRecords(owner, { q: "quillon" })).toEqual([]);
    await undoMerge(owner, { ...pair, kind: "company" });
    expect((await searchRecords(owner, { q: "quillon" })).map((h) => h.id)).toEqual([merged.id]);
  });

  it("takes short terms, pattern characters, quotes and long terms literally, and refuses NUL", async () => {
    const { owner } = await fresh();
    const names = ["HP", "a_bcd", "axbcd", "back\\slash", `O'Neil "Quote" & Co:*`, "L".repeat(100)];
    for (const name of names) await createCompany(owner, { name });
    const labels = async (q: string) => (await searchRecords(owner, { q })).map((h) => h.label);
    expect(await labels("hp")).toEqual(["HP"]);
    expect(await labels("a_bcd")).toEqual(["a_bcd"]);
    expect(await labels("back\\slash")).toEqual(["back\\slash"]);
    expect(await labels(`o'neil "quote" & co:*`)).toEqual([names[4]]);
    expect(await labels("l".repeat(100))).toEqual([names[5]]);
    expect(await labels("%%")).toEqual([]);
    await expect(searchRecords(owner, { q: "hp\0x" })).rejects.toThrow();
  });

  it("uses the search functions; the list and picker queries do not", async () => {
    const { owner } = await fresh();
    await createCompany(owner, { name: "Acme Corp" });
    await createPerson(owner, { firstName: "Ada", lastName: "Acme" });
    await createDeal(owner, { name: "Acme renewal" });
    await env.owner.query(`revoke execute on function ${FUNCTIONS} from orbit_app`);
    try {
      for (const only of ["directory.company.read", "directory.person.read", "crm.deal.read"]) {
        const ctx = { ...owner, grants: [{ permission: only, scope: "all" as const }] };
        await expect(searchRecords(ctx, { q: "acme" }), only).rejects.toMatchObject({ cause: { message: expect.stringContaining("permission denied for function") } });
      }
      for (const list of [listCompanies, listPeople, listDeals]) {
        expect((await list(owner, { q: "acme" })).items).toHaveLength(1);
      }
    } finally {
      await env.owner.query(`grant execute on function ${FUNCTIONS} to orbit_app`);
    }
    expect(await searchRecords(owner, { q: "acme" })).toHaveLength(3);
  });
});
