import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { and, eq, inArray } from "drizzle-orm";
import { activities, appDb, auditLog, companies, deals, invitations, memberships, membershipRoles, outboxEvents, people, pipelines, pipelineStages, roles, type Db } from "@orbit/db";
import { ConflictError, defaultRoleGrants, ForbiddenError, NotFoundError, ValidationError, withTenant, type Grant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  acceptInvitation,
  changeMemberRole,
  createOrganization,
  inviteMember,
  listInvitations,
  listMembers,
  listMyOrganizations,
  listRoles,
  removeMember,
  revokeInvitation,
  switchOrganization,
} from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let seq = 0;
const ALL: Grant[] = [{ permission: "*", scope: "all" }];
type Key = "owner" | "admin" | "member" | "viewer";
type Org = { tenantId: string; ownerId: string; ownerCtx: RequestContext; role: Record<Key, string> };

const newUser = async (email?: string): Promise<{ id: string; email: string }> => {
  const id = `mem-${++seq}-${Date.now()}`;
  const e = email ?? `${id}@x.com`;
  await owner.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, `Name ${id}`, e]);
  return { id, email: e };
};
const ctxOf = (userId: string, tenantId: string, grants: Grant[] = ALL): RequestContext => ({ userId, tenantId, grants, teamUserIds: [], via: "ui" });

async function org(): Promise<Org> {
  const u = await newUser();
  const { tenantId } = await createOrganization({ userId: u.id, name: `Org ${u.id}` });
  const rs = await withTenant(tenantId, (tx) => tx.select().from(roles));
  const role = Object.fromEntries(rs.map((r) => [r.key, r.id])) as Record<Key, string>;
  return { tenantId, ownerId: u.id, ownerCtx: ctxOf(u.id, tenantId), role };
}

/** Invites a fresh user with the given role and accepts; returns the user id. */
async function join(o: Org, key: Key): Promise<string> {
  const u = await newUser();
  const { token } = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role[key] });
  await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token });
  return u.id;
}

const invitationRow = (tenantId: string, id: string) =>
  withTenant(tenantId, (tx) => tx.select().from(invitations).where(eq(invitations.id, id))).then((r) => r[0]!);
const events = (tenantId: string, type: string) =>
  withTenant(tenantId, (tx) => tx.select().from(outboxEvents).where(eq(outboxEvents.type, type)));
const audits = (tenantId: string, action: string) =>
  withTenant(tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, action)));
const membersOf = async (o: Org) => listMembers(o.ownerCtx, undefined);
type Owned = { companies: string[]; people: string[]; deals: string[] };
/** Raw rows owned by `ownerId`: 2 companies (one archived), 1 person, 1 deal (org must not depend on directory/crm). */
const ownedRecords = (tenantId: string, ownerId: string): Promise<Owned> =>
  withTenant(tenantId, async (tx) => {
    const cs = await tx
      .insert(companies)
      .values([
        { tenantId, ownerId, name: "Acme" },
        { tenantId, ownerId, name: "Old", archivedAt: new Date() },
      ])
      .returning({ id: companies.id });
    const ps = await tx.insert(people).values({ tenantId, ownerId, firstName: "Ann" }).returning({ id: people.id });
    const [p] = await tx.insert(pipelines).values({ tenantId, name: "Sales" }).returning({ id: pipelines.id });
    const [s] = await tx
      .insert(pipelineStages)
      .values({ tenantId, pipelineId: p!.id, name: "New", position: 0, probabilityBps: 1000, kind: "open" })
      .returning({ id: pipelineStages.id });
    const ds = await tx
      .insert(deals)
      .values({ tenantId, ownerId, name: "Deal", pipelineId: p!.id, stageId: s!.id, currency: "USD" })
      .returning({ id: deals.id });
    return { companies: cs.map((r) => r.id), people: ps.map((r) => r.id), deals: ds.map((r) => r.id) };
  });
const ownersOf = (tenantId: string, ids: Owned): Promise<Owned> =>
  withTenant(tenantId, async (tx) => ({
    companies: (await tx.select({ o: companies.ownerId }).from(companies).where(inArray(companies.id, ids.companies))).map((r) => r.o),
    people: (await tx.select({ o: people.ownerId }).from(people).where(inArray(people.id, ids.people))).map((r) => r.o),
    deals: (await tx.select({ o: deals.ownerId }).from(deals).where(inArray(deals.id, ids.deals))).map((r) => r.o),
  }));
