import { ConflictError, ForbiddenError, NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { createCompany, createPerson } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  archiveDeal,
  createDeal,
  getDeal,
  listDeals,
  listPipelines,
  restoreDeal,
  updateDeal,
  type PipelineView,
} from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let m2: RequestContext;
let viewer: RequestContext;
let outsider: RequestContext;
let sales: PipelineView;

const USERS = ["crm-d-owner", "crm-d-m1", "crm-d-m2", "crm-d-viewer", "crm-d-out", "crm-d-c", "crm-d-eur", "crm-d-gone"];

/** Member whose read grants are narrowed to own scope. */
const ownReads = (ctx: RequestContext): RequestContext => ({
  ...ctx,
  grants: ctx.grants.map((g) => (g.permission.endsWith(".read") ? { ...g, scope: "own" as const } : g)),
});

const issuePath = (e: unknown) => (e as ValidationError).issues[0]?.path[0];

async function expectInvalid(p: Promise<unknown>, path: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  expect(issuePath(e)).toBe(path);
}

const rows = (tenantId: string, sql: string, params: unknown[]) => asTenant(env.owner, tenantId, async (c) => (await c.query(sql, params)).rows);

const stage = (name: string) => sales.stages.find((s) => s.name === name)!;

beforeAll(async () => {
  env = await startEnv(USERS);
  const t = await createOrganization({ userId: "crm-d-owner", name: "CRM D A" });
  const tb = await createOrganization({ userId: "crm-d-out", name: "CRM D B" });
  for (const u of ["crm-d-m1", "crm-d-m2", "crm-d-viewer"]) await addMember(env.owner, t.tenantId, u);
  owner = mk("crm-d-owner", t.tenantId, "owner");
  m1 = mk("crm-d-m1", t.tenantId, "member");
  m2 = mk("crm-d-m2", t.tenantId, "member");
  viewer = mk("crm-d-viewer", t.tenantId, "viewer");
  outsider = mk("crm-d-out", tb.tenantId, "owner");
  sales = (await listPipelines(owner, {}))[0]!;
});

afterAll(() => stopEnv(env));

