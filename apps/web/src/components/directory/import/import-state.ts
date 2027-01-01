import { t } from "@orbit/core/i18n";
import {
  chunkRows,
  dropInFileDuplicates,
  mappingProblems,
  suggestMapping,
  toRawRows,
  validateRows,
  type ColumnMapping,
  type ImportChunkPreview,
  type ImportChunkResult,
  type ImportField,
  type ImportKind,
  type ImportRow,
  type ParseErrorCode,
  type ParseOutcome,
  type ParsedCsv,
  type RowIssue,
  type RowWarning,
} from "@orbit/module-directory/csv";
import type { ActionResult } from "@/lib/action-result";

export type Totals = { created: number; duplicates: number; inFileDuplicates: number; errorRows: number[]; unlinked: number };

const SHOWN_ROWS = 20;

/** Row numbers of the user's file, for a sentence; a long list is cut and says how many it leaves out. */
export function rowList(rows: number[]): string {
  const shown = rows.slice(0, SHOWN_ROWS).join(", ");
  return rows.length > SHOWN_ROWS ? t("directory.import.andMore", { rows: shown, count: rows.length - SHOWN_ROWS }) : shown;
}

/** What the server said the import would do; `failure` when it could not be asked. */
export type ImportCheck =
  /** `repeatedNames`: rows without a domain whose company name another such row of the file has too. */
  | { existing: number; nameExists: number; linked: number; unlinked: number; repeatedNames: number[] }
  | { failure: string; blocked?: true };

/** A chunk's answer. `busy`: another chunk of this user is running, so this one saved nothing and can be sent again. */
export type ImportResponse<T = ImportChunkResult> = ActionResult<T> & { busy?: true };

export type ImportState =
  | { step: "upload"; kind: ImportKind; error?: { code: ParseErrorCode; row?: number } }
  | { step: "map"; kind: ImportKind; csv: ParsedCsv; mapping: ColumnMapping }
  | {
      step: "preview";
      kind: ImportKind;
      csv: ParsedCsv;
      mapping: ColumnMapping;
      valid: ImportRow[];
      issues: RowIssue[];
      /** Values left out of the rows in `valid`. */
      warnings: RowWarning[];
      inFileDuplicateRows: number[];
      /** Absent until the server has compared the rows with the existing records. */
      check?: ImportCheck;
    }
  /** `done` counts finished chunks. */
  | { step: "importing"; kind: ImportKind; chunks: ImportRow[][]; done: number; totals: Totals }
  /**
   * `lastRow`: the file row up to which a stopped import got; null when no chunk was saved.
   * `lost`: no answer came for the next chunk, or another send still holds it, so it may be saved as well.
   */
  | { step: "done"; kind: ImportKind; totals: Totals; failure?: string; lastRow?: number | null; lost?: boolean };

export type ImportAction =
  | { type: "parsed"; outcome: ParseOutcome }
  | { type: "setColumn"; index: number; field: ImportField | null }
  | { type: "toPreview" }
  | { type: "back" }
  | { type: "checked"; valid: ImportRow[]; check: ImportCheck }
  | { type: "start" }
  | { type: "chunkDone"; result: ImportChunkResult }
  | { type: "chunkFailed"; message: string; lost?: boolean }
  | { type: "reset" };

export const initialImportState = (kind: ImportKind): ImportState => ({ step: "upload", kind });

