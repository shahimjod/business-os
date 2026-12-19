import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { en, t, type MessageKey } from "@orbit/core/i18n";
import { Avatar, AvatarFallback, EmptyState, focusRing } from "@orbit/ui";
import { CHECKLIST, getHomeData, initials } from "@/lib/home";
import { getRequestContext } from "@/lib/request-context";
import { trialDaysLeft } from "@/lib/trial";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

const activityKey = (action: string): MessageKey | null => {
  const key = `activity.${action}`;
  return key in en ? (key as MessageKey) : null;
};

export default async function HomePage() {
  const ctx = await getRequestContext();
  const { org, activity, done } = await getHomeData(ctx);
  const now = new Date();
  const daysLeft = org.status === "trial" ? trialDaysLeft(org.trialEndsAt, now) : null;
  const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
  const timeFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
  const doneCount = CHECKLIST.filter((c) => done[c.key]).length;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-xl font-semibold">{t("home.title")}</h1>
        {daysLeft !== null && (
          <p className="text-sm text-text-muted">
            {daysLeft > 0 ? t("home.trial.line", { date: dateFmt.format(org.trialEndsAt!), count: daysLeft }) : t("home.trial.ended")}
          </p>
        )}
      </div>

      <div className={activity ? "grid items-start gap-4 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" : "grid items-start gap-4 md:grid-cols-2"}>
        {activity && (
          <section aria-labelledby="activity-heading" className="rounded-(--radius-md) border border-border bg-surface-1">
            <h2 id="activity-heading" className="flex h-11 items-center px-4 text-sm font-medium">
              {t("home.activity")}
            </h2>
            {activity.length ? (
              <ol>
                {activity.map((a) => {
                  const actor = a.actorName ?? t("activity.someone");
                  const key = activityKey(a.action);
                  return (
                    <li key={a.id} className="flex h-11 items-center gap-3 border-t border-border px-4 text-sm">
                      <Avatar aria-hidden className="size-6 rounded-(--radius-sm)">
                        <AvatarFallback className="text-xs">{initials(actor)}</AvatarFallback>
                      </Avatar>
                      <span className="min-w-0 truncate">{key ? t(key, { actor }) : t("activity.unknown", { actor, action: a.action })}</span>
                      <time dateTime={a.createdAt.toISOString()} className="ml-auto shrink-0 text-xs text-text-muted tabular-nums">
                        {timeFmt.format(a.createdAt)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="border-t border-border">
                <EmptyState title={t("home.activity.empty")} description={t("home.activity.emptyBody")} />
              </div>
            )}
          </section>
        )}

        <section aria-labelledby="checklist-heading" className="rounded-(--radius-md) border border-border bg-surface-1">
          <div className="px-4 py-3">
            <div className="flex items-baseline">
              <h2 id="checklist-heading" className="text-sm font-medium">
                {t("home.checklist")}
              </h2>
              <span className="ml-auto text-sm text-text-muted tabular-nums">{t("home.checklist.progress", { done: doneCount, total: CHECKLIST.length })}</span>
            </div>
            <div
              role="progressbar"
              aria-label={t("home.checklist.progressLabel")}
              aria-valuemin={0}
              aria-valuemax={CHECKLIST.length}
              aria-valuenow={doneCount}
              className="mt-2.5 h-1 overflow-hidden rounded-full bg-surface-2"
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${(doneCount / CHECKLIST.length) * 100}%` }} />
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
                      <CheckCircle2 aria-hidden className="size-4 shrink-0 text-success" />
                      {label}
                      <span className="sr-only">({t("home.checklist.done")})</span>
                    </span>
                  ) : (
                    <Link href={c.href} className={`orbit-transition flex h-10 items-center gap-3 px-4 hover:bg-surface-2 ${focusRing}`}>
                      <Circle aria-hidden className="size-4 shrink-0 text-text-muted" />
                      {label}
                      <span className="sr-only">({t("home.checklist.todo")})</span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
