// Owned by Task 9 lane. Re-exported from ../events.ts.
// Payloads never carry invitation tokens or token hashes.

export const ORG_MEMBER_INVITED = "org.member.invited";
export type OrgMemberInvited = { invitationId: string; email: string; roleId: string; invitedBy: string; expiresAt: string };

export const ORG_INVITATION_REVOKED = "org.member.invitation_revoked";
export type OrgInvitationRevoked = { invitationId: string; email: string };

/** An invitation was used by someone who was already an active member: consumed, nothing else changed. */
export const ORG_INVITATION_CONSUMED = "org.member.invitation_consumed";
export type OrgInvitationConsumed = { invitationId: string; userId: string; reason: "already_member" };

export const ORG_MEMBER_JOINED = "org.member.joined";
export type OrgMemberJoined = { tenantId: string; userId: string; membershipId: string; roleId: string; invitationId: string };

export const ORG_MEMBER_ROLE_CHANGED = "org.member.role_changed";
export type OrgMemberRoleChanged = { userId: string; membershipId: string; roleId: string; previousRoleIds: string[] };

/** removeMember already moved `userId`'s companies, people, deals and activities (notes, tasks) to `reassignToUserId` in its transaction (spec "Record scope"); counts in `reassigned`. */
export const ORG_MEMBER_REMOVED = "org.member.removed";
export type OrgMemberRemoved = {
  userId: string;
  membershipId: string;
  reassignToUserId: string;
  /** Records whose owner moved to reassignToUserId, per table. */
  reassigned: { companies: number; people: number; deals: number; activities: number };
};

export const ORG_TEAM_CREATED = "org.team.created";
export const ORG_TEAM_RENAMED = "org.team.renamed";
export const ORG_TEAM_DELETED = "org.team.deleted";
export const ORG_TEAM_MEMBERS_SET = "org.team.members_set";
export type OrgTeamChanged = { teamId: string; name: string };
export type OrgTeamMembersSet = { teamId: string; userIds: string[] };

export const ORG_SESSION_SWITCHED = "org.session.switched";
export type OrgSessionSwitched = { userId: string; tenantId: string };
