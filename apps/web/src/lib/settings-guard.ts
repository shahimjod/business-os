import { forbidden } from "next/navigation";
import { can } from "@orbit/core";
import { getRequestContext } from "./request-context";

/**
 * Server-side page guard: the request context, or Next's 403 interrupt (settings/forbidden.tsx) when the user
 * lacks `permission`. Services enforce again on every call.
 */
export async function guardPage(permission: string) {
  const ctx = await getRequestContext();
  if (!can(ctx.grants, permission)) forbidden();
  return { ctx, can: (p: string) => !!can(ctx.grants, p) };
}
