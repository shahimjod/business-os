import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Building2, ListTodo, Plus, UserPlus } from "lucide-react";
import { can, type RequestContext } from "@orbit/core";
import { t, type MessageKey } from "@orbit/core/i18n";
import { listTasks } from "@orbit/module-crm/service";
import { buttonVariants, cn, EmptyState, focusRing, Skeleton } from "@orbit/ui";
import { taskHref } from "@/components/crm/task-calendar-data";
import { ActivityList } from "@/components/home/activity-list";
import { HomeCharts } from "@/components/home/home-charts";
import { loadMemberOptions } from "@/lib/directory";
import { getActivity, getHomeDeals, getHomeOrg } from "@/lib/home";
import { getRequestContext } from "@/lib/request-context";
import { trialDaysLeft } from "@/lib/trial";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

const QUICK = [
  { permission: "crm.deal.create", href: "/crm/deals?new=1", label: "crm.deals.new", icon: Plus },
  { permission: "directory.company.create", href: "/directory/companies?new=1", label: "directory.newCompany", icon: Building2 },
  { permission: "directory.person.create", href: "/directory/people?new=1", label: "directory.newPerson", icon: UserPlus },
  { permission: "crm.task.create", href: "/crm/tasks?new=1", label: "crm.tasks.new", icon: ListTodo },
] as const satisfies readonly { permission: string; href: string; label: MessageKey; icon: unknown }[];

const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const dayFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function HomePage() {
  const ctx = await getRequestContext();
  const org = await getHomeOrg(ctx);
  const daysLeft = org.status === "trial" ? trialDaysLeft(org.trialEndsAt, new Date()) : null;
  const allowed = (permission: string) => !!can(ctx.grants, permission);
  const deals = allowed("crm.deal.read");
  const tasks = allowed("crm.task.read");
  const activity = allowed("org.audit.read");
  const mine = !allowed("org.audit.values"); // then the card shows only the own actions
  const quick = QUICK.filter((q) => allowed(q.permission));
  const lists = (
    <>
      {tasks && (
        <Panel id="tasks" title={t("home.tasks")} href="/crm/tasks" linkLabel={t("home.tasks.viewAll")}>
          <MyTasks ctx={ctx} />
        </Panel>
      )}
      {activity && (
        <Panel id="activity" title={t(mine ? "home.activity.mine" : "home.activity")} href="/activity" linkLabel={t("home.viewAll.activity")}>
          <Activity ctx={ctx} mine={mine} />
        </Panel>
      )}
    </>
  );
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <h1 className="text-xl font-semibold">{t("home.title")}</h1>
        {daysLeft !== null && (
          <p className="text-sm text-text-muted">
            {daysLeft > 0 ? t("home.trial.line", { date: dateFmt.format(org.trialEndsAt!), count: daysLeft }) : t("home.trial.ended")}
          </p>
        )}
        {quick.length > 0 && (
          <nav aria-label={t("home.quickActions")} className="grid w-full grid-cols-2 gap-2 lg:ml-auto lg:flex lg:w-auto">
            {quick.map((q, i) => (
              <Link key={q.href} href={q.href} className={cn(buttonVariants({ variant: i === 0 ? "primary" : "secondary" }), "h-11 gap-1.5 lg:h-8")}>
                <q.icon aria-hidden className="size-4" />
                {t(q.label)}
              </Link>
            ))}
          </nav>
        )}
      </div>
      {deals ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <Suspense
            fallback={
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
                  <Skeleton className="h-28" />
                  <Skeleton className="h-28" />
                </div>
                <Skeleton className="h-96" />
              </>
            }
          >
            <Deals ctx={ctx} baseCurrency={org.baseCurrency} />
          </Suspense>
          <div className="flex min-w-0 flex-col gap-4 lg:mt-11">{lists}</div>
        </div>
      ) : tasks || activity ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">{lists}</div>
      ) : (
        <EmptyState title={t("home.nothing")} description={t("home.nothingBody")} />
      )}
    </div>
  );
}

function Panel(props: { id: string; title: string; href: string; linkLabel: string; children: ReactNode }) {
  const heading = `${props.id}-heading`;
  return (
    <section aria-labelledby={heading} className="min-w-0 overflow-hidden rounded-(--radius-md) border border-border bg-surface-1">
      <div className="flex min-h-11 items-center justify-between gap-3 px-4">
        <h2 id={heading} className="text-sm font-semibold">
          {props.title}
        </h2>
        <Link href={props.href} aria-label={props.linkLabel} className={`flex h-11 items-center rounded-(--radius-sm) text-sm text-accent-text hover:underline ${focusRing}`}>
          {t("home.viewAll")}
        </Link>
      </div>
      <Suspense fallback={<Skeleton className="mx-4 mb-4 h-32" />}>{props.children}</Suspense>
    </section>
  );
}

async function Deals({ ctx, baseCurrency }: { ctx: RequestContext; baseCurrency: string }) {
  const data = await getHomeDeals(ctx, baseCurrency, await loadMemberOptions(ctx).catch(() => []));
  return <HomeCharts {...data} />;
}

async function MyTasks({ ctx }: { ctx: RequestContext }) {
  const { items, today } = await listTasks(ctx, { owner: "me", status: "open", limit: 5 });
  if (!items.length) {
    return (
      <div className="border-t border-border">
        <EmptyState title={t("home.tasks.empty")} />
      </div>
    );
  }
  return (
    <ul>
      {items.map((x, i) => (
        <li key={x.id} style={{ "--i": i } as React.CSSProperties} className="orbit-rise flex items-center gap-3 border-t border-border px-4 py-2 text-sm">
          <div className="min-w-0">
            <Link href={taskHref(x)} className={`block truncate rounded-(--radius-sm) hover:underline ${focusRing}`}>
              {x.title}
            </Link>
            <p className="truncate text-xs text-text-muted">{x.subjectName}</p>
          </div>
          <span className={cn("ml-auto shrink-0 text-xs tabular-nums", x.overdue ? "text-danger" : "text-text-muted")}>
            {x.overdue ? t("crm.task.overdue") : x.dueDate === today ? t("crm.task.dueToday") : dayFmt.format(Date.parse(x.dueDate))}
          </span>
        </li>
      ))}
    </ul>
  );
}

async function Activity({ ctx, mine }: { ctx: RequestContext; mine: boolean }) {
  const feed = await getActivity(ctx, { limit: 6 });
  return <ActivityList mine={mine} items={feed?.items ?? []} now={new Date()} />;
}
