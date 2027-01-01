"use client";
import { useRef, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";
import { createdToast, TaskDialog } from "@/components/crm/task-dialog";
import type { MemberOption } from "@/components/directory/members";
import { useToast } from "@/components/toaster";
import { useReturnFocus } from "@/components/use-return-focus";

export type NewTaskProps = {
  canCreate: boolean;
  canAssign: boolean;
  members: MemberOption[];
  userId: string;
  dueDate: string;
};

/** The "New task" button and its form, for the task pages. `openNew` is ?new=1; `closeHref` is the address without it. */
export function useNewTask(props: NewTaskProps & { openNew?: boolean; closeHref?: string }) {
  const router = useRouter();
  const toast = useToast();
  const openNew = !!props.openNew;
  const [open, setOpen] = useState(openNew);
  // ?new=1 arrives by client navigation too (the command palette); Back removes it, so it closes the dialog.
  const [seenNew, setSeenNew] = useState(openNew);
  if (seenNew !== openNew) {
    setSeenNew(openNew);
    setOpen(openNew);
  }
  const button = useRef<HTMLButtonElement>(null);
  const focus = useReturnFocus(() => button.current);
  const show = () => {
    focus.remember();
    setOpen(true);
  };
  return {
    show,
    // The empty list's button leaves once a task shows, so nothing remembers it: closing focuses the button above.
    showFromEmpty: () => setOpen(true),
    button: props.canCreate ? (
      <Button ref={button} onClick={show}>
        <Plus aria-hidden className="size-4" />
        {t("crm.tasks.new")}
      </Button>
    ) : undefined,
    // Mounted only while open, so the form starts empty and takes the current day.
    dialog: props.canCreate && open && (
      <TaskDialog
        open
        onOpenChange={(o) => {
          setOpen(o);
          if (!o && openNew && props.closeHref) router.replace(props.closeHref, { scroll: false });
        }}
        canAssign={props.canAssign}
        members={props.members}
        today={props.dueDate}
        onSaved={(ownerId) => {
          toast({ title: createdToast(ownerId, props.userId, props.members) });
          router.refresh();
        }}
        onCloseAutoFocus={focus.onCloseAutoFocus}
      />
    ),
  };
}

/** `trigger`: another button than the standard one, such as a day in the calendar. */
export function NewTask({ trigger, ...props }: NewTaskProps & { trigger?: Omit<ComponentProps<"button">, "type" | "ref" | "onClick"> }) {
  const { button, dialog, show } = useNewTask(props);
  return (
    <>
      {trigger ? props.canCreate && <button type="button" {...trigger} onClick={show} /> : button}
      {dialog}
    </>
  );
}
