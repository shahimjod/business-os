import type { RequestContext } from "@orbit/core";
import { listTasks } from "@orbit/module-crm/service";
import type { TaskView } from "@/components/crm/task-view";

export const PAGE_LIMIT = 50;

export async function loadTasksPage(ctx: RequestContext, view: TaskView, cursor?: string) {
  const page = await listTasks(ctx, { ...view, limit: PAGE_LIMIT, ...(cursor ? { cursor } : {}) });
  return { items: page.items, nextCursor: page.nextCursor, today: page.today };
}
