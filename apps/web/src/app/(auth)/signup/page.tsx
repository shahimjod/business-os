import { Suspense } from "react";
import { t } from "@orbit/core/i18n";
import { AuthCard } from "@/components/auth/auth-card";
import { SignupForm } from "@/components/auth/signup-form";

export default function SignupPage() {
  return (
    <AuthCard title={t("auth.signup.title")} subtitle={t("auth.signup.subtitle")}>
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthCard>
  );
}
