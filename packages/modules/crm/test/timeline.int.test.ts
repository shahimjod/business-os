import { NotFoundError, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDeal, listPipelines, markDealLost, moveDealStage, updateDeal, type PipelineView } from "../src/service";
import { getDealTimeline } from "../src/timeline";
import { addMember, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let m2: RequestContext;
let sales: PipelineView;

const USERS = ["crm-tl-owner", "crm-tl-m1", "crm-tl-m2"];
const ownReads = (ctx: RequestContext): RequestContext => ({
  ...ctx,
  grants: ctx.grants.map((g) => (g.permission.endsWith(".read") ? { ...g, scope: "own" as const } : g)),
});

beforeAll(async () => {
  env = await startEnv(USERS);
  const t = await createOrganization({ userId: "crm-tl-owner", name: "CRM TL" });
  for (const u of ["crm-tl-m1", "crm-tl-m2"]) await addMember(env.owner, t.tenantId, u);
  owner = mk("crm-tl-owner", t.tenantId, "owner");
  m1 = mk("crm-tl-m1", t.tenantId, "member");
  m2 = mk("crm-tl-m2", t.tenantId, "member");
  sales = (await listPipelines(owner, {}))[0]!;
});

afterAll(() => stopEnv(env));

describe("getDealTimeline", () => {
  it("deal timeline lists created + stage_changed newest first", async () => {
    const d = await createDeal(m1, { name: "TL" });
    await moveDealStage(m1, { id: d.id, expectedStageId: sales.stages[0]!.id, toStageId: sales.stages[1]!.id });
    await updateDeal(m1, { id: d.id, amount: 10n });
    const tl = await getDealTimeline(m1, { dealId: d.id });
    expect(tl.items.map((i) => i.action)).toEqual(["deal.updated", "deal.stage_changed", "deal.created"]);
    expect(tl.items[0]!.changedFields).toEqual(["amount"]);
    expect(tl.items[1]!.changedFields).toEqual(["stageId"]);
    expect(tl.nextCursor).toBeNull();
  });

  it("out-of-scope member gets NotFound", async () => {
    const d = await createDeal(m2, { name: "TL theirs" });
    await expect(getDealTimeline(ownReads(m1), { dealId: d.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getDealTimeline({ ...m1, grants: [] }, { dealId: d.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("before/after only with org.audit.values", async () => {
    const d = await createDeal(m1, { name: "TL values" });
    const asMember = await getDealTimeline(m1, { dealId: d.id });
    expect(asMember.items[0]).not.toHaveProperty("after");
    const asOwner = await getDealTimeline(owner, { dealId: d.id });
    expect(asOwner.items[0]!.after).toMatchObject({ id: d.id, name: "TL values", amount: "0" });
  });

  it("a lost deal's entry carries the reason, without audit values, and only for readers of the deal", async () => {
    const d = await createDeal(m2, { name: "TL lost" });
    await markDealLost(m2, { id: d.id, expectedStageId: sales.stages[0]!.id, lostReason: "Price too high" });
    const tl = await getDealTimeline(m1, { dealId: d.id });
    expect(tl.items[0]!.lostReason).toBe("Price too high");
    expect(tl.items[0]).not.toHaveProperty("before");
    expect(tl.items[0]).not.toHaveProperty("after");
    expect(tl.items.slice(1).some((i) => "lostReason" in i)).toBe(false);
    await expect(getDealTimeline(ownReads(m1), { dealId: d.id })).rejects.toBeInstanceOf(NotFoundError);
  });
});
