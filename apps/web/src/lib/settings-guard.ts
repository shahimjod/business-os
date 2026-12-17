import { can } from "@orbit/core";
import { getRequestContext } from "./request-context";

/**
 * Server-side page guard: the request context plus whether the user holds `permission`.
 * Pages render the 403 view when `allowed` is false; services enforce again on every call.
 */
export async function guardPage(permission: string) {
  const ctx = await getRequestContext();
  return { ctx, allowed: !!can(ctx.grants, permission), can: (p: string) => !!can(ctx.grants, p) };
}
