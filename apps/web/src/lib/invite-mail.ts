import { t } from "@orbit/core/i18n";
import { baseUrl } from "./base-url";
import { linkMail, type SendMail } from "./mailer";

/** Emails the accept link. The raw token appears only in this email: never log it or return it to a client. */
export function sendInviteEmail(mail: SendMail, i: { to: string; org: string; token: string }): Promise<void> {
  const url = new URL(`/invite/${encodeURIComponent(i.token)}`, baseUrl()).toString();
  return mail(linkMail(i.to, t("members.inviteEmailSubject", { org: i.org }), t("members.inviteEmailIntro", { org: i.org }), url));
}
