import { ForbiddenError, NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { archiveFieldDefinition, createFieldDefinition, listFieldDefinitions } from "@orbit/core/custom-fields";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDeal, getBoard, getDeal, listDeals, listPipelines, markDealLost, markDealWon, moveDealStage, updateDeal, type PipelineView } from "../src/service";
import { getDealTimeline } from "../src/timeline";
import { addMember, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let m2: RequestContext;
let outsider: RequestContext;
let sales: PipelineView;
const keys = { tier: "", seats: "", notes: "", old: "" };
let oldId = "";

const USERS = ["crm-cf-owner", "crm-cf-m1", "crm-cf-m2", "crm-cf-out"];
const narrowed = (ctx: RequestContext, scope: "own" | "team", teamUserIds: string[] = []): RequestContext => ({
  ...ctx,
  teamUserIds,
  grants: ctx.grants.map((g) => (g.permission === "crm.deal.read" ? { ...g, scope } : g)),
});
const noDealRead = (ctx: RequestContext): RequestContext => ({ ...ctx, grants: ctx.grants.filter((g) => g.permission !== "crm.deal.read") });
const stage = (name: string) => sales.stages.find((s) => s.name === name)!;
const issues = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  return (e as ValidationError).issues.map((i) => i.path.join("."));
};
const names = async (ctx: RequestContext, cf: string[]) => (await listDeals(ctx, { cf, sort: "name", dir: "asc" })).items.map((d) => d.name);

beforeAll(async () => {
  env = await startEnv(USERS);
  const a = await createOrganization({ userId: "crm-cf-owner", name: "CRM CF A" });
  const b = await createOrganization({ userId: "crm-cf-out", name: "CRM CF B" });
  for (const u of ["crm-cf-m1", "crm-cf-m2"]) await addMember(env.owner, a.tenantId, u);
  owner = mk("crm-cf-owner", a.tenantId, "owner");
  m1 = mk("crm-cf-m1", a.tenantId, "member");
  m2 = mk("crm-cf-m2", a.tenantId, "member");
  outsider = mk("crm-cf-out", b.tenantId, "owner");
  sales = (await listPipelines(owner, {}))[0]!;
});

afterAll(() => stopEnv(env));

