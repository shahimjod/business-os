"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { MemberOption } from "@/components/directory/members";
import { useReturnFocus } from "@/components/use-return-focus";
import { TaskDialog } from "./task-dialog";

export type NewTaskProps = { members: MemberOption[]; canAssign: boolean; today: string };

/** Button that opens the task form with a record picker. `openNew` opens it at once (?new=1); closing then goes to `closeHref`. */
export function NewTaskButton(
  props: NewTaskProps & { dueDate?: string; openNew?: boolean; closeHref?: string; children: ReactNode; className?: string; "aria-label"?: string },
) {
  const router = useRouter();
  const focus = useReturnFocus();
  const openNew = props.openNew ?? false;
  const [open, setOpen] = useState(openNew);
  // ?new=1 arrives by client navigation too; Back removes it and closes the form.
  const [seen, setSeen] = useState(openNew);
  if (seen !== openNew) {
    setSeen(openNew);
    setOpen(openNew);
  }
  return (
    <>
      <button
        type="button"
        aria-label={props["aria-label"]}
        className={props.className}
        onClick={() => {
          focus.remember();
          setOpen(true);
        }}
      >
        {props.children}
      </button>
      {/* Mounted only while open, so the form always starts empty and on its day. */}
      {open && (
        <TaskDialog
          open
          onOpenChange={(o) => {
            setOpen(o);
            if (!o && openNew && props.closeHref) router.replace(props.closeHref); // a reload must not open it again
          }}
          dueDate={props.dueDate}
          members={props.members}
          canAssign={props.canAssign}
          today={props.today}
          onSaved={() => router.refresh()}
          onCloseAutoFocus={focus.onCloseAutoFocus}
        />
      )}
    </>
  );
}
