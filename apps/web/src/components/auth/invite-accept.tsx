"use client";
import { useActionState } from "react";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";
import { acceptInviteAction, type AcceptInviteState } from "@/app/(auth)/invite/[token]/actions";
import { FormError } from "./auth-card";

export function InviteAccept({ token }: { token: string }) {
  const [state, action, pending] = useActionState<AcceptInviteState>(() => acceptInviteAction(token), null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormError
        message={state?.error === "already_member" ? t("auth.invite.alreadyMember") : state ? t("auth.invite.invalid") : null}
      />
      <Button type="submit" disabled={pending}>
        {t("auth.invite.accept")}
      </Button>
    </form>
  );
}
