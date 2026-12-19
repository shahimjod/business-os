import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { AuthCard } from "@/components/auth/auth-card";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { auth } from "@/lib/auth";
import { getActiveTenantIds } from "@/lib/request-context";

/** getRequestContext() sends signed-in users without an active membership here. Invite links still work (session only). */
async function NoOrganization() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if ((await getActiveTenantIds(session.user.id)).length > 0) redirect("/");
  return (
    <AuthCard title={t("auth.noOrg.title")} subtitle={t("auth.noOrg.body")}>
      <SignOutButton />
    </AuthCard>
  );
}

export default function NoOrganizationPage() {
  return (
    <Suspense>
      <NoOrganization />
    </Suspense>
  );
}
