"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import type { Note, SubjectRef } from "@orbit/module-crm/service";
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField } from "@orbit/ui";
import { relativeTime } from "@/components/module/relative-time";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import type { ActionResult } from "@/lib/action-result";
import { archiveNoteAction, createNoteAction, updateNoteAction } from "@/app/(app)/crm/tasks/actions";
import { textareaClass } from "./task-dialog";

const absolute = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** Runs a note action: field error inline, anything else as a toast; refreshes the page after every result. */
function useNoteAction() {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, onDone: (r: ActionResult) => void = () => {}) =>
    start(async () => {
      const r = await fn();
      if (!r.ok && (r.toast || !r.fieldErrors?.text)) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
      onDone(r);
      if (r.ok || !r.orgSwitched) router.refresh(); // that page would replace the message and what was typed
    });
  return { pending, run };
}

function NoteRow({ note }: { note: Note }) {
  const { pending, run } = useNoteAction();
  const updateNote = useOrgAction(updateNoteAction);
  const archiveNote = useOrgAction(archiveNoteAction);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.text);
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const edited = note.updatedAt.getTime() > note.createdAt.getTime();

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(
      () => updateNote({ id: note.id, text: draft }),
      (r) => {
        setError(r.ok ? undefined : r.fieldErrors?.text);
        if (r.ok) setEditing(false);
      },
    );
  };

  return (
    <li className="flex flex-col gap-1 px-4 py-3 text-sm">
      <p className="flex flex-wrap items-baseline gap-x-2 text-text-muted">
        <span className="font-medium text-text">{note.ownerName ?? "—"}</span>
        <time dateTime={note.createdAt.toISOString()} title={absolute.format(note.createdAt)} className="text-xs tabular-nums" suppressHydrationWarning>
          {relativeTime(note.createdAt)}
        </time>
        {edited && <span className="text-xs">({t("crm.note.edited")})</span>}
      </p>
      {editing ? (
        <form onSubmit={save} noValidate className="flex flex-col gap-2">
          <FormField label={t("crm.note.edit")} error={error}>
            {(p) => <textarea {...p} maxLength={10_000} className={textareaClass} value={draft} onChange={(e) => setDraft(e.target.value)} />}
          </FormField>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending || !draft.trim()}>
              {t("crm.note.save")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setEditing(false);
                setDraft(note.text);
                setError(undefined);
              }}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <p className="whitespace-pre-wrap break-words">{note.text}</p>
      )}
      {!editing && (note.canChange || note.canArchive) && (
        <div className="flex gap-1">
          {note.canChange && (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(true)}>
              {t("crm.note.edit")}
            </Button>
          )}
          {note.canArchive && (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(true)}>
              {t("crm.note.archive")}
            </Button>
          )}
        </div>
      )}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("crm.note.archiveConfirm")}</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                run(() => archiveNote({ id: note.id }));
              }}
            >
              {t("crm.note.archive")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

/** Record Notes section: composer (when allowed and the record is active) and the newest notes, plain text. */
export function RecordNotes(props: { subject: SubjectRef; notes: Note[]; count: number; canCreate: boolean; archived: boolean }) {
  const { pending, run } = useNoteAction();
  const createNote = useOrgAction(createNoteAction);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();

  const add = (e: FormEvent) => {
    e.preventDefault();
    run(
      () => createNote({ ...props.subject, text }),
      (r) => {
        setError(r.ok ? undefined : r.fieldErrors?.text);
        if (r.ok) setText("");
      },
    );
  };

  return (
    <div>
      <h2 className="flex h-11 items-center px-4 text-sm font-medium">{t("module.section.notes")}</h2>
      {props.canCreate && !props.archived && (
        <form onSubmit={add} noValidate className="flex flex-col gap-2 border-t border-border p-4">
          <FormField label={t("crm.note.label")} error={error}>
            {(p) => (
              <textarea
                {...p}
                maxLength={10_000}
                placeholder={t("crm.note.placeholder")}
                className={textareaClass}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            )}
          </FormField>
          <div>
            <Button type="submit" disabled={pending || !text.trim()}>
              {t("crm.note.add")}
            </Button>
          </div>
        </form>
      )}
      {props.notes.length === 0 ? (
        <p className="border-t border-border px-4 py-4 text-sm text-text-muted">{t("crm.note.empty")}</p>
      ) : (
        <ul aria-label={t("module.section.notes")} className="divide-y divide-border border-t border-border">
          {props.notes.map((n) => (
            <NoteRow key={n.id} note={n} />
          ))}
        </ul>
      )}
    </div>
  );
}
