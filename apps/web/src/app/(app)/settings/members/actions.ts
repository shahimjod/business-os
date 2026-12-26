"use server";
import { t } from "@orbit/core/i18n";
import { changeMemberRole, inviteMember, listMyOrganizations, removeMember, revokeInvitation } from "@orbit/module-org/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { sendInviteEmail } from "@/lib/invite-mail";
import { sendMail } from "@/lib/mailer";
import { getRequestContext } from "@/lib/request-context";
import { inShownOrg } from "@/lib/shown-org";

/** Creates the invitation, then (after commit) emails the link. The token never reaches the client or logs. */
export async function inviteMemberAction(shownOrg: unknown, f: { email: string; roleId: string }): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => {
    const r = await runAction(() => inviteMember(ctx, { email: f.email, roleId: f.roleId }));
    if (!r.ok) return r;
    const { invitationId, email, token } = r.data;
    try {
      const org = (await listMyOrganizations(ctx, {})).find((o) => o.tenantId === ctx.tenantId)?.name ?? "";
      await sendInviteEmail(sendMail, { to: email, org, token });
    } catch (e) {
      console.error(`invite: email for invitation ${invitationId} failed: ${e instanceof Error ? e.message : String(e)}`);
      return { ok: false, toast: t("errors.inviteEmailFailed") };
    }
    return { ok: true, data: undefined };
  });
}

export async function revokeInvitationAction(invitationId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => revokeInvitation(ctx, { invitationId })));
}

export async function changeMemberRoleAction(userId: string, roleId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => changeMemberRole(ctx, { userId, roleId })));
}

/** User ids are the same in every organization, so the check is needed here too. */
export async function removeMemberAction(shownOrg: unknown, userId: string, reassignToUserId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => removeMember(ctx, { userId, reassignToUserId }))));
}
