"use server";
import { parseTaskView } from "@/components/crm/task-view";
import { getRequestContext } from "@/lib/request-context";
import { loadTasksPage } from "./load";

/** Next keyset page for the My tasks list. Input is untrusted: the view is re-parsed, the service validates the cursor. */
export async function loadMoreTasksAction(view: unknown, cursor: string) {
  const ctx = await getRequestContext();
  const { items, nextCursor } = await loadTasksPage(ctx, parseTaskView(view as Record<string, string>), cursor);
  return { items, nextCursor };
}
