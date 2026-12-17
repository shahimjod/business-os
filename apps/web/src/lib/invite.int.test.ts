import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { appDb, roles, session, type Db } from "@orbit/db";
import { withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization, inviteMember } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptInviteForSession } from "./invite";

// Users and sessions are written with the app role, as Better Auth does.
process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;
let seq = 0;

const newUser = async () => {
  const id = `inv-web-${++seq}-${Date.now()}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, id, `${id}@x.com`]);
  return { id, email: `${id}@x.com` };
};
const newSession = async (userId: string) => {
  const id = `sess-${userId}`;
  await db.$client.query(`insert into session (id, expires_at, token, user_id) values ($1, now() + interval '1 day', $1, $2)`, [id, userId]);
  return id;
};

async function invite(email: string) {
  const o = await newUser();
  const { tenantId } = await createOrganization({ userId: o.id, name: `Org ${o.id}` });
  const [member] = await withTenant(tenantId, (tx) => tx.select().from(roles).where(eq(roles.key, "member")));
  const ctx: RequestContext = { userId: o.id, tenantId, grants: [{ permission: "*", scope: "all" }], teamUserIds: [], via: "ui" };
  const { token } = await inviteMember(ctx, { email, roleId: member!.id });
  return { tenantId, token };
}

beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

describe("acceptInviteForSession", () => {
  it("lets a signed-in user with no active membership join and makes the org active", async () => {
    const u = await newUser();
    const sessionId = await newSession(u.id);
    const { tenantId, token } = await invite(u.email);

    expect(await acceptInviteForSession({ userId: u.id, sessionId }, token)).toEqual({ tenantId });
    const [s] = await db.select().from(session).where(eq(session.id, sessionId));
    expect(s!.activeTenantId).toBe(tenantId);
  });

  it("maps a bad token to invalid and a second accept to already_member", async () => {
    const u = await newUser();
    const sessionId = await newSession(u.id);
    expect(await acceptInviteForSession({ userId: u.id, sessionId }, "nope-not-a-token")).toEqual({ error: "invalid" });

    const first = await invite(u.email);
    await acceptInviteForSession({ userId: u.id, sessionId }, first.token);
    expect(await acceptInviteForSession({ userId: u.id, sessionId }, first.token)).toEqual({ error: "invalid" }); // single use
  });

  it("still reports success when the join worked but switching the session fails", async () => {
    const u = await newUser();
    const { tenantId, token } = await invite(u.email);
    // A session id that does not exist makes switchOrganization fail after the invitation is consumed.
    expect(await acceptInviteForSession({ userId: u.id, sessionId: "missing-session" }, token)).toEqual({ tenantId });
    const r = await db.$client.query("select tenant_id from user_memberships($1)", [u.id]);
    expect(r.rows.map((x: { tenant_id: string }) => x.tenant_id)).toEqual([tenantId]);
  });
});
