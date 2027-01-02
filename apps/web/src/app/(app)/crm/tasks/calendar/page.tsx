import Link from "next/link";
import { can as scopeOf } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { focusRing } from "@orbit/ui";
import { getTaskCalendar } from "@orbit/module-crm/service";
import { addDays, gridRange, monthFmt, parseDay, parseMonth, shiftMonth, weekDays, weekRangeLabel } from "@/components/crm/calendar";
import { inBounds } from "@/components/crm/task-calendar-data";
import { TaskCalendar } from "@/components/crm/task-calendar";
import { CalendarTools } from "@/components/crm/task-search";
import { TaskTabs } from "@/components/crm/task-tabs";
import { parseTaskView, TASK_DEFAULTS, toTaskSearchParams } from "@/components/crm/task-view";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";
import { NewTask } from "../new-task";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

type Owner = "me" | "team" | "any";
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TasksCalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await guardPage("crm.task.read");
  const sp = await searchParams;
  const view = one(sp.view) === "week" ? "week" : "month";
  const { owner, q } = parseTaskView(sp);
  const choices: readonly Owner[] = scopeOf(ctx.grants, "crm.task.read") === "own" ? ["any", "me"] : ["any", "me", "team"];
  // `today` comes from the service (tenant time zone); a first read with the server clock only seeds the range for a missing param.
  const fallback = new Date().toISOString().slice(0, 10);
  // Fallback (missing, invalid or out-of-range param) starts from the server date, then reseeds to the tenant's today.
  let month = parseMonth(one(sp.month), fallback);
  let day = parseDay(one(sp.day), fallback);
  let monthFell = month !== one(sp.month);
  let dayFell = day !== one(sp.day);
  if (!inBounds(gridRange(month).from, gridRange(month).to)) [month, monthFell] = [fallback.slice(0, 7), true];
  if (!inBounds(weekDays(day)[0]!, weekDays(day)[6]!)) [day, dayFell] = [fallback, true];
  const range = view === "week" ? { from: weekDays(day)[0]!, to: weekDays(day)[6]! } : gridRange(month);
  let data = await getTaskCalendar(ctx, { ...range, owner, q });
  if (monthFell && view === "month" && month !== data.today.slice(0, 7)) {
    month = data.today.slice(0, 7);
    data = await getTaskCalendar(ctx, { ...gridRange(month), owner, q });
  }
  if (dayFell && view === "week" && day !== data.today) {
    day = data.today;
    data = await getTaskCalendar(ctx, { from: weekDays(day)[0]!, to: weekDays(day)[6]!, owner, q });
  }
  const href = (p: { view?: string; month?: string; day?: string; owner?: Owner }) => {
    const v = p.view ?? view;
    const query = new URLSearchParams({ view: v, owner: p.owner ?? owner });
    if (v === "week") query.set("day", p.day ?? day);
    else query.set("month", p.month ?? month);
    if (q) query.set("q", q);
    return `/crm/tasks/calendar?${query}`;
  };
  const list = toTaskSearchParams({ ...TASK_DEFAULTS, owner, q });
  const nav = `orbit-transition flex h-8 items-center rounded-(--radius-sm) border border-border-strong px-3 text-sm hover:bg-surface-2 aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium ${focusRing}`;
  const assign = scopeOf(ctx.grants, "crm.task.create");
  const form = {
    canCreate: !!assign,
    canAssign: assign === "team" || assign === "all",
    members: await loadMemberOptions(ctx).catch(() => []), // as on the list: no org.member.read, no assignee field
    userId: ctx.userId!,
    dueDate: data.today,
  };
  const title = view === "month" ? monthFmt.format(Date.parse(`${month}-01`)) : weekRangeLabel(weekDays(day)[0]!, weekDays(day)[6]!);
  const prev = view === "month" ? href({ month: shiftMonth(month, -1) }) : href({ day: addDays(day, -7) });
  const next = view === "month" ? href({ month: shiftMonth(month, 1) }) : href({ day: addDays(day, 7) });
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{t("crm.tasks")}</h1>
      <TaskTabs active="calendar" view={{ owner, q }} />
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label={t("crm.tasks.calendar")} className="flex flex-wrap items-center gap-2">
          <Link href={href({ view: "month", month: data.today.slice(0, 7) })} aria-current={view === "month" ? "page" : undefined} className={nav}>
            {t("crm.calendar.month")}
          </Link>
          <Link href={href({ view: "week", day: data.today })} aria-current={view === "week" ? "page" : undefined} className={nav}>
            {t("crm.calendar.week")}
          </Link>
          <Link href={prev} className={nav}>
            {t(view === "month" ? "crm.calendar.previousMonth" : "crm.calendar.previousWeek")}
          </Link>
          <Link href={href({ month: data.today.slice(0, 7), day: data.today })} className={nav}>
            {t("crm.calendar.today")}
          </Link>
          <Link href={next} className={nav}>
            {t(view === "month" ? "crm.calendar.nextMonth" : "crm.calendar.nextWeek")}
          </Link>
        </nav>
        <p className="text-sm font-medium" aria-live="polite">
          {title}
        </p>
        <nav aria-label={t("crm.tasks.filter.owner")} className="ml-auto flex gap-2">
          {choices.map((o) => (
            <Link key={o} href={href({ owner: o })} aria-current={o === owner ? "page" : undefined} className={nav}>
              {t(`crm.filter.owner.${o}`)}
            </Link>
          ))}
        </nav>
        <CalendarTools view={{ view, owner, ...(view === "week" ? { day } : { month }), q }} />
        <NewTask {...form} dueDate={view === "week" ? day : data.today} />
      </div>
      {data.truncated && (
        <p role="status" className="text-sm text-text-muted">
          {t("crm.calendar.truncated")}{" "}
          <Link href={list ? `/crm/tasks?${list}` : "/crm/tasks"} className="underline">
            {t("crm.tasks.list")}
          </Link>
        </p>
      )}
      <TaskCalendar view={view} month={month} day={day} today={data.today} form={form} items={data.items} weekHref={(d) => href({ view: "week", day: d })} />
    </div>
  );
}
