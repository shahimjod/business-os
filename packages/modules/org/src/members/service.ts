// Owned by Task 9 lane. Re-exported from ../service.ts.
import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, eq, gt, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import type { ZodIssue, ZodType } from "zod";
import { activities, companies, deals, invitations, memberships, membershipRoles, people, roles, session, teamMembers, teams, user } from "@orbit/db";
import {
  ConflictError,
  defineMutation,
  defineQuery,
  emitEvent,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  withoutTenant,
  withTenant,
  writeAudit,
  type AppTx,
  type RequestContext,
} from "@orbit/core";
import {
  ORG_INVITATION_CONSUMED,
  ORG_INVITATION_REVOKED,
  ORG_MEMBER_INVITED,
  ORG_MEMBER_JOINED,
  ORG_MEMBER_REMOVED,
  ORG_MEMBER_ROLE_CHANGED,
  ORG_SESSION_SWITCHED,
  ORG_TEAM_CREATED,
  ORG_TEAM_DELETED,
  ORG_TEAM_MEMBERS_SET,
  ORG_TEAM_RENAMED,
  type OrgInvitationConsumed,
  type OrgInvitationRevoked,
  type OrgMemberInvited,
  type OrgMemberJoined,
  type OrgMemberRemoved,
  type OrgMemberRoleChanged,
  type OrgSessionSwitched,
  type OrgTeamChanged,
  type OrgTeamMembersSet,
} from "./events";
import {
  acceptInvitationInput,
  changeMemberRoleInput,
  createTeamInput,
  deleteTeamInput,
  inviteMemberInput,
  listInvitationsInput,
  listMembersInput,
  listMyOrganizationsInput,
  listRolesInput,
  listTeamsInput,
  removeMemberInput,
  renameTeamInput,
  revokeInvitationInput,
  setTeamMembersInput,
  switchOrganizationInput,
} from "./schemas";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Per-tenant invitation cap: at most INVITE_LIMIT invitations created per rolling INVITE_WINDOW_MS (anti mail-relay). */
export const INVITE_LIMIT = 50;
export const INVITE_WINDOW_MS = 60 * 60 * 1000;

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");
const invalidInvitation = (): ForbiddenError => new ForbiddenError("invitation_invalid");
const invalidField = (field: string, message: string): ValidationError =>
  new ValidationError([{ code: "custom", path: [field], message, input: undefined } as ZodIssue]);
const requireUser = (ctx: RequestContext): string => {
  if (!ctx.userId) throw new ForbiddenError("user_required");
  return ctx.userId;
};
function parse<T>(schema: ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new ValidationError(r.error.issues);
  return r.data;
}

async function activeMembership(tx: AppTx, userId: string | null): Promise<{ id: string } | undefined> {
  if (!userId) return undefined;
  const [m] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.status, "active")));
  return m;
}

/** RLS limits this to the current tenant; FKs alone would accept another tenant's role id. */
async function tenantRole(tx: AppTx, roleId: string): Promise<{ id: string; key: string }> {
  const [r] = await tx.select({ id: roles.id, key: roles.key }).from(roles).where(eq(roles.id, roleId));
  if (!r) throw new NotFoundError("role_not_found");
  return r;
}

/**
 * Active memberships holding the owner role. With `lock`, the owner memberships are locked first
 * (ordered, so concurrent callers queue instead of deadlocking) and the list is then re-read in a new
 * statement, which under READ COMMITTED sees whatever a concurrent demotion committed meanwhile.
 */
async function ownerMembershipIds(tx: AppTx, lock: false | { alsoUserIds: string[] }): Promise<string[]> {
  const isOwner = sql`m.status = 'active' and exists (
    select 1 from membership_roles mr join roles r on r.id = mr.role_id
    where mr.membership_id = m.id and r.key = 'owner')`;
  // One id-ordered statement locks the owners and the named members, so callers never lock in opposite orders.
  const also = lock ? sql.join(lock.alsoUserIds.map((u) => sql`${u}`), sql`, `) : sql``;
  if (lock) await tx.execute(sql`select m.id from memberships m where (${isOwner}) or m.user_id in (${also}) order by m.id for update`);
  const r = await tx.execute<{ id: string }>(sql`select m.id from memberships m where ${isOwner}`);
  return r.rows.map((x) => x.id);
}

