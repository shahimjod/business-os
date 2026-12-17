import { fileURLToPath } from "node:url";
import { appDb, type Db } from "@orbit/db";
import { ForbiddenError, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization, createTeam, setTeamMembers } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listRoles, listTeams } from "./settings-data";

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

async function ownerCtx(): Promise<RequestContext> {
  const id = `sd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, "Settings Owner", `${id}@x.com`]);
  const { tenantId } = await createOrganization({ userId: id, name: `Org ${id}` });
  return { userId: id, tenantId, grants: [{ permission: "*", scope: "all" }], teamUserIds: [], via: "ui" };
}

describe("settings-data", () => {
  it("lists the tenant's roles in rank order", async () => {
    const ctx = await ownerCtx();
    expect((await listRoles(ctx)).map((r) => r.key)).toEqual(["owner", "admin", "member", "viewer"]);
  });

  it("lists only the current tenant's teams with their members", async () => {
    const a = await ownerCtx();
    const b = await ownerCtx();
    const { teamId } = await createTeam(a, { name: "Sales" });
    await setTeamMembers(a, { teamId, userIds: [a.userId!] });
    expect(await listTeams(a)).toEqual([{ id: teamId, name: "Sales", userIds: [a.userId] }]);
    expect(await listTeams(b)).toEqual([]);
  });

  it("requires org.member.read", async () => {
    const ctx = { ...(await ownerCtx()), grants: [] };
    expect(() => listRoles(ctx)).toThrow(ForbiddenError);
    expect(() => listTeams(ctx)).toThrow(ForbiddenError);
  });
});
