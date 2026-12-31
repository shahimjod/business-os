"use client";
import { useState, type FormEvent } from "react";
import { t } from "@orbit/core/i18n";
import type { SubjectRef, SubjectType, Task } from "@orbit/module-crm/service";
import { Button, Combobox, type ComboboxOption, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, focusRing, Input } from "@orbit/ui";
import type { MemberOption } from "@/components/directory/members";
import { searchRecordsAction } from "@/components/shell/record-search-action";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { createTaskAction, updateTaskAction } from "@/app/(app)/crm/tasks/actions";

/** Input styles for a multi-line field (@orbit/ui has no Textarea). */
export const textareaClass = `orbit-transition min-h-20 w-full rounded-(--radius-sm) border border-border-strong bg-surface-1 px-3 py-2 text-sm text-text placeholder:text-text-muted disabled:opacity-50 aria-[invalid=true]:border-danger ${focusRing}`;

const KIND = { company: "palette.group.companies", person: "palette.group.people", deal: "palette.group.deals" } as const;

/** Picker values are "<kind>:<id>": one list holds three kinds of record. */
const toSubject = (value: string): SubjectRef => {
  const [subjectType, subjectId] = value.split(":") as [SubjectType, string];
  return { subjectType, subjectId };
};
const findRecords = async (q: string): Promise<ComboboxOption[]> =>
  (await searchRecordsAction(q)).map((h) => ({ value: `${h.kind}:${h.id}`, label: [h.label, h.detail ?? t(KIND[h.kind])].join(" · ") }));

/**
 * Add (no task) or edit (task given) a task. Without a subject the form asks for the record the task belongs to. The assignee picker shows only when the caller may assign others
 * (crm.task.create scope team/all); left empty it means "me" (the service defaults the owner to the caller).
 */
export function TaskDialog(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  subject?: SubjectRef;
  /** Due date a new task starts with; default `today`. */
  dueDate?: string;
  task?: Task;
  canAssign: boolean;
  members: MemberOption[];
  today: string;
  onSaved(): void;
  onCloseAutoFocus?: (e: Event) => void;
}) {
  const toast = useToast();
  const createTask = useOrgAction(createTaskAction);
  const updateTask = useOrgAction(updateTaskAction);
  const { task } = props;
  const [title, setTitle] = useState(task?.title ?? "");
  const [dueDate, setDueDate] = useState(task?.dueDate ?? props.dueDate ?? props.today);
  const [ownerId, setOwnerId] = useState<string | null>(task?.ownerId ?? null);
  const [text, setText] = useState(task?.text ?? "");
  const [record, setRecord] = useState<ComboboxOption | null>(null);
  const subject = props.subject ?? (record ? toSubject(record.value) : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!subject) return;
    const owner = props.canAssign && ownerId ? { ownerId } : {};
    setBusy(true);
    let r;
    try {
      r = task
        ? await updateTask({ id: task.id, title, dueDate, text: text.trim() ? text : null, ...owner })
        : await createTask({ ...subject, title, dueDate, ...(text.trim() ? { text } : {}), ...owner });
    } finally {
      setBusy(false);
    }
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      // Errors on fields this form does not show (e.g. subjectId) still need a message.
      const inline = ["title", "dueDate", "text", "ownerId", ...(props.subject ? [] : ["subjectId"])].some((k) => r.fieldErrors?.[k]);
      if (r.toast || !inline) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
      return;
    }
    setErrors({});
    if (!task) {
      setTitle("");
      setText("");
      setOwnerId(null);
      setDueDate(props.dueDate ?? props.today);
    }
    props.onOpenChange(false);
    props.onSaved();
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
          {!props.subject && (
            <FormField label={t("crm.task.field.related")} error={errors.subjectId}>
              {(p) => (
                <Combobox
                  {...p}
                  aria-label={t("crm.task.field.related")}
                  options={record ? [record] : []}
                  value={record?.value ?? null}
                  onValueChange={(_, o) => setRecord(o)}
                  onSearch={findRecords}
                  placeholder={t("crm.task.field.related.search")}
                  searchPlaceholder={t("crm.task.field.related.search")}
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
            <Button type="submit" disabled={busy || !title.trim() || !dueDate || !subject}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