/**
 * Revokes pending invitations for `email` (except `exceptId`), so no stale link can (re)admit the person.
 * Returns the revoked rows; the caller audits and emits one `org.member.invitation_revoked` per row.
 */
function revokePendingInvitations(tx: AppTx, email: string, exceptId?: string): Promise<{ id: string; email: string }[]> {
  return tx
    .update(invitations)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(invitations.email, email),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, sql`now()`),
        exceptId ? ne(invitations.id, exceptId) : undefined,
      ),
    )
    .returning({ id: invitations.id, email: invitations.email });
}

async function callerIsOwner(tx: AppTx, ctx: RequestContext, ownerIds: string[]): Promise<boolean> {
  const me = await activeMembership(tx, ctx.userId);
  return !!me && ownerIds.includes(me.id);
}

// ---------------------------------------------------------------- invitations

export const inviteMember = defineMutation({
  name: "org.member.invite",
  permission: "org.member.invite",
  input: inviteMemberInput,
  run: async ({ tx, ctx, input, audit, emit }) => {
    const invitedBy = requireUser(ctx);
    const role = await tenantRole(tx, input.roleId);
    if (role.key === "owner" && !(await callerIsOwner(tx, ctx, await ownerMembershipIds(tx, false)))) {
      throw new ForbiddenError("owner_only");
    }
    const existing = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(user.email, input.email), eq(memberships.status, "active")));
    if (existing.length) throw new ConflictError("already_member");

    // Serialize this tenant's invites so concurrent calls cannot both pass the cap.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('org.invite:' || ${ctx.tenantId}))`);
    const [recent] = await tx
      .select({ n: count() })
      .from(invitations)
      .where(gte(invitations.createdAt, new Date(Date.now() - INVITE_WINDOW_MS)));
    if ((recent?.n ?? 0) >= INVITE_LIMIT) throw new ConflictError("invite_rate_limited");

    // At most one live link per email: a re-invite revokes the previous pending one.
    for (const r of await revokePendingInvitations(tx, input.email)) {
      audit({ action: "invitation.revoked", entityType: "invitation", entityId: r.id, after: { reason: "reinvited" } });
      const ev: OrgInvitationRevoked = { invitationId: r.id, email: r.email };
      emit(ORG_INVITATION_REVOKED, ev);
    }

    // Only the hash is stored; the raw token goes back to the caller once, for the emailed link.
    const token = randomBytes(32).toString("base64url");
    const [inv] = await tx
      .insert(invitations)
      .values({
        tenantId: ctx.tenantId,
        email: input.email,
        roleId: role.id,
        tokenHash: sha256(token),
        invitedBy,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      })
      .returning({ id: invitations.id, email: invitations.email, roleId: invitations.roleId, expiresAt: invitations.expiresAt });
    audit({ action: "member.invited", entityType: "invitation", entityId: inv!.id, after: inv });
    const event: OrgMemberInvited = {
      invitationId: inv!.id,
      email: inv!.email,
      roleId: inv!.roleId,
      invitedBy,
      expiresAt: inv!.expiresAt.toISOString(),
    };
    emit(ORG_MEMBER_INVITED, event);
    return { invitationId: inv!.id, email: inv!.email, token };
  },
});

type InvitationLookup = {
  id: string;
  tenant_id: string;
  email: string;
  role_id: string;
  expires_at: Date | string;
  accepted_at: Date | string | null;
  revoked_at: Date | string | null;
};

/** Cross-tenant lookup by exact hash through the SECURITY DEFINER function (no owner credentials). Only an open invitation. */
async function openInvitation(token: string): Promise<InvitationLookup | undefined> {
  const inv = await withoutTenant((tx) =>
    tx.execute<InvitationLookup>(sql`select * from invitation_by_token_hash(${sha256(token)})`),
  ).then((r) => r.rows[0]);
  return !inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at).getTime() <= Date.now() ? undefined : inv;
}

