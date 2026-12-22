
import { Skeleton } from "@orbit/ui";

export default function CrmOverviewLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-48" />

      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <section
            key={i}
            className="rounded-(--radius-md) border border-border bg-surface-1 p-4"
          >
            <Skeleton className="h-6 w-40" />
            <div className="mt-4 flex flex-col gap-4">
              {Array.from({ length: 4 }, (_, j) => (
                <Skeleton key={j} className="h-8 w-full" />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
