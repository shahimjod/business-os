import Link from "next/link";
import { Plus } from "lucide-react";
import { NewTask, type NewTaskProps } from "@/app/(app)/crm/tasks/new-task";
import { t } from "@orbit/core/i18n";
import type { Task } from "@orbit/module-crm/service";
import { focusRing } from "@orbit/ui";
import { monthFmt, monthGrid, weekDays } from "./calendar";
import { groupByDay } from "./task-calendar-data";
import { TaskMenu } from "./task-menu";

const MAX_PER_DAY = 3;
const WEEKDAYS = [
  ["Monday", "Mon"], ["Tuesday", "Tue"], ["Wednesday", "Wed"], ["Thursday", "Thu"], ["Friday", "Fri"], ["Saturday", "Sat"], ["Sunday", "Sun"],
] as const;
const dayFmt = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const link = `orbit-transition rounded-(--radius-sm) hover:underline ${focusRing}`;

function TaskButton({ task, form }: { task: Task; form: NewTaskProps }) {
  const done = task.completedAt !== null;
  return (
    <TaskMenu task={task} members={form.members} canAssign={form.canAssign} today={form.dueDate} className={`${link} relative block print:block! max-w-full cursor-pointer truncate text-left ${done ? "text-text-muted line-through" : ""}`}>
      {task.title}
      {done && <span className="sr-only"> ({t("crm.task.done")})</span>}
    </TaskMenu>
  );
}

const dayName = (d: string) => dayFmt.format(Date.parse(d));

/** "+" beside a day heading: a new task due that day. */
const AddOnDay = ({ day, form }: { day: string; form: NewTaskProps }) => (
  <NewTask {...form} dueDate={day} trigger={{ "aria-label": t("crm.tasks.newOn", { day: dayName(day) }), className: `orbit-transition ml-auto flex size-11 items-center justify-center rounded-(--radius-sm) text-text-muted hover:bg-surface-2 hover:text-text md:size-7 ${focusRing}`, children: <Plus aria-hidden className="size-4" /> }} />
);

export function TaskCalendar(props: { view: "month" | "week"; month: string; day: string; items: Task[]; today: string; form: NewTaskProps; weekHref: (day: string) => string }) {
  const { form, today } = props;
  const byDay = groupByDay(props.items);
  if (props.view === "week") {
    return (
      <div className="flex flex-col gap-3">
        {weekDays(props.day).map((d) => {
          const tasks = byDay.get(d) ?? [];
          return (
            <section key={d} aria-labelledby={`day-${d}`} className="rounded-(--radius-md) border border-border bg-surface-1 p-3">
              <div className="flex min-h-7 items-center">
                <h2 id={`day-${d}`} className="text-sm font-medium" aria-current={d === today ? "date" : undefined}>
                  <time dateTime={d}>{dayName(d)}</time>
                </h2>
                {form.canCreate && <AddOnDay day={d} form={form} />}
              </div>
              {tasks.length ? (
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {tasks.map((x) => (
                    <li key={x.id}>
                      <TaskButton task={x} form={form} />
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
      {/* Paper narrower than 768 px gets the day list: a cell of the grid cuts a full day short. */}
      <table className="hidden w-full table-fixed border-collapse text-sm sm:table max-md:print:hidden">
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
                    aria-current={d === today ? "date" : undefined}
                    className={`group relative h-24 border border-border p-1.5 align-top ${inMonth ? "" : "bg-surface-2 text-text-muted"} ${d === today ? "ring-2 ring-inset ring-accent" : ""}`}
                  >
                    {/* The whole free part of the day is the button; tasks lie above it. */}
                    <NewTask {...form} dueDate={d} trigger={{ "aria-label": t("crm.tasks.newOn", { day: dayName(d) }), className: `orbit-transition absolute inset-0 flex cursor-pointer items-start justify-end p-1.5 text-text-muted hover:bg-surface-2 ${focusRing} focus-visible:-outline-offset-2`, children: <Plus aria-hidden className="size-4 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100" /> }} />
                    <time dateTime={d} className="pointer-events-none relative text-xs tabular-nums">
                      {Number(d.slice(8))}
                    </time>
                    <ul className="pointer-events-none relative mt-1 flex flex-col gap-0.5 *:pointer-events-auto">
                      {tasks.slice(0, MAX_PER_DAY).map((x) => (
                        <li key={x.id} className="max-w-full self-start">
                          <TaskButton task={x} form={form} />
                        </li>
                      ))}
                    </ul>
                    {tasks.length > MAX_PER_DAY && (
                      <Link href={props.weekHref(d)} className={`${link} relative text-xs`}>
                        {t("crm.calendar.more", { count: tasks.length - MAX_PER_DAY })}
                        <span className="sr-only"> {dayName(d)}</span>
                      </Link>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-col gap-3 sm:hidden max-md:print:flex!">
        {agendaDays.length === 0 && <p className="text-sm text-text-muted">{t("crm.tasks.empty")}</p>}
        {agendaDays.map((d) => (
          <section key={d} aria-labelledby={`ag-${d}`} className="rounded-(--radius-md) border border-border bg-surface-1 p-3">
            <div className="flex items-center">
              <h2 id={`ag-${d}`} className="text-sm font-medium">
                <time dateTime={d}>{dayName(d)}</time>
              </h2>
              {form.canCreate && <AddOnDay day={d} form={form} />}
            </div>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {byDay.get(d)!.map((x) => (
                <li key={x.id}>
                  <TaskButton task={x} form={form} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

