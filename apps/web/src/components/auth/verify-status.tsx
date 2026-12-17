"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { AuthCard } from "./auth-card";

export function VerifyStatus() {
  const invalid = useSearchParams().has("error");
  return invalid ? (
    <AuthCard title={t("auth.verify.title")} subtitle={t("auth.verify.invalid")}>
      <Link href="/login" className="text-sm text-accent-text underline">
        {t("auth.login.link")}
      </Link>
    </AuthCard>
  ) : (
    <AuthCard title={t("auth.verify.title")} subtitle={t("auth.verify.body")} />
  );
}