/** Signup asks this before it skips the own organization. False for every reason alike: a caller learns nothing more. */
export async function isInvited(raw: { token: unknown; email: string }): Promise<boolean> {
  const input = acceptInvitationInput.safeParse({ token: raw.token });
  const inv = input.success ? await openInvitation(input.data.token) : undefined;
  return !!inv && inv.email === raw.email;
}

/**
 * Not a defineMutation: the caller is not yet a member of the invitation's tenant, so there are no grants
 * to check. The token is the authorization, bound to the session user's verified email.
 */
export async function acceptInvitation(ctx: RequestContext, raw: unknown): Promise<{ tenantId: string }> {
  const { token } = parse(acceptInvitationInput, raw);
  const userId = ctx.userId;
  if (!userId) throw invalidInvitation();

  const inv = await openInvitation(token);
  if (!inv) throw invalidInvitation();

  // The email comes from the user row, never from input.
  const [me] = await withoutTenant((tx) => tx.select({ email: user.email }).from(user).where(eq(user.id, userId)));
  if (!me || me.email !== inv.email) throw invalidInvitation();

  const tctx: RequestContext = { ...ctx, tenantId: inv.tenant_id };
  const outcome = await withTenant(inv.tenant_id, async (tx) => {
    // Single use: only one transaction can flip accepted_at; a concurrent one re-checks and gets 0 rows.
    const claimed = await tx
      .update(invitations)
      .set({ acceptedAt: sql`now()` })
      .where(
        and(
          eq(invitations.id, inv.id),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gt(invitations.expiresAt, sql`now()`),
        ),
      )
      .returning({ id: invitations.id });
    if (!claimed.length) throw invalidInvitation();
    for (const r of await revokePendingInvitations(tx, inv.email, inv.id)) {
      const ev: OrgInvitationRevoked = { invitationId: r.id, email: r.email };
      await writeAudit(tx, tctx, { action: "invitation.revoked", entityType: "invitation", entityId: r.id, after: { reason: "sibling_accepted", acceptedInvitationId: inv.id } });
      await emitEvent(tx, tctx, ORG_INVITATION_REVOKED, ev);
    }

    const [existing] = await tx
      .select({ id: memberships.id, status: memberships.status })
      .from(memberships)
      .where(eq(memberships.userId, userId));
    if (existing?.status === "active") {
      // Commit the consumed invitation, then report the conflict.
      const ev: OrgInvitationConsumed = { invitationId: inv.id, userId, reason: "already_member" };
      await writeAudit(tx, tctx, { action: "invitation.consumed", entityType: "invitation", entityId: inv.id, after: ev });
      await emitEvent(tx, tctx, ORG_INVITATION_CONSUMED, ev);
      return "already_member" as const;
    }

    let membershipId: string;
    if (existing) {
      // Previously removed: reactivate the same row (unique tenant+user) with only the invited role.
      await tx.update(memberships).set({ status: "active" }).where(eq(memberships.id, existing.id));
      await tx.delete(membershipRoles).where(eq(membershipRoles.membershipId, existing.id));
      membershipId = existing.id;
    } else {
      const [m] = await tx.insert(memberships).values({ tenantId: inv.tenant_id, userId }).returning({ id: memberships.id });
      membershipId = m!.id;
    }
    await tx.insert(membershipRoles).values({ tenantId: inv.tenant_id, membershipId, roleId: inv.role_id });

    const event: OrgMemberJoined = { tenantId: inv.tenant_id, userId, membershipId, roleId: inv.role_id, invitationId: inv.id };
    await writeAudit(tx, tctx, { action: "member.joined", entityType: "membership", entityId: membershipId, after: event });
    await emitEvent(tx, tctx, ORG_MEMBER_JOINED, event);
    return "joined" as const;
  });
  if (outcome === "already_member") throw new ConflictError("already_member");
  return { tenantId: inv.tenant_id };
}

