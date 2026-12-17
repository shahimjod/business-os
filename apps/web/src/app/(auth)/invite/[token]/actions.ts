"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { acceptInviteForSession } from "@/lib/invite";

export type AcceptInviteState = { error: "invalid" | "already_member" } | null;

/** Accepts the invitation as the signed-in user (no active organization required), then opens Home. */
export async function acceptInviteAction(token: string): Promise<AcceptInviteState> {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  const result = await acceptInviteForSession({ userId: s.user.id, sessionId: s.session.id }, token);
  if ("error" in result) return result;
  redirect("/");
}
