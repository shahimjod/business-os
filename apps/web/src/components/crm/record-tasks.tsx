"use client";
import { useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import type { SubjectRef, Task } from "@orbit/module-crm/service";
import { Badge, Button, focusRing } from "@orbit/ui";
import type { MemberOption } from "@/components/directory/members";
import { formatDay } from "@/components/module/record-activity";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { useReturnFocus } from "@/components/use-return-focus";
import { setTaskDoneAction } from "@/app/(app)/crm/tasks/actions";
import { TaskDialog } from "./task-dialog";

function TaskRow(props: { task: Task; subject: SubjectRef; canAssign: boolean; members: MemberOption[]; today: string; fallback: () => HTMLElement | null }) {
  const { task } = props;
  const router = useRouter();
  const toast = useToast();
  const setTaskDone = useOrgAction(setTaskDoneAction);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const focus = useReturnFocus(props.fallback);
  // Ticks at once; falls back to the server state when the transition ends (refresh), so a failure unticks it.
  const [checked, setChecked] = useOptimistic(!!task.completedAt);
  const toggle = (done: boolean) =>
    start(async () => {
      setChecked(done);
      const r = await setTaskDone({ id: task.id, done });
      if (!r.ok) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
      if (r.ok || !r.orgSwitched) router.refresh();
    });

  return (
    <li className="flex items-start gap-3 px-4 py-2 text-sm">
      <input
        type="checkbox"
        aria-label={t("crm.task.markDone", { title: task.title })}
        checked={checked}
        disabled={!task.canChange || pending}
        onChange={(e) => toggle(e.target.checked)}
        className={`mt-0.5 size-4 accent-(--accent) ${focusRing}`}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium break-words">{task.title}</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-text-muted">
          <span className={`tabular-nums ${task.overdue ? "text-danger" : ""}`}>{formatDay(task.dueDate)}</span>
          {task.overdue && <Badge tone="danger">{t("crm.task.overdue")}</Badge>}
          {!task.overdue && task.dueDate === props.today && !task.completedAt && <Badge tone="warning">{t("crm.task.dueToday")}</Badge>}
          {task.ownerName && <span>{task.ownerName}</span>}
        </span>
      </div>
      {task.canChange && (
        <>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => { focus.remember(); setEditing(true); }}>
            {t("crm.task.edit")}
          </Button>
          {/* Mounted only while open, so the form always starts from the current task. */}
          {editing && (
            <TaskDialog
              open
              onOpenChange={setEditing}
              subject={props.subject}
              task={task}
              canAssign={props.canAssign}
              members={props.members}
              today={props.today}
              onSaved={() => router.refresh()}
              onCloseAutoFocus={focus.onCloseAutoFocus}
            />
          )}
        </>
      )}
    </li>
  );
}

/** Record Tasks section: open tasks (soonest due first), complete checkbox, Add/Edit task dialog. */
export function RecordTasks(props: {
  subject: SubjectRef;
  tasks: Task[];
  openCount: number;
  canCreate: boolean;
  canAssign: boolean;
  members: MemberOption[];
  archived: boolean;
  today: string;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  // Takes the focus when the opener, a row or the New task button, has left under its open dialog.
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useReturnFocus(() => heading.current);
  return (
    <div>
      <div className="flex h-11 items-center justify-between px-4">
        <h2 ref={heading} tabIndex={-1} className={`rounded-(--radius-sm) text-sm font-medium ${focusRing}`}>{t("module.section.tasks")}</h2>
        <div className="flex items-center gap-2">
          {props.canCreate && !props.archived && (
            <Button size="sm" variant="secondary" onClick={() => { focus.remember(); setAdding(true); }}>
              {t("crm.tasks.new")}
            </Button>
          )}
          <Link href="/crm/tasks?owner=any" className={`print:hidden orbit-transition rounded-(--radius-sm) px-1 text-sm text-accent-text hover:underline ${focusRing}`}>
            {t("home.tasks.viewAll")}
          </Link>
        </div>
      </div>
      {props.tasks.length === 0 ? (
        <p className="border-t border-border px-4 py-4 text-sm text-text-muted">{t("crm.tasks.sectionEmpty")}</p>
      ) : (
        <ul aria-label={t("module.section.tasks")} className="divide-y divide-border border-t border-border">
          {props.tasks.map((task) => (
            <TaskRow key={task.id} task={task} subject={props.subject} canAssign={props.canAssign} members={props.members} today={props.today} fallback={() => heading.current} />
          ))}
        </ul>
      )}
      {props.canCreate && !props.archived && (
        <TaskDialog
          open={adding}
          onOpenChange={setAdding}
          subject={props.subject}
          canAssign={props.canAssign}
          members={props.members}
          today={props.today}
          onSaved={() => router.refresh()}
          onCloseAutoFocus={focus.onCloseAutoFocus}
        />
      )}
    </div>
  );
}
