import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defaultRoleGrants, type Grant, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listPipelines } from "../src/service";
import { asTenant, startEnv, stopEnv, type Env } from "./helpers";

// The grants backfill is the last statement of 0019 / 0020 (after the hand-written "-- Grants backfill" marker).
const backfillOf = (file: string) => {
  const migration = readFileSync(fileURLToPath(new URL(`../../../db/drizzle/${file}`, import.meta.url)), "utf8");
  return migration.slice(migration.indexOf("-- Grants backfill"));
};
const BACKFILL = backfillOf("0019_crm_deals.sql");
const ACTIVITY_BACKFILL = backfillOf("0020_activities_tasks_notes.sql");

let env: Env;

const storedGrants = (tenantId: string, key: string) =>
  asTenant(env.owner, tenantId, async (c) =>
    (
      await c.query<Grant>(
        "select rp.permission, rp.scope from role_permissions rp join roles r on r.id = rp.role_id where r.key = $1 and r.is_system order by 1",
        [key],
      )
    ).rows,
  );
const only = (re: RegExp) => (g: Grant[]) => g.filter((x) => re.test(x.permission)).sort((a, b) => a.permission.localeCompare(b.permission));
const crmOnly = only(/^crm\./);
const dealOnly = only(/^crm\.(deal|pipeline)\./);
const activityOnly = only(/^crm\.(note|task)\./);

beforeAll(async () => {
  env = await startEnv(["crm-bf-owner", "crm-bf-member"]);
});

afterAll(() => stopEnv(env));

describe("crm grants", () => {
  it("the backfill blocks are present", () => {
    for (const b of [BACKFILL, ACTIVITY_BACKFILL]) expect(b).toMatch(/^-- Grants backfill[\s\S]*DO \$\$[\s\S]*END \$\$;\s*$/);
  });

  it("a newly signed-up tenant gets them from defaultRoleGrants", async () => {
    const { tenantId } = await createOrganization({ userId: "crm-bf-owner", name: "CRM BF New" });
    for (const key of ["member", "viewer"] as const) {
      expect(crmOnly(await storedGrants(tenantId, key)), key).toEqual(crmOnly(defaultRoleGrants(key)));
    }
  });

  it("backfill restores them for a pre-existing tenant, idempotently, and a Member can then read pipelines", async () => {
    const { tenantId } = await createOrganization({ userId: "crm-bf-owner", name: "CRM BF Old" });
    await asTenant(env.owner, tenantId, (c) => c.query("delete from role_permissions where permission like 'crm.deal.%'"));
    expect(dealOnly(await storedGrants(tenantId, "member"))).toEqual([]);
    const before = await storedGrants(tenantId, "owner");

    await env.owner.query(BACKFILL);
    await env.owner.query(BACKFILL); // idempotent

    expect(dealOnly(await storedGrants(tenantId, "member"))).toHaveLength(4);
    for (const key of ["member", "viewer"] as const) {
      expect(dealOnly(await storedGrants(tenantId, key)), key).toEqual(dealOnly(defaultRoleGrants(key)));
    }
    expect(await storedGrants(tenantId, "owner")).toEqual(before);

    await asTenant(env.owner, tenantId, (c) =>
      c.query("insert into memberships (id, tenant_id, user_id) values (gen_random_uuid(), $1, 'crm-bf-member')", [tenantId]),
    );
    const member: RequestContext = { userId: "crm-bf-member", tenantId, grants: await storedGrants(tenantId, "member"), teamUserIds: [], via: "ui" };
    expect((await listPipelines(member, {})).map((p) => p.name)).toEqual(["Sales"]);
  });

  it("0020 backfill restores the note and task grants for a pre-existing tenant, idempotently", async () => {
    const { tenantId } = await createOrganization({ userId: "crm-bf-owner", name: "CRM BF Activities" });
    await asTenant(env.owner, tenantId, (c) => c.query("delete from role_permissions where permission like 'crm.note.%' or permission like 'crm.task.%'"));
    expect(activityOnly(await storedGrants(tenantId, "member"))).toEqual([]);
    const owner = await storedGrants(tenantId, "owner");
    const deals = dealOnly(await storedGrants(tenantId, "member"));

    await env.owner.query(ACTIVITY_BACKFILL);
    await env.owner.query(ACTIVITY_BACKFILL); // idempotent

    expect(activityOnly(await storedGrants(tenantId, "member"))).toHaveLength(8);
    expect(activityOnly(await storedGrants(tenantId, "viewer"))).toHaveLength(2);
    for (const key of ["member", "viewer"] as const) {
      expect(activityOnly(await storedGrants(tenantId, key)), key).toEqual(activityOnly(defaultRoleGrants(key)));
    }
    expect(await storedGrants(tenantId, "owner")).toEqual(owner);
    expect(dealOnly(await storedGrants(tenantId, "member"))).toEqual(deals);
  });
});