export function importReducer(state: ImportState, action: ImportAction): ImportState {
  const { kind } = state;
  switch (action.type) {
    case "parsed": {
      // A slow earlier file must not replace the step the user has already moved to.
      if (state.step !== "upload") return state;
      const { outcome } = action;
      if (!outcome.ok) return { step: "upload", kind, error: { code: outcome.code, row: outcome.row } };
      return { step: "map", kind, csv: outcome.csv, mapping: suggestMapping(kind, outcome.csv.headers, outcome.csv.rows) };
    }
    case "setColumn":
      if (state.step !== "map") return state;
      return { ...state, mapping: state.mapping.map((f, i) => (i === action.index ? action.field : f)) };
    case "toPreview": {
      if (state.step !== "map") return state;
      const { missing, duplicated, nameConflict } = mappingProblems(kind, state.mapping);
      if (missing.length || duplicated.length || nameConflict) return state;
      const raw = toRawRows(state.csv, state.mapping);
      // Two calls because validateRows is overloaded per literal kind.
      const { valid, issues, warnings } = kind === "companies" ? validateRows(kind, raw) : validateRows(kind, raw);
      const { unique, duplicateRows } = dropInFileDuplicates<ImportRow>(kind, valid);
      const skipped = new Set(duplicateRows);
      return { ...state, step: "preview", valid: unique, issues, warnings: warnings.filter((w) => !skipped.has(w.row)), inFileDuplicateRows: duplicateRows };
    }
    case "back":
      if (state.step === "preview") return { step: "map", kind, csv: state.csv, mapping: state.mapping };
      return state.step === "map" ? initialImportState(kind) : state;
    case "checked":
      // An answer for rows the user has since left must not label the new ones.
      if (state.step !== "preview" || state.valid !== action.valid) return state;
      return { ...state, check: action.check };
    case "start": {
      if (state.step !== "preview" || state.valid.length === 0) return state;
      const totals: Totals = {
        created: 0,
        duplicates: 0,
        unlinked: 0,
        inFileDuplicates: state.inFileDuplicateRows.length,
        errorRows: [...new Set(state.issues.map((i) => i.row))],
      };
      return { step: "importing", kind, chunks: chunkRows(state.valid), done: 0, totals };
    }
    case "chunkDone": {
      if (state.step !== "importing") return state;
      const { result } = action;
      const totals = {
        ...state.totals,
        created: state.totals.created + result.created,
        duplicates: state.totals.duplicates + result.duplicateRows.length,
        unlinked: state.totals.unlinked + result.unlinkedRows.length,
      };
      const done = state.done + 1;
      return done === state.chunks.length ? { step: "done", kind, totals } : { ...state, done, totals };
    }
    case "chunkFailed":
      if (state.step !== "importing") return state;
      return {
        step: "done",
        kind,
        totals: state.totals,
        failure: action.message,
        lastRow: state.chunks[state.done - 1]?.at(-1)?.row ?? null,
        lost: action.lost,
      };
    case "reset":
      return initialImportState(kind);
  }
}

/** Asks chunk by chunk what the import would do; any failed call fails the whole check. */
export async function checkChunks(
  chunks: ImportRow[][],
  checkChunk: (rows: ImportRow[]) => Promise<ActionResult<ImportChunkPreview>>,
  abandoned: () => boolean = () => false,
): Promise<ImportCheck> {
  const total = { existing: 0, nameExists: 0, linked: 0, unlinked: 0 };
  const names: ImportChunkPreview["nameKeys"] = [];
  for (const rows of chunks) {
    // Server actions of one page run one after another: a left check would delay the next. Its result is dropped anyway.
    if (abandoned()) break;
    let response: ActionResult<ImportChunkPreview>;
    try {
      response = await checkChunk(rows);
    } catch {
      response = { ok: false };
    }
    if (!response.ok) {
      const failure = response.toast ?? t("errors.page.title");
      // A required custom field: the import would be refused too.
      return response.fieldErrors?.customFields ? { failure, blocked: true } : { failure };
    }
    const { existingRows, nameExistsRows, unlinkedRows, nameKeys } = response.data;
    names.push(...nameKeys);
    const skipped = new Set(existingRows);
    const named = rows.filter((r) => ("companyName" in r && r.companyName) || ("companyDomain" in r && r.companyDomain));
    total.existing += existingRows.length;
    total.nameExists += nameExistsRows.length;
    total.unlinked += unlinkedRows.length;
    total.linked += named.filter((r) => !skipped.has(r.row)).length - unlinkedRows.length;
  }
  const uses = new Map<string, number>();
  for (const { key } of names) uses.set(key, (uses.get(key) ?? 0) + 1);
  return { ...total, repeatedNames: names.filter((n) => uses.get(n.key)! > 1).map((n) => n.row) };
}

/** How long to wait before each new try of a chunk the server was too busy for. */
const BUSY_WAITS = [1000, 2000, 4000, 8000];

/** Sends the chunks one at a time and stops at the first failure, whether returned or thrown (network loss). */
export async function runChunks(
  chunks: ImportRow[][],
  importChunk: (rows: ImportRow[]) => Promise<ImportResponse>,
  dispatch: (action: ImportAction) => void,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  for (const rows of chunks) {
    let response: ImportResponse;
    let lost = false;
    for (let tries = 0; ; tries++) {
      try {
        response = await importChunk(rows);
      } catch {
        response = { ok: false };
        lost = true;
      }
      if (response.ok || !response.busy || tries === BUSY_WAITS.length) break;
      await wait(BUSY_WAITS[tries]!);
    }
    if (!response.ok) {
      dispatch({ type: "chunkFailed", message: response.toast ?? t("errors.page.title"), ...((lost || response.busy) && { lost: true }) });
      return;
    }
    dispatch({ type: "chunkDone", result: response.data });
  }
}
