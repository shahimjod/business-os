"use client";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Pencil, Plus } from "lucide-react";
import { t } from "@orbit/core/i18n";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orbit/ui";
import type { PipelineView, StageKind, StageView } from "@orbit/module-crm/service";
import {
  archivePipelineAction,
  archiveStageAction,
  createPipelineAction,
  reorderStagesAction,
  saveStageAction,
  setDefaultPipelineAction,
} from "@/app/(app)/settings/pipelines/actions";
import { moveId } from "@/app/(app)/settings/pipelines/helpers";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import type { ActionResult } from "@/lib/action-result";
import { bpsToPercent } from "@/lib/tax-percent";
import { CancelButton } from "./cancel-button";
import { PageHeader } from "./page-states";
import { useReturnFocus } from "@/components/use-return-focus";

type Mode =
  | { kind: "create" }
  | { kind: "archive"; pipeline: PipelineView }
  | { kind: "addStage"; pipeline: PipelineView }
  | { kind: "editStage"; pipeline: PipelineView; stage: StageView }
  | { kind: "archiveStage"; stage: StageView };

const KINDS: StageKind[] = ["open", "won", "lost"];
const kindTone = { open: "neutral", won: "success", lost: "danger" } as const;
const moveButtonId = (stageId: string, dir: -1 | 1) => `stage-${dir < 0 ? "up" : "down"}-${stageId}`;

