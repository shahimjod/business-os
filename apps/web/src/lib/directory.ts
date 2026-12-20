import { headers } from "next/headers";
import { can, type RequestContext } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { listMembers } from "@orbit/module-org/service";
import type { MemberOption } from "@/components/directory/owner-select";
import { auth } from "./auth";

/** Active members as owner-picker options; without org.member.read only the current user (others render as "—"). */
export async function loadMemberOptions(ctx: RequestContext): Promise<MemberOption[]> {
  if (can(ctx.grants, "org.member.read")) return (await listMembers(ctx, {})).map((m) => ({ id: m.userId, name: m.name }));
  if (!ctx.userId) return [];
  const s = await auth.api.getSession({ headers: await headers() });
  return [{ id: ctx.userId, name: s?.user.name || t("directory.filter.owner.me") }];
}

export const memberNameMap = (options: readonly MemberOption[]): Map<string, string> => new Map(options.map((o) => [o.id, o.name]));
