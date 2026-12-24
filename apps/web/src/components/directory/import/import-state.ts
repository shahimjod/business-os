import { t } from "@orbit/core/i18n";
import {
  chunkRows,
  dropInFileDuplicates,
  mappingProblems,
  suggestMapping,
  toRawRows,
  validateRows,
  type ColumnMapping,
  type ImportChunkResult,
  type ImportField,
  type ImportKind,
  type ImportRow,
  type ParseErrorCode,
  type ParseOutcome,
  type ParsedCsv,
  type RowIssue,
} from "@orbit/module-directory/csv";
import type { ActionResult } from "@/lib/action-result";

export type Totals = { created: number; duplicates: number; inFileDuplicates: number; invalid: number; unlinked: number };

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
      inFileDuplicateRows: number[];
    }
  /** `done` counts finished chunks. */
  | { step: "importing"; kind: ImportKind; chunks: ImportRow[][]; done: number; totals: Totals }
  | { step: "done"; kind: ImportKind; totals: Totals; failure?: string };

export type ImportAction =
  | { type: "parsed"; outcome: ParseOutcome }
  | { type: "setColumn"; index: number; field: ImportField | null }
  | { type: "toPreview" }
  | { type: "back" }
  | { type: "start" }
  | { type: "chunkDone"; result: ImportChunkResult }
  | { type: "chunkFailed"; message: string }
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
      return { step: "map", kind, csv: outcome.csv, mapping: suggestMapping(kind, outcome.csv.headers) };
    }
    case "setColumn":
      if (state.step !== "map") return state;
      return { ...state, mapping: state.mapping.map((f, i) => (i === action.index ? action.field : f)) };
    case "toPreview": {
      if (state.step !== "map") return state;
      const { missing, duplicated } = mappingProblems(kind, state.mapping);
      if (missing.length || duplicated.length) return state;
      const raw = toRawRows(state.csv, state.mapping);
      // Two calls because validateRows is overloaded per literal kind.
      const { valid, issues } = kind === "companies" ? validateRows(kind, raw) : validateRows(kind, raw);
      const { unique, duplicateRows } = dropInFileDuplicates<ImportRow>(kind, valid);
      return { ...state, step: "preview", valid: unique, issues, inFileDuplicateRows: duplicateRows };
    }
    case "back":
      if (state.step === "preview") return { step: "map", kind, csv: state.csv, mapping: state.mapping };
      return state.step === "map" ? initialImportState(kind) : state;
    case "start": {
      if (state.step !== "preview" || state.valid.length === 0) return state;
      const totals: Totals = {
        created: 0,
        duplicates: 0,
        unlinked: 0,
        inFileDuplicates: state.inFileDuplicateRows.length,
        invalid: new Set(state.issues.map((i) => i.row)).size,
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
      return { step: "done", kind, totals: state.totals, failure: action.message };
    case "reset":
      return initialImportState(kind);
  }
}

/** Sends the chunks one at a time and stops at the first failure, whether returned or thrown (network loss). */
export async function runChunks(
  chunks: ImportRow[][],
  importChunk: (rows: ImportRow[]) => Promise<ActionResult<ImportChunkResult>>,
  dispatch: (action: ImportAction) => void,
): Promise<void> {
  for (const rows of chunks) {
    let response: ActionResult<ImportChunkResult>;
    try {
      response = await importChunk(rows);
    } catch {
      response = { ok: false };
    }
    if (!response.ok) {
      dispatch({ type: "chunkFailed", message: response.toast ?? t("errors.page.title") });
      return;
    }
    dispatch({ type: "chunkDone", result: response.data });
  }
}