/** Writes a pending invitation directly, bypassing inviteMember's checks (simulates a raced/legacy row). */
async function rawInvitation(o: Org, email: string, roleId: string): Promise<{ id: string; token: string }> {
  const token = `raw-${++seq}-${Date.now()}`;
  const [row] = await withTenant(o.tenantId, (tx) =>
    tx
      .insert(invitations)
      .values({
        tenantId: o.tenantId,
        email,
        roleId,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        invitedBy: o.ownerId,
        expiresAt: new Date(Date.now() + 864e5),
      })
      .returning({ id: invitations.id }),
  );
  return { id: row!.id, token };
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

describe("invitations", () => {
  it("invite + accept happy path: hashed token, normalized email, membership with role, audit and events", async () => {
    const o = await org();
    const u = await newUser();
    const { invitationId, token } = await inviteMember(o.ownerCtx, { email: `  ${u.email.toUpperCase()} `, roleId: o.role.member });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const row = await invitationRow(o.tenantId, invitationId);
    expect(row.email).toBe(u.email);
    expect(row.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(Math.abs(row.expiresAt.getTime() - (Date.now() + 7 * 864e5))).toBeLessThan(60_000);
    const [invited] = await events(o.tenantId, "org.member.invited");
    expect(JSON.stringify(invited!.payload)).not.toContain(token);
    expect(JSON.stringify(await audits(o.tenantId, "member.invited"))).not.toContain(token);
    expect(await listInvitations(o.ownerCtx, undefined)).toEqual([expect.objectContaining({ id: invitationId, email: u.email })]);

    expect(await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token })).toEqual({ tenantId: o.tenantId });
    expect((await invitationRow(o.tenantId, invitationId)).acceptedAt).not.toBeNull();
    expect(await listInvitations(o.ownerCtx, undefined)).toEqual([]);
    expect(await membersOf(o)).toContainEqual({ userId: u.id, name: `Name ${u.id}`, email: u.email, roles: ["Member"], roleIds: [o.role.member], teams: [] });
    expect(await events(o.tenantId, "org.member.joined")).toHaveLength(1);
    expect(await audits(o.tenantId, "member.joined")).toHaveLength(1);
  });

  it("returns the stored normalized email", async () => {
    const o = await org();
    const u = await newUser();
    const r = await inviteMember(o.ownerCtx, { email: `  ${u.email.toUpperCase()} `, roleId: o.role.member });
    expect(r.email).toBe(u.email);
  });

  it("re-inviting the same email revokes the old pending invitation (audit + event); only the new token works", async () => {
    const o = await org();
    const u = await newUser();
    const first = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member });
    const second = await inviteMember(o.ownerCtx, { email: u.email.toUpperCase(), roleId: o.role.viewer });
    expect((await invitationRow(o.tenantId, first.invitationId)).revokedAt).not.toBeNull();
    expect((await listInvitations(o.ownerCtx, undefined)).map((i) => i.id)).toEqual([second.invitationId]);
    const [ev] = await events(o.tenantId, "org.member.invitation_revoked");
    expect(ev!.payload).toMatchObject({ invitationId: first.invitationId, email: u.email });
    expect((await audits(o.tenantId, "invitation.revoked")).map((a) => a.entityId)).toEqual([first.invitationId]);

    await expect(acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: first.token })).rejects.toThrow(ForbiddenError);
    await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: second.token });
    expect((await membersOf(o)).find((m) => m.userId === u.id)!.roleIds).toEqual([o.role.viewer]);
  });

  it("caps invitations per tenant per hour -> invite_rate_limited", async () => {
    const o = await org();
    const other = await org();
    // 50 recent rows written directly (fast); the cap counts created_at, so these fill the window.
    const stamp = `${++seq}-${Date.now()}`;
    await withTenant(o.tenantId, (tx) =>
      tx.insert(invitations).values(
        Array.from({ length: 50 }, (_, i) => ({
          tenantId: o.tenantId,
          email: `cap-${i}-${stamp}@x.com`,
          roleId: o.role.member,
          tokenHash: `cap-${i}-${stamp}`,
          invitedBy: o.ownerId,
          expiresAt: new Date(Date.now() + 864e5),
        })),
      ),
    );
    const u = await newUser();
    await expect(inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member })).rejects.toThrow(new ConflictError("invite_rate_limited"));
    // Other tenants are unaffected.
    await expect(inviteMember(other.ownerCtx, { email: u.email, roleId: other.role.member })).resolves.toMatchObject({ email: u.email });
  });

  it("rejects an expired token", async () => {
    const o = await org();
    const u = await newUser();
    const { invitationId, token } = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member });
    await withTenant(o.tenantId, (tx) =>
      tx.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitations.id, invitationId)),
    );
    await expect(acceptInvitation(ctxOf(u.id, o.tenantId, []), { token })).rejects.toThrow(/invitation_invalid/);
  });

  it("rejects a reused token, and two concurrent accepts yield exactly one success", async () => {
    const o = await org();
    const u = await newUser();
    const { token } = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member });
    const ctx = ctxOf(u.id, o.tenantId, []);
    const results = await Promise.allSettled([acceptInvitation(ctx, { token }), acceptInvitation(ctx, { token })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(acceptInvitation(ctx, { token })).rejects.toThrow(ForbiddenError);
    await expect(acceptInvitation(ctx, { token })).rejects.toThrow(/invitation_invalid/);
    const ms = await withTenant(o.tenantId, (tx) => tx.select().from(memberships).where(eq(memberships.userId, u.id)));
    expect(ms).toHaveLength(1);
  });

  it("rejects a revoked token", async () => {
    const o = await org();
    const u = await newUser();
    const { invitationId, token } = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member });
    await revokeInvitation(o.ownerCtx, { invitationId });
    expect((await invitationRow(o.tenantId, invitationId)).revokedAt).not.toBeNull();
    expect(await audits(o.tenantId, "invitation.revoked")).toHaveLength(1);
    await expect(acceptInvitation(ctxOf(u.id, o.tenantId, []), { token })).rejects.toThrow(/invitation_invalid/);
    await expect(revokeInvitation(o.ownerCtx, { invitationId })).rejects.toThrow(NotFoundError);
  });

  it("rejects acceptance by a different email and leaves the invitation usable", async () => {
    const o = await org();
    const u = await newUser();
    const other = await newUser();
    const { invitationId, token } = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member });
    await expect(acceptInvitation(ctxOf(other.id, o.tenantId, []), { token })).rejects.toThrow(/invitation_invalid/);
    expect((await invitationRow(o.tenantId, invitationId)).acceptedAt).toBeNull();
    await expect(acceptInvitation(ctxOf(u.id, o.tenantId, []), { token })).resolves.toEqual({ tenantId: o.tenantId });
  });

  it("rejects an unknown token and a missing user", async () => {
    await expect(acceptInvitation(ctxOf("nobody", "00000000-0000-7000-8000-000000000000", []), { token: "x".repeat(43) })).rejects.toThrow(
      /invitation_invalid/,
    );
  });

  it("inviting an existing active member -> already_member", async () => {
    const o = await org();
    const ownerEmail = (await owner.query(`select email from "user" where id = $1`, [o.ownerId])).rows[0].email as string;
    await expect(inviteMember(o.ownerCtx, { email: ownerEmail, roleId: o.role.member })).rejects.toThrow(ConflictError);
    await expect(inviteMember(o.ownerCtx, { email: ownerEmail, roleId: o.role.member })).rejects.toThrow(/already_member/);
  });

  it("accepting while already a member -> already_member, invitation is consumed with audit and event", async () => {
    const o = await org();
    const u = await newUser();
    const a = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member });
    await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: a.token });
    const b = await rawInvitation(o, u.email, o.role.admin);
    await expect(acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: b.token })).rejects.toThrow(/already_member/);
    expect((await invitationRow(o.tenantId, b.id)).acceptedAt).not.toBeNull();
    expect((await membersOf(o)).find((m) => m.userId === u.id)!.roles).toEqual(["Member"]);
    expect(await audits(o.tenantId, "invitation.consumed")).toHaveLength(1);
    const [ev] = await events(o.tenantId, "org.member.invitation_consumed");
    expect(ev!.payload).toEqual({ invitationId: b.id, userId: u.id, reason: "already_member" });
  });

  it("accepting revokes sibling invitations, so a removed member cannot rejoin with one", async () => {
    const o = await org();
    const u = await newUser();
    const a = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.member });
    // A second live row can only exist via a race or legacy data (inviteMember revokes on re-invite).
    const b = await rawInvitation(o, u.email, o.role.admin);
    await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: a.token });
    expect((await invitationRow(o.tenantId, b.id)).revokedAt).not.toBeNull();
    expect(await listInvitations(o.ownerCtx, undefined)).toEqual([]);
    expect(await events(o.tenantId, "org.member.invitation_revoked")).toEqual([
      expect.objectContaining({ payload: { invitationId: b.id, email: u.email } }),
    ]);
    await removeMember(o.ownerCtx, { userId: u.id, reassignToUserId: o.ownerId });
    await expect(acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: b.token })).rejects.toThrow(/invitation_invalid/);
    const [m] = await withTenant(o.tenantId, (tx) => tx.select().from(memberships).where(eq(memberships.userId, u.id)));
    expect(m!.status).toBe("removed");
  });

  it("removing a member revokes their pending invitations", async () => {
    const o = await org();
    const m = await join(o, "member");
    const email = (await owner.query(`select email from "user" where id = $1`, [m])).rows[0].email as string;
    const stale = await rawInvitation(o, email, o.role.admin);
    await removeMember(o.ownerCtx, { userId: m, reassignToUserId: o.ownerId });
    expect((await invitationRow(o.tenantId, stale.id)).revokedAt).not.toBeNull();
    expect(await audits(o.tenantId, "invitation.revoked")).toEqual([expect.objectContaining({ entityId: stale.id })]);
    expect(await events(o.tenantId, "org.member.invitation_revoked")).toHaveLength(1);
    await expect(acceptInvitation(ctxOf(m, o.tenantId, []), { token: stale.token })).rejects.toThrow(/invitation_invalid/);
  });

  it("a removed member who accepts a new invitation is reactivated, not duplicated", async () => {
    const o = await org();
    const u = await newUser();
    const a = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.admin });
    await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: a.token });
    await removeMember(o.ownerCtx, { userId: u.id, reassignToUserId: o.ownerId });
    const b = await inviteMember(o.ownerCtx, { email: u.email, roleId: o.role.viewer });
    await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token: b.token });
    const ms = await withTenant(o.tenantId, (tx) => tx.select().from(memberships).where(eq(memberships.userId, u.id)));
    expect(ms.map((m) => m.status)).toEqual(["active"]);
    expect((await membersOf(o)).find((m) => m.userId === u.id)!.roles).toEqual(["Viewer"]);
  });

  it("member role (no org.member.invite) -> ForbiddenError", async () => {
    const o = await org();
    const m = await join(o, "member");
    const memberCtx = ctxOf(m, o.tenantId, defaultRoleGrants("member"));
    await expect(inviteMember(memberCtx, { email: "z@x.com", roleId: o.role.member })).rejects.toThrow(ForbiddenError);
    await expect(listMembers(memberCtx, undefined)).resolves.toHaveLength(2);
  });

  it("refuses a role id from another tenant", async () => {
    const o = await org();
    const other = await org();
    await expect(inviteMember(o.ownerCtx, { email: "cross@x.com", roleId: other.role.member })).rejects.toThrow(NotFoundError);
  });

  it("only an owner may invite with the owner role", async () => {
    const o = await org();
    const admin = await join(o, "admin");
    await expect(inviteMember(ctxOf(admin, o.tenantId), { email: "boss@x.com", roleId: o.role.owner })).rejects.toThrow(/owner_only/);
  });
});

