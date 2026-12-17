"use server";
import { t } from "@orbit/core/i18n";
import { changeMemberRole, inviteMember, listMyOrganizations, removeMember, revokeInvitation } from "@orbit/module-org/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { sendInviteEmail } from "@/lib/invite-mail";
import { sendMail } from "@/lib/mailer";
import { getRequestContext } from "@/lib/request-context";

const done = (r: ActionResult<unknown>): ActionResult => (r.ok ? { ok: true, data: undefined } : r);

/** Creates the invitation, then (after commit) emails the link. The token never reaches the client or logs. */
export async function inviteMemberAction(f: { email: string; roleId: string }): Promise<ActionResult> {
  const ctx = await getRequestContext();
  const r = await runAction(() => inviteMember(ctx, { email: f.email, roleId: f.roleId }));
  if (!r.ok) return r;
  const { invitationId, token } = r.data;
  try {
    const org = (await listMyOrganizations(ctx, {})).find((o) => o.tenantId === ctx.tenantId)?.name ?? "";
    await sendInviteEmail(sendMail, { to: String(f.email).trim().toLowerCase(), org, token });
  } catch (e) {
    console.error(`invite: email for invitation ${invitationId} failed: ${e instanceof Error ? e.message : String(e)}`);
    return { ok: false, toast: t("errors.inviteEmailFailed") };
  }
  return { ok: true, data: undefined };
}

export async function revokeInvitationAction(invitationId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => revokeInvitation(ctx, { invitationId })));
}

export async function changeMemberRoleAction(userId: string, roleId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => changeMemberRole(ctx, { userId, roleId })));
}

export async function removeMemberAction(userId: string, reassignToUserId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => removeMember(ctx, { userId, reassignToUserId })));
}
