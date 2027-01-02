import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq } from "drizzle-orm";
import { appDb, auditLog, outboxEvents, roles, teamMembers, teams, type Db } from "@orbit/db";
import { ConflictError, defaultRoleGrants, ForbiddenError, NotFoundError, ValidationError, withTenant, type Grant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptInvitation, createOrganization, createTeam, deleteTeam, inviteMember, listMembers, listTeams, removeMember, renameTeam, setTeamMembers } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let seq = 0;

const newUser = async (): Promise<{ id: string; email: string }> => {
  const id = `team-${++seq}-${Date.now()}`;
  await owner.query(`insert into "user" (id, name, email) values ($1, 'N', $2)`, [id, `${id}@x.com`]);
  return { id, email: `${id}@x.com` };
};
const ctxOf = (userId: string, tenantId: string, grants: Grant[] = [{ permission: "*", scope: "all" }]): RequestContext => ({
  userId,
  tenantId,
  grants,
  teamUserIds: [],
  via: "ui",
});

async function org(): Promise<{ tenantId: string; ownerId: string; ctx: RequestContext; memberRole: string }> {
  const u = await newUser();
  const { tenantId } = await createOrganization({ userId: u.id, name: `Org ${u.id}` });
  const [r] = await withTenant(tenantId, (tx) => tx.select().from(roles).where(eq(roles.key, "member")));
  return { tenantId, ownerId: u.id, ctx: ctxOf(u.id, tenantId), memberRole: r!.id };
}
const audits = (tenantId: string) => withTenant(tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.entityType, "team")));
const events = (tenantId: string, type: string) =>
  withTenant(tenantId, (tx) => tx.select().from(outboxEvents).where(eq(outboxEvents.type, type)));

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

