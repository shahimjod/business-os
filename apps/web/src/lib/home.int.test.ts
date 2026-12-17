import { fileURLToPath } from "node:url";
import { appDb, type Db } from "@orbit/db";
import type { Grant, RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getHomeData } from "./home";

// Users and sessions are written with the app role, as Better Auth does.
process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;

beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

async function orgCtx(grants: Grant[]): Promise<RequestContext> {
  const id = `home-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, "Home Owner", `${id}@x.com`]);
  const { tenantId } = await createOrganization({ userId: id, name: `Org ${id}` });
  return { userId: id, tenantId, grants, teamUserIds: [], via: "ui" };
}

describe("getHomeData", () => {
  it("includes the activity feed with org.audit.read", async () => {
    const data = await getHomeData(await orgCtx([{ permission: "org.audit.read", scope: "all" }]));
    expect(data.activity?.map((a) => a.action)).toEqual(["tenant.created"]);
    expect(data.done).toEqual({ profile: false, invite: false, taxRate: false });
  });

  it("omits the feed without org.audit.read but still computes the checklist", async () => {
    const data = await getHomeData(await orgCtx([{ permission: "org.settings.read", scope: "all" }]));
    expect(data.activity).toBeNull();
    expect(data.done).toEqual({ profile: false, invite: false, taxRate: false });
    expect(data.org.name).toMatch(/^Org home-/);
  });
});