export const revokeInvitation = defineMutation({
  name: "org.member.revokeInvitation",
  permission: "org.member.invite",
  input: revokeInvitationInput,
  run: async ({ tx, input, audit, emit }) => {
    const [inv] = await tx
      .update(invitations)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(invitations.id, input.invitationId), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .returning({ id: invitations.id, email: invitations.email, revokedAt: invitations.revokedAt });
    if (!inv) throw new NotFoundError("invitation_not_found");
    audit({ action: "invitation.revoked", entityType: "invitation", entityId: inv.id, after: inv });
    const event: OrgInvitationRevoked = { invitationId: inv.id, email: inv.email };
    emit(ORG_INVITATION_REVOKED, event);
  },
});

/** Pending only: not accepted, not revoked, not expired. */
export const listInvitations = defineQuery({
  name: "org.member.listInvitations",
  permission: "org.member.invite",
  input: listInvitationsInput,
  run: ({ tx }) =>
    tx
      .select({
        id: invitations.id,
        email: invitations.email,
        roleId: invitations.roleId,
        invitedBy: invitations.invitedBy,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .where(and(isNull(invitations.acceptedAt), isNull(invitations.revokedAt), gt(invitations.expiresAt, sql`now()`)))
      .orderBy(asc(invitations.createdAt)),
});

// ---------------------------------------------------------------- members

export type MemberRow = { userId: string; name: string; email: string; roles: string[]; roleIds: string[]; teams: string[] };

export const listMembers = defineQuery({
  name: "org.member.list",
  permission: "org.member.read",
  input: listMembersInput,
  run: async ({ tx }): Promise<MemberRow[]> => {
    // RLS limits memberships to this tenant, so the global user table is joined only for its members.
    const ms = await tx
      .select({ id: memberships.id, userId: memberships.userId, name: user.name, email: user.email })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(eq(memberships.status, "active"))
      .orderBy(asc(memberships.createdAt), asc(memberships.id));
    const rs = await tx
      .select({ membershipId: membershipRoles.membershipId, id: roles.id, name: roles.name })
      .from(membershipRoles)
      .innerJoin(roles, eq(roles.id, membershipRoles.roleId))
      .orderBy(asc(roles.name));
    const ts = await tx
      .select({ userId: teamMembers.userId, name: teams.name })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .orderBy(asc(teams.name));
    return ms.map((m) => ({
      userId: m.userId,
      name: m.name,
      email: m.email,
      roles: rs.filter((r) => r.membershipId === m.id).map((r) => r.name),
      roleIds: rs.filter((r) => r.membershipId === m.id).map((r) => r.id),
      teams: ts.filter((t) => t.userId === m.userId).map((t) => t.name),
    }));
  },
});

export type RoleOption = { id: string; key: string; name: string };
const ROLE_ORDER = ["owner", "admin", "accountant", "member", "viewer", "custom"];

/** The tenant's roles, system roles first in rank order. */
export const listRoles = defineQuery({
  name: "org.role.list",
  permission: "org.member.read",
  input: listRolesInput,
  run: async ({ tx }): Promise<RoleOption[]> => {
    const rows = await tx.select({ id: roles.id, key: roles.key, name: roles.name }).from(roles).orderBy(asc(roles.name));
    return rows.sort((a, b) => ROLE_ORDER.indexOf(a.key) - ROLE_ORDER.indexOf(b.key));
  },
});

/** Single-role model: replaces the member's roles with `roleId`. */
export const changeMemberRole = defineMutation({
  name: "org.member.changeRole",
  permission: "org.member.update",
  input: changeMemberRoleInput,
  run: async ({ tx, ctx, input, audit, emit }) => {
    const role = await tenantRole(tx, input.roleId);
    // Lock first, then read: a concurrent removeMember cannot commit between the status check and the write.
    const ownerIds = await ownerMembershipIds(tx, { alsoUserIds: [input.userId] });
    const target = await activeMembership(tx, input.userId);
    if (!target) throw new NotFoundError("member_not_found");
    const targetIsOwner = ownerIds.includes(target.id);
    if ((targetIsOwner || role.key === "owner") && !(await callerIsOwner(tx, ctx, ownerIds))) throw new ForbiddenError("owner_only");
    if (targetIsOwner && role.key !== "owner" && ownerIds.length <= 1) throw new ConflictError("last_owner");

    const previous = await tx
      .delete(membershipRoles)
      .where(eq(membershipRoles.membershipId, target.id))
      .returning({ roleId: membershipRoles.roleId });
    await tx.insert(membershipRoles).values({ tenantId: ctx.tenantId, membershipId: target.id, roleId: role.id });

    const event: OrgMemberRoleChanged = {
      userId: input.userId,
      membershipId: target.id,
      roleId: role.id,
      previousRoleIds: previous.map((p) => p.roleId),
    };
    audit({
      action: "member.role_changed",
      entityType: "membership",
      entityId: target.id,
      before: { roleIds: event.previousRoleIds },
      after: { roleIds: [role.id] },
    });
    emit(ORG_MEMBER_ROLE_CHANGED, event);
  },
});

export const removeMember = defineMutation({
  name: "org.member.remove",
  permission: "org.member.remove",
  input: removeMemberInput,
  run: async ({ tx, ctx, input, audit, auditMany, emit }) => {
    if (input.reassignToUserId === input.userId) throw invalidField("reassignToUserId", "must differ from the removed member");
    // Also lock the reassign target, then check it: removeMember(A to B) and removeMember(B to A) cannot both pass.
    const ownerIds = await ownerMembershipIds(tx, { alsoUserIds: [input.userId, input.reassignToUserId] });
    const target = await activeMembership(tx, input.userId);
    if (!target) throw new NotFoundError("member_not_found");
    if (!(await activeMembership(tx, input.reassignToUserId))) throw invalidField("reassignToUserId", "must be an active member");
    if (ownerIds.includes(target.id)) {
      if (!(await callerIsOwner(tx, ctx, ownerIds))) throw new ForbiddenError("owner_only");
      if (ownerIds.length <= 1) throw new ConflictError("last_owner");
    }

    await tx.update(memberships).set({ status: "removed" }).where(eq(memberships.id, target.id));
    // A removed member keeps no roles and no team links (team links widen others' "team" scope).
    await tx.delete(membershipRoles).where(eq(membershipRoles.membershipId, target.id));
    await tx.delete(teamMembers).where(eq(teamMembers.userId, input.userId));
    // Removal must be durable: no pending invitation may re-admit the removed user.
    const [removed] = await tx.select({ email: user.email }).from(user).where(eq(user.id, input.userId));
    for (const r of removed ? await revokePendingInvitations(tx, removed.email) : []) {
      audit({ action: "invitation.revoked", entityType: "invitation", entityId: r.id, after: { reason: "member_removed" } });
      const ev: OrgInvitationRevoked = { invitationId: r.id, email: r.email };
      emit(ORG_INVITATION_REVOKED, ev);
    }

    // Spec "Record scope": a removed member's records (archived included) move to the chosen member. RLS keeps it to this tenant.
    // Same action as the modules' own owner change, so record timelines already label it.
    const reassign = async (t: typeof companies | typeof people | typeof deals, kind: "company" | "person" | "deal"): Promise<number> => {
      const rows = await tx
        .update(t)
        .set({ ownerId: input.reassignToUserId, updatedAt: sql`now()` })
        .where(eq(t.ownerId, input.userId))
        .returning({ id: t.id });
      auditMany(rows.map((r) => ({ action: `${kind}.owner_changed`, entityType: kind, entityId: r.id, before: { ownerId: input.userId }, after: { ownerId: input.reassignToUserId } })));
      return rows.length;
    };
    const records = { companies: await reassign(companies, "company"), people: await reassign(people, "person"), deals: await reassign(deals, "deal") };
    // Notes and tasks (kernel activities, archived included), after the subjects: lock order companies, people, deals, activities.
    // Audit action and entity type follow each row's kind.
    const acts = await tx
      .update(activities)
      .set({ ownerId: input.reassignToUserId, updatedAt: sql`now()` })
      .where(eq(activities.ownerId, input.userId))
      .returning({ id: activities.id, kind: activities.kind });
    auditMany(acts.map((r) => ({ action: `${r.kind}.owner_changed`, entityType: r.kind, entityId: r.id, before: { ownerId: input.userId }, after: { ownerId: input.reassignToUserId } })));
    const reassigned = { ...records, activities: acts.length };
    audit({ action: "member.records_reassigned", entityType: "membership", entityId: target.id, after: { toUserId: input.reassignToUserId, ...reassigned } });

    const event: OrgMemberRemoved = { userId: input.userId, membershipId: target.id, reassignToUserId: input.reassignToUserId, reassigned };
    audit({ action: "member.removed", entityType: "membership", entityId: target.id, before: { status: "active" }, after: { status: "removed", reassignToUserId: input.reassignToUserId } });
    emit(ORG_MEMBER_REMOVED, event);
  },
});

// ---------------------------------------------------------------- teams

// Backstop for the check-then-write race: the unique index (migration 0009) rejects the loser.
const teamNameRace = async <T>(p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    const c = (e as { cause?: { code?: string; constraint?: string } }).cause;
    if (c?.code === "23505" && c.constraint === "teams_tenant_name_uq") throw new ConflictError("team_name_taken");
    throw e;
  }
};

async function assertTeamNameFree(tx: AppTx, name: string, exceptId?: string): Promise<void> {
  const taken = await tx
    .select({ id: teams.id })
    .from(teams)
    .where(and(sql`lower(${teams.name}) = lower(${name})`, exceptId ? ne(teams.id, exceptId) : undefined));
  if (taken.length) throw new ConflictError("team_name_taken");
}

async function tenantTeam(tx: AppTx, teamId: string): Promise<{ id: string; name: string }> {
  const [t] = await tx.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.id, teamId));
  if (!t) throw new NotFoundError("team_not_found");
  return t;
}

