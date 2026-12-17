"use client";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  async function signOut() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh(); // drop cached signed-in segments
  }
  return <Button onClick={signOut}>{t("auth.signOut")}</Button>;
}