describe("createDeal", () => {
  it("create in default pipeline", async () => {
    const d = await createDeal(m1, { name: "First" });
    expect(d).toMatchObject({ pipelineId: sales.id, stageId: stage("Lead").id, status: "open", currency: "USD", ownerId: "crm-d-m1", amount: 0n });
    expect(d.closedAt).toBeNull();
    const audit = await rows(owner.tenantId, "select action from audit_log where entity_id = $1", [d.id]);
    expect(audit.map((r) => r.action)).toEqual(["deal.created"]);
    const events = await rows(owner.tenantId, "select type from outbox_events where payload->>'dealId' = $1", [d.id]);
    expect(events.map((r) => r.type)).toEqual(["crm.deal.created"]);
  });

  it("currency not enabled is ValidationError on currency", async () => {
    await expectInvalid(createDeal(m1, { name: "Euro", currency: "EUR" }), "currency");
    await rows(owner.tenantId, "insert into tenant_currencies (id, tenant_id, code, enabled) values (gen_random_uuid(), $1, 'GBP', false)", [owner.tenantId]);
    await expectInvalid(createDeal(m1, { name: "Pound", currency: "gbp" }), "currency"); // disabled counts as not enabled
    await rows(owner.tenantId, "update tenant_currencies set enabled = true where code = 'GBP'", []);
    expect((await createDeal(m1, { name: "Pound", currency: "gbp" })).currency).toBe("GBP");
  });

  it("company the member cannot read is ValidationError on companyId; same for personId and foreign-tenant ids", async () => {
    const co = await createCompany(m2, { name: "M2 Co" });
    const pe = await createPerson(m2, { firstName: "M2", lastName: "Person" });
    const foreign = await createCompany(outsider, { name: "Foreign Co" });
    await expectInvalid(createDeal(ownReads(m1), { name: "X", companyId: co.id }), "companyId");
    await expectInvalid(createDeal(ownReads(m1), { name: "X", personId: pe.id }), "personId");
    await expectInvalid(createDeal(owner, { name: "X", companyId: foreign.id }), "companyId");
    const mine = await createDeal(ownReads(m1), { name: "Mine" });
    await expectInvalid(updateDeal(ownReads(m1), { id: mine.id, companyId: co.id }), "companyId");
    // all-scope readers may link, and see the names
    const linked = await createDeal(m1, { name: "Linked", companyId: co.id, personId: pe.id });
    expect(await getDeal(m1, { id: linked.id })).toMatchObject({ companyName: "M2 Co", personName: "M2 Person" });
  });

  it("stage from another pipeline is ValidationError on stageId", async () => {
    const other = await rows(owner.tenantId, "insert into pipelines (id, tenant_id, name, position) values (gen_random_uuid(), $1, 'Other', 9) returning id", [owner.tenantId]);
    const otherStage = await rows(
      owner.tenantId,
      "insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 'O', 0, 0, 'open') returning id",
      [owner.tenantId, other[0]!.id],
    );
    await expectInvalid(createDeal(m1, { name: "X", pipelineId: sales.id, stageId: otherStage[0]!.id }), "stageId");
    await expectInvalid(createDeal(m1, { name: "X", stageId: otherStage[0]!.id }), "stageId"); // default pipeline
    await expectInvalid(createDeal(outsider, { name: "X", pipelineId: sales.id }), "pipelineId");
  });

  it("creating in a won stage sets status won and closedAt", async () => {
    const d = await createDeal(m1, { name: "Born won", stageId: stage("Won").id });
    expect(d.status).toBe("won");
    expect(d.closedAt).toBeInstanceOf(Date);
  });

  it("viewer cannot create", async () => {
    await expect(createDeal(viewer, { name: "V" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("amount 999999999999999 round-trips as bigint", async () => {
    const d = await createDeal(m1, { name: "Max", amount: "999999999999999" });
    expect(d.amount).toBe(999999999999999n);
    expect((await getDeal(m1, { id: d.id })).amount).toBe(999999999999999n);
    await expectInvalid(createDeal(m1, { name: "Too big", amount: "1000000000000000" }), "amount");
  });
});

describe("default pipeline fallback", () => {
  it("no default pipeline: first active by position; none active: ValidationError on pipelineId", async () => {
    const t = await createOrganization({ userId: "crm-d-c", name: "CRM D C" });
    const c = mk("crm-d-c", t.tenantId, "owner");
    // An active non-default "Sales" blocks the lazy seed, so this tenant has no default pipeline.
    const ids = await asTenant(env.owner, t.tenantId, async (cl) => {
      const mkP = async (name: string, position: number) => {
        const p = await cl.query<{ id: string }>("insert into pipelines (id, tenant_id, name, position) values (gen_random_uuid(), $1, $2, $3) returning id", [t.tenantId, name, position]);
        await cl.query(
          "insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 'S', 0, 0, 'open')",
          [t.tenantId, p.rows[0]!.id],
        );
        return p.rows[0]!.id;
      };
      return { sales: await mkP("Sales", 5), alpha: await mkP("Alpha", 1) };
    });
    const d = await createDeal(c, { name: "Fallback" });
    expect(d.pipelineId).toBe(ids.alpha);
    // Archiving everything alone would let the lazy seed create "Sales"; an archived default stops the seed for good.
    await rows(t.tenantId, "update pipelines set archived_at = now(), is_default = (id = $1)", [ids.alpha]);
    await expectInvalid(createDeal(c, { name: "None" }), "pipelineId");
  });
});

describe("updateDeal", () => {
  it("update ignores stageId", async () => {
    const d = await createDeal(m1, { name: "Upd" });
    const after = await updateDeal(m1, { id: d.id, stageId: stage("Won").id, status: "won", name: "Upd 2", amount: 500n });
    expect(after).toMatchObject({ name: "Upd 2", amount: 500n, stageId: stage("Lead").id, status: "open" });
    const events = await rows(owner.tenantId, "select payload from outbox_events where payload->>'dealId' = $1 and type = 'crm.deal.updated'", [d.id]);
    expect(events[0]!.payload.changed).toEqual(["name", "amount"]);
  });

  it("currency on update must be enabled", async () => {
    const d = await createDeal(m1, { name: "Cur" });
    await expectInvalid(updateDeal(m1, { id: d.id, currency: "JPY" }), "currency");
  });

  it("owner change: must be an active member of this tenant; own scope cannot reassign", async () => {
    const d = await createDeal(m1, { name: "Owner" });
    await expect(updateDeal(m1, { id: d.id, ownerId: "crm-d-m2" })).rejects.toBeInstanceOf(ForbiddenError);
    await expectInvalid(updateDeal(owner, { id: d.id, ownerId: "crm-d-out" }), "ownerId"); // another tenant's user
    await expectInvalid(updateDeal(owner, { id: d.id, ownerId: "nobody" }), "ownerId");
    expect((await updateDeal(m1, { id: d.id, ownerId: "crm-d-m1", name: "Same owner ok" })).ownerId).toBe("crm-d-m1");
    expect((await updateDeal(owner, { id: d.id, ownerId: "crm-d-m2" })).ownerId).toBe("crm-d-m2");
  });

  it("archive then update raises ConflictError(deal_archived); restore works; archived hidden unless archived: true", async () => {
    const d = await createDeal(m1, { name: "Arch-unique" });
    await archiveDeal(m1, { id: d.id });
    await expect(updateDeal(m1, { id: d.id, name: "No" })).rejects.toThrow(new ConflictError("deal_archived"));
    expect((await listDeals(m1, { q: "Arch-unique" })).items).toHaveLength(0);
    expect((await listDeals(m1, { q: "Arch-unique", archived: true })).items).toHaveLength(1);
    await expect(archiveDeal(m1, { id: d.id })).rejects.toBeInstanceOf(ConflictError);
    const back = await restoreDeal(m1, { id: d.id });
    expect(back.archivedAt).toBeNull();
    expect((await updateDeal(m1, { id: d.id, name: "Arch-unique 2" })).name).toBe("Arch-unique 2");
  });
});

describe("fix round 1", () => {
  it("default currency is this tenant's base currency, not another tenant's", async () => {
    const t = await createOrganization({ userId: "crm-d-eur", name: "CRM D EUR" });
    await env.owner.query("update tenants set base_currency = 'EUR' where id = $1", [t.tenantId]);
    await rows(t.tenantId, "update tenant_currencies set enabled = false where code = 'USD'", []);
    await rows(t.tenantId, "insert into tenant_currencies (id, tenant_id, code) values (gen_random_uuid(), $1, 'EUR')", [t.tenantId]);
    const d = await createDeal(mk("crm-d-eur", t.tenantId, "owner"), { name: "Euro default" });
    expect(d.currency).toBe("EUR");
    expect((await createDeal(m1, { name: "Still USD" })).currency).toBe("USD");
  });

  it("own-scope member can save their deal linked (by an admin) to a company/person they cannot read; ids are not exposed", async () => {
    const co = await createCompany(m2, { name: "Hidden Co" });
    const pe = await createPerson(m2, { firstName: "Hidden" });
    const d = await createDeal(m1, { name: "Linked-hidden" });
    await updateDeal(owner, { id: d.id, companyId: co.id, personId: pe.id });
    const me = ownReads(m1);
    const saved = await updateDeal(me, { id: d.id, name: "Linked-hidden 2", companyId: co.id, personId: pe.id });
    expect(saved).toMatchObject({ name: "Linked-hidden 2", companyId: co.id, personId: pe.id });
    expect(await getDeal(me, { id: d.id })).toMatchObject({ companyId: null, companyName: null, personId: null, personName: null });
    expect((await listDeals(me, { q: "Linked-hidden" })).items[0]).toMatchObject({ companyId: null, companyName: null, personId: null });
    expect(await getDeal(owner, { id: d.id })).toMatchObject({ companyId: co.id, companyName: "Hidden Co", personId: pe.id });
  });
  it("editing the amount of a deal whose currency was disabled later still works; switching to a disabled one does not", async () => {
    await rows(owner.tenantId, "insert into tenant_currencies (id, tenant_id, code) values (gen_random_uuid(), $1, 'JPY')", [owner.tenantId]);
    const d = await createDeal(m1, { name: "Yen", currency: "JPY", amount: 100n });
    await rows(owner.tenantId, "update tenant_currencies set enabled = false where code = 'JPY'", []);
    expect(await updateDeal(m1, { id: d.id, amount: 200n, currency: "jpy" })).toMatchObject({ amount: 200n, currency: "JPY" });
    const other = await createDeal(m1, { name: "Dollar" });
    await expectInvalid(updateDeal(m1, { id: other.id, amount: 1n, currency: "JPY" }), "currency");
    // nothing but the stored currency: a no-op, no audit row
    await updateDeal(m1, { id: d.id, currency: "JPY" });
    expect(await rows(owner.tenantId, "select action from audit_log where entity_id = $1", [d.id])).toHaveLength(2);
  });
  it("changing the owner locks the new owner's membership before the deal, so it cannot deadlock with removeMember", async () => {
    const d = await createDeal(m1, { name: "Lock order" });
    // The blocker takes removeMember's locks in removeMember's order: the membership first, the record second.
    const blocker = await env.owner.connect();
    try {
      await blocker.query("begin");
      await blocker.query("select set_config('app.tenant_id', $1, true)", [owner.tenantId]);
      await blocker.query("select id from memberships where user_id = 'crm-d-m2' for update");
      const pid = (await blocker.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
      const set = updateDeal(owner, { id: d.id, ownerId: "crm-d-m2" }).then(
        (r) => r.ownerId,
        (e: unknown) => e,
      );
      await expect
        .poll(async () => (await env.owner.query("select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [pid])).rowCount)
        .toBe(1);
      // Deadlocks here if updateDeal already holds the deal.
      await blocker.query("update deals set updated_at = now() where id = $1", [d.id]);
      await blocker.query("commit");
      expect(await set).toBe("crm-d-m2");
    } finally {
      await blocker.query("rollback");
      blocker.release();
    }
  });
  it("refuses a new owner who is removed while the change waits for the membership lock", async () => {
    await addMember(env.owner, owner.tenantId, "crm-d-gone");
    const d = await createDeal(m1, { name: "Removed meanwhile" });
    const blocker = await env.owner.connect();
    try {
      await blocker.query("begin");
      await blocker.query("select set_config('app.tenant_id', $1, true)", [owner.tenantId]);
      await blocker.query("select id from memberships where user_id = 'crm-d-gone' for update");
      const pid = (await blocker.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
      const set = updateDeal(owner, { id: d.id, ownerId: "crm-d-gone" }).then(
        () => null,
        (e: unknown) => e,
      );
      await expect
        .poll(async () => (await env.owner.query("select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [pid])).rowCount)
        .toBe(1);
      await blocker.query("update memberships set status = 'removed' where user_id = 'crm-d-gone'");
      await blocker.query("commit");
      const e = await set;
      expect(e).toBeInstanceOf(ValidationError);
      expect(issuePath(e)).toBe("ownerId");
      expect((await getDeal(owner, { id: d.id })).ownerId).toBe("crm-d-m1");
    } finally {
      await blocker.query("rollback");
      blocker.release();
    }
  });
});

describe("NUL characters", () => {
  it("a crafted name cursor is an invalid cursor", async () => {
    const cursor = Buffer.from(JSON.stringify(["name", "asc", "a\u0000b", "0190f100-0000-7000-8000-00000000000a"])).toString("base64url");
    await expectInvalid(listDeals(m1, { sort: "name", dir: "asc", cursor }), "cursor");
  });
});

describe("restore", () => {
  it("restoring a deal whose stage was archived raises ConflictError(stage_archived)", async () => {
    const st = await rows(
      owner.tenantId,
      "insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 'Tmp', 7, 0, 'open') returning id",
      [owner.tenantId, sales.id],
    );
    const d = await createDeal(m1, { name: "Restore-archived-stage", stageId: st[0]!.id });
    await archiveDeal(m1, { id: d.id });
    await rows(owner.tenantId, "update pipeline_stages set archived_at = now() where id = $1", [st[0]!.id]);
    await expect(restoreDeal(m1, { id: d.id })).rejects.toThrow(new ConflictError("stage_archived"));
    expect((await rows(owner.tenantId, "select archived_at from deals where id = $1", [d.id]))[0]!.archived_at).not.toBeNull();
  });
});

describe("scope", () => {
  it("member own scope: get of m2's deal is NotFound; list excludes it; owner=team does not widen", async () => {
    const theirs = await createDeal(m2, { name: "Scope-theirs" });
    const mine = await createDeal(m1, { name: "Scope-mine" });
    const me = ownReads(m1);
    await expect(getDeal(me, { id: theirs.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateDeal(m1, { id: theirs.id, name: "x" })).rejects.toBeInstanceOf(NotFoundError); // update scope is own
    await expect(archiveDeal(m1, { id: theirs.id })).rejects.toBeInstanceOf(NotFoundError);
    for (const owner of ["any", "team", "me"] as const) {
      const ids = (await listDeals(me, { q: "Scope-", owner })).items.map((d) => d.id);
      expect(ids).toEqual([mine.id]);
    }
    const all = await listDeals(m1, { q: "Scope-" });
    expect(all.items.map((d) => [d.id, d.canChange])).toEqual([
      [mine.id, true],
      [theirs.id, false],
    ]);
  });
});

describe("listDeals", () => {
  it("list sort=created desc pages without gaps or repeats", async () => {
    const made: string[] = [];
    for (let i = 0; i < 7; i++) made.push((await createDeal(m1, { name: `Page-${i}` })).id);
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const r = await listDeals(m1, { q: "Page-", limit: 3, cursor });
      seen.push(...r.items.map((d) => d.id));
      cursor = r.nextCursor ?? undefined;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual([...made].reverse());
  });

  it("cursor from sort=name used with sort=created is ValidationError on cursor", async () => {
    const r = await listDeals(m1, { q: "Page-", limit: 2, sort: "name", dir: "asc" });
    expect(r.items.map((d) => d.name)).toEqual(["Page-0", "Page-1"]);
    await expectInvalid(listDeals(m1, { q: "Page-", sort: "created", cursor: r.nextCursor! }), "cursor");
    await expectInvalid(listDeals(m1, { cursor: "garbage" }), "cursor");
  });

  it("list filters stage, status, company, q (a literal % is escaped)", async () => {
    const co = await createCompany(owner, { name: "Filter Co" });
    const a = await createDeal(m1, { name: "Flt 100% sure", companyId: co.id });
    const b = await createDeal(m1, { name: "Flt 100 maybe", stageId: stage("Won").id });
    const c = await createDeal(m1, { name: "Flt other", stageId: stage("Lost").id });
    const ids = async (f: Record<string, unknown>) => (await listDeals(m1, { q: "Flt", ...f })).items.map((d) => d.id).sort();
    expect(await ids({ q: "100%" })).toEqual([a.id]);
    expect(await ids({ stage: stage("Won").id })).toEqual([b.id]);
    expect(await ids({ status: "lost" })).toEqual([c.id]);
    expect(await ids({ status: "open" })).toEqual([a.id]);
    expect(await ids({ company: co.id })).toEqual([a.id]);
    expect(await ids({ pipeline: sales.id })).toEqual([a.id, b.id, c.id].sort());
    const row = (await listDeals(m1, { q: "100%" })).items[0]!;
    expect(row).toMatchObject({ stageName: "Lead", stageKind: "open", companyName: "Filter Co" });
    // company name is hidden from a reader who cannot see the company
    expect((await listDeals(ownReads(m1), { q: "100%" })).items[0]!.companyName).toBeNull();
  });
});
