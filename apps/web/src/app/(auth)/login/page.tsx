import { Suspense } from "react";
import { t } from "@orbit/core/i18n";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <AuthCard title={t("auth.login.title")}>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
