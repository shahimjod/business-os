"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import type { Task } from "@orbit/module-crm/service";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@orbit/ui";
import { archiveTaskAction, setTaskDoneAction } from "@/app/(app)/crm/tasks/actions";
import type { MemberOption } from "@/components/directory/members";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { useReturnFocus } from "@/components/use-return-focus";
import { taskHref } from "./task-calendar-data";
import { TaskDialog } from "./task-dialog";

/** What the viewer may do with one task: open its record, mark it done or reopen it, edit, archive. `children` is the button that opens the menu. */
export function TaskMenu(props: {
  task: Task;
  members: MemberOption[];
  canAssign: boolean;
  today: string;
  align?: "start" | "end";
  children: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  const { task } = props;
  const router = useRouter();
  const toast = useToast();
  const archiveTask = useOrgAction(archiveTaskAction);
  const setTaskDone = useOrgAction(setTaskDoneAction);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const focus = useReturnFocus();
  // The focused menu item unmounts, so focus returns to the menu's button instead.
  const open = (show: (v: boolean) => void) => {
    trigger.current?.focus();
    focus.remember();
    show(true);
  };
  const archive = () =>
    start(async () => {
      const r = await archiveTask({ id: task.id });
      toast(r.ok ? { title: t("crm.task.archived") } : { title: r.toast ?? t("errors.invalid"), tone: "danger" });
      if (r.ok || !r.orgSwitched) router.refresh();
    });
  const toggleDone = () => {
    // The button stays enabled while saving: a disabled one would lose the keyboard focus.
    if (pending) return;
    start(async () => {
      const r = await setTaskDone({ id: task.id, done: !task.completedAt });
      if (!r.ok) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
      if (r.ok || !r.orgSwitched) router.refresh();
    });
  };
  return (
    <>
      {/* Non-modal: the edit/confirm dialog opens from an item without a stuck pointer-events lock. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger ref={trigger} aria-label={props["aria-label"]} className={props.className}>
          {props.children}
        </DropdownMenuTrigger>
        <DropdownMenuContent align={props.align ?? "start"} className="max-w-72">
          <DropdownMenuItem asChild>
            <Link href={taskHref(task)}>
              <span className="truncate">{t("crm.task.openRecord", { name: task.subjectName })}</span>
            </Link>
          </DropdownMenuItem>
          {task.canChange && <DropdownMenuItem onSelect={toggleDone}>{t(task.completedAt ? "crm.task.reopen" : "crm.task.complete")}</DropdownMenuItem>}
          {task.canChange && <DropdownMenuItem onSelect={() => open(setEditing)}>{t("crm.task.edit")}</DropdownMenuItem>}
          {task.canArchive && <DropdownMenuItem onSelect={() => open(setConfirming)}>{t("crm.task.archive")}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Mounted only while open, so the form always starts from the current task. */}
      {editing && (
        <TaskDialog
          open
          onOpenChange={setEditing}
          subject={{ subjectType: task.subjectType, subjectId: task.subjectId }}
          task={task}
          canAssign={props.canAssign}
          members={props.members}
          today={props.today}
          onSaved={() => router.refresh()}
          onCloseAutoFocus={focus.onCloseAutoFocus}
        />
      )}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>{t("crm.task.archive")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{task.title}</p>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                archive();
              }}
            >
              {t("crm.task.archive")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
