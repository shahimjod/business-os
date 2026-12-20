import { listMembers } from "@orbit/module-org/service";
import type { RequestContext } from "@orbit/core";
import type { MemberOption } from "@/components/directory/owner-select";

/** Active members as owner-picker options. */
export async function loadMemberOptions(ctx: RequestContext): Promise<MemberOption[]> {
  return (await listMembers(ctx, {})).map((m) => ({ id: m.userId, name: m.name }));
}

export const memberNameMap = (options: readonly MemberOption[]): Map<string, string> => new Map(options.map((o) => [o.id, o.name]));
