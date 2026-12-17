import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { en, t, type MessageKey } from "@orbit/core/i18n";
import { EmptyState } from "@orbit/ui";
import { CHECKLIST, getHomeData } from "@/lib/home";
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
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <h1 className="text-xl font-semibold">{t("home.welcome", { org: org.name })}</h1>

      {daysLeft !== null && (
        <section aria-label={t("home.trial.daysLeft", { count: daysLeft })} className="flex flex-wrap items-baseline gap-x-3 rounded-(--radius-md) border border-border bg-surface-1 px-4 py-3 text-sm">
          {daysLeft > 0 ? (
            <>
              <strong className="font-medium">{t("home.trial.daysLeft", { count: daysLeft })}</strong>
              <span className="text-text-muted">{t("home.trial.body", { date: dateFmt.format(org.trialEndsAt!) })}</span>
            </>
          ) : (
            <strong className="font-medium">{t("home.trial.ended")}</strong>
          )}
        </section>
      )}

      <div className={activity ? "grid gap-6 md:grid-cols-[2fr_1fr]" : "grid gap-6 md:grid-cols-[1fr_1fr]"}>
        {activity && (
        <section aria-labelledby="activity-heading" className="rounded-(--radius-md) border border-border bg-surface-1">
          <h2 id="activity-heading" className="border-b border-border px-4 py-3 text-sm font-medium">
            {t("home.activity")}
          </h2>
          {activity.length ? (
            <ol className="divide-y divide-border">
              {activity.map((a) => {
                const actor = a.actorName ?? t("activity.someone");
                const key = activityKey(a.action);
                return (
                  <li key={a.id} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
                    <span>{key ? t(key, { actor }) : t("activity.unknown", { actor, action: a.action })}</span>
                    <time dateTime={a.createdAt.toISOString()} className="shrink-0 text-xs text-text-muted tabular">
                      {timeFmt.format(a.createdAt)}
                    </time>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState title={t("home.activity.empty")} description={t("home.activity.emptyBody")} />
          )}
        </section>
        )}

        <section aria-labelledby="checklist-heading" className="self-start rounded-(--radius-md) border border-border bg-surface-1">
          <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
            <h2 id="checklist-heading" className="text-sm font-medium">
              {t("home.checklist")}
            </h2>
            <span className="text-xs text-text-muted">{t("home.checklist.progress", { done: doneCount, total: CHECKLIST.length })}</span>
          </div>
          <ul className="flex flex-col p-2">
            {CHECKLIST.map((c) => {
              const isDone = done[c.key];
              const Icon = isDone ? CheckCircle2 : Circle;
              return (
                <li key={c.key}>
                  <Link href={c.href} className="orbit-transition flex items-center gap-2 rounded-(--radius-sm) px-2 py-2 text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
                    <Icon aria-hidden className={isDone ? "size-4 text-success" : "size-4 text-text-muted"} />
                    <span className={isDone ? "text-text-muted line-through" : undefined}>{t(`home.checklist.${c.key}`)}</span>
                    <span className="sr-only">({isDone ? t("home.checklist.done") : t("home.checklist.todo")})</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