describe("roles and removal", () => {
  it("demoting the sole owner -> last_owner", async () => {
    const o = await org();
    await expect(changeMemberRole(o.ownerCtx, { userId: o.ownerId, roleId: o.role.admin })).rejects.toThrow(/last_owner/);
  });

  it("removing the sole owner -> last_owner", async () => {
    const o = await org();
    const m = await join(o, "member");
    await expect(removeMember(o.ownerCtx, { userId: o.ownerId, reassignToUserId: m })).rejects.toThrow(/last_owner/);
  });

  it("with two owners, demotion succeeds and is audited", async () => {
    const o = await org();
    const second = await join(o, "owner");
    await changeMemberRole(o.ownerCtx, { userId: second, roleId: o.role.member });
    expect((await membersOf(o)).find((m) => m.userId === second)!.roles).toEqual(["Member"]);
    expect(await audits(o.tenantId, "member.role_changed")).toHaveLength(1);
    expect(await events(o.tenantId, "org.member.role_changed")).toHaveLength(1);
  });

  it("two concurrent demotions of the two owners: exactly one succeeds", async () => {
    const o = await org();
    const second = await join(o, "owner");
    // Hold the owners' role rows so both demotions pass their own checks before either can write:
    // without the service's FOR UPDATE on owner memberships, both would then succeed.
    const blocker = await owner.connect();
    let results: PromiseSettledResult<void>[];
    try {
      await blocker.query("begin");
      await blocker.query("select set_config('app.tenant_id', $1, true)", [o.tenantId]);
      await blocker.query("select id from membership_roles where role_id = $1 for update", [o.role.owner]);
      const both = Promise.allSettled([
        changeMemberRole(o.ownerCtx, { userId: second, roleId: o.role.member }),
        changeMemberRole(ctxOf(second, o.tenantId), { userId: o.ownerId, roleId: o.role.member }),
      ]);
      await new Promise((r) => setTimeout(r, 500));
      await blocker.query("commit");
      results = await both;
    } finally {
      blocker.release();
    }
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    // The loser was demoted by the winner first, so it is refused as a non-owner (or as the last owner).
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { message: expect.stringMatching(/owner_only|last_owner/) } });
    const owners = (await membersOf(o)).filter((m) => m.roles.includes("Owner"));
    expect(owners).toHaveLength(1);
  });

  it("a role change racing a removal of the same member never leaves roles on the removed membership", async () => {
    const o = await org();
    const m = await join(o, "member");
    // Hold m's role rows: changeMemberRole passes its status check, then waits to rewrite roles; removeMember
    // starts meanwhile. Without the target lock, the role change lands after removal on a removed membership.
    const blocker = await owner.connect();
    let results: PromiseSettledResult<void>[];
    try {
      await blocker.query("begin");
      await blocker.query("select set_config('app.tenant_id', $1, true)", [o.tenantId]);
      await blocker.query("select mr.id from membership_roles mr join memberships ms on ms.id = mr.membership_id where ms.user_id = $1 for update of mr", [m]);
      const change = changeMemberRole(o.ownerCtx, { userId: m, roleId: o.role.viewer });
      await new Promise((r) => setTimeout(r, 300));
      const remove = removeMember(o.ownerCtx, { userId: m, reassignToUserId: o.ownerId });
      await new Promise((r) => setTimeout(r, 300));
      await blocker.query("commit");
      results = await Promise.allSettled([change, remove]);
    } finally {
      blocker.release();
    }
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    const left = await withTenant(o.tenantId, (tx) =>
      tx
        .select({ status: memberships.status, roleId: membershipRoles.roleId })
        .from(memberships)
        .leftJoin(membershipRoles, eq(membershipRoles.membershipId, memberships.id))
        .where(eq(memberships.userId, m)),
    );
    expect(left).toEqual([{ status: "removed", roleId: null }]);
  });

  it("an admin cannot promote to owner or demote/remove an owner -> owner_only", async () => {
    const o = await org();
    const admin = await join(o, "admin");
    const m = await join(o, "member");
    const adminCtx = ctxOf(admin, o.tenantId);
    await expect(changeMemberRole(adminCtx, { userId: m, roleId: o.role.owner })).rejects.toThrow(ForbiddenError);
    await expect(changeMemberRole(adminCtx, { userId: m, roleId: o.role.owner })).rejects.toThrow(/owner_only/);
    await expect(changeMemberRole(adminCtx, { userId: admin, roleId: o.role.owner })).rejects.toThrow(/owner_only/);
    await expect(changeMemberRole(adminCtx, { userId: o.ownerId, roleId: o.role.member })).rejects.toThrow(/owner_only/);
    await expect(removeMember(adminCtx, { userId: o.ownerId, reassignToUserId: admin })).rejects.toThrow(/owner_only/);
    // Non-owner role changes are fine for an admin.
    await changeMemberRole(adminCtx, { userId: m, roleId: o.role.viewer });
  });

  it("changeMemberRole refuses unknown members and roles from another tenant", async () => {
    const o = await org();
    const other = await org();
    const m = await join(o, "member");
    await expect(changeMemberRole(o.ownerCtx, { userId: other.ownerId, roleId: o.role.admin })).rejects.toThrow(NotFoundError);
    await expect(changeMemberRole(o.ownerCtx, { userId: m, roleId: other.role.admin })).rejects.toThrow(NotFoundError);
  });

  it("removeMember validates reassignToUserId, then removes and emits reassignment", async () => {
    const o = await org();
    const m = await join(o, "member");
    const outsider = await newUser();
    await expect(removeMember(o.ownerCtx, { userId: m, reassignToUserId: m })).rejects.toThrow(ValidationError);
    await expect(removeMember(o.ownerCtx, { userId: m, reassignToUserId: outsider.id })).rejects.toThrow(ValidationError);

    await removeMember(o.ownerCtx, { userId: m, reassignToUserId: o.ownerId });
    const [row] = await withTenant(o.tenantId, (tx) =>
      tx.select().from(memberships).where(and(eq(memberships.userId, m), eq(memberships.tenantId, o.tenantId))),
    );
    expect(row!.status).toBe("removed");
    expect((await membersOf(o)).map((x) => x.userId)).toEqual([o.ownerId]);
    const [ev] = await events(o.tenantId, "org.member.removed");
    expect(ev!.payload).toMatchObject({ userId: m, reassignToUserId: o.ownerId });
    await expect(removeMember(o.ownerCtx, { userId: o.ownerId, reassignToUserId: m })).rejects.toThrow(ValidationError);
  });

  it("removeMember reassigns the member's companies, people and deals (archived too), with one audit row", async () => {
    const o = await org();
    const m = await join(o, "member");
    const own = await ownedRecords(o.tenantId, m);

    await removeMember(o.ownerCtx, { userId: m, reassignToUserId: o.ownerId });

    expect(await ownersOf(o.tenantId, own)).toEqual({ companies: [o.ownerId, o.ownerId], people: [o.ownerId], deals: [o.ownerId] });
    const counts = { companies: 2, people: 1, deals: 1 };
    const [a, ...more] = await audits(o.tenantId, "member.records_reassigned");
    expect(more).toHaveLength(0);
    expect(a).toMatchObject({ entityType: "membership", after: { toUserId: o.ownerId, ...counts } });
    const [ev] = await events(o.tenantId, "org.member.removed");
    expect(ev!.payload).toMatchObject({ userId: m, reassignToUserId: o.ownerId, reassigned: counts });
  });

  it("removeMember writes one owner_changed audit row per reassigned record", async () => {
    const o = await org();
    const m = await join(o, "member");
    const own = await ownedRecords(o.tenantId, m);

    await removeMember(o.ownerCtx, { userId: m, reassignToUserId: o.ownerId });

    const perRecord = async (action: string) =>
      (await audits(o.tenantId, action)).map((r) => ({ entityType: r.entityType, entityId: r.entityId, before: r.before, after: r.after }));
    const row = (entityType: string, entityId: string) => ({ entityType, entityId, before: { ownerId: m }, after: { ownerId: o.ownerId } });
    expect(await perRecord("company.owner_changed")).toEqual(expect.arrayContaining(own.companies.map((id) => row("company", id))));
    expect(await perRecord("company.owner_changed")).toHaveLength(2);
    expect(await perRecord("person.owner_changed")).toEqual([row("person", own.people[0]!)]);
    expect(await perRecord("deal.owner_changed")).toEqual([row("deal", own.deals[0]!)]);
  });

  it("removeMember reassigns notes and tasks (archived included) with one <kind>.owner_changed audit row each", async () => {
    const o = await org();
    const m = await join(o, "member");
    const subjectId = (await ownedRecords(o.tenantId, m)).companies[0]!;
    const base = { tenantId: o.tenantId, subjectType: "company", subjectId, actorUserId: m };
    const acts = await withTenant(o.tenantId, (tx) =>
      tx
        .insert(activities)
        .values([
          { ...base, kind: "note", body: { text: "n" }, ownerId: m },
          { ...base, kind: "task", ownerId: m, title: "Call", dueDate: "2026-12-24" },
          { ...base, kind: "task", ownerId: m, title: "Old", dueDate: "2026-12-01", archivedAt: new Date() },
          { ...base, kind: "note", body: { text: "mine" }, ownerId: o.ownerId },
        ])
        .returning({ id: activities.id }),
    );

    await removeMember(o.ownerCtx, { userId: m, reassignToUserId: o.ownerId });

    const owners = await withTenant(o.tenantId, (tx) => tx.select({ o: activities.ownerId }).from(activities).where(inArray(activities.id, acts.map((a) => a.id))));
    expect(owners.map((r) => r.o)).toEqual([o.ownerId, o.ownerId, o.ownerId, o.ownerId]);
    const perRecord = async (action: string) =>
      (await audits(o.tenantId, action)).map((r) => ({ entityType: r.entityType, entityId: r.entityId, before: r.before, after: r.after }));
    const row = (entityType: string, entityId: string) => ({ entityType, entityId, before: { ownerId: m }, after: { ownerId: o.ownerId } });
    expect(await perRecord("note.owner_changed")).toEqual([row("note", acts[0]!.id)]);
    expect(await perRecord("task.owner_changed")).toEqual(expect.arrayContaining([row("task", acts[1]!.id), row("task", acts[2]!.id)]));
    expect(await perRecord("task.owner_changed")).toHaveLength(2);
    const [a] = await audits(o.tenantId, "member.records_reassigned");
    expect(a!.after).toMatchObject({ activities: 3 });
    const [ev] = await events(o.tenantId, "org.member.removed");
    expect(ev!.payload).toMatchObject({ reassigned: { companies: 2, people: 1, deals: 1, activities: 3 } });
  });

  it("removeMember with an inactive reassign target throws and leaves owners unchanged", async () => {
    const o = await org();
    const m = await join(o, "member");
    const gone = await join(o, "member");
    await removeMember(o.ownerCtx, { userId: gone, reassignToUserId: o.ownerId });
    const own = await ownedRecords(o.tenantId, m);

    await expect(removeMember(o.ownerCtx, { userId: m, reassignToUserId: gone })).rejects.toThrow(ValidationError);

    expect(await ownersOf(o.tenantId, own)).toEqual({ companies: [m, m], people: [m], deals: [m] });
  });

  it("removeMember locks the reassign target: a target removed concurrently is rejected, owners unchanged", async () => {
    const o = await org();
    const m = await join(o, "member");
    const b = await join(o, "member");
    const own = await ownedRecords(o.tenantId, m);
    // Hold b's membership and remove b in that transaction (as a racing removeMember(b) would). removeMember(m to b)
    // must wait on b's row and then see b removed; without the target lock it reads b as active and reassigns to b.
    const blocker = await owner.connect();
    let result: PromiseSettledResult<void>;
    try {
      await blocker.query("begin");
      await blocker.query("select set_config('app.tenant_id', $1, true)", [o.tenantId]);
      await blocker.query("select id from memberships where user_id = $1 for update", [b]);
      await blocker.query("update memberships set status = 'removed' where user_id = $1", [b]);
      const remove = removeMember(o.ownerCtx, { userId: m, reassignToUserId: b });
      await new Promise((r) => setTimeout(r, 300));
      await blocker.query("commit");
      [result] = await Promise.allSettled([remove]);
    } finally {
      blocker.release();
    }
    expect(result.status).toBe("rejected");
    expect((result as PromiseRejectedResult).reason).toBeInstanceOf(ValidationError);
    expect(await ownersOf(o.tenantId, own)).toEqual({ companies: [m, m], people: [m], deals: [m] });
  });

  it("removeMember covers every owner-scoped table (saved_views is personal and excluded)", async () => {
    // A new table with owner_id fails here until removeMember reassigns it (or it is listed as personal).
    const r = await owner.query<{ table_name: string }>(
      `select table_name from information_schema.columns where table_schema = 'public' and column_name = 'owner_id' and table_name <> 'saved_views' order by table_name`,
    );
    expect(r.rows.map((x) => x.table_name)).toEqual(["activities", "companies", "deals", "people"]);
  });

  it("removeMember reassigns only the current tenant's records", async () => {
    const a = await org();
    const b = await org();
    const m = await join(a, "member");
    const { token } = await inviteMember(b.ownerCtx, { email: (await owner.query(`select email from "user" where id = $1`, [m])).rows[0].email, roleId: b.role.member });
    await acceptInvitation(ctxOf(m, b.tenantId, []), { token });
    const inB = await ownedRecords(b.tenantId, m);
    const [actB] = await withTenant(b.tenantId, (tx) =>
      tx
        .insert(activities)
        .values({ tenantId: b.tenantId, subjectType: "company", subjectId: inB.companies[0]!, kind: "note", body: { text: "b" }, ownerId: m })
        .returning({ id: activities.id }),
    );

    await removeMember(a.ownerCtx, { userId: m, reassignToUserId: a.ownerId });

    expect(await ownersOf(b.tenantId, inB)).toEqual({ companies: [m, m], people: [m], deals: [m] });
    const actOwner = await withTenant(b.tenantId, (tx) => tx.select({ o: activities.ownerId }).from(activities).where(eq(activities.id, actB!.id)));
    expect(actOwner).toEqual([{ o: m }]);
  });

  it("listMembers only returns members of the current tenant", async () => {
    const o = await org();
    await org();
    expect((await membersOf(o)).map((m) => m.userId)).toEqual([o.ownerId]);
  });
});

