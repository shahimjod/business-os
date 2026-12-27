"use client";
import { useEffect, useRef, useState, useTransition, type ReactElement } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import type { MergeKind } from "@orbit/module-directory/service";
import { Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, focusRing } from "@orbit/ui";
import { mergeCompaniesAction, undoCompanyMergeAction } from "@/app/(app)/directory/companies/actions";
import { mergePeopleAction, undoPersonMergeAction } from "@/app/(app)/directory/people/actions";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";

/** `details` tell two records with the same name apart; empty ones are dropped. */
export type MergeRecord = { id: string; name: string; details: (string | null | undefined)[] };

export const RecordLabel = ({ record }: { record: MergeRecord }) => (
  <span className="flex flex-col">
    <span className="font-medium">{record.name}</span>
    <span className="text-text-muted">{record.details.filter(Boolean).join(" · ")}</span>
  </span>
);

/**
 * For a control that a refresh removes: set `.current` before the write. When the component then leaves and focus is on <body>,
 * the page heading takes it, as DataTable's table does for a row that leaves.
 */
function useHeadingFocusOnLeave() {
  const armed = useRef(false);
  useEffect(
    () => () => {
      if (!armed.current) return;
      // After the closing dialog's own focus return, which Radix runs in a timeout.
      setTimeout(() => {
        const heading = document.querySelector<HTMLElement>("main h1");
        if (document.activeElement !== document.body || !heading) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      });
    },
    [],
  );
  return armed;
}

function useUndoMerge(kind: MergeKind) {
  const router = useRouter();
  const toast = useToast();
  const undo = useOrgAction(kind === "company" ? undoCompanyMergeAction : undoPersonMergeAction);
  return async (keptId: string, mergedId: string) => {
    const r = await undo(keptId, mergedId);
    // A refusal means the page is stale, except after an organization switch: that page would replace the message.
    if (r.ok || !r.orgSwitched) router.refresh();
    toast(r.ok ? { title: t("directory.merge.undone") } : { title: r.toast ?? t("errors.conflict"), tone: "danger" });
  };
}

/** Merges two records; the user chooses which one stays. */
export function MergeDialog(props: {
  kind: MergeKind;
  records: MergeRecord[];
  trigger: ReactElement;
  onMerged?: () => void;
  /** Where the trigger leaves with the refresh and nothing else takes the focus. A list has its table for that. */
  focusHeadingAfter?: boolean;
}) {
  const { kind, records, trigger, onMerged, focusHeadingAfter = false } = props;
  const router = useRouter();
  const toast = useToast();
  const merge = useOrgAction(kind === "company" ? mergeCompaniesAction : mergePeopleAction);
  const undo = useUndoMerge(kind);
  const [open, setOpen] = useState(false);
  const [keptId, setKeptId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const focusHeadingRef = useHeadingFocusOnLeave();

  function submit() {
    const kept = records.find((r) => r.id === keptId);
    const other = records.find((r) => r.id !== keptId);
    if (!kept || !other) return;
    start(async () => {
      focusHeadingRef.current = focusHeadingAfter;
      const r = await merge(kept.id, other.id);
      if (!r.ok) {
        if (!r.orgSwitched) router.refresh();
        return toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
      }
      setOpen(false);
      toast({ title: t("directory.merge.done", { name: kept.name }), action: { label: t("directory.undo"), onClick: () => void undo(kept.id, other.id) } });
      onMerged?.();
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setKeptId(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent closeLabel={t("common.close")} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t(kind === "company" ? "directory.merge.companyTitle" : "directory.merge.personTitle")}</DialogTitle>
            <DialogDescription>{t(kind === "company" ? "directory.merge.companyBody" : "directory.merge.personBody")}</DialogDescription>
          </DialogHeader>
          <fieldset className="flex flex-col gap-2 wrap-anywhere">
            <legend className="mb-2 text-sm font-medium">{t("directory.merge.keep")}</legend>
            {records.map((r) => (
              <label key={r.id} className="flex items-start gap-2 rounded-(--radius-sm) border border-border p-2 text-sm">
                <input type="radio" name="kept" checked={keptId === r.id} onChange={() => setKeptId(r.id)} className={`mt-1 size-4 accent-(--accent) ${focusRing}`} />
                <RecordLabel record={r} />
              </label>
            ))}
          </fieldset>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary">{t("common.cancel")}</Button>
            </DialogClose>
            <Button type="submit" disabled={pending || !keptId}>{t("directory.merge.action")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Header of a merged record. `kept` is null when the viewer may not read the kept record: no name, no link, no Undo. */
export function MergedNotice({ kind, id, kept, canMerge }: { kind: MergeKind; id: string; kept: { id: string; name: string } | null; canMerge: boolean }) {
  const undo = useUndoMerge(kind);
  const [pending, start] = useTransition();
  const focusHeadingRef = useHeadingFocusOnLeave();
  if (!kept) return <p className="text-sm text-text-muted">{t("directory.merge.merged")}</p>;
  return (
    <>
      <p className="text-sm text-text-muted">
        {t("directory.merge.into")}{" "}
        <Link href={`/directory/${kind === "company" ? "companies" : "people"}/${kept.id}`} className={`rounded-(--radius-sm) font-medium text-accent-text underline ${focusRing}`}>
          {kept.name}
        </Link>
      </p>
      {canMerge && (
        <Button variant="secondary" disabled={pending} onClick={() => {
            focusHeadingRef.current = true;
            start(async () => void (await undo(kept.id, id)));
          }}>
          {t("directory.merge.undo")}
        </Button>
      )}
    </>
  );
}
