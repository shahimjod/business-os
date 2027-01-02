"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "@orbit/core/i18n";
import { chunkRows, type ImportChunkPreview, type ImportKind, type ImportRow } from "@orbit/module-directory/csv";
import { Check } from "lucide-react";
import { useOrgAction } from "../../shell/shown-org"; // relative: a unit test loads this file and vitest has no "@/" alias
import type { ActionResult } from "@/lib/action-result";
import { checkChunks, importReducer, initialImportState, runChunks, type ImportAction, type ImportResponse } from "./import-state";
import { MapStep } from "./map-step";
import { PreviewStep } from "./preview-step";
import { ImportProgress, ResultStep } from "./result-step";
import { trackImport, useImportRunning } from "./running-import";
import { UploadStep } from "./upload-step";

export type ImportWizardProps = {
  kind: ImportKind;
  /** Server action from B2-2. Receives <= 1000 validated rows; must be called sequentially. */
  importChunk: (shownOrg: string, rows: ImportRow[]) => Promise<ImportResponse>;
  /** Server action of the check step: the same rows and limits as `importChunk`, but it writes nothing. */
  checkChunk: (shownOrg: string, rows: ImportRow[]) => Promise<ActionResult<ImportChunkPreview>>;
  /** Where "Back to list" / "Cancel" go: "/directory/companies" or "/directory/people". */
  backHref: string;
  requiredFields?: string[];
};

const STEPS = {
  upload: { number: 1, title: "directory.import.upload" },
  map: { number: 2, title: "directory.import.map" },
  preview: { number: 3, title: "directory.import.preview" },
  importing: { number: 4, title: "directory.import" },
  done: { number: 4, title: "directory.import.done" },
} as const;

const STEP_NAMES = ["directory.import.upload", "directory.import.map", "directory.import.steps.review", "directory.import"] as const;

export const doneTitle = (failure: string | undefined) =>
  failure === undefined ? "directory.import.done" : "directory.import.stopped";

export function ImportWizard({ kind, backHref, requiredFields = [], ...actions }: ImportWizardProps) {
  // Bound when a run starts: a switch in this tab does not send the rest of the file to the new organization.
  const importChunk = useOrgAction(actions.importChunk);
  const checkChunk = useOrgAction(actions.checkChunk);
  const [state, setState] = useState(() => initialImportState(kind));
  const dispatch = (action: ImportAction) => setState((s) => importReducer(s, action));
  const running = useRef(false);

  // Moves focus to the step heading after a step change, not on first load.
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(state.step);
  useEffect(() => {
    if (shownStep.current === state.step) return;
    shownStep.current = state.step;
    heading.current?.focus();
  }, [state.step]);

  const importRunning = useImportRunning();

  // Counts the checks: going back or checking again abandons the earlier one.
  const checkRun = useRef(0);

  async function toPreview() {
    const run = ++checkRun.current;
    const next = importReducer(state, { type: "toPreview" });
    setState(next);
    if (next.step !== "preview" || next.valid.length === 0) return;
    dispatch({ type: "checked", valid: next.valid, check: await checkChunks(chunkRows(next.valid), checkChunk, () => checkRun.current !== run) });
  }

  async function start() {
    // The ref blocks a second click that lands before the importing step has rendered.
    if (running.current) return;
    const next = importReducer(state, { type: "start" });
    if (next.step !== "importing") return;
    running.current = true;
    setState(next);
    // Not an effect: Next cleans effects up when it hides the page, and the import goes on.
    const ended = trackImport();
    try {
      await runChunks(next.chunks, importChunk, dispatch);
    } finally {
      running.current = false;
      ended();
    }
  }

  // With cacheComponents Next hides a left page and keeps its state. This cleanup runs on hide: a finished
  // import starts over next time, while a preview or a running import is left as it is.
  useLayoutEffect(
    () => () => setState((s) => (s.step === "done" ? initialImportState(kind) : s)),
    [kind],
  );

  const { number } = STEPS[state.step];
  const title = state.step === "done" ? doneTitle(state.failure) : STEPS[state.step].title;
  const rowCount = (chunks: ImportRow[][]) => chunks.reduce((sum, c) => sum + c.length, 0);

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <h1 className="text-xl font-semibold">{t(`directory.import.${kind}.title`)}</h1>
      <ol aria-label={t("directory.import.steps")} className="flex gap-2 text-xs">
        {STEP_NAMES.map((name, i) => (
          <li
            key={name}
            aria-current={i + 1 === number ? "step" : undefined}
            className={`flex flex-1 items-start gap-1 border-t-2 pt-2 ${i + 1 <= number ? "border-accent" : "border-border-strong"} ${i + 1 === number ? "font-medium text-text" : "text-text-muted"}`}
          >
            {i + 1 < number ? <Check aria-hidden className="size-4 shrink-0" /> : <span className="tabular-nums">{i + 1}.</span>}
            <span>{t(name)}</span>
          </li>
        ))}
      </ol>
      <div>
        <p id="import-step-count" className="text-xs text-text-muted tabular-nums">
          {t("directory.import.stepOf", { step: number, total: 4 })}
        </p>
        <h2 ref={heading} tabIndex={-1} aria-describedby="import-step-count" className="text-sm font-medium">
          {t(title)}
        </h2>
      </div>
      {state.step === "upload" && importRunning && (
        <p role="status" className="text-sm">{t("directory.import.stillRunning")}</p>
      )}
      {state.step === "upload" && (
        <UploadStep
          kind={state.kind}
          error={state.error}
          backHref={backHref}
          requiredFields={requiredFields}
          onParsed={(outcome) => dispatch({ type: "parsed", outcome })}
        />
      )}
      {state.step === "map" && (
        <MapStep
          kind={state.kind}
          csv={state.csv}
          mapping={state.mapping}
          onColumn={(index, field) => dispatch({ type: "setColumn", index, field })}
          onBack={() => dispatch({ type: "back" })}
          onNext={() => void toPreview()}
        />
      )}
      {state.step === "preview" && (
        <PreviewStep
          mapping={state.mapping}
          valid={state.valid}
          issues={state.issues}
          warnings={state.warnings}
          inFileDuplicateRows={state.inFileDuplicateRows}
          check={state.check}
          windows1252={state.csv.windows1252}
          onBack={() => {
            checkRun.current++;
            dispatch({ type: "back" });
          }}
          onStart={() => void start()}
        />
      )}
      {state.step === "importing" && (
        <ImportProgress done={rowCount(state.chunks.slice(0, state.done))} total={rowCount(state.chunks)} />
      )}
      {state.step === "done" && <ResultStep totals={state.totals} failure={state.failure} lastRow={state.lastRow} lost={state.lost} backHref={backHref} />}
    </div>
  );
}