export const createTeam = defineMutation({
  name: "org.team.create",
  permission: "org.team.manage",
  input: createTeamInput,
  run: async ({ tx, ctx, input, audit, emit }) => {
    await assertTeamNameFree(tx, input.name);
    const [t] = await teamNameRace(tx.insert(teams).values({ tenantId: ctx.tenantId, name: input.name }).returning({ id: teams.id, name: teams.name }));
    audit({ action: "team.created", entityType: "team", entityId: t!.id, after: t });
    const event: OrgTeamChanged = { teamId: t!.id, name: t!.name };
    emit(ORG_TEAM_CREATED, event);
    return { teamId: t!.id };
  },
});

export const renameTeam = defineMutation({
  name: "org.team.rename",
  permission: "org.team.manage",
  input: renameTeamInput,
  run: async ({ tx, input, audit, emit }) => {
    const before = await tenantTeam(tx, input.teamId);
    await assertTeamNameFree(tx, input.name, before.id);
    await teamNameRace(tx.update(teams).set({ name: input.name }).where(eq(teams.id, before.id)));
    audit({ action: "team.renamed", entityType: "team", entityId: before.id, before, after: { id: before.id, name: input.name } });
    const event: OrgTeamChanged = { teamId: before.id, name: input.name };
    emit(ORG_TEAM_RENAMED, event);
  },
});

