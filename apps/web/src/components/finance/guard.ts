import { forbidden } from "next/navigation";
import { can } from "@orbit/core";
import { guardPage } from "@/lib/settings-guard";

/** `guardPage` for Finance. Its records have no owner, so only a grant with scope "all" counts, as in the service. */
export async function guardFinance() {
  const { ctx } = await guardPage("finance.books.view");
  const canAll = (permission: string) => can(ctx.grants, permission) === "all";
  if (!canAll("finance.books.view")) forbidden();
  return { ctx, can: canAll };
}