export function PipelinesView({ pipelines }: { pipelines: PipelineView[] }) {
  const router = useRouter();
  const toast = useToast();
  const createPipeline = useOrgAction(createPipelineAction);
  const saveStage = useOrgAction(saveStageAction);
  const reorderStages = useOrgAction(reorderStagesAction);
  const setDefaultPipeline = useOrgAction(setDefaultPipelineAction);
  const archivePipeline = useOrgAction(archivePipelineAction);
  const archiveStage = useOrgAction(archiveStageAction);
  const [mode, setModeState] = useState<Mode | null>(null);
  const [openId, setOpenId] = useState<string | null>(() => (pipelines.find((p) => p.isDefault) ?? pipelines[0])?.id ?? null);
  const [moving, startMove] = useTransition();
  const refocus = useRef<{ stageId: string; dir: -1 | 1 } | null>(null);
  const focus = useReturnFocus();
  const setMode = (m: Mode) => {
    focus.remember();
    setModeState(m);
  };

  // A reorder re-renders the rows; keep keyboard focus on the moved stage's button (or its twin at an edge).
  useEffect(() => {
    const r = refocus.current;
    if (!r) return;
    refocus.current = null;
    const el = document.getElementById(moveButtonId(r.stageId, r.dir)) as HTMLButtonElement | null;
    (el && !el.disabled ? el : document.getElementById(moveButtonId(r.stageId, r.dir < 0 ? 1 : -1)))?.focus();
  }, [pipelines]);

  /** Success toasts, closes and refreshes; validation stays inline; the rest toasts. */
  function finish(res: ActionResult, okTitle: string, setErrors?: (e: Record<string, string>) => void) {
    if (res.ok) {
      toast({ title: okTitle });
      setModeState(null);
      router.refresh();
      return;
    }
    setErrors?.(res.fieldErrors ?? {});
    if (res.toast) toast({ title: res.toast, tone: "danger" });
  }

  function move(pipeline: PipelineView, stage: StageView, dir: -1 | 1) {
    const ids = moveId(pipeline.stages.map((s) => s.id), stage.id, dir);
    if (!ids || moving) return; // not disabled while saving: a disabled button would drop keyboard focus
    startMove(async () => {
      const res = await reorderStages(pipeline.id, ids);
      if (res.ok) refocus.current = { stageId: stage.id, dir };
      else if (!res.orgSwitched) router.refresh(); // the list may be stale (another admin changed the stages)
      finish(res, t("pipelines.stage.moved"));
    });
  }

  async function makeDefault(p: PipelineView) {
    finish(await setDefaultPipeline(p.id), t("pipelines.defaultSet", { name: p.name }));
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader title={t("pipelines.title")} subtitle={t("pipelines.subtitle")} action={<Button onClick={() => setMode({ kind: "create" })}>{t("pipelines.new")}</Button>} />
      {pipelines.length === 0 ? (
        <div className="rounded-(--radius-md) border border-border bg-surface-1">
          <EmptyState title={t("pipelines.empty")} description={t("pipelines.emptyBody")} />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-(--radius-md) border border-border bg-surface-1">
          {pipelines.map((p) => {
            const open = openId === p.id;
            const panelId = `pipeline-stages-${p.id}`;
            return (
              <li key={p.id} className="text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Button
                      variant="ghost"
                      aria-expanded={open}
                      aria-controls={panelId}
                      aria-label={t("pipelines.showStages", { name: p.name })}
                      onClick={() => setOpenId(open ? null : p.id)}
                      className="gap-1 font-medium"
                    >
                      {open ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}
                      {p.name}
                    </Button>
                    {p.isDefault && <Badge tone="accent">{t("pipelines.default")}</Badge>}
                    <span className="text-text-muted">{t("pipelines.stageCount", { count: p.stages.length })}</span>
                  </div>
                  <div className="flex gap-1">
                    {!p.isDefault && (
                      <Button variant="secondary" size="sm" aria-label={t("pipelines.makeDefaultLabel", { name: p.name })} onClick={() => void makeDefault(p)}>
                        {t("pipelines.makeDefault")}
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" aria-label={t("pipelines.archiveLabel", { name: p.name })} onClick={() => setMode({ kind: "archive", pipeline: p })}>
                      <Archive aria-hidden className="size-4" />
                    </Button>
                  </div>
                </div>
                {open && (
                  <section id={panelId} aria-label={t("pipelines.showStages", { name: p.name })} className="flex flex-col gap-2 border-t border-border px-4 py-3">
                    {p.stages.length === 0 ? (
                      <p className="text-text-muted">{t("pipelines.stagesEmpty")}</p>
                    ) : (
                      <ol className="flex flex-col divide-y divide-border">
                        {p.stages.map((s, i) => (
                          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="font-medium">{s.name}</span>
                              <span className="tabular text-text-muted">{t("pipelines.stage.percent", { value: bpsToPercent(s.probabilityBps) })}</span>
                              <Badge tone={kindTone[s.kind]}>{t(`pipelines.stage.kind.${s.kind}`)}</Badge>
                            </div>
                            <div className="flex gap-1">
                              <Button id={moveButtonId(s.id, -1)} variant="ghost" size="icon" disabled={i === 0} aria-label={t("pipelines.stage.moveUp", { name: s.name })} onClick={() => move(p, s, -1)}>
                                <ArrowUp aria-hidden className="size-4" />
                              </Button>
                              <Button
                                id={moveButtonId(s.id, 1)}
                                variant="ghost"
                                size="icon"
                                disabled={i === p.stages.length - 1}
                                aria-label={t("pipelines.stage.moveDown", { name: s.name })}
                                onClick={() => move(p, s, 1)}
                              >
                                <ArrowDown aria-hidden className="size-4" />
                              </Button>
                              <Button variant="ghost" size="icon" aria-label={t("pipelines.stage.editLabel", { name: s.name })} onClick={() => setMode({ kind: "editStage", pipeline: p, stage: s })}>
                                <Pencil aria-hidden className="size-4" />
                              </Button>
                              <Button variant="ghost" size="icon" aria-label={t("pipelines.stage.archiveLabel", { name: s.name })} onClick={() => setMode({ kind: "archiveStage", stage: s })}>
                                <Archive aria-hidden className="size-4" />
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div>
                      <Button variant="secondary" size="sm" aria-label={t("pipelines.stage.addTo", { name: p.name })} onClick={() => setMode({ kind: "addStage", pipeline: p })} className="gap-1">
                        <Plus aria-hidden className="size-4" />
                        {t("pipelines.stage.add")}
                      </Button>
                    </div>
                  </section>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={mode !== null} onOpenChange={(o) => !o && setModeState(null)}>
        <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus}>
          {mode?.kind === "create" && <PipelineForm onSubmit={async (name, setErrors) => finish(await createPipeline(name), t("pipelines.created"), setErrors)} />}
          {mode?.kind === "archive" && (
            <ConfirmForm
              title={t("pipelines.archiveTitle", { name: mode.pipeline.name })}
              body={t("pipelines.archiveBody")}
              onConfirm={async () => finish(await archivePipeline(mode.pipeline.id), t("pipelines.archived"))}
            />
          )}
          {(mode?.kind === "addStage" || mode?.kind === "editStage") && (
            <StageForm
              key={mode.kind === "editStage" ? mode.stage.id : "new"}
              title={mode.kind === "editStage" ? t("pipelines.stage.edit") : t("pipelines.stage.addTo", { name: mode.pipeline.name })}
              stage={mode.kind === "editStage" ? mode.stage : null}
              onSubmit={async (f, setErrors) =>
                finish(await saveStage({ ...f, id: mode.kind === "editStage" ? mode.stage.id : undefined, pipelineId: mode.pipeline.id }), t("pipelines.stage.saved"), setErrors)
              }
            />
          )}
          {mode?.kind === "archiveStage" && (
            <ConfirmForm
              title={t("pipelines.stage.archiveTitle", { name: mode.stage.name })}
              body={t("pipelines.stage.archiveBody")}
              onConfirm={async () => finish(await archiveStage(mode.stage.id), t("pipelines.stage.archived"))}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type SetErrors = (e: Record<string, string>) => void;

function DialogForm({ title, description, onSubmit, submitLabel, danger, children }: { title: string; description: string; onSubmit: () => Promise<void>; submitLabel: string; danger?: boolean; children?: ReactNode }) {
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    start(onSubmit);
  };
  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children && <div className="flex flex-col gap-4">{children}</div>}
      <DialogFooter>
        <CancelButton disabled={pending} />
        <Button type="submit" variant={danger ? "danger" : "primary"} disabled={pending}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ConfirmForm({ title, body, onConfirm }: { title: string; body: string; onConfirm: () => Promise<void> }) {
  return <DialogForm title={title} description={body} onSubmit={onConfirm} submitLabel={t("pipelines.archive")} danger />;
}

function PipelineForm({ onSubmit }: { onSubmit: (name: string, setErrors: SetErrors) => Promise<void> }) {
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <DialogForm title={t("pipelines.new")} description={t("pipelines.subtitle")} onSubmit={() => onSubmit(name, setErrors)} submitLabel={t("common.save")}>
      <FormField label={t("pipelines.name")} error={errors.name}>
        {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />}
      </FormField>
    </DialogForm>
  );
}

type StageFields = { name: string; probability: string; kind: StageKind };

function StageForm({ title, stage, onSubmit }: { title: string; stage: StageView | null; onSubmit: (f: StageFields, setErrors: SetErrors) => Promise<void> }) {
  const [name, setName] = useState(stage?.name ?? "");
  const [probability, setProbability] = useState(stage ? bpsToPercent(stage.probabilityBps) : "");
  const [kind, setKind] = useState<StageKind>(stage?.kind ?? "open");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <DialogForm title={title} description={t("pipelines.subtitle")} onSubmit={() => onSubmit({ name, probability, kind }, setErrors)} submitLabel={t("common.save")}>
      <FormField label={t("pipelines.stage.name")} error={errors.name}>
        {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />}
      </FormField>
      <FormField label={t("pipelines.stage.probability")} hint={errors.probabilityBps ? undefined : t("pipelines.stage.probabilityHint")} error={errors.probabilityBps}>
        {(p) => <Input {...p} value={probability} onChange={(e) => setProbability(e.target.value)} inputMode="decimal" required />}
      </FormField>
      {/* kind is immutable after creation (the service rejects it on update) */}
      <FormField label={t("pipelines.stage.kind")} hint={t(stage ? "pipelines.stage.kindLocked" : "pipelines.stage.kindHint")} error={errors.kind}>
        {(p) => (
          <Select value={kind} onValueChange={(v) => setKind(v as StageKind)} disabled={stage !== null}>
            <SelectTrigger {...p}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {t(`pipelines.stage.kind.${k}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
    </DialogForm>
  );
}
