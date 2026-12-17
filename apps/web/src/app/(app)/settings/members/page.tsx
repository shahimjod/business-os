import { listInvitations, listMembers } from "@orbit/module-org/service";
import { MembersView } from "@/components/settings/members-view";
import { Forbidden } from "@/components/settings/page-states";
import { listRoles } from "@/lib/settings-data";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function MembersPage() {
  const { ctx, allowed, can } = await guardPage("org.member.read");
  if (!allowed) return <Forbidden />;
  const canInvite = can("org.member.invite");
  const [members, roles, invitations] = await Promise.all([
    listMembers(ctx, {}),
    listRoles(ctx),
    canInvite ? listInvitations(ctx, {}) : Promise.resolve([]),
  ]);
  // Single-role model: the member's role is resolved by name (listMembers returns role names).
  const roleId = (name: string | undefined) => roles.find((r) => r.name === name)?.id ?? "";
  return (
    <MembersView
      meId={ctx.userId ?? ""}
      members={members.map((m) => ({ userId: m.userId, name: m.name, email: m.email, roleId: roleId(m.roles[0]), teams: m.teams }))}
      roles={roles.map(({ id, name, key }) => ({ id, name, key }))}
      invitations={invitations.map((i) => ({ id: i.id, email: i.email, role: roles.find((r) => r.id === i.roleId)?.name ?? "", expiresAt: i.expiresAt.toISOString() }))}
      canInvite={canInvite}
      canUpdate={can("org.member.update")}
      canRemove={can("org.member.remove")}
    />
  );
}
