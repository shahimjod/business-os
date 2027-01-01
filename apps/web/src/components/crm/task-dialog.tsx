"use client";
import { useState, type FormEvent } from "react";
import { t } from "@orbit/core/i18n";
import type { SearchHit } from "@orbit/module-crm/search";
import type { SubjectRef, Task } from "@orbit/module-crm/service";
import { Button, Combobox, type ComboboxOption, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, focusRing, Input } from "@orbit/ui";
import type { MemberOption } from "@/components/directory/members";
import { searchRecordsAction } from "@/components/shell/record-search-action";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { createTaskAction, updateTaskAction } from "@/app/(app)/crm/tasks/actions";

/** Input styles for a multi-line field (@orbit/ui has no Textarea). */
export const textareaClass = `orbit-transition min-h-20 w-full rounded-(--radius-sm) border border-border-strong bg-surface-1 px-3 py-2 text-sm text-text placeholder:text-text-muted disabled:opacity-50 aria-[invalid=true]:border-danger ${focusRing}`;

/** A search hit as a choice that names its kind; the value carries the record (read back by linkedSubject). */
export const linkedOption = (hit: SearchHit): ComboboxOption => ({
  value: `${hit.kind}:${hit.id}`,
  // The detail (domain, email, stage) tells records with one name apart, as in the Ctrl+K search.
  label: [`${hit.label} (${t(`crm.tasks.new.kind.${hit.kind}`)})`, hit.detail].filter(Boolean).join(" · "),
});

export function linkedSubject(option: ComboboxOption | null): SubjectRef | null {
  if (!option) return null;
  const [subjectType, subjectId] = option.value.split(":") as [SubjectRef["subjectType"], string];
  return { subjectType, subjectId };
}

export const canSaveTask = (title: string, dueDate: string, subject: SubjectRef | null) => !!(subject && title.trim() && dueDate);

/** Which server error goes to the linked field, and whether none of them has a place on the form (then: toast). */
export function taskFormErrors(errors: Record<string, string> | undefined, asksForRecord: boolean) {
  const linked = asksForRecord ? (errors?.subjectId ?? errors?.subjectType) : undefined;
  return { linked, unplaced: !linked && !["title", "dueDate", "text", "ownerId"].some((k) => errors?.[k]) };
}

export function createdToast(ownerId: string | null, userId: string, members: MemberOption[]) {
  const name = ownerId && ownerId !== userId ? members.find((m) => m.id === ownerId)?.name : undefined;
  return name ? t("crm.tasks.new.createdFor", { name }) : t("crm.tasks.new.created");
}

/**
 * Add (no task) or edit (task given) a task. Adding without a subject, the form asks for the record. The assignee picker shows only when the caller may assign others
 * (crm.task.create scope team/all); left empty it means "me" (the service defaults the owner to the caller).
 */
export function TaskDialog(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Absent only when adding from outside a record. */
  subject?: SubjectRef;
  task?: Task;
  canAssign: boolean;
  members: MemberOption[];
  today: string;
  /** ownerId: the picked assignee, null for "me". */
  onSaved(ownerId: string | null): void;
  onCloseAutoFocus?: (e: Event) => void;
}) {
  const toast = useToast();
  const createTask = useOrgAction(createTaskAction);
  const updateTask = useOrgAction(updateTaskAction);
  const { task } = props;
  const [title, setTitle] = useState(task?.title ?? "");
  const [dueDate, setDueDate] = useState(task?.dueDate ?? props.today);
  const [ownerId, setOwnerId] = useState<string | null>(task?.ownerId ?? null);
  const [text, setText] = useState(task?.text ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState<ComboboxOption | null>(null);
  const asksForRecord = !task && !props.subject;
  const subject = props.subject ?? linkedSubject(linked);
  const linkedError = taskFormErrors(errors, asksForRecord).linked;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!task && !subject) return;
    const owner = props.canAssign && ownerId ? { ownerId } : {};
    setBusy(true);
    let r;
    try {
      r = task
        ? await updateTask({ id: task.id, title, dueDate, text: text.trim() ? text : null, ...owner })
        : await createTask({ ...subject!, title, dueDate, ...(text.trim() ? { text } : {}), ...owner });
    } finally {
      setBusy(false);
    }
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      // Errors on fields this form does not show (e.g. subjectId) still need a message.
      if (r.toast || taskFormErrors(r.fieldErrors, asksForRecord).unplaced) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
      return;
    }
    setErrors({});
    if (!task) {
      setTitle("");
      setText("");
      setOwnerId(null);
      setDueDate(props.today);
      setLinked(null);
    }
    props.onOpenChange(false);
    props.onSaved(owner.ownerId ?? null);
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent closeLabel={t("common.close")} {...(props.onCloseAutoFocus && { onCloseAutoFocus: props.onCloseAutoFocus })}>
        <DialogHeader>
          <DialogTitle>{task ? t("crm.task.edit") : t("crm.tasks.new")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormField label={t("crm.task.field.title")} error={errors.title}>
            {(p) => <Input {...p} required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}
          </FormField>
          {asksForRecord && (
            <FormField label={t("crm.tasks.new.linked")} error={linkedError}>
              {(p) => (
                <Combobox
                  {...p}
                  aria-label={t("crm.tasks.new.linked")}
                  options={linked ? [linked] : []}
                  value={linked?.value ?? null}
                  onValueChange={(_, o) => setLinked(o)}
                  onSearch={async (q) => (await searchRecordsAction(q)).map(linkedOption)}
                  placeholder={t("crm.tasks.new.linkedPlaceholder")}
                  emptyText={t("crm.tasks.new.linkedEmpty")}
                  loadingText={t("common.loading")}
                  errorText={t("auth.genericError")}
                />
              )}
            </FormField>
          )}
          <FormField label={t("crm.task.field.dueDate")} error={errors.dueDate}>
            {(p) => <Input {...p} type="date" required className="tabular-nums" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />}
          </FormField>
          {props.canAssign && props.members.length > 0 && (
            <FormField label={t("crm.task.field.owner")} error={errors.ownerId}>
              {(p) => (
                <Combobox
                  {...p}
                  aria-label={t("crm.task.field.owner")}
                  options={props.members.map((m) => ({ value: m.id, label: m.name }))}
                  value={ownerId}
                  // Edit: not clearable (an empty picker would read "Me" but leave the assignee unchanged).
                  onValueChange={(v) => (task ? v && setOwnerId(v) : setOwnerId(v))}
                  placeholder={t("directory.filter.owner.me")}
                />
              )}
            </FormField>
          )}
          <FormField label={t("crm.task.field.description")} error={errors.text}>
            {(p) => <textarea {...p} maxLength={2000} className={textareaClass} value={text} onChange={(e) => setText(e.target.value)} />}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => props.onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !(task ? title.trim() && dueDate : canSaveTask(title, dueDate, subject))}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
