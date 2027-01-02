"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Pencil, Trash2, Users } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, Input } from "@orbit/ui";
import { createTeamAction, deleteTeamAction, renameTeamAction, setTeamMembersAction } from "@/app/(app)/settings/teams/actions";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import type { ActionResult } from "@/lib/action-result";
import { CancelButton } from "./cancel-button";
import { CheckField } from "./check-field";
import { PageHeader } from "./page-states";
import { useReturnFocus } from "@/components/use-return-focus";

type Team = { id: string; name: string; userIds: string[] };
type Member = { userId: string; name: string; email: string };
type Mode = { kind: "create" } | { kind: "rename" | "delete" | "members"; team: Team };

const PATH = "/settings/teams";

export function TeamsView({ teams, members, canManage }: { teams: Team[]; members: Member[]; canManage: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const createTeam = useOrgAction(createTeamAction);
  const renameTeam = useOrgAction(renameTeamAction);
  const deleteTeam = useOrgAction(deleteTeamAction);
  const setTeamMembers = useOrgAction(setTeamMembersAction);
  const params = useSearchParams();
  const [mode, setModeState] = useState<Mode | null>(null);
  const focus = useReturnFocus();
  const setMode = (m: Mode) => {
    focus.remember();
    setModeState(m);
  };
  // The palette's "Create team" command navigates to ?create=1.
  const active: Mode | null = mode ?? (canManage && params.get("create") === "1" ? { kind: "create" } : null);
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name ?? t("teams.removedMember");

  function close() {
    setModeState(null);
    if (params.has("create")) window.history.replaceState(null, "", PATH);
  }

  /** Shared submit handling: success closes and refreshes; validation stays inline; the rest toasts. */
  function finish(res: ActionResult, okTitle: string, setErrors?: (e: Record<string, string>) => void) {
    if (res.ok) {
      toast({ title: okTitle });
      close();
      router.refresh();
      return;
    }
    setErrors?.(res.fieldErrors ?? {});
    if (res.toast) toast({ title: res.toast, tone: "danger" });
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader title={t("teams.title")} subtitle={t("teams.subtitle")} action={canManage && <Button onClick={() => setMode({ kind: "create" })}>{t("teams.create")}</Button>} />
      {teams.length === 0 ? (
        <div className="rounded-(--radius-md) border border-border bg-surface-1">
          <EmptyState title={t("teams.empty")} description={t("teams.emptyBody")} />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-(--radius-md) border border-border bg-surface-1">
          {teams.map((team) => (
            <li key={team.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div className="flex min-w-0 flex-col">
                <span className="font-medium">{team.name}</span>
                <span className="truncate text-text-muted">{team.userIds.length ? team.userIds.map(nameOf).join(", ") : t("teams.noMembers")}</span>
              </div>
              {canManage && (
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label={t("teams.editMembers", { name: team.name })} onClick={() => setMode({ kind: "members", team })}>
                    <Users aria-hidden className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("teams.renameLabel", { name: team.name })} onClick={() => setMode({ kind: "rename", team })}>
                    <Pencil aria-hidden className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("teams.deleteLabel", { name: team.name })} onClick={() => setMode({ kind: "delete", team })}>
                    <Trash2 aria-hidden className="size-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={active !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus}>
          {active?.kind === "create" && (
            <NameForm key="create" title={t("teams.create")} initial="" onSubmit={async (name, setErrors) => finish(await createTeam(name), t("teams.saved"), setErrors)} />
          )}
          {active?.kind === "rename" && (
            <NameForm key={active.team.id} title={t("teams.rename")} initial={active.team.name} onSubmit={async (name, setErrors) => finish(await renameTeam(active.team.id, name), t("teams.saved"), setErrors)} />
          )}
          {active?.kind === "delete" && <DeleteForm team={active.team} onConfirm={async () => finish(await deleteTeam(active.team.id), t("teams.deleted"))} />}
          {active?.kind === "members" && (
            <MembersForm key={active.team.id} team={active.team} members={members} onSubmit={async (ids) => finish(await setTeamMembers(active.team.id, ids), t("teams.saved"))} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NameForm({ title, initial, onSubmit }: { title: string; initial: string; onSubmit: (name: string, setErrors: (e: Record<string, string>) => void) => Promise<void> }) {
  const [name, setName] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    start(() => onSubmit(name, setErrors));
  };
  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{t("teams.subtitle")}</DialogDescription>
      </DialogHeader>
      <FormField label={t("teams.name")} error={errors.name}>
        {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />}
      </FormField>
      <DialogFooter>
        <CancelButton disabled={pending} />
        <Button type="submit" disabled={pending}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}

function DeleteForm({ team, onConfirm }: { team: Team; onConfirm: () => Promise<void> }) {
  const [pending, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(onConfirm); }}>
      <DialogHeader>
        <DialogTitle>{t("teams.deleteTitle", { name: team.name })}</DialogTitle>
        <DialogDescription>{t("teams.deleteBody")}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <CancelButton disabled={pending} />
        <Button type="submit" variant="danger" disabled={pending}>{t("common.delete")}</Button>
      </DialogFooter>
    </form>
  );
}

function MembersForm({ team, members, onSubmit }: { team: Team; members: Member[]; onSubmit: (ids: string[]) => Promise<void> }) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set(team.userIds));
  const [pending, start] = useTransition();
  const toggle = (id: string, on: boolean) =>
    setIds((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(() => onSubmit([...ids])); }}>
      <DialogHeader>
        <DialogTitle>{t("teams.membersTitle", { name: team.name })}</DialogTitle>
        <DialogDescription>{t("teams.subtitle")}</DialogDescription>
      </DialogHeader>
      <fieldset className="flex max-h-72 flex-col gap-2 overflow-y-auto">
        <legend className="sr-only">{t("teams.members")}</legend>
        {members.map((m) => (
          <CheckField key={m.userId} label={`${m.name} (${m.email})`} checked={ids.has(m.userId)} onChange={(on) => toggle(m.userId, on)} />
        ))}
      </fieldset>
      <DialogFooter>
        <CancelButton disabled={pending} />
        <Button type="submit" disabled={pending}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}
