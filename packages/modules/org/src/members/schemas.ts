// Owned by Task 9 lane. Re-exported from ../schemas.ts.
import { z } from "zod";

const userId = z.string().min(1).max(255);
const noInput = z.object({}).optional();

/** Same normalization as user emails (trim + lowercase), so the DB CHECK always holds. */
export const inviteMemberInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  roleId: z.uuid(),
});
export const acceptInvitationInput = z.object({ token: z.string().min(1).max(128) });
export const revokeInvitationInput = z.object({ invitationId: z.uuid() });
export const listMembersInput = noInput;
export const listInvitationsInput = noInput;
export const listRolesInput = noInput;
export const listTeamsInput = noInput;
export const changeMemberRoleInput = z.object({ userId, roleId: z.uuid() });
export const removeMemberInput = z.object({ userId, reassignToUserId: userId });

const teamName = z.string().trim().min(1).max(100);
export const createTeamInput = z.object({ name: teamName });
export const renameTeamInput = z.object({ teamId: z.uuid(), name: teamName });
export const deleteTeamInput = z.object({ teamId: z.uuid() });
export const setTeamMembersInput = z.object({ teamId: z.uuid(), userIds: z.array(userId).max(1000) });

export const listMyOrganizationsInput = noInput;
export const switchOrganizationInput = z.object({ tenantId: z.uuid(), sessionId: z.string().min(1).max(255) });

export type InviteMemberInput = z.input<typeof inviteMemberInput>;
export type AcceptInvitationInput = z.input<typeof acceptInvitationInput>;
export type ChangeMemberRoleInput = z.input<typeof changeMemberRoleInput>;
export type RemoveMemberInput = z.input<typeof removeMemberInput>;
export type SwitchOrganizationInput = z.input<typeof switchOrganizationInput>;
