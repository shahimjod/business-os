"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ConflictError, ForbiddenError, ValidationError } from "@orbit/core";
import { acceptInvitation, switchOrganization } from "@orbit/module-org/service";
import { auth } from "@/lib/auth";
import { getRequestContext } from "@/lib/request-context";

export type AcceptInviteState = { error: "invalid" | "already_member" } | null;

/** Accepts the invitation as the signed-in user, then makes the joined organization active. */
export async function acceptInviteAction(token: string): Promise<AcceptInviteState> {
  const ctx = await getRequestContext();
  try {
    const { tenantId } = await acceptInvitation(ctx, { token });
    const s = await auth.api.getSession({ headers: await headers() });
    if (s) await switchOrganization(ctx, { tenantId, sessionId: s.session.id });
  } catch (e) {
    if (e instanceof ConflictError) return { error: "already_member" };
    if (e instanceof ForbiddenError || e instanceof ValidationError) return { error: "invalid" };
    throw e;
  }
  redirect("/");
}
