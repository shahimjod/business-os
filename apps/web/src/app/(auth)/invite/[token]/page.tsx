import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { t } from "@orbit/core/i18n";
import { buttonVariants } from "@orbit/ui";
import { AuthCard } from "@/components/auth/auth-card";
import { InviteAccept } from "@/components/auth/invite-accept";
import { auth } from "@/lib/auth";

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) {
    return (
      <AuthCard title={t("auth.invite.title")} subtitle={t("auth.invite.body")}>
        <InviteAccept token={token} />
      </AuthCard>
    );
  }
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <AuthCard title={t("auth.invite.title")} subtitle={t("auth.invite.signedOut")}>
      <div className="flex gap-2">
        <Link href={`/signup?next=${next}`} className={buttonVariants()}>
          {t("auth.login.signupLink")}
        </Link>
        <Link href={`/login?next=${next}`} className={buttonVariants({ variant: "secondary" })}>
          {t("auth.login.link")}
        </Link>
      </div>
    </AuthCard>
  );
}

export default function InvitePage(props: PageProps<"/invite/[token]">) {
  return (
    <Suspense>
      <Invite params={props.params} />
    </Suspense>
  );
}
