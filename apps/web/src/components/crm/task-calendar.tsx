import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { focusRing } from "@orbit/ui";
import { monthGrid, weekDays } from "./calendar";
import { groupByDay, taskHref } from "./task-calendar-data";

type CalTask = { id: string; title: string; dueDate: string; completedAt: Date | null; subjectType: "company" | "person" | "deal"; subjectId: string; subjectName: string };

const MAX_PER_DAY = 3;
const WEEKDAYS = [
  ["Monday", "Mon"], ["Tuesday", "Tue"], ["Wednesday", "Wed"], ["Thursday", "Thu"], ["Friday", "Fri"], ["Saturday", "Sat"], ["Sunday", "Sun"],
] as const;
const dayFmt = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const monthFmt = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const rangeFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

/** "2026-12-21","2026-12-27" -> "Dec 21 – 27, 2026". */
export const weekRangeLabel = (from: string, to: string): string => rangeFmt.formatRange(Date.parse(from), Date.parse(to));
const link = `orbit-transition rounded-(--radius-sm) hover:underline ${focusRing}`;

function TaskLink({ task }: { task: CalTask }) {
  const done = task.completedAt !== null;
  return (
    <Link href={taskHref(task)} className={`${link} ${done ? "line-through text-text-muted" : ""}`} title={task.subjectName}>
      {task.title}
      {done && <span className="sr-only"> ({t("crm.task.done")})</span>}
    </Link>
  );
}

export function TaskCalendar(props: { view: "month" | "week"; month: string; day: string; today: string; items: CalTask[]; weekHref: (day: string) => string }) {
  const byDay = groupByDay(props.items);
  if (props.view === "week") {
    return (
      <div className="flex flex-col gap-3">
        {weekDays(props.day).map((d) => {
          const tasks = byDay.get(d) ?? [];
          return (
            <section key={d} aria-labelledby={`day-${d}`} className="rounded-(--radius-md) border border-border bg-surface-1 p-3">
              <h2 id={`day-${d}`} className="text-sm font-medium" aria-current={d === props.today ? "date" : undefined}>
                <time dateTime={d}>{dayFmt.format(Date.parse(d))}</time>
              </h2>
              {tasks.length ? (
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {tasks.map((x) => (
                    <li key={x.id}>
                      <TaskLink task={x} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-text-muted">{t("crm.calendar.noTasksDay")}</p>
              )}
            </section>
          );
        })}
      </div>
    );
  }
  const grid = monthGrid(props.month);
  const agendaDays = grid.flat().filter((d) => d.startsWith(props.month) && byDay.has(d));
  return (
    <>
      <table className="hidden w-full table-fixed border-collapse text-sm md:table">
        <caption className="sr-only">{t("crm.calendar.caption", { month: monthFmt.format(Date.parse(`${props.month}-01`)) })}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map(([full, short]) => (
              <th key={full} scope="col" abbr={full} className="border border-border bg-surface-2 p-1.5 text-left font-medium">
                {short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row) => (
            <tr key={row[0]}>
              {row.map((d) => {
                const tasks = byDay.get(d) ?? [];
                const inMonth = d.startsWith(props.month);
                return (
                  <td
                    key={d}
                    aria-current={d === props.today ? "date" : undefined}
                    className={`h-24 border border-border p-1.5 align-top ${inMonth ? "" : "bg-surface-2 text-text-muted"} ${d === props.today ? "ring-2 ring-inset ring-accent" : ""}`}
                  >
                    <time dateTime={d} className="text-xs tabular-nums">
                      {Number(d.slice(8))}
                    </time>
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {tasks.slice(0, MAX_PER_DAY).map((x) => (
                        <li key={x.id} className="truncate">
                          <TaskLink task={x} />
                        </li>
                      ))}
                    </ul>
                    {tasks.length > MAX_PER_DAY && (
                      <Link href={props.weekHref(d)} className={`${link} text-xs`}>
                        {t("crm.calendar.more", { count: tasks.length - MAX_PER_DAY })}
                        <span className="sr-only"> {dayFmt.format(Date.parse(d))}</span>
                      </Link>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-col gap-3 md:hidden">
        {agendaDays.length === 0 && <p className="text-sm text-text-muted">{t("crm.tasks.empty")}</p>}
        {agendaDays.map((d) => (
          <section key={d} aria-labelledby={`ag-${d}`} className="rounded-(--radius-md) border border-border bg-surface-1 p-3">
            <h2 id={`ag-${d}`} className="text-sm font-medium">
              <time dateTime={d}>{dayFmt.format(Date.parse(d))}</time>
            </h2>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {byDay.get(d)!.map((x) => (
                <li key={x.id}>
                  <TaskLink task={x} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

