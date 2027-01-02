"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { t } from "@orbit/core/i18n";
import {
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type DataTableProps,
} from "@orbit/ui";
import {
  changeMemberRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInvitationAction,
} from "@/app/(app)/settings/members/actions";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { CancelButton } from "./cancel-button";
import { PageHeader } from "./page-states";
import { tableLabels } from "./table-labels";
import { useReturnFocus } from "@/components/use-return-focus";

export type MemberRowView = { userId: string; name: string; email: string; roleId: string; teams: string[] };
type Role = { id: string; name: string; key: string };
type Invitation = { id: string; email: string; role: string; expiresAt: string };
type Column = DataTableProps<MemberRowView>["columns"][number];

const PAGE_SIZE = 25;
const PATH = "/settings/members";
const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }); // fixed zone: SSR and client must agree

type Props = {
  meId: string;
  members: MemberRowView[];
  roles: Role[];
  invitations: Invitation[];
  canInvite: boolean;
  canUpdate: boolean;
  canRemove: boolean;
};

export function MembersView({ meId, members, roles, invitations, canInvite, canUpdate, canRemove }: Props) {
  const router = useRouter();
  const toast = useToast();
  const changeMemberRole = useOrgAction(changeMemberRoleAction);
  const revokeInvitation = useOrgAction(revokeInvitationAction);
  const params = useSearchParams();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<MemberRowView | null>(null);
  const [roleOverrides, setRoleOverrides] = useState<Record<string, string>>({});
  // Optimistic overrides last only until the server data refreshes, so they never mask a newer server value.
  const [seenMembers, setSeenMembers] = useState(members);
  if (seenMembers !== members) {
    setSeenMembers(members);
    setRoleOverrides({});
  }
  const [page, setPage] = useState(1);
  const focus = useReturnFocus();
  const roleName = (id: string) => roles.find((r) => r.id === id)?.name ?? "";
  // The palette's "Invite member" command navigates to ?invite=1.
  const showInvite = canInvite && (inviteOpen || params.get("invite") === "1");

  function closeInvite() {
    setInviteOpen(false);
    if (params.has("invite")) window.history.replaceState(null, "", PATH);
  }

  async function changeRole(m: MemberRowView, roleId: string, previous: string, undoable = true) {
    setRoleOverrides((o) => ({ ...o, [m.userId]: roleId }));
    const res = await changeMemberRole(m.userId, roleId);
    if (!res.ok) {
      setRoleOverrides((o) => ({ ...o, [m.userId]: previous }));
      toast({ title: res.toast ?? t("errors.conflict"), tone: "danger" });
      return;
    }
    if (undoable) {
      toast({
        title: t("members.roleChanged", { role: roleName(roleId) }),
        action: { label: t("common.undo"), onClick: () => void changeRole(m, previous, roleId, false) },
      });
    }
    router.refresh();
  }

  async function revoke(inv: Invitation) {
    const res = await revokeInvitation(inv.id);
    if (!res.ok) return toast({ title: res.toast ?? t("errors.conflict"), tone: "danger" });
    toast({ title: t("members.revoked") });
    router.refresh();
  }

  const columns: Column[] = [
    {
      id: "name",
      header: t("members.name"),
      cell: ({ row }) => (
        <span className="font-medium">
          {row.original.name}
          {row.original.userId === meId && <span className="ml-1 font-normal text-text-muted">{t("members.you")}</span>}
        </span>
      ),
    },
    { id: "email", header: t("members.email"), cell: ({ row }) => row.original.email },
    {
      id: "role",
      header: t("members.role"),
      cell: ({ row }) => {
        const m = row.original;
        const current = roleOverrides[m.userId] ?? m.roleId;
        if (!canUpdate) return roleName(current);
        return (
          <Select value={current} onValueChange={(v) => v !== current && void changeRole(m, v, current)}>
            <SelectTrigger aria-label={t("members.roleFor", { name: m.name })} className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.map((r) => (
                <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      },
    },
    { id: "teams", header: t("members.teams"), cell: ({ row }) => <span className="text-text-muted">{row.original.teams.join(", ")}</span> },
    ...(canRemove
      ? [
          {
            id: "actions",
            header: () => <span className="sr-only">{t("members.actions")}</span>,
            cell: ({ row }) =>
              row.original.userId !== meId && (
                <div className="flex justify-end">
                  <Button variant="ghost" size="sm" aria-label={t("members.removeLabel", { name: row.original.name })} onClick={() => { focus.remember(); setRemoving(row.original); }}>
                    {t("members.remove")}
                  </Button>
                </div>
              ),
          } satisfies Column,
        ]
      : []),
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader
        title={t("members.title")}
        subtitle={t("members.subtitle")}
        action={canInvite && <Button onClick={() => { focus.remember(); setInviteOpen(true); }}>{t("members.invite")}</Button>}
      />
      <DataTable
        caption={t("members.table")}
        columns={columns}
        rows={members.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
        getRowId={(row) => row.userId}
        total={members.length}
        page={page}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
        sort={null}
        onSortChange={() => {}}
        labels={tableLabels}
      />

      {canInvite && (
        <section aria-labelledby="pending-heading" className="rounded-(--radius-md) border border-border bg-surface-1">
          <h2 id="pending-heading" className="border-b border-border px-4 py-3 text-sm font-medium">{t("members.pending")}</h2>
          {invitations.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-text-muted">{t("members.pendingEmpty")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {invitations.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span>
                    <span className="font-medium">{inv.email}</span> <span className="text-text-muted">· {inv.role} · {t("members.expires", { date: dateFmt.format(new Date(inv.expiresAt)) })}</span>
                  </span>
                  <Button variant="ghost" size="sm" aria-label={t("members.revokeLabel", { email: inv.email })} onClick={() => void revoke(inv)}>
                    {t("members.revoke")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <Dialog open={showInvite} onOpenChange={(o) => (o ? setInviteOpen(true) : closeInvite())}>
        <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus}>
          <InviteForm
            roles={roles}
            onDone={(ok, msg) => {
              if (msg) toast({ title: msg, tone: ok ? "default" : "danger" });
              closeInvite();
              router.refresh();
            }}
            onError={(msg) => toast({ title: msg, tone: "danger" })}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus}>
          {removing && (
            <RemoveForm
              member={removing}
              candidates={members.filter((m) => m.userId !== removing.userId)}
              defaultTo={removing.userId === meId ? "" : meId}
              onDone={() => {
                toast({ title: t("members.removed", { name: removing.name }) });
                setRemoving(null);
                router.refresh();
              }}
              onError={(msg) => toast({ title: msg, tone: "danger" })}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InviteForm({ roles, onDone, onError }: { roles: Role[]; onDone: (ok: boolean, msg?: string) => void; onError: (msg: string) => void }) {
  const inviteMember = useOrgAction(inviteMemberAction);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState(roles.find((r) => r.key === "member")?.id ?? roles[0]?.id ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await inviteMember({ email, roleId });
      if (res.ok) return onDone(true, t("members.inviteSent"));
      if (res.fieldErrors) return setErrors(res.fieldErrors);
      // Invitation committed but the email failed: close and show why (the pending row allows a revoke).
      if (res.toast === t("errors.inviteEmailFailed")) return onDone(false, res.toast);
      if (res.toast) onError(res.toast);
    });
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>{t("members.inviteTitle")}</DialogTitle>
        <DialogDescription>{t("members.inviteBody")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <FormField label={t("members.email")} error={errors.email}>
          {(p) => <Input {...p} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required />}
        </FormField>
        <FormField label={t("members.role")} error={errors.roleId}>
          {(p) => (
            <Select value={roleId} onValueChange={setRoleId}>
              <SelectTrigger {...p}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
      </div>
      <DialogFooter>
        <CancelButton disabled={pending} />
        <Button type="submit" disabled={pending}>{t("members.send")}</Button>
      </DialogFooter>
    </form>
  );
}

function RemoveForm({ member, candidates, defaultTo, onDone, onError }: { member: MemberRowView; candidates: MemberRowView[]; defaultTo: string; onDone: () => void; onError: (msg: string) => void }) {
  const removeMember = useOrgAction(removeMemberAction);
  const [to, setTo] = useState(defaultTo || candidates[0]?.userId || "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await removeMember(member.userId, to);
      if (res.ok) return onDone();
      setErrors(res.fieldErrors ?? {});
      if (res.toast) onError(res.toast);
    });
  }

  return (
    <form onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{t("members.removeTitle", { name: member.name })}</DialogTitle>
        <DialogDescription>{t("members.removeBody")}</DialogDescription>
      </DialogHeader>
      <FormField label={t("members.reassignTo")} error={errors.reassignToUserId}>
        {(p) => (
          <Select value={to} onValueChange={setTo}>
            <SelectTrigger {...p}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((c) => (
                <SelectItem key={c.userId} value={c.userId}>{c.name} ({c.email})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <DialogFooter>
        <CancelButton disabled={pending} />
        <Button type="submit" variant="danger" disabled={pending || !to}>{t("members.remove")}</Button>
      </DialogFooter>
    </form>
  );
}
