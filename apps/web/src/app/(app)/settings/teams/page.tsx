import { listMembers } from "@orbit/module-org/service";
import { Forbidden } from "@/components/settings/page-states";
import { TeamsView } from "@/components/settings/teams-view";
import { listTeams } from "@/lib/settings-data";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function TeamsPage() {
  const { ctx, allowed, can } = await guardPage("org.member.read");
  if (!allowed) return <Forbidden />;
  const [teams, members] = await Promise.all([listTeams(ctx), listMembers(ctx, {})]);
  return <TeamsView teams={teams} members={members.map(({ userId, name, email }) => ({ userId, name, email }))} canManage={can("org.team.manage")} />;
}