export const deleteTeam = defineMutation({
  name: "org.team.delete",
  permission: "org.team.manage",
  input: deleteTeamInput,
  run: async ({ tx, input, audit, emit }) => {
    const [t] = await tx.delete(teams).where(eq(teams.id, input.teamId)).returning({ id: teams.id, name: teams.name });
    if (!t) throw new NotFoundError("team_not_found");
    audit({ action: "team.deleted", entityType: "team", entityId: t.id, before: t });
    const event: OrgTeamChanged = { teamId: t.id, name: t.name };
    emit(ORG_TEAM_DELETED, event);
  },
});

/** Replaces the team's member list. Every user id must be an active member of this tenant. */
export const setTeamMembers = defineMutation({
  name: "org.team.setMembers",
  permission: "org.team.manage",
  input: setTeamMembersInput,
  run: async ({ tx, ctx, input, audit, emit }) => {
    const team = await tenantTeam(tx, input.teamId);
    const userIds = [...new Set(input.userIds)];
    if (userIds.length) {
      // Lock the members (id order) before the status check, so a concurrent removeMember waits for this write.
      await tx.select({ id: memberships.id }).from(memberships).where(inArray(memberships.userId, userIds)).orderBy(asc(memberships.id)).for("update");
      const active = await tx
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(inArray(memberships.userId, userIds), eq(memberships.status, "active")));
      if (active.length !== userIds.length) throw invalidField("userIds", "every user must be an active member");
    }
    const previous = await tx.delete(teamMembers).where(eq(teamMembers.teamId, team.id)).returning({ userId: teamMembers.userId });
    if (userIds.length) {
      await tx.insert(teamMembers).values(userIds.map((userId) => ({ tenantId: ctx.tenantId, teamId: team.id, userId })));
    }
    audit({
      action: "team.members_set",
      entityType: "team",
      entityId: team.id,
      before: { userIds: previous.map((p) => p.userId) },
      after: { userIds },
    });
    const event: OrgTeamMembersSet = { teamId: team.id, userIds };
    emit(ORG_TEAM_MEMBERS_SET, event);
  },
});

