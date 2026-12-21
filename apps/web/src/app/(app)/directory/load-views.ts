import { can, type RequestContext } from "@orbit/core";
import { listViews } from "@orbit/module-directory/views";
import { toSearchParams } from "@/components/directory/parse-view";
import type { MenuView } from "@/components/module/views-menu";

/** Saved views for a list page as menu entries; a failure (for example no read permission) shows no saved views. */
export async function loadMenuViews(ctx: RequestContext, module: "directory.company" | "directory.person", defaults: object): Promise<{ views: MenuView[]; canShare: boolean }> {
  const views = await listViews(ctx, { module }).catch(() => []);
  return {
    views: views.map((v) => ({ id: v.id, name: v.name, shared: v.shared, mine: v.mine, query: toSearchParams(v.query, defaults) })),
    canShare: !!can(ctx.grants, "views.view.share"),
  };
}
