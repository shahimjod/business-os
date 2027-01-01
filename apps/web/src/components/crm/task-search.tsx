"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Input } from "@orbit/ui";
import { useListView } from "../directory/use-list-view";
import { weekDays } from "./calendar";

/** The search box of the task list and the calendar; `search` comes from useListView. */
export function TaskSearch({ search }: { search: ReturnType<typeof useListView>["search"] }) {
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        search.submit();
      }}
      className="w-64 max-w-full"
    >
      <Input type="search" maxLength={200} aria-label={t("crm.tasks.search")} placeholder={t("crm.tasks.search")} value={search.q} onChange={(e) => search.onType(e.target.value)} onBlur={search.submit} />
    </form>
  );
}

/** The calendar's address: a month view has `month`, a week view `day`. */
export type CalendarView = { view: "month" | "week"; owner: "me" | "team" | "any"; month?: string | undefined; day?: string | undefined; q?: string | undefined };
const shows = (v: CalendarView, date: string) => (v.view === "week" ? weekDays(v.day!).includes(date) : date.startsWith(v.month!));

/** Search and "Go to date" above the calendar. */
export function CalendarTools(props: { view: CalendarView }) {
  const router = useRouter();
  const { view, go, search } = useListView<CalendarView>(props.view, {}, (query, replace) => router[replace ? "replace" : "push"](`/crm/tasks/calendar?${query}`));
  const [date, setDate] = useState("");
  const shown = view.view === "week" ? view.day : view.month;
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    // Next, Today and the like left the chosen date: empty, the same date can be chosen again.
    setSeen(shown);
    if (date && !shows(view, date)) setDate("");
  }
  return (
    <div className="contents print:hidden">
      <TaskSearch search={search} />
      <label className="flex items-center gap-2 text-sm">
        {t("crm.tasks.goToDate")}
        {/* The bounds keep the whole month grid inside the years the calendar reads. */}
        <Input
          type="date"
          min="2000-02-01"
          max="2100-11-30"
          className="w-auto tabular-nums"
          value={date}
          onChange={(e) => {
            const value = e.target.value;
            setDate(value);
            // A year being typed is a valid date of another century: out of bounds, so nothing opens yet.
            if (value && e.target.validity.valid) go(view.view === "week" ? { ...view, day: value } : { ...view, month: value.slice(0, 7) }, true);
          }}
        />
      </label>
    </div>
  );
}
