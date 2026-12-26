import { ConflictError, NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { archiveDeal, createDeal, listPipelines, markDealLost, markDealWon, moveDealStage, type PipelineView, addStage, getBoard } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let m2: RequestContext;
let sales: PipelineView;

const USERS = ["crm-mv-owner", "crm-mv-m1", "crm-mv-m2"];
const stage = (name: string) => sales.stages.find((s) => s.name === name)!.id;
const rows = (sql: string, params: unknown[]) => asTenant(env.owner, owner.tenantId, async (c) => (await c.query(sql, params)).rows);
const events = async (dealId: string) =>
  (await rows("select type from outbox_events where payload->>'dealId' = $1 order by created_at, id", [dealId])).map((r) => r.type as string);
const audits = async (dealId: string) =>
  (await rows("select action from audit_log where entity_id = $1 order by created_at, id", [dealId])).map((r) => r.action as string);

beforeAll(async () => {
  env = await startEnv(USERS);
  const t = await createOrganization({ userId: "crm-mv-owner", name: "CRM MV" });
  for (const u of ["crm-mv-m1", "crm-mv-m2"]) await addMember(env.owner, t.tenantId, u);
  owner = mk("crm-mv-owner", t.tenantId, "owner");
  m1 = mk("crm-mv-m1", t.tenantId, "member");
  m2 = mk("crm-mv-m2", t.tenantId, "member");
  sales = (await listPipelines(owner, {}))[0]!;
});

afterAll(() => stopEnv(env));

describe("moveDealStage", () => {
  it("stale expectedStageId raises ConflictError(stage_changed) and writes no audit or outbox row", async () => {
    const d = await createDeal(m1, { name: "Stale" });
    await moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Qualified") }); // tab A
    const before = [await audits(d.id), await events(d.id)];
    await expect(moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Proposal") })).rejects.toThrow(
      new ConflictError("stage_changed"),
    );
    expect([await audits(d.id), await events(d.id)]).toEqual(before);
    expect((await rows("select stage_id from deals where id = $1", [d.id]))[0]!.stage_id).toBe(stage("Qualified"));
  });

  it("concurrent moves with the same expectedStageId: exactly one succeeds", async () => {
    const d = await createDeal(m1, { name: "Race" });
    const r = await Promise.allSettled([
      moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Qualified") }),
      moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Proposal") }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const rejected = r.filter((x): x is PromiseRejectedResult => x.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(ConflictError);
    expect(await events(d.id)).toEqual(["crm.deal.created", "crm.deal.stage_changed"]);
  });

  it("move to won sets status won and closedAt, emits stage_changed + won", async () => {
    const d = await createDeal(m1, { name: "Win", amount: 1234n });
    const after = await moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Won"), lostReason: "ignored" });
    expect(after).toMatchObject({ status: "won", stageId: stage("Won"), lostReason: null });
    expect(after.closedAt).toBeInstanceOf(Date);
    expect(await events(d.id)).toEqual(["crm.deal.created", "crm.deal.stage_changed", "crm.deal.won"]);
    expect(await audits(d.id)).toEqual(["deal.created", "deal.won"]);
    const won = await rows("select payload from outbox_events where payload->>'dealId' = $1 and type = 'crm.deal.won'", [d.id]);
    expect(won[0]!.payload).toEqual({ tenantId: owner.tenantId, dealId: d.id, amount: "1234", currency: "USD" });
  });

  it("same stage returns the deal unchanged with no audit or event", async () => {
    const d = await createDeal(m1, { name: "Same" });
    const after = await moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Lead") });
    expect(after.updatedAt).toEqual(d.updatedAt);
    expect(await events(d.id)).toEqual(["crm.deal.created"]);
  });

  it("markLost stores lostReason and emits lost; markWon on that deal clears lostReason", async () => {
    const d = await createDeal(m1, { name: "Lose" });
    const lost = await markDealLost(m1, { id: d.id, expectedStageId: stage("Lead"), lostReason: " Budget " });
    expect(lost).toMatchObject({ status: "lost", stageId: stage("Lost"), lostReason: "Budget" });
    expect(lost.closedAt).toBeInstanceOf(Date);
    const won = await markDealWon(m1, { id: d.id, expectedStageId: stage("Lost") });
    expect(won).toMatchObject({ status: "won", stageId: stage("Won"), lostReason: null });
    expect(won.closedAt).toBeInstanceOf(Date);
    expect(await events(d.id)).toEqual(["crm.deal.created", "crm.deal.stage_changed", "crm.deal.lost", "crm.deal.stage_changed", "crm.deal.won"]);
    await expect(markDealWon(m1, { id: d.id, expectedStageId: stage("Lead") })).rejects.toThrow(new ConflictError("stage_changed"));
  });

  it("move won -> open reopens: closedAt null, only stage_changed emitted", async () => {
    const d = await createDeal(m1, { name: "Reopen", stageId: stage("Won") });
    const after = await moveDealStage(m1, { id: d.id, expectedStageId: stage("Won"), toStageId: stage("Negotiation") });
    expect(after).toMatchObject({ status: "open", closedAt: null, lostReason: null });
    expect(await events(d.id)).toEqual(["crm.deal.created", "crm.deal.stage_changed"]);
    expect(await audits(d.id)).toEqual(["deal.created", "deal.stage_changed"]);
  });

  it("move to an archived stage is ValidationError on toStageId", async () => {
    const d = await createDeal(m1, { name: "Archived stage" });
    const s = await rows(
      "insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind, archived_at) values (gen_random_uuid(), $1, $2, 'Old', 9, 0, 'open', now()) returning id",
      [owner.tenantId, sales.id],
    );
    const e = await moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: s[0]!.id }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as ValidationError).issues[0]!.path).toEqual(["toStageId"]);
  });

  it("a stage archived concurrently (pipeline then stage locked, as lane B) is not a valid move target", async () => {
    const d = await createDeal(m1, { name: "Race archive" });
    const s = await rows(
      "insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 'Racy', 8, 0, 'open') returning id",
      [owner.tenantId, sales.id],
    );
    const c = await env.owner.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.tenant_id', $1, true)", [owner.tenantId]);
      await c.query("select id from pipelines where id = $1 for update", [sales.id]);
      await c.query("update pipeline_stages set archived_at = now() where id = $1", [s[0]!.id]);
      const move = moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: s[0]!.id }).catch((x: unknown) => x);
      await new Promise((r) => setTimeout(r, 300)); // the move now waits on the pipeline lock
      await c.query("commit");
      const e = await move;
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).issues[0]!.path).toEqual(["toStageId"]);
    } finally {
      c.release();
    }
    expect((await rows("select stage_id from deals where id = $1", [d.id]))[0]!.stage_id).toBe(stage("Lead"));
  });

  it("archived deal cannot move", async () => {
    const d = await createDeal(m1, { name: "Archived deal" });
    await archiveDeal(m1, { id: d.id });
    await expect(moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Won") })).rejects.toThrow(
      new ConflictError("deal_archived"),
    );
  });

  it("member cannot move m2's deal", async () => {
    const d = await createDeal(m2, { name: "Theirs" });
    await expect(moveDealStage(m1, { id: d.id, expectedStageId: stage("Lead"), toStageId: stage("Won") })).rejects.toBeInstanceOf(NotFoundError);
    await expect(markDealWon(m1, { id: d.id, expectedStageId: stage("Lead") })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("lost reason on a move between Lost stages", () => {
  it("keeps the saved reason unless a new one is given; leaving Lost still clears it", async () => {
    const other = await addStage(owner, { pipelineId: sales.id, name: "Ghosted", probabilityBps: 0, kind: "lost" });
    const d = await createDeal(m1, { name: "Kept" });
    await markDealLost(m1, { id: d.id, expectedStageId: stage("Lead"), lostReason: "Budget" });
    const moved = await moveDealStage(m1, { id: d.id, expectedStageId: stage("Lost"), toStageId: other.id });
    expect(moved).toMatchObject({ stageId: other.id, lostReason: "Budget" });
    const board = await getBoard(m1, { pipelineId: sales.id });
    expect(board.columns.find((c) => c.id === other.id)!.cards.find((c) => c.id === d.id)!.lostReason).toBe("Budget");
    const given = await moveDealStage(m1, { id: d.id, expectedStageId: other.id, toStageId: stage("Lost"), lostReason: "Timing" });
    expect(given.lostReason).toBe("Timing");
    const erased = await moveDealStage(m1, { id: d.id, expectedStageId: stage("Lost"), toStageId: other.id, lostReason: "" });
    expect(erased.lostReason).toBeNull();
    await moveDealStage(m1, { id: d.id, expectedStageId: other.id, toStageId: stage("Lost") });
    const open = await moveDealStage(m1, { id: d.id, expectedStageId: stage("Lost"), toStageId: stage("Lead") });
    expect(open.lostReason).toBeNull();
  });
});
