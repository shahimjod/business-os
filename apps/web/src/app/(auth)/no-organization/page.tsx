import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { AuthCard } from "@/components/auth/auth-card";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { auth } from "@/lib/auth";

/** getRequestContext() sends signed-in users without an active membership here. Invite links still work (session only). */
async function NoOrganization() {
  if (!(await auth.api.getSession({ headers: await headers() }))) redirect("/login");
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
