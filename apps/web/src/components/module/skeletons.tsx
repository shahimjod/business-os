import { t } from "@orbit/core/i18n";
import { Skeleton } from "@orbit/ui";

/** Shown by a route's loading.tsx while a ModuleListPage loads; same outer frame, so nothing jumps. */
export function ListPageSkeleton() {
  return (
    <div role="status" aria-label={t("common.loading")} className="mx-auto flex max-w-7xl flex-col gap-4 max-lg:w-full">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-9 w-full max-w-sm" />
      <div className="flex items-start gap-4">
        <Skeleton className="hidden h-64 w-60 shrink-0 lg:block" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Shown by a route's loading.tsx while a ModuleRecordPage loads. */
export function RecordPageSkeleton() {
  return (
    <div role="status" aria-label={t("common.loading")} className="mx-auto flex max-w-7xl flex-col gap-4">
      <Skeleton className="h-4 w-32" />
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[176px_minmax(0,1fr)] xl:grid-cols-[176px_minmax(0,1fr)_320px]">
        <Skeleton className="hidden h-20 lg:block" />
        <Skeleton className="h-72" />
        <Skeleton className="hidden h-72 xl:block" />
      </div>
    </div>
  );
}
