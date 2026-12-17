"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { switchOrganization } from "@orbit/module-org/service";
import { auth } from "@/lib/auth";
import { getRequestContext } from "@/lib/request-context";

/** Points the current session at another organization the user belongs to (the service re-checks membership). */
export async function switchOrgAction(tenantId: string): Promise<void> {
  const ctx = await getRequestContext();
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) redirect("/login");
  await switchOrganization(ctx, { tenantId, sessionId: s.session.id });
  redirect("/");
}