describe("teams", () => {
  it("create, rename and delete each write an audit row and an event", async () => {
    const o = await org();
    const { teamId } = await createTeam(o.ctx, { name: "  Sales " });
    expect((await audits(o.tenantId)).map((a) => a.action)).toEqual(["team.created"]);
    await renameTeam(o.ctx, { teamId, name: "Field Sales" });
    const [t] = await withTenant(o.tenantId, (tx) => tx.select().from(teams).where(eq(teams.id, teamId)));
    expect(t!.name).toBe("Field Sales");
    await deleteTeam(o.ctx, { teamId });
    expect((await audits(o.tenantId)).map((a) => a.action).sort()).toEqual(["team.created", "team.deleted", "team.renamed"]);
    expect(await events(o.tenantId, "org.team.created")).toHaveLength(1);
    expect(await events(o.tenantId, "org.team.renamed")).toHaveLength(1);
    expect(await events(o.tenantId, "org.team.deleted")).toHaveLength(1);
    expect(await withTenant(o.tenantId, (tx) => tx.select().from(teams))).toEqual([]);
    await expect(deleteTeam(o.ctx, { teamId })).rejects.toThrow(NotFoundError);
  });

  it("team names are unique per tenant, case-insensitive", async () => {
    const o = await org();
    const a = await createTeam(o.ctx, { name: "Sales" });
    const b = await createTeam(o.ctx, { name: "Support" });
    await expect(createTeam(o.ctx, { name: "sales" })).rejects.toThrow(ConflictError);
    await expect(createTeam(o.ctx, { name: "SALES" })).rejects.toThrow(/team_name_taken/);
    await expect(renameTeam(o.ctx, { teamId: b.teamId, name: "sAles" })).rejects.toThrow(/team_name_taken/);
    await renameTeam(o.ctx, { teamId: a.teamId, name: "SALES" });
    const other = await org();
    await expect(createTeam(other.ctx, { name: "Sales" })).resolves.toBeDefined();
  });

  it("setTeamMembers requires active members and shows in listMembers", async () => {
    const o = await org();
    const u = await newUser();
    const { token } = await inviteMember(o.ctx, { email: u.email, roleId: o.memberRole });
    await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token });
    const outsider = await newUser();
    const { teamId } = await createTeam(o.ctx, { name: "Ops" });

    await expect(setTeamMembers(o.ctx, { teamId, userIds: [u.id, outsider.id] })).rejects.toThrow(ValidationError);
    await setTeamMembers(o.ctx, { teamId, userIds: [u.id, o.ownerId, u.id] });
    const rows = await withTenant(o.tenantId, (tx) => tx.select().from(teamMembers).where(eq(teamMembers.teamId, teamId)));
    expect(rows.map((r) => r.userId).sort()).toEqual([u.id, o.ownerId].sort());
    expect((await listMembers(o.ctx, undefined)).find((m) => m.userId === u.id)!.teams).toEqual(["Ops"]);

    await setTeamMembers(o.ctx, { teamId, userIds: [o.ownerId] });
    expect((await listMembers(o.ctx, undefined)).find((m) => m.userId === u.id)!.teams).toEqual([]);
    expect((await audits(o.tenantId)).map((a) => a.action)).toContain("team.members_set");
  });

  it("setTeamMembers racing a removal of the same member never leaves the removed user in a team", async () => {
    const o = await org();
    const u = await newUser();
    const { token } = await inviteMember(o.ctx, { email: u.email, roleId: o.memberRole });
    await acceptInvitation(ctxOf(u.id, o.tenantId, []), { token });
    const { teamId } = await createTeam(o.ctx, { name: "Race" });
    await setTeamMembers(o.ctx, { teamId, userIds: [o.ownerId] });
    // Hold the team's current rows: setTeamMembers passes its active check, then waits to rewrite the team;
    // removeMember runs meanwhile. Without the membership lock, the removed user is then added back.
    const blocker = await owner.connect();
    let results: PromiseSettledResult<void>[];
    try {
      await blocker.query("begin");
      await blocker.query("select set_config('app.tenant_id', $1, true)", [o.tenantId]);
      await blocker.query("select id from team_members where team_id = $1 for update", [teamId]);
      const set = setTeamMembers(o.ctx, { teamId, userIds: [o.ownerId, u.id] });
      await new Promise((r) => setTimeout(r, 300));
      const remove = removeMember(o.ctx, { userId: u.id, reassignToUserId: o.ownerId });
      await new Promise((r) => setTimeout(r, 300));
      await blocker.query("commit");
      results = await Promise.allSettled([set, remove]);
    } finally {
      blocker.release();
    }
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    const rows = await withTenant(o.tenantId, (tx) => tx.select().from(teamMembers).where(eq(teamMembers.userId, u.id)));
    expect(rows).toEqual([]);
  });

  it("listTeams returns only the current tenant's teams with member ids, and requires org.member.read", async () => {
    const a = await org();
    const b = await org();
    const { teamId } = await createTeam(a.ctx, { name: "Sales" });
    await setTeamMembers(a.ctx, { teamId, userIds: [a.ownerId] });
    expect(await listTeams(a.ctx, undefined)).toEqual([{ id: teamId, name: "Sales", userIds: [a.ownerId] }]);
    expect(await listTeams(b.ctx, undefined)).toEqual([]);
    await expect(listTeams(ctxOf(a.ownerId, a.tenantId, []), undefined)).rejects.toThrow(ForbiddenError);
  });

  it("teams from another tenant are not found", async () => {
    const o = await org();
    const other = await org();
    const { teamId } = await createTeam(other.ctx, { name: "X" });
    await expect(renameTeam(o.ctx, { teamId, name: "Y" })).rejects.toThrow(NotFoundError);
    await expect(setTeamMembers(o.ctx, { teamId, userIds: [] })).rejects.toThrow(NotFoundError);
  });

  it("member role (no org.team.manage) -> ForbiddenError", async () => {
    const o = await org();
    await expect(createTeam(ctxOf(o.ownerId, o.tenantId, defaultRoleGrants("member")), { name: "Z" })).rejects.toThrow(ForbiddenError);
  });

  it.each(["member", "viewer"] as const)(
    "%s cannot delete a team",
    async (key) => {
      const o = await org();
      const [role] = await withTenant(o.tenantId, (tx) =>
        tx.select().from(roles).where(eq(roles.key, key)),
      );
      const actor = await newUser();
      const { token } = await inviteMember(o.ctx, {
        email: actor.email,
        roleId: role!.id,
      });
      await acceptInvitation(ctxOf(actor.id, o.tenantId, []), { token });

      const { teamId } = await createTeam(o.ctx, { name: "Protected" });
      const actorCtx = ctxOf(
        actor.id,
        o.tenantId,
        defaultRoleGrants(key),
      );

      await expect(deleteTeam(actorCtx, { teamId })).rejects.toThrow(
        ForbiddenError,
      );

      const remaining = await withTenant(o.tenantId, (tx) =>
        tx.select().from(teams).where(eq(teams.id, teamId)),
      );
      expect(remaining).toHaveLength(1);
    },
  );

  it.each(["member", "viewer"] as const)(
    "%s cannot change team members",
    async (key) => {
      const o = await org();
      const [role] = await withTenant(o.tenantId, (tx) =>
        tx.select().from(roles).where(eq(roles.key, key)),
      );
      const actor = await newUser();
      const { token } = await inviteMember(o.ctx, {
        email: actor.email,
        roleId: role!.id,
      });
      await acceptInvitation(ctxOf(actor.id, o.tenantId, []), { token });

      const { teamId } = await createTeam(o.ctx, { name: "Protected" });
      const actorCtx = ctxOf(
        actor.id,
        o.tenantId,
        defaultRoleGrants(key),
      );

      await expect(
        setTeamMembers(actorCtx, {
          teamId,
          userIds: [o.ownerId],
        }),
      ).rejects.toThrow(ForbiddenError);

      const remaining = await withTenant(o.tenantId, (tx) =>
        tx.select().from(teamMembers).where(eq(teamMembers.teamId, teamId)),
      );
      expect(remaining).toEqual([]);
    },
  );

  it("concurrent creates with same name (case-insensitive): one wins, other team_name_taken", async () => {
    const o = await org();
    const r = await Promise.allSettled([createTeam(o.ctx, { name: "Ops" }), createTeam(o.ctx, { name: "ops" })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const bad = r.find((x): x is PromiseRejectedResult => x.status === "rejected")!;
    expect(bad.reason).toBeInstanceOf(ConflictError);
    expect(String(bad.reason.message)).toMatch(/team_name_taken/);
  });

  it("concurrent rename into the same name: one wins, other team_name_taken", async () => {
    const o = await org();
    const a = await createTeam(o.ctx, { name: "A1" });
    const b = await createTeam(o.ctx, { name: "B1" });
    const r = await Promise.allSettled([renameTeam(o.ctx, { teamId: a.teamId, name: "Same" }), renameTeam(o.ctx, { teamId: b.teamId, name: "SAME" })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const bad = r.find((x): x is PromiseRejectedResult => x.status === "rejected")!;
    expect(String(bad.reason.message)).toMatch(/team_name_taken/);
  });
});
