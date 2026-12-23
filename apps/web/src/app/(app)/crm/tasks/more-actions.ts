"use server";
import { ValidationError } from "@orbit/core";
import { parseMoreInput } from "@/components/crm/task-view";
import { getRequestContext } from "@/lib/request-context";
import { loadTasksPage } from "./load";

/** Next keyset page for the My tasks list. Input is untrusted: bad input or a rejected cursor gives an empty page. */
export async function loadMoreTasksAction(view: unknown, cursor: unknown) {
  const input = parseMoreInput(view, cursor);
  if (!input) return { items: [], nextCursor: null };
  const ctx = await getRequestContext();
  try {
    const { items, nextCursor } = await loadTasksPage(ctx, input.view, input.cursor);
    return { items, nextCursor };
  } catch (e) {
    if (e instanceof ValidationError) return { items: [], nextCursor: null };
    throw e;
  }
}
