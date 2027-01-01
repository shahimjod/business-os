import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { buttonVariants } from "@orbit/ui";
import { ActivityList } from "@/components/home/activity-list";
import { getActivity } from "@/lib/home";
import { guardPage } from "@/lib/settings-guard";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can } = await guardPage("org.audit.read");
  const mine = !can("org.audit.values");
  const title = t(mine ? "activity.mine" : "activity.title");
  const { before } = await searchParams;
  const cursor = typeof before === "string" && before ? before : undefined;
  const feed = await getActivity(ctx, { limit: 30, cursor });
  const link = buttonVariants({ variant: "secondary" });
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="overflow-hidden rounded-(--radius-md) border border-border bg-surface-1 [&_ol>li:first-child]:border-t-0">
        <ActivityList mine={mine} items={feed?.items ?? []} now={new Date()} />
      </div>
      <nav aria-label={title} className="flex gap-2">
        {cursor && (
          <Link href="/activity" className={link}>
            {t("activity.newest")}
          </Link>
        )}
        {feed?.nextCursor && (
          <Link href={`/activity?${new URLSearchParams({ before: feed.nextCursor })}`} className={link}>
            {t("activity.older")}
          </Link>
        )}
      </nav>
    </div>
  );
}
