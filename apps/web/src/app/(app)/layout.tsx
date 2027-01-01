import { Suspense } from "react";
import { can } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { listMyOrganizations } from "@orbit/module-org/service";
import { Skeleton } from "@orbit/ui";
import { AppShell } from "@/components/shell/app-shell";
import { shellPermissions } from "@/components/shell/nav-registry";
import { getMe } from "@/lib/account";
import { getRequestContext } from "@/lib/request-context";

async function Shell({ children }: { children: React.ReactNode }) {
  const ctx = await getRequestContext();
  const [orgs, me] = await Promise.all([listMyOrganizations(ctx, {}), getMe(ctx)]);
  const allowed = shellPermissions((p) => can(ctx.grants, p));
  return (
    <AppShell orgs={orgs.map(({ tenantId, name }) => ({ tenantId, name }))} activeTenantId={ctx.tenantId} me={me} allowed={allowed}>
      {children}
    </AppShell>
  );
}

function ShellFallback() {
  return (
    <div className="flex h-dvh flex-col gap-3 bg-bg p-6" role="status" aria-label={t("common.loading")}>
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-80" />
    </div>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