describe("deal custom fields", () => {
  let legacy = "";

  it("a required field added later blocks neither moves nor closing nor other edits", async () => {
    legacy = (await createDeal(owner, { name: "Legacy" })).id;
    const def = await createFieldDefinition(owner, { objectType: "deal", label: "Tier", type: "select", required: true, options: { options: [{ label: "Gold" }, { label: "Silver" }] } });
    keys.tier = def.key;
    await moveDealStage(owner, { id: legacy, toStageId: stage("Qualified").id, expectedStageId: stage("Lead").id });
    await markDealWon(owner, { id: legacy, expectedStageId: stage("Qualified").id });
    await markDealLost(owner, { id: legacy, expectedStageId: stage("Won").id });
    await updateDeal(owner, { id: legacy, name: "Legacy renamed" });
    expect((await getDeal(owner, { id: legacy })).customFields).toEqual({});
  });

  it("definitions are readable with crm.deal.read and not without", async () => {
    keys.seats = (await createFieldDefinition(owner, { objectType: "deal", label: "Seats", type: "number" })).key;
    keys.notes = (await createFieldDefinition(owner, { objectType: "deal", label: "Notes", type: "text" })).key;
    const old = await createFieldDefinition(owner, { objectType: "deal", label: "Old", type: "text" });
    keys.old = old.key;
    oldId = old.id;
    expect((await listFieldDefinitions(m1, { objectType: "deal" })).map((d) => d.label)).toEqual(["Tier", "Seats", "Notes", "Old"]);
    await expect(listFieldDefinitions(noDealRead(m1), { objectType: "deal" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("create saves values and refuses unknown, wrong type and missing required", async () => {
    const d = await createDeal(m1, { name: "Alpha", customFields: { [keys.tier]: "gold", [keys.seats]: 5, [keys.old]: "kept" } });
    expect(d.customFields).toEqual({ [keys.tier]: "gold", [keys.seats]: 5, [keys.old]: "kept" });
    expect(await issues(createDeal(m1, { name: "x", customFields: { [keys.tier]: "gold", nope: 1 } }))).toEqual(["customFields.nope"]);
    expect(await issues(createDeal(m1, { name: "x", customFields: { [keys.tier]: "gold", [keys.seats]: "many" } }))).toEqual([`customFields.${keys.seats}`]);
    expect(await issues(createDeal(m1, { name: "x" }))).toEqual([`customFields.${keys.tier}`]);
    expect(await issues(createDeal(m1, { name: "x", customFields: { [keys.tier]: "gold", [keys.notes]: "a".repeat(20_000) } }))).toEqual(["customFields"]);
  });

  it("update merges sent keys, null clears, required cannot be cleared, archived fields are refused", async () => {
    const id = (await createDeal(m1, { name: "Beta", customFields: { [keys.tier]: "silver", [keys.seats]: 9, [keys.old]: "was" } })).id;
    await archiveFieldDefinition(owner, { id: oldId });
    let d = await updateDeal(m1, { id, customFields: { [keys.notes]: "hi" } });
    expect(d.customFields).toEqual({ [keys.tier]: "silver", [keys.seats]: 9, [keys.notes]: "hi", [keys.old]: "was" });
    d = await updateDeal(m1, { id, customFields: { [keys.seats]: null } });
    expect(d.customFields).toEqual({ [keys.tier]: "silver", [keys.notes]: "hi", [keys.old]: "was" });
    expect(await issues(updateDeal(m1, { id, customFields: { [keys.tier]: null } }))).toEqual([`customFields.${keys.tier}`]);
    expect(await issues(updateDeal(m1, { id, customFields: { [keys.old]: "new" } }))).toEqual([`customFields.${keys.old}`]);
    expect(await issues(createDeal(m1, { name: "x", customFields: { [keys.tier]: "gold", [keys.old]: "new" } }))).toEqual([`customFields.${keys.old}`]);
    const t = await getDealTimeline(m1, { dealId: id });
    expect(t.items.flatMap((i) => i.changedFields)).toContain(`customFields.${keys.seats}`);
  });

  it("the list filter respects own, team and all scope", async () => {
    await createDeal(m2, { name: "Gamma", customFields: { [keys.tier]: "gold" } });
    const gold = [`${keys.tier}:gold`];
    expect(await names(owner, gold)).toEqual(["Alpha", "Gamma"]);
    expect(await names(narrowed(m1, "own"), gold)).toEqual(["Alpha"]);
    expect(await names(narrowed(m1, "team", ["crm-cf-m2"]), gold)).toEqual(["Alpha", "Gamma"]);
    expect(await names(narrowed(m1, "team"), gold)).toEqual(["Alpha"]);
    expect(await names(owner, [`${keys.seats}:5`, `${keys.tier}:gold`])).toEqual(["Alpha"]);
    // Unknown and archived fields are ignored, not applied.
    expect((await names(owner, [`${keys.old}:kept`, "nope:1"])).length).toBe(4);
    await expect(listDeals(noDealRead(m1), { cf: gold })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("the board filters cards, counts and totals under the read scope", async () => {
    // Beta is silver: its amount must not reach a gold total.
    const amounts: Record<string, bigint> = { Alpha: 100n, Gamma: 200n, Beta: 400n };
    for (const d of (await listDeals(owner, {})).items) {
      if (amounts[d.name]) await updateDeal(owner, { id: d.id, amount: amounts[d.name]! });
    }
    const lead = async (ctx: RequestContext) => {
      const col = (await getBoard(ctx, { cf: [`${keys.tier}:gold`] })).columns.find((c) => c.name === "Lead")!;
      return { count: col.count, totals: col.totals, cards: col.cards.map((c) => c.name).sort() };
    };
    expect(await lead(owner)).toEqual({ count: 2, totals: [{ currency: "USD", amount: 300n }], cards: ["Alpha", "Gamma"] });
    expect(await lead(narrowed(m1, "own"))).toEqual({ count: 1, totals: [{ currency: "USD", amount: 100n }], cards: ["Alpha"] });
    await expect(getBoard(noDealRead(m1), { cf: [`${keys.tier}:gold`] })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("another tenant sees neither the definitions nor the deals", async () => {
    expect(await listFieldDefinitions(outsider, { objectType: "deal" })).toEqual([]);
    expect(await names(outsider, [`${keys.tier}:gold`])).toEqual([]);
    expect(await issues(createDeal(outsider, { name: "x", customFields: { [keys.tier]: "gold" } }))).toEqual([`customFields.${keys.tier}`]);
    await expect(getDeal(outsider, { id: legacy })).rejects.toBeInstanceOf(NotFoundError);
  });
});
