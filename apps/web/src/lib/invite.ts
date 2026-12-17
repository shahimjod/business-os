import { ConflictError, ForbiddenError, ValidationError, type RequestContext } from "@orbit/core";
import { acceptInvitation, switchOrganization } from "@orbit/module-org/service";

export type AcceptInviteResult = { tenantId: string } | { error: "invalid" | "already_member" };

/**
 * Accepts an invitation for an authenticated session and makes the joined org active. Needs no active tenant:
 * a user removed from every org can still rejoin. The token is the authorization (bound to the user's email).
 */
export async function acceptInviteForSession(s: { userId: string; sessionId: string }, token: string): Promise<AcceptInviteResult> {
  const ctx: RequestContext = { userId: s.userId, tenantId: "", grants: [], teamUserIds: [], via: "ui" };
  let tenantId: string;
  try {
    ({ tenantId } = await acceptInvitation(ctx, { token }));
  } catch (e) {
    if (e instanceof ConflictError) return { error: "already_member" };
    if (e instanceof ForbiddenError || e instanceof ValidationError) return { error: "invalid" };
    throw e;
  }
  try {
    await switchOrganization(ctx, { tenantId, sessionId: s.sessionId });
  } catch (e) {
    // The join is committed; the user lands in their current org and can switch from the org switcher.
    console.error(`invite: joined tenant ${tenantId} but could not switch session`, e);
  }
  return { tenantId };
}
