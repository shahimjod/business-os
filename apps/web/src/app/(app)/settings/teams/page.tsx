import { listMembers, listTeams } from "@orbit/module-org/service";
import { TeamsView } from "@/components/settings/teams-view";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function TeamsPage() {
  const { ctx, can } = await guardPage("org.member.read");
  const [teams, members] = await Promise.all([listTeams(ctx, {}), listMembers(ctx, {})]);
  return <TeamsView teams={teams} members={members.map(({ userId, name, email }) => ({ userId, name, email }))} canManage={can("org.team.manage")} />;
}