describe("listRoles", () => {
  it("lists only the current tenant's roles, system roles in rank order", async () => {
    const a = await org();
    await org();
    const rs = await listRoles(a.ownerCtx, undefined);
    expect(rs.map((r) => r.key)).toEqual(["owner", "admin", "accountant", "member", "viewer"]);
    expect(rs.map((r) => r.id).sort()).toEqual(Object.values(a.role).sort());
  });

  it("requires org.member.read", async () => {
    const a = await org();
    await expect(listRoles(ctxOf(a.ownerId, a.tenantId, []), undefined)).rejects.toThrow(ForbiddenError);
  });
});

describe("organization switching", () => {
  const newSession = async (userId: string): Promise<string> => {
    const id = `sess-${++seq}-${Date.now()}`;
    await owner.query(`insert into session (id, expires_at, token, user_id) values ($1, now() + interval '1 day', $1, $2)`, [id, userId]);
    return id;
  };
  const activeTenant = async (sessionId: string) =>
    (await owner.query(`select active_tenant_id from session where id = $1`, [sessionId])).rows[0].active_tenant_id as string | null;

  it("lists my organizations and switches the current session to one", async () => {
    const a = await org();
    const b = await org();
    const u = await join(a, "member");
    const inv = await inviteMember(b.ownerCtx, {
      email: (await owner.query(`select email from "user" where id = $1`, [u])).rows[0].email,
      roleId: b.role.admin,
    });
    await acceptInvitation(ctxOf(u, b.tenantId, []), { token: inv.token });

    const mine = await listMyOrganizations(ctxOf(u, a.tenantId, []), undefined);
    expect(mine.map((x) => x.tenantId).sort()).toEqual([a.tenantId, b.tenantId].sort());
    expect(mine.find((x) => x.tenantId === b.tenantId)!.roles).toEqual(["admin"]);

    const sid = await newSession(u);
    expect(await switchOrganization(ctxOf(u, a.tenantId, []), { tenantId: b.tenantId, sessionId: sid })).toEqual({ tenantId: b.tenantId });
    expect(await activeTenant(sid)).toBe(b.tenantId);
  });

  it("switching to a tenant without membership -> ForbiddenError", async () => {
    const a = await org();
    const b = await org();
    const sid = await newSession(a.ownerId);
    await expect(switchOrganization(a.ownerCtx, { tenantId: b.tenantId, sessionId: sid })).rejects.toThrow(ForbiddenError);
    expect(await activeTenant(sid)).toBeNull();
  });

  it("cannot switch another user's session", async () => {
    const a = await org();
    const b = await org();
    const sid = await newSession(b.ownerId);
    await expect(switchOrganization(a.ownerCtx, { tenantId: a.tenantId, sessionId: sid })).rejects.toThrow(ForbiddenError);
    expect(await activeTenant(sid)).toBeNull();
  });

  it("a removed member cannot switch to that tenant", async () => {
    const a = await org();
    const m = await join(a, "member");
    await removeMember(a.ownerCtx, { userId: m, reassignToUserId: a.ownerId });
    const sid = await newSession(m);
    await expect(switchOrganization(ctxOf(m, a.tenantId, []), { tenantId: a.tenantId, sessionId: sid })).rejects.toThrow(ForbiddenError);
  });
});
