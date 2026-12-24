import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { ForbiddenError } from "@orbit/core";
import { listTasks } from "@orbit/module-crm/service";
import { taskHref } from "@/components/crm/task-calendar-data";
import { Avatar, AvatarFallback, EmptyState, focusRing } from "@orbit/ui";
import { describeHomeActivity } from "@/components/module/record-activity";
import { getDealFigures } from "@orbit/module-crm/figures";
import { getDirectoryFigures } from "@orbit/module-directory/figures";
import { getMemberFigures } from "@orbit/module-org/member-figures";
import { initials } from "@orbit/core/contact";
import { CHECKLIST, formatDelta, getHomeData } from "@/lib/home";
import { getRequestContext } from "@/lib/request-context";
import { trialDaysLeft } from "@/lib/trial";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function HomePage() {
  const ctx = await getRequestContext();
  const [{ org, activity, done }, dir, members, deals, tasks] = await Promise.all([
    getHomeData(ctx),
    getDirectoryFigures(ctx),
    getMemberFigures(ctx),
    getDealFigures(ctx),
    listTasks(ctx, { owner: "me", status: "open", limit: 5 }).catch((e) => {
      if (e instanceof ForbiddenError) return null; // no crm.task.read: card hidden
      throw e;
    }),
  ]);
  const numFmt = new Intl.NumberFormat("en-GB");
  const figures = [
    { key: "companies", f: dir?.companies ?? null },
    { key: "people", f: dir?.people ?? null },
    { key: "members", f: members },
    { key: "openDeals", f: deals.openDeals },
  ] as const;
  const shown = figures.filter((x) => x.f !== null);
  const now = new Date();
  const daysLeft =
    org.status === "trial" ? trialDaysLeft(org.trialEndsAt, now) : null;
  const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
  const taskDateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
  const timeFmt = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const doneCount = CHECKLIST.filter((c) => done[c.key]).length;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-xl font-semibold">{t("home.title")}</h1>
        {daysLeft !== null && (
          <p className="text-sm text-text-muted">
            {daysLeft > 0
              ? t("home.trial.line", {
                  date: dateFmt.format(org.trialEndsAt!),
                  count: daysLeft,
                })
              : t("home.trial.ended")}
          </p>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        {shown.length > 0 && (
          <div
            role="group"
            aria-label={t("home.figures")}
            className="overflow-hidden rounded-lg border border-border bg-surface-1 lg:col-span-2"
          >
            <dl className="grid sm:grid-flow-col sm:auto-cols-fr">
              {shown.map(({ key, f }, i) => {
                const delta = formatDelta(f!.now, f!.weekAgo);
                return (
                  <div
                    key={key}
                    className={`px-4 py-3.5 text-sm ${i > 0 ? "border-t border-border sm:border-t-0 sm:border-l" : ""}`}
                  >
                    <dt className="text-text-muted">
                      {t(`home.figures.${key}`)}
                    </dt>
                    <dd className="mt-1 text-xl font-medium tabular-nums">
                      {numFmt.format(f!.now)}
                    </dd>
                    <dd className="mt-0.5 text-xs text-text-muted tabular-nums">
                      {t(delta.key, { n: numFmt.format(delta.n ?? 0) })}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        )}

        {tasks && (
          <section aria-labelledby="tasks-heading" className="rounded-(--radius-md) border border-border bg-surface-1 lg:col-span-2">
            <h2 id="tasks-heading" className="flex h-11 items-center px-4 text-sm font-medium">
              {t("home.tasks")}
            </h2>
            {tasks.items.length ? (
              <ul>
                {tasks.items.map((x) => (
                  <li key={x.id} className="flex min-h-11 flex-wrap items-center gap-x-3 border-t border-border px-4 py-2 text-sm">
                    <Link href={taskHref(x)} className={`orbit-transition min-w-0 truncate hover:underline ${focusRing}`}>
                      {x.title}
                    </Link>
                    <span className="min-w-0 truncate text-text-muted">{x.subjectName}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-2 text-xs tabular-nums">
                      {x.overdue && <span className="font-medium text-danger">{t("crm.task.overdue")}</span>}
                      <time dateTime={x.dueDate} className="text-text-muted">
                        {taskDateFmt.format(Date.parse(x.dueDate))}
                      </time>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-border px-4 py-3 text-sm text-text-muted">{t("home.tasks.empty")}</p>
            )}
            <Link href="/crm/tasks" className={`orbit-transition flex h-10 items-center border-t border-border px-4 text-sm hover:bg-surface-2 ${focusRing}`}>
              {t("home.tasks.viewAll")}
            </Link>
          </section>
        )}

        <section
          aria-labelledby="checklist-heading"
          className={`rounded-(--radius-md) border border-border bg-surface-1 ${activity ? "" : "lg:col-span-2"}`}
        >
          <div className="px-4 py-3">
            <div className="flex items-baseline">
              <h2 id="checklist-heading" className="text-sm font-medium">
                {t("home.checklist")}
              </h2>
              <span className="ml-auto text-sm text-text-muted tabular-nums">
                {t("home.checklist.progress", {
                  done: doneCount,
                  total: CHECKLIST.length,
                })}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={t("home.checklist.progressLabel")}
              aria-valuemin={0}
              aria-valuemax={CHECKLIST.length}
              aria-valuenow={doneCount}
              className="mt-2.5 h-1 overflow-hidden rounded-full bg-surface-2"
            >
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${(doneCount / CHECKLIST.length) * 100}%` }}
              />
            </div>
          </div>
          <ul>
            {CHECKLIST.map((c) => {
              const isDone = done[c.key];
              const label = t(`home.checklist.${c.key}`);
              return (
                <li key={c.key} className="border-t border-border text-sm">
                  {isDone ? (
                    <span className="flex h-10 items-center gap-3 px-4 text-text-muted">
                      <CheckCircle2
                        aria-hidden
                        className="size-4 shrink-0 text-success"
                      />
                      {label}
                      <span className="sr-only">
                        ({t("home.checklist.done")})
                      </span>
                    </span>
                  ) : (
                    <Link
                      href={c.href}
                      className={`orbit-transition flex h-10 items-center gap-3 px-4 hover:bg-surface-2 ${focusRing}`}
                    >
                      <Circle
                        aria-hidden
                        className="size-4 shrink-0 text-text-muted"
                      />
                      {label}
                      <span className="sr-only">
                        ({t("home.checklist.todo")})
                      </span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {activity && (
          <section
            aria-labelledby="activity-heading"
            className="rounded-(--radius-md) border border-border bg-surface-1"
          >
            <h2
              id="activity-heading"
              className="flex h-11 items-center px-4 text-sm font-medium"
            >
              {t("home.activity")}
            </h2>
            {activity.length ? (
              <ol>
                {activity.map((a) => {
                  const actor = a.actorName ?? t("activity.someone");
                  return (
                    <li
                      key={a.id}
                      className="flex h-11 items-center gap-3 border-t border-border px-4 text-sm"
                    >
                      <Avatar
                        aria-hidden
                        className="size-6 rounded-(--radius-sm)"
                      >
                        <AvatarFallback className="text-xs">
                          {initials(actor)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="min-w-0 truncate">
                        {describeHomeActivity(actor, a.action)}
                      </span>
                      <time
                        dateTime={a.createdAt.toISOString()}
                        className="ml-auto shrink-0 text-xs text-text-muted tabular-nums"
                      >
                        {timeFmt.format(a.createdAt)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="border-t border-border">
                <EmptyState
                  title={t("home.activity.empty")}
                  description={t("home.activity.emptyBody")}
                />
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