export type TeamRow = { id: string; name: string; userIds: string[] };

/** The tenant's teams with member user ids. */
export const listTeams = defineQuery({
  name: "org.team.list",
  permission: "org.member.read",
  input: listTeamsInput,
  run: async ({ tx }): Promise<TeamRow[]> => {
    const ts = await tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name));
    const ms = await tx.select({ teamId: teamMembers.teamId, userId: teamMembers.userId }).from(teamMembers);
    return ts.map((t) => ({ ...t, userIds: ms.filter((m) => m.teamId === t.id).map((m) => m.userId) }));
  },
});

// ---------------------------------------------------------------- organization switching

export type MyOrganization = { tenantId: string; name: string; roles: string[] };

/** All active memberships of the session user, across tenants, via the user_memberships definer function. */
export async function listMyOrganizations(ctx: RequestContext, raw: unknown): Promise<MyOrganization[]> {
  parse(listMyOrganizationsInput, raw);
  const userId = requireUser(ctx);
  const r = await withoutTenant((tx) =>
    tx.execute<{ tenant_id: string; tenant_name: string; role_keys: string[] }>(sql`select * from user_memberships(${userId})`),
  );
  return r.rows.map((m) => ({ tenantId: m.tenant_id, name: m.tenant_name, roles: m.role_keys }));
}

/** Points the caller's own, unexpired session at another tenant where they hold an active membership. */
export async function switchOrganization(ctx: RequestContext, raw: unknown): Promise<{ tenantId: string }> {
  const { tenantId, sessionId } = parse(switchOrganizationInput, raw);
  const userId = requireUser(ctx);
  const tctx: RequestContext = { ...ctx, tenantId };
  return withTenant(tenantId, async (tx) => {
    const m = await tx.execute(sql`select 1 from user_memberships(${userId}) where tenant_id = ${tenantId}`);
    if (!m.rows.length) throw new ForbiddenError("not_a_member");
    const updated = await tx
      .update(session)
      .set({ activeTenantId: tenantId, updatedAt: sql`now()` })
      .where(and(eq(session.id, sessionId), eq(session.userId, userId), gt(session.expiresAt, sql`now()`)))
      .returning({ id: session.id });
    if (!updated.length) throw new ForbiddenError("session_not_found");
    const event: OrgSessionSwitched = { userId, tenantId };
    await writeAudit(tx, tctx, { action: "session.switched", entityType: "tenant", entityId: tenantId, after: event });
    await emitEvent(tx, tctx, ORG_SESSION_SWITCHED, event);
    return { tenantId };
  });
}
