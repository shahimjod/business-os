import { can as scopeOf } from "@orbit/core";
import { parseTaskView } from "@/components/crm/task-view";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";
import { loadTasksPage } from "./load";
import { TasksView } from "./tasks-view";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can } = await guardPage("crm.task.read");
  const sp = await searchParams;
  const view = parseTaskView(sp);
  const [page, members] = await Promise.all([
    loadTasksPage(ctx, view),
    loadMemberOptions(ctx).catch(() => []), // no org.member.read: page renders with an empty owner list
  ]);
  const assign = scopeOf(ctx.grants, "crm.task.create");
  return (
    <TasksView
      view={view}
      items={page.items}
      nextCursor={page.nextCursor}
      today={page.today}
      members={members}
      canCreate={can("crm.task.create")}
      openNew={sp.new === "1"}
      canAssign={assign === "team" || assign === "all"}
      ownerChoices={scopeOf(ctx.grants, "crm.task.read") === "own" ? (["any", "me"] as const) : (["any", "me", "team"] as const)}
    />
  );
}
