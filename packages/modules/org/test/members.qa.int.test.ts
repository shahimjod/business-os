import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq } from "drizzle-orm";
import { appDb, invitations, memberships, type Db } from "@orbit/db";
import { defaultRoleGrants, ForbiddenError, NotFoundError, withTenant, type Grant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptInvitation, changeMemberRole, createOrganization, inviteMember, listInvitations, removeMember, revokeInvitation } from "../src/service";
import { roles } from "@orbit/db";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let seq = 0;
const ALL: Grant[] = [{ permission: "*", scope: "all" }];
const ctxOf = (userId: string, tenantId: string, grants: Grant[] = ALL): RequestContext => ({ userId, tenantId, grants, teamUserIds: [], via: "ui" });
const newUser = async () => {
  const id = `qa-${++seq}-${Date.now()}`;
  await owner.query(`insert into "user" (id, name, email) values ($1, $1, $2)`, [id, `${id}@x.com`]);
  return { id, email: `${id}@x.com` };
};
async function org() {
  const u = await newUser();
  const { tenantId } = await createOrganization({ userId: u.id, name: `Org ${u.id}` });
  const rs = await withTenant(tenantId, (tx) => tx.select().from(roles));
  const role = Object.fromEntries(rs.map((r) => [r.key, r.id])) as Record<string, string>;
  return { tenantId, ownerId: u.id, ctx: ctxOf(u.id, tenantId), role };
}
async function join(o: Awaited<ReturnType<typeof org>>, key: string) {
  const u = await newUser();
  const { token } = await inviteMember(o.ctx, { email: u.email, roleId: o.role[key]! });
  await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token });
  return u.id;
}

beforeAll(() => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});
afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("QA: member-management authorization and tenant isolation", () => {
  it.each(["member", "viewer"] as const)("%s role cannot revoke/list invitations, change roles or remove members", async (key) => {
    const o = await org();
    const actor = await join(o, key);
    const target = await join(o, "member");
    const pending = await inviteMember(o.ctx, { email: "p@x.com", roleId: o.role.member! });
    const c = ctxOf(actor, o.tenantId, defaultRoleGrants(key));
    await expect(revokeInvitation(c, { invitationId: pending.invitationId })).rejects.toThrow(ForbiddenError);
    await expect(listInvitations(c, undefined)).rejects.toThrow(ForbiddenError);
    await expect(changeMemberRole(c, { userId: target, roleId: o.role.admin! })).rejects.toThrow(ForbiddenError);
    await expect(removeMember(c, { userId: target, reassignToUserId: o.ownerId })).rejects.toThrow(ForbiddenError);
    const [inv] = await withTenant(o.tenantId, (tx) => tx.select().from(invitations).where(eq(invitations.id, pending.invitationId)));
    expect(inv!.revokedAt).toBeNull();
    const [m] = await withTenant(o.tenantId, (tx) => tx.select().from(memberships).where(eq(memberships.userId, target)));
    expect(m!.status).toBe("active");
  });

  it("an admin of tenant A cannot revoke tenant B's invitation or touch B's members", async () => {
    const a = await org();
    const b = await org();
    const bInv = await inviteMember(b.ctx, { email: "bb@x.com", roleId: b.role.member! });
    await expect(revokeInvitation(a.ctx, { invitationId: bInv.invitationId })).rejects.toThrow(NotFoundError);
    await expect(removeMember(a.ctx, { userId: b.ownerId, reassignToUserId: a.ownerId })).rejects.toThrow();
    const [inv] = await withTenant(b.tenantId, (tx) => tx.select().from(invitations).where(eq(invitations.id, bInv.invitationId)));
    expect(inv!.revokedAt).toBeNull();
    expect(await listInvitations(a.ctx, undefined)).toEqual([]);
  });

  it("a tenant-A token cannot be accepted into tenant B", async () => {
    const a = await org();
    const b = await org();
    const u = await newUser();
    const { token } = await inviteMember(a.ctx, { email: u.email, roleId: a.role.member! });
    await acceptInvitation(ctxOf(u.id, b.tenantId, []), { token }).catch(() => undefined);
    const inB = await withTenant(b.tenantId, (tx) => tx.select().from(memberships).where(eq(memberships.userId, u.id)));
    expect(inB).toEqual([]);
  });
});
