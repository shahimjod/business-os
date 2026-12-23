import { sql } from "drizzle-orm";
import { withTenant, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDealFigures } from "../src/figures";
import { listPipelines } from "../src/service";
import { addMember, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let admin: RequestContext;
let m1Own: RequestContext;
let other: RequestContext;

const USERS = ["crm-fg-owner", "crm-fg-m1", "crm-fg-m2", "crm-fg-other"];

type Row = { owner: string; status?: "open" | "won" | "lost"; createdDaysAgo?: number; archivedDaysAgo?: number; closedDaysAgo?: number };

/** Raw deals as orbit_app (never via createDeal: Task 3 is a parallel lane). */
async function insertDeals(ctx: RequestContext, rows: Row[]): Promise<void> {
  const p = (await listPipelines(ctx, {}))[0]!;
  const stageOf = { open: p.stages[0]!.id, won: p.stages[4]!.id, lost: p.stages[5]!.id };
  const ago = (d: number | undefined) => (d === undefined ? null : sql`now() - make_interval(days => ${d})`);
  await withTenant(ctx.tenantId, async (tx) => {
    for (const r of rows) {
      const status = r.status ?? "open";
      await tx.execute(sql`insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, currency, status, created_at, archived_at, closed_at)
        values (gen_random_uuid(), ${ctx.tenantId}, ${r.owner}, 'D', ${p.id}, ${stageOf[status]}, 'USD', ${status},
          coalesce(${ago(r.createdDaysAgo)}, now()), ${ago(r.archivedDaysAgo)}, ${status === "open" ? null : (ago(r.closedDaysAgo) ?? sql`now()`)})`);
    }
  });
}

beforeAll(async () => {
  env = await startEnv(USERS);
  const a = await createOrganization({ userId: "crm-fg-owner", name: "CRM FG A" });
  const b = await createOrganization({ userId: "crm-fg-other", name: "CRM FG B" });
  await addMember(env.owner, a.tenantId, "crm-fg-m1");
  await addMember(env.owner, a.tenantId, "crm-fg-m2");
  admin = mk("crm-fg-owner", a.tenantId, "owner");
  m1Own = { ...mk("crm-fg-m1", a.tenantId, "member", ["crm-fg-m2"]), grants: [{ permission: "crm.deal.read", scope: "own" }] };
  other = mk("crm-fg-other", b.tenantId, "owner");
  await insertDeals(admin, [
    { owner: "crm-fg-m1" }, // open, new this week: now only
    { owner: "crm-fg-m1", createdDaysAgo: 10 }, // open, old: now + weekAgo
    { owner: "crm-fg-m2", createdDaysAgo: 10 }, // m2: now + weekAgo
    { owner: "crm-fg-m1", status: "won", createdDaysAgo: 10, closedDaysAgo: 2 }, // closed this week: weekAgo only
    { owner: "crm-fg-m1", status: "lost", createdDaysAgo: 10, closedDaysAgo: 9 }, // closed before: neither
    { owner: "crm-fg-m2", createdDaysAgo: 10, archivedDaysAgo: 3 }, // archived this week: weekAgo only
    { owner: "crm-fg-m2", archivedDaysAgo: 0 }, // archived new: neither
  ]);
  await insertDeals(other, [{ owner: "crm-fg-other" }]);
});

afterAll(async () => {
  await stopEnv(env);
});

describe("getDealFigures", () => {
  it("openDeals counts open, active, visible deals", async () => {
    expect(await getDealFigures(admin)).toEqual({ openDeals: { now: 3, weekAgo: 4 } });
    expect(await getDealFigures(other)).toEqual({ openDeals: { now: 1, weekAgo: 0 } });
  });

  it("null without crm.deal.read", async () => {
    expect(await getDealFigures({ ...admin, grants: [{ permission: "directory.company.read", scope: "all" }] })).toEqual({ openDeals: null });
  });

  it("own scope counts only own", async () => {
    expect(await getDealFigures(m1Own)).toEqual({ openDeals: { now: 2, weekAgo: 2 } });
  });
});
