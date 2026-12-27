import { listInvitations, listMembers, listRoles } from "@orbit/module-org/service";
import { MembersView } from "@/components/settings/members-view";
import { BuiltFor } from "@/components/shell/shown-org";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function MembersPage() {
  const { ctx, can } = await guardPage("org.member.read");
  const canInvite = can("org.member.invite");
  const [members, roles, invitations] = await Promise.all([
    listMembers(ctx, {}),
    listRoles(ctx, {}),
    canInvite ? listInvitations(ctx, {}) : Promise.resolve([]),
  ]);
  return (
    <BuiltFor tenantId={ctx.tenantId}>
      <MembersView
        meId={ctx.userId ?? ""}
        members={members.map((m) => ({ userId: m.userId, name: m.name, email: m.email, roleId: m.roleIds[0] ?? "", teams: m.teams }))}
        roles={roles.map(({ id, name, key }) => ({ id, name, key }))}
        invitations={invitations.map((i) => ({ id: i.id, email: i.email, role: roles.find((r) => r.id === i.roleId)?.name ?? "", expiresAt: i.expiresAt.toISOString() }))}
        canInvite={canInvite}
        canUpdate={can("org.member.update")}
        canRemove={can("org.member.remove")}
      />
    </BuiltFor>
  );
}
